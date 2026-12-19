import { and, eq, isNull } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { BusinessRuleError } from './errors';

export interface RecordMembershipInput {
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
				membershipEndsAt: input.endDate,
				status: 'active',
				validatedAt: input.validatedAt ?? new Date(),
				updatedAt: new Date()
			})
			.where(eq(schema.members.id, input.memberId));

		return membership;
	});
}
