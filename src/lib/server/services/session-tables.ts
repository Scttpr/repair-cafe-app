import { and, eq } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { recordAuditLog } from '$lib/server/audit';
import { BusinessRuleError } from './errors';

/** Nombre maximal de tables créées d'un coup (garde-fou contre une saisie aberrante). */
export const MAX_DEFAULT_TABLES = 30;

/**
 * Crée « Table 1 » … « Table N » dans une séance Repair Café. Idempotent :
 * un nom déjà présent (comparaison insensible à la casse) n'est pas recréé,
 * et l'appel peut être rejoué ou complété avec un N plus grand.
 * Retourne les noms réellement créés.
 */
export async function createDefaultTables(
	sessionId: number,
	count: number,
	actor: { id: number },
	database: DbOrTx = db
): Promise<string[]> {
	if (!Number.isInteger(count) || count < 1 || count > MAX_DEFAULT_TABLES) {
		throw new BusinessRuleError(
			`Le nombre de tables doit être compris entre 1 et ${MAX_DEFAULT_TABLES}`,
			400
		);
	}
	return withTransaction(database, async (tx) => {
		// Le verrou sur la séance sérialise les créations concurrentes (sinon
		// deux requêtes simultanées pourraient créer le même nom deux fois).
		const [session] = await tx
			.select({ id: schema.sessions.id })
			.from(schema.sessions)
			.where(and(eq(schema.sessions.id, sessionId), eq(schema.sessions.type, 'repair')))
			.limit(1)
			.for('update');
		if (!session) throw new BusinessRuleError('Séance Repair Café introuvable', 404);

		const existing = await tx
			.select({ name: schema.sessionTables.name })
			.from(schema.sessionTables)
			.where(eq(schema.sessionTables.sessionId, sessionId));
		const taken = new Set(existing.map((t) => t.name.trim().toLowerCase()));

		const created: string[] = [];
		for (let n = 1; n <= count; n++) {
			const name = `Table ${n}`;
			if (taken.has(name.toLowerCase())) continue;
			await tx.insert(schema.sessionTables).values({ sessionId, name });
			created.push(name);
		}
		if (created.length > 0) {
			await recordAuditLog(
				{
					actorUserId: actor.id,
					action: 'session_table.created',
					entityType: 'session',
					entityId: sessionId,
					metadata: { names: created }
				},
				tx
			);
		}
		return created;
	});
}

/**
 * Crée une table nommée, ou retourne l'existante du même nom (idempotent).
 * Utilisé par la création rapide depuis la page de validation d'accueil.
 */
export async function ensureSessionTable(
	sessionId: number,
	name: string,
	actor: { id: number },
	database: DbOrTx = db
): Promise<{ id: number; name: string; created: boolean }> {
	const cleanName = name.trim();
	if (!cleanName) throw new BusinessRuleError('Nom de table requis', 400);
	return withTransaction(database, async (tx) => {
		const [session] = await tx
			.select({ id: schema.sessions.id })
			.from(schema.sessions)
			.where(and(eq(schema.sessions.id, sessionId), eq(schema.sessions.type, 'repair')))
			.limit(1)
			.for('update');
		if (!session) throw new BusinessRuleError('Séance Repair Café introuvable', 404);

		const tables = await tx
			.select({ id: schema.sessionTables.id, name: schema.sessionTables.name })
			.from(schema.sessionTables)
			.where(eq(schema.sessionTables.sessionId, sessionId));
		const found = tables.find((t) => t.name.trim().toLowerCase() === cleanName.toLowerCase());
		if (found) return { ...found, created: false };

		const [table] = await tx
			.insert(schema.sessionTables)
			.values({ sessionId, name: cleanName })
			.returning({ id: schema.sessionTables.id, name: schema.sessionTables.name });
		await recordAuditLog(
			{
				actorUserId: actor.id,
				action: 'session_table.created',
				entityType: 'session',
				entityId: sessionId,
				metadata: { names: [table.name] }
			},
			tx
		);
		return { ...table, created: true };
	});
}
