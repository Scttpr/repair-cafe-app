import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { BusinessRuleError } from './errors';
import { getSetting } from './settings';

interface RecordRepairInput {
	sessionId?: number | null;
	memberId?: number | null;
	tableId?: number | null;
	objectDescription: string;
	category?: string | null;
	breakageDescription?: string | null;
	result?: 'repaired' | 'unrepairable' | 'in_progress' | 'abandoned' | 'pending_parts' | null;
	resolutionNotes?: string | null;
	weightKg?: string | null;
	co2SavedKg?: string | null;
	repairerName?: string | null;
	notes?: string | null;
}

/** Valeur saisie prioritaire ; sinon estimation avec le facteur configurable. */
export async function resolveCo2SavedKg(
	weightKg: string | null | undefined,
	explicitCo2Kg: string | null | undefined,
	database: DbOrTx = db
): Promise<string | null> {
	if (explicitCo2Kg !== null && explicitCo2Kg !== undefined && explicitCo2Kg !== '') {
		return explicitCo2Kg;
	}
	const weight = Number(weightKg);
	if (!Number.isFinite(weight) || weight <= 0) return null;
	const factor = Number(await getSetting('co2_factor_kg_per_kg', '1', database));
	if (!Number.isFinite(factor) || factor < 0) return null;
	return (weight * factor).toFixed(2);
}

async function assertRepairLinks(
	input: Pick<RecordRepairInput, 'sessionId' | 'memberId' | 'tableId'>,
	tx: DbOrTx
): Promise<void> {
	if (input.sessionId) {
		const [session] = await tx
			.select({ id: schema.sessions.id })
			.from(schema.sessions)
			.where(and(eq(schema.sessions.id, input.sessionId), eq(schema.sessions.type, 'repair')))
			.limit(1);
		if (!session) throw new BusinessRuleError('Séance Repair Café introuvable', 404);
	}
	if (input.tableId) {
		if (!input.sessionId) {
			throw new BusinessRuleError('Une table doit être rattachée à une séance', 400);
		}
		const [table] = await tx
			.select({ id: schema.sessionTables.id })
			.from(schema.sessionTables)
			.where(
				and(
					eq(schema.sessionTables.id, input.tableId),
					eq(schema.sessionTables.sessionId, input.sessionId)
				)
			)
			.limit(1);
		if (!table) throw new BusinessRuleError("La table n'appartient pas à cette séance", 400);
	}
	if (input.memberId) {
		const [member] = await tx
			.select({ id: schema.members.id })
			.from(schema.members)
			.where(and(eq(schema.members.id, input.memberId), isNull(schema.members.deletedAt)))
			.limit(1);
		if (!member) throw new BusinessRuleError('Membre introuvable ou archivé', 404);
	}
}

/**
 * Enregistre une fiche réparation. Service partagé par la feuille de séance
 * et le formulaire d'accueil — une seule implémentation de la création.
 */
export async function recordRepair(
	input: RecordRepairInput,
	database: DbOrTx = db
): Promise<{ id: number }> {
	return withTransaction(database, async (tx) => {
		await assertRepairLinks(input, tx);

		const [repair] = await tx
			.insert(schema.repairs)
			.values({
				sessionId: input.sessionId ?? null,
				memberId: input.memberId ?? null,
				tableId: input.tableId ?? null,
				objectDescription: input.objectDescription,
				category: input.category ?? null,
				breakageDescription: input.breakageDescription ?? null,
				result: input.result ?? null,
				resolutionNotes: input.resolutionNotes ?? null,
				weightKg: input.weightKg ?? null,
				co2SavedKg: input.co2SavedKg ?? null,
				repairerName: input.repairerName ?? null,
				notes: input.notes ?? null
			})
			.returning({ id: schema.repairs.id });
		return repair;
	});
}

/** Met à jour une fiche en revérifiant tous ses liens dans la même transaction. */
export async function updateRepair(
	repairId: number,
	input: RecordRepairInput,
	database: DbOrTx = db
): Promise<boolean> {
	return withTransaction(database, async (tx) => {
		const [current] = await tx
			.select({ id: schema.repairs.id })
			.from(schema.repairs)
			.where(eq(schema.repairs.id, repairId))
			.limit(1)
			.for('update');
		if (!current) return false;
		await assertRepairLinks(input, tx);

		await tx
			.update(schema.repairs)
			.set({
				sessionId: input.sessionId ?? null,
				memberId: input.memberId ?? null,
				tableId: input.tableId ?? null,
				objectDescription: input.objectDescription,
				category: input.category ?? null,
				breakageDescription: input.breakageDescription ?? null,
				result: input.result ?? null,
				resolutionNotes: input.resolutionNotes ?? null,
				weightKg: input.weightKg ?? null,
				co2SavedKg: input.co2SavedKg ?? null,
				repairerName: input.repairerName ?? null,
				notes: input.notes ?? null,
				updatedAt: new Date()
			})
			.where(eq(schema.repairs.id, repairId));
		return true;
	});
}

/** Supprime une fiche réparation, éventuellement scopée à sa séance. */
export async function removeRepair(
	repairId: number,
	database: DbOrTx = db,
	sessionId?: number
): Promise<boolean> {
	const rows = await database
		.delete(schema.repairs)
		.where(
			and(
				eq(schema.repairs.id, repairId),
				sessionId === undefined ? undefined : eq(schema.repairs.sessionId, sessionId)
			)
		)
		.returning({ id: schema.repairs.id });
	return rows.length > 0;
}

/**
 * Attribue un réparateur (membre ou nom libre) à une fiche réparation.
 * Si un membre est sélectionné, son nom est déduit pour l'affichage.
 */
export async function assignRepairer(
	repairId: number,
	input: { repairerMemberId?: number | null; repairerName?: string | null },
	database: DbOrTx = db
): Promise<void> {
	return withTransaction(database, async (tx) => {
		const [repair] = await tx
			.select({ id: schema.repairs.id })
			.from(schema.repairs)
			.where(eq(schema.repairs.id, repairId))
			.limit(1);
		if (!repair) throw new BusinessRuleError('Réparation introuvable', 404);

		let finalRepairerName = input.repairerName || null;
		if (input.repairerMemberId) {
			const [member] = await tx
				.select({ firstname: schema.members.firstname, lastname: schema.members.lastname })
				.from(schema.members)
				.where(
					and(
						eq(schema.members.id, input.repairerMemberId),
						isNull(schema.members.deletedAt)
					)
				)
				.limit(1);
			if (!member) throw new BusinessRuleError('Réparateur introuvable ou archivé', 404);
			finalRepairerName = `${member.firstname} ${member.lastname}`;
		}

		await tx
			.update(schema.repairs)
			.set({
				repairerMemberId: input.repairerMemberId || null,
				repairerName: finalRepairerName,
				updatedAt: new Date()
			})
			.where(eq(schema.repairs.id, repairId));
	});
}

/**
 * Date de référence d'une réparation pour les statistiques annuelles : la
 * date de la séance si elle est rattachée, sinon la date de création.
 * Exige un `leftJoin` sur `schema.sessions` dans la requête appelante.
 */
export const repairReferenceDate = sql<string>`coalesce(${schema.sessions.date}, ${schema.repairs.createdAt}::date)`;

/** Année de la date de référence d'une réparation (cf. repairReferenceDate). */
export const repairReferenceYear = sql<number>`extract(year from ${repairReferenceDate})::int`;
