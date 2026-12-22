import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { recordAuditLog } from '$lib/server/audit';
import { BusinessRuleError } from './errors';

interface RecordMembershipInput {
	memberId: number;
	amount: number;
	startDate: string;
	endDate: string;
	paymentDate?: string | null;
	label?: string | null;
	paymentMethod?: string | null;
	notes?: string | null;
	year?: number;
	/** Date de validation de la fiche membre ; par défaut maintenant. */
	validatedAt?: Date;
}

/** Valide montant et période d'une cotisation (erreur métier 400). */
function assertValidMembershipInput(input: {
	amount: number;
	startDate: string;
	endDate: string;
}): void {
	if (!Number.isFinite(input.amount) || input.amount <= 0) {
		throw new BusinessRuleError('Montant de cotisation invalide', 400);
	}
	const start = new Date(`${input.startDate}T00:00:00Z`);
	const end = new Date(`${input.endDate}T00:00:00Z`);
	if (
		Number.isNaN(start.getTime()) ||
		Number.isNaN(end.getTime()) ||
		start.toISOString().slice(0, 10) !== input.startDate ||
		end.toISOString().slice(0, 10) !== input.endDate ||
		input.endDate <= input.startDate
	) {
		throw new BusinessRuleError('Période de cotisation invalide', 400);
	}
}

/**
 * Enregistre une cotisation et met à jour la fiche membre (statut actif,
 * date de fin d'adhésion) dans une même transaction : impossible d'avoir
 * une cotisation encaissée sans fiche à jour, ou l'inverse.
 *
 * Partagé par l'enregistrement admin et le formulaire d'accueil.
 * Atomique seul (withTransaction) et participe à une transaction plus
 * large si l'appelant en fournit une.
 */
export async function recordMembership(
	input: RecordMembershipInput,
	database: DbOrTx = db
): Promise<{ id: number }> {
	return withTransaction(database, async (tx) => {
		assertValidMembershipInput(input);
		const [member] = await tx
			.select({ id: schema.members.id })
			.from(schema.members)
			.where(and(eq(schema.members.id, input.memberId), isNull(schema.members.deletedAt)))
			.limit(1)
			.for('update');
		if (!member) throw new BusinessRuleError('Membre introuvable ou archivé', 404);

		const year = input.year ?? parseInt(input.startDate.slice(0, 4), 10);

		const [membership] = await tx
			.insert(schema.memberships)
			.values({
				memberId: input.memberId,
				amount: input.amount.toString(),
				startDate: input.startDate,
				endDate: input.endDate,
				paymentDate: input.paymentDate || null,
				label: input.label || `Adhésion / cotisation ${year}`,
				year,
				paymentMethod: input.paymentMethod || null,
				notes: input.notes || null
			})
			.returning({ id: schema.memberships.id });

		await tx
			.update(schema.members)
			.set({
				// Ne recule jamais la fin connue (date importée ou cotisation plus
				// récente) : une cotisation rétroactive ne fait pas expirer le membre.
				membershipEndsAt: sql`greatest(${schema.members.membershipEndsAt}, ${input.endDate}::date)`,
				status: 'active',
				validatedAt: input.validatedAt ?? new Date(),
				updatedAt: new Date()
			})
			.where(eq(schema.members.id, input.memberId));

		return membership;
	});
}

interface UpdateMembershipInput {
	amount: number;
	startDate: string;
	endDate: string;
	paymentDate?: string | null;
	label?: string | null;
	paymentMethod?: string | null;
	notes?: string | null;
}

/**
 * Recalcule `members.membership_ends_at` après modification ou suppression
 * d'une cotisation.
 *
 * Règle : la colonne est une valeur importée/historique ; la fin effective
 * reste max(colonne, cotisations). On ne la recalcule donc que si elle est
 * vide ou correspond à la fin de la cotisation touchée (`previousEnd`) — elle
 * devient alors max(end_date des cotisations restantes), ou null s'il n'en
 * reste aucune. Une date différente (import, valeur plus récente) est conservée.
 */
async function resyncMembershipEnd(
	tx: DbOrTx,
	memberId: number,
	previousEnd: string
): Promise<void> {
	const [member] = await tx
		.select({ membershipEndsAt: schema.members.membershipEndsAt })
		.from(schema.members)
		.where(eq(schema.members.id, memberId))
		.limit(1);
	if (!member) return;
	if (member.membershipEndsAt !== null && member.membershipEndsAt !== previousEnd) return;

	const [row] = await tx
		.select({ maxEnd: sql<string | null>`max(${schema.memberships.endDate})::text` })
		.from(schema.memberships)
		.where(eq(schema.memberships.memberId, memberId));
	await tx
		.update(schema.members)
		.set({ membershipEndsAt: row?.maxEnd ?? null, updatedAt: new Date() })
		.where(eq(schema.members.id, memberId));
}

/** Verrouille une cotisation et sa fiche membre (ordre fiche → cotisation commun aux écritures). */
async function lockMembership(tx: DbOrTx, id: number) {
	const [found] = await tx
		.select({ memberId: schema.memberships.memberId })
		.from(schema.memberships)
		.where(eq(schema.memberships.id, id))
		.limit(1);
	if (!found) throw new BusinessRuleError('Cotisation introuvable', 404);
	await tx
		.select({ id: schema.members.id })
		.from(schema.members)
		.where(eq(schema.members.id, found.memberId))
		.limit(1)
		.for('update');
	const [membership] = await tx
		.select()
		.from(schema.memberships)
		.where(eq(schema.memberships.id, id))
		.limit(1)
		.for('update');
	if (!membership) throw new BusinessRuleError('Cotisation introuvable', 404);
	return membership;
}

/**
 * Modifie une cotisation (audit `membership.updated`) et recalcule la fin
 * d'adhésion de la fiche dans la même transaction. Le membre ne change pas.
 */
export async function updateMembership(
	id: number,
	input: UpdateMembershipInput,
	actorUserId: number | null = null,
	database: DbOrTx = db
): Promise<void> {
	await withTransaction(database, async (tx) => {
		assertValidMembershipInput(input);
		const current = await lockMembership(tx, id);
		const year = parseInt(input.startDate.slice(0, 4), 10);
		await tx
			.update(schema.memberships)
			.set({
				amount: input.amount.toString(),
				startDate: input.startDate,
				endDate: input.endDate,
				paymentDate: input.paymentDate || null,
				label: resolveUpdatedLabel(input.label, current.year, year),
				year,
				paymentMethod: input.paymentMethod || null,
				notes: input.notes || null
			})
			.where(eq(schema.memberships.id, id));
		await resyncMembershipEnd(tx, current.memberId, current.endDate);
		await recordAuditLog(
			{
				actorUserId,
				action: 'membership.updated',
				entityType: 'membership',
				entityId: id,
				metadata: { memberId: current.memberId }
			},
			tx
		);
	});
}

/**
 * Supprime une cotisation (audit `membership.deleted`) et recalcule la fin
 * d'adhésion de la fiche dans la même transaction.
 */
export async function deleteMembership(
	id: number,
	actorUserId: number | null = null,
	database: DbOrTx = db
): Promise<{ memberId: number }> {
	return withTransaction(database, async (tx) => {
		const current = await lockMembership(tx, id);
		await tx.delete(schema.memberships).where(eq(schema.memberships.id, id));
		await resyncMembershipEnd(tx, current.memberId, current.endDate);
		await recordAuditLog(
			{
				actorUserId,
				action: 'membership.deleted',
				entityType: 'membership',
				entityId: id,
				metadata: {
					memberId: current.memberId,
					amount: current.amount,
					startDate: current.startDate,
					endDate: current.endDate
				}
			},
			tx
		);
		return { memberId: current.memberId };
	});
}

/**
 * Libellé après modification : un libellé vide, ou resté sur le libellé
 * automatique de l'ancienne année, suit la nouvelle année ; un libellé
 * personnalisé est conservé.
 */
export function resolveUpdatedLabel(
	inputLabel: string | null | undefined,
	currentYear: number | null,
	newYear: number
): string {
	const label = inputLabel?.trim() || '';
	if (!label || label === `Adhésion / cotisation ${currentYear}`) {
		return `Adhésion / cotisation ${newYear}`;
	}
	return label;
}
