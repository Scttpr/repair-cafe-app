import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { eq, sql } from 'drizzle-orm';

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
vi.mock('$lib/server/logger', () => ({
	logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import {
	ANONYMIZED_LASTNAME,
	ARCHIVED_MEMBER_RETENTION_DAYS,
	ARRIVAL_RETENTION_DAYS,
	anonymizeArchivedMembers,
	JOBS_ADVISORY_LOCK_KEY,
	MAGIC_LINK_RETENTION_DAYS,
	purgeClosedArrivalRequests,
	purgeExpiredAuthSessions,
	purgeMagicLinks,
	runScheduledJobs,
	scheduledJobsEnabled
} from './jobs';

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

let seq = 0;
async function insertArrival(status: 'pending' | 'validated' | 'rejected' | 'expired', updatedAt: Date) {
	seq++;
	const [row] = await testDb
		.insert(schema.arrivalRequests)
		.values({
			clientRequestId: `client-${seq}-${crypto.randomUUID()}`,
			tokenHash: `hash-${seq}-${crypto.randomUUID()}`,
			status,
			firstname: 'Marie',
			lastname: 'Martin',
			email: `m${seq}@example.fr`,
			objectDescription: 'Objet',
			expiresAt: new Date(Date.now() + DAY),
			updatedAt
		})
		.returning({ id: schema.arrivalRequests.id });
	return row.id;
}

async function arrivalIds(): Promise<number[]> {
	const rows = await testDb.select({ id: schema.arrivalRequests.id }).from(schema.arrivalRequests);
	return rows.map((r) => r.id).sort((a, b) => a - b);
}

describe('purgeClosedArrivalRequests', () => {
	it('supprime les demandes clôturées depuis plus de la rétention, jamais les pending', async () => {
		const oldValidated = await insertArrival('validated', daysAgo(ARRIVAL_RETENTION_DAYS + 1));
		const oldRejected = await insertArrival('rejected', daysAgo(ARRIVAL_RETENTION_DAYS + 5));
		const oldExpired = await insertArrival('expired', daysAgo(ARRIVAL_RETENTION_DAYS + 2));
		const recentValidated = await insertArrival('validated', daysAgo(ARRIVAL_RETENTION_DAYS - 1));
		const oldPending = await insertArrival('pending', daysAgo(ARRIVAL_RETENTION_DAYS + 10));

		const count = await purgeClosedArrivalRequests();

		expect(count).toBe(3);
		const remaining = await arrivalIds();
		expect(remaining).toEqual([recentValidated, oldPending].sort((a, b) => a - b));
		expect(remaining).not.toContain(oldValidated);
		expect(remaining).not.toContain(oldRejected);
		expect(remaining).not.toContain(oldExpired);
	});
});

describe('purgeMagicLinks', () => {
	it('supprime les liens utilisés ou expirés depuis plus de la rétention', async () => {
		const cutoffAge = MAGIC_LINK_RETENTION_DAYS + 1;
		const link = (name: string, expiresAt: Date, usedAt: Date | null = null) => ({
			email: `${name}@example.fr`,
			tokenHash: `h-${name}`,
			expiresAt,
			usedAt
		});
		await testDb.insert(schema.magicLinks).values([
			link('used-old', new Date(Date.now() + DAY), daysAgo(cutoffAge)),
			link('expired-old', daysAgo(cutoffAge)),
			link('used-recent', new Date(Date.now() + DAY), new Date()),
			link('expired-recent', new Date(Date.now() - 60_000)),
			link('valid', new Date(Date.now() + 15 * 60_000))
		]);

		const count = await purgeMagicLinks();

		expect(count).toBe(2);
		const left = (await testDb.select().from(schema.magicLinks)).map((l) => l.email).sort();
		expect(left).toEqual(['expired-recent@example.fr', 'used-recent@example.fr', 'valid@example.fr']);
	});
});

describe('purgeExpiredAuthSessions', () => {
	it('supprime uniquement les sessions expirées', async () => {
		const [user] = await testDb
			.insert(schema.users)
			.values({ email: 'u@example.fr', name: 'U' })
			.returning();
		await testDb.insert(schema.authSessions).values([
			{ id: 'expired', userId: user.id, expiresAt: new Date(Date.now() - 1000) },
			{ id: 'active', userId: user.id, expiresAt: new Date(Date.now() + DAY) }
		]);

		expect(await purgeExpiredAuthSessions()).toBe(1);

		const left = await testDb.select().from(schema.authSessions);
		expect(left.map((s) => s.id)).toEqual(['active']);
	});
});

describe('anonymizeArchivedMembers', () => {
	it('anonymise les fiches archivées depuis plus de 3 ans, une seule fois', async () => {
		const values = (email: string, deletedAt: Date | null) => ({
			firstname: 'Jean',
			lastname: 'DUPONT',
			email,
			phoneMobile: '0612345678',
			town: 'Lyon',
			notes: 'Bricoleur',
			deletedAt
		});
		const [old] = await testDb
			.insert(schema.members)
			.values(values('old@example.fr', daysAgo(ARCHIVED_MEMBER_RETENTION_DAYS + 1)))
			.returning();
		const [recent] = await testDb
			.insert(schema.members)
			.values(values('recent@example.fr', daysAgo(ARCHIVED_MEMBER_RETENTION_DAYS - 1)))
			.returning();
		const [active] = await testDb
			.insert(schema.members)
			.values(values('active@example.fr', null))
			.returning();

		expect(await anonymizeArchivedMembers(testDb)).toBe(1);
		expect(await anonymizeArchivedMembers(testDb)).toBe(0);

		const rows = new Map(
			(await testDb.select().from(schema.members)).map((m) => [m.id, m])
		);
		expect(rows.get(old.id)).toMatchObject({
			lastname: ANONYMIZED_LASTNAME,
			email: null,
			phoneMobile: null,
			town: null,
			notes: null,
			emailOptOut: true
		});
		expect(rows.get(recent.id)?.email).toBe('recent@example.fr');
		expect(rows.get(active.id)?.email).toBe('active@example.fr');
	});
});

describe('runScheduledJobs', () => {
	it('expire les demandes échues et purge, en rapportant des compteurs', async () => {
		const stale = await insertArrival('pending', new Date());
		await testDb
			.update(schema.arrivalRequests)
			.set({ expiresAt: new Date(Date.now() - 60_000) })
			.where(eq(schema.arrivalRequests.id, stale));
		await insertArrival('rejected', daysAgo(ARRIVAL_RETENTION_DAYS + 1));

		const report = await runScheduledJobs();

		expect(report).toEqual({
			expiredArrivals: 1,
			purgedArrivals: 1,
			purgedMagicLinks: 0,
			purgedSessions: 0,
			anonymizedMembers: 0
		});
		const [row] = await testDb.select().from(schema.arrivalRequests);
		expect(row.status).toBe('expired');
	});

	it("ne s'exécute pas si une autre instance détient le verrou", async () => {
		let report: Awaited<ReturnType<typeof runScheduledJobs>> | undefined;
		await testDb.transaction(async (tx) => {
			await tx.execute(sql`select pg_advisory_xact_lock(${JOBS_ADVISORY_LOCK_KEY})`);
			// Autre connexion du pool : le verrou est refusé.
			report = await runScheduledJobs();
		});
		expect(report).toBeNull();
	});
});

describe('scheduledJobsEnabled', () => {
	it('est actif par défaut et désactivable par JOBS_ENABLED=false', () => {
		expect(scheduledJobsEnabled({})).toBe(true);
		expect(scheduledJobsEnabled({ JOBS_ENABLED: 'true' })).toBe(true);
		expect(scheduledJobsEnabled({ JOBS_ENABLED: 'false' })).toBe(false);
		expect(scheduledJobsEnabled({ JOBS_ENABLED: ' FALSE ' })).toBe(false);
	});

	it('est inactif sous vitest', () => {
		expect(scheduledJobsEnabled({ VITEST: 'true' })).toBe(false);
	});
});
