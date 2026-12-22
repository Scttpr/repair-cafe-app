import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';

vi.mock('$lib/server/db', async () => {
	const { testDb } = await import('$lib/server/db/test-db');
	return {
		db: testDb,
		withTransaction: async (database: any, fn: any) => {
			if (database === testDb) return testDb.transaction((tx: any) => fn(tx));
			return fn(database);
		}
	};
});

import { createDefaultTables, ensureSessionTable, MAX_DEFAULT_TABLES } from './session-tables';
import { registerAttendance } from './attendances';
import { todayStr } from '$lib/dates';

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

async function setup() {
	const [user] = await testDb
		.insert(schema.users)
		.values({ email: 'equipe@example.fr', name: 'Équipe' })
		.returning();
	const [session] = await testDb
		.insert(schema.sessions)
		.values({ type: 'repair', date: todayStr() })
		.returning();
	return { actor: { id: user.id }, session };
}

async function tableNames(sessionId: number): Promise<string[]> {
	const rows = await testDb
		.select({ name: schema.sessionTables.name })
		.from(schema.sessionTables)
		.where(eq(schema.sessionTables.sessionId, sessionId));
	return rows.map((r) => r.name).sort();
}

describe('createDefaultTables', () => {
	it('crée Table 1…N puis reste idempotent', async () => {
		const { actor, session } = await setup();

		expect(await createDefaultTables(session.id, 3, actor)).toEqual(['Table 1', 'Table 2', 'Table 3']);
		expect(await createDefaultTables(session.id, 3, actor)).toEqual([]);
		expect(await createDefaultTables(session.id, 4, actor)).toEqual(['Table 4']);
		expect(await tableNames(session.id)).toEqual(['Table 1', 'Table 2', 'Table 3', 'Table 4']);
	});

	it('ne recrée pas un nom existant (insensible à la casse)', async () => {
		const { actor, session } = await setup();
		await testDb.insert(schema.sessionTables).values({ sessionId: session.id, name: 'table 2' });

		const created = await createDefaultTables(session.id, 2, actor);

		expect(created).toEqual(['Table 1']);
		expect(await tableNames(session.id)).toEqual(['Table 1', 'table 2']);
	});

	it('refuse un nombre invalide ou une séance inconnue', async () => {
		const { actor, session } = await setup();
		await expect(createDefaultTables(session.id, 0, actor)).rejects.toThrow();
		await expect(createDefaultTables(session.id, MAX_DEFAULT_TABLES + 1, actor)).rejects.toThrow();
		await expect(createDefaultTables(99999, 2, actor)).rejects.toThrow('introuvable');
		expect(await tableNames(session.id)).toEqual([]);
	});
});

describe('ensureSessionTable', () => {
	it('crée une table puis retourne la même pour un nom identique', async () => {
		const { actor, session } = await setup();

		const first = await ensureSessionTable(session.id, ' Table 1 ', actor);
		const second = await ensureSessionTable(session.id, 'table 1', actor);

		expect(first).toMatchObject({ name: 'Table 1', created: true });
		expect(second).toMatchObject({ id: first.id, created: false });
		expect(await tableNames(session.id)).toEqual(['Table 1']);
	});
});

describe('rôles de présence', () => {
	it('enregistre un rôle de bénévole pour une séance repair', async () => {
		const { session } = await setup();
		const [member] = await testDb
			.insert(schema.members)
			.values({ firstname: 'Léa', lastname: 'BENEVOLE', email: 'lea@example.fr', status: 'active' })
			.returning();

		const result = await registerAttendance({
			sessionId: session.id,
			memberId: member.id,
			role: 'reparateur',
			expectedType: 'repair'
		});

		expect(result.ok).toBe(true);
		const [attendance] = await testDb.select().from(schema.attendances);
		expect(attendance.role).toBe('reparateur');
	});
});
