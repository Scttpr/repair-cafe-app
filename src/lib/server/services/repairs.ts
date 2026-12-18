import { eq } from 'drizzle-orm';
import { db, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';

export interface RecordRepairInput {
	sessionId?: number | null;
	memberId?: number | null;
	tableId?: number | null;
	objectDescription: string;
	category?: string | null;
	breakageDescription?: string | null;
	result?: 'repaired' | 'unrepairable' | 'in_progress' | 'abandoned' | 'pending_parts' | null;
	weightKg?: string | null;
	repairerName?: string | null;
	notes?: string | null;
}

/**
 * Enregistre une fiche réparation. Service partagé par la feuille de séance,
 * le formulaire d'accueil et l'inscription publique — une seule implémentation
 * de la création.
 */
export async function recordRepair(
	input: RecordRepairInput,
	database: DbOrTx = db
): Promise<{ id: number }> {
	const [repair] = await database
		.insert(schema.repairs)
		.values({
			sessionId: input.sessionId ?? null,
			memberId: input.memberId ?? null,
			tableId: input.tableId ?? null,
			objectDescription: input.objectDescription,
			category: input.category ?? null,
			breakageDescription: input.breakageDescription ?? null,
			result: input.result ?? null,
			weightKg: input.weightKg ?? null,
			repairerName: input.repairerName ?? null,
			notes: input.notes ?? null
		})
		.returning({ id: schema.repairs.id });
	return repair;
}

/** Supprime une fiche réparation. */
export async function removeRepair(repairId: number, database: DbOrTx = db): Promise<void> {
	await database.delete(schema.repairs).where(eq(schema.repairs.id, repairId));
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
	let finalRepairerName = input.repairerName || null;
	if (input.repairerMemberId) {
		const [member] = await database
			.select({ firstname: schema.members.firstname, lastname: schema.members.lastname })
			.from(schema.members)
			.where(eq(schema.members.id, input.repairerMemberId))
			.limit(1);
		if (member) {
			finalRepairerName = `${member.firstname} ${member.lastname}`;
		}
	}

	await database
		.update(schema.repairs)
		.set({
			repairerMemberId: input.repairerMemberId || null,
			repairerName: finalRepairerName,
			updatedAt: new Date()
		})
		.where(eq(schema.repairs.id, repairId));
}
