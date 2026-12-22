import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';

// Mock le module db pour que les services utilisent la base de test avec
// leurs paramètres par défaut (transaction créée par withTransaction).
vi.mock('$lib/server/db', async () => {
	const { testDb } = await import('$lib/server/db/test-db');
	return {
		db: testDb,
		withTransaction: async (database: any, fn: any) => {
			if (database === testDb) {
				return testDb.transaction((tx: any) => fn(tx));
			}
			return fn(database);
		}
	};
});

import { isAccountEligible, LAST_ACCOUNT_ERROR } from './accounts';
import {
	archiveMember,
	createMember,
	reactivateMember,
	updateMember,
	type MemberInput
} from './members';
import { BusinessRuleError } from './errors';

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function memberInput(overrides: Partial<MemberInput> = {}): MemberInput {
	return {
		firstname: 'Alice',
		lastname: 'Martin',
		email: 'alice@example.fr',
		status: 'active',
		role: 'board',
		consentEmail: false,
		consentSms: false,
		...overrides
	};
}

/** Crée une fiche du bureau active et son compte actif. */
async function createBoardAccount(email: string) {
	const [member] = await testDb
		.insert(schema.members)
		.values({ firstname: 'Membre', lastname: 'BUREAU', email, role: 'board', status: 'active' })
		.returning();
	const [user] = await testDb
		.insert(schema.users)
		.values({ email, name: 'Membre Bureau', memberId: member.id, active: true })
		.returning();
	return { member, user };
}

async function getUser(id: number) {
	const [user] = await testDb.select().from(schema.users).where(eq(schema.users.id, id));
	return user;
}

async function auditActions() {
	const rows = await testDb.select().from(schema.auditLogs);
	return rows.map((row) => row.action).sort();
}

// ---------------------------------------------------------------------------
// isAccountEligible
// ---------------------------------------------------------------------------

describe('isAccountEligible', () => {
	it('accepte uniquement une fiche du bureau active et non archivée', () => {
		expect(isAccountEligible({ role: 'board', status: 'active', deletedAt: null })).toBe(true);
		expect(isAccountEligible({ role: 'volunteer', status: 'active', deletedAt: null })).toBe(false);
		expect(isAccountEligible({ role: 'member', status: 'active', deletedAt: null })).toBe(false);
		expect(isAccountEligible({ role: 'board', status: 'draft', deletedAt: null })).toBe(false);
		expect(isAccountEligible({ role: 'board', status: 'resigned', deletedAt: null })).toBe(false);
		expect(isAccountEligible({ role: 'board', status: 'active', deletedAt: new Date() })).toBe(
			false
		);
	});
});

// ---------------------------------------------------------------------------
// Le compte suit la fiche membre
// ---------------------------------------------------------------------------

describe('updateMember — synchronisation du compte', () => {
	it('désactive le compte lié quand la fiche quitte le bureau, avec audit', async () => {
		const { user: actor } = await createBoardAccount('actrice@example.fr');
		const { member, user } = await createBoardAccount('bob@example.fr');

		await updateMember(
			member.id,
			memberInput({ email: 'bob@example.fr', role: 'volunteer' }),
			actor.id
		);

		expect((await getUser(user.id)).active).toBe(false);
		expect((await getUser(actor.id)).active).toBe(true);
		const audits = await testDb
			.select()
			.from(schema.auditLogs)
			.where(eq(schema.auditLogs.action, 'user.deactivated'));
		expect(audits).toHaveLength(1);
		expect(audits[0].entityId).toBe(String(user.id));
		expect(audits[0].actorUserId).toBe(actor.id);
		expect(audits[0].metadata).toMatchObject({ memberId: member.id, reason: 'member_not_board' });
	});

	it('désactive le compte lié quand la fiche n’est plus active', async () => {
		await createBoardAccount('actrice@example.fr');
		const { member, user } = await createBoardAccount('bob@example.fr');

		await updateMember(member.id, memberInput({ email: 'bob@example.fr', status: 'resigned' }), null);

		expect((await getUser(user.id)).active).toBe(false);
	});

	it('ne touche pas au compte si la fiche reste éligible', async () => {
		await createBoardAccount('actrice@example.fr');
		const { member, user } = await createBoardAccount('bob@example.fr');

		await updateMember(member.id, memberInput({ email: 'bob@example.fr', town: 'Lyon' }), null);

		expect((await getUser(user.id)).active).toBe(true);
		expect(await auditActions()).toEqual(['member.updated']);
	});

	it('ne réactive jamais automatiquement un compte désactivé', async () => {
		await createBoardAccount('actrice@example.fr');
		const { member, user } = await createBoardAccount('bob@example.fr');
		await testDb.update(schema.users).set({ active: false }).where(eq(schema.users.id, user.id));

		await updateMember(member.id, memberInput({ email: 'bob@example.fr' }), null);

		expect((await getUser(user.id)).active).toBe(false);
	});

	it('refuse de désactiver le dernier compte actif, sans aucune écriture', async () => {
		const { member, user } = await createBoardAccount('seule@example.fr');

		await expect(
			updateMember(member.id, memberInput({ email: 'seule@example.fr', role: 'member' }), user.id)
		).rejects.toThrow(LAST_ACCOUNT_ERROR);

		expect((await getUser(user.id)).active).toBe(true);
		const [unchanged] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, member.id));
		expect(unchanged.role).toBe('board');
		expect(await auditActions()).toEqual([]);
	});

	it('normalise l’email et refuse un doublon insensible à la casse', async () => {
		await createMember(memberInput({ email: 'Alice@Example.fr' }), null);
		const [stored] = await testDb.select().from(schema.members);
		expect(stored.email).toBe('alice@example.fr');

		const other = await createMember(memberInput({ email: 'autre@example.fr' }), null);
		const error = await updateMember(
			other.id,
			memberInput({ email: 'ALICE@example.fr' }),
			null
		).catch((e) => e);
		expect(error).toBeInstanceOf(BusinessRuleError);
		expect(error.status).toBe(409);
	});

	it('refuse de modifier une fiche archivée', async () => {
		const created = await createMember(memberInput({ role: 'member' }), null);
		await archiveMember(created.id, null);

		const error = await updateMember(created.id, memberInput({ role: 'member' }), null).catch(
			(e) => e
		);
		expect(error).toBeInstanceOf(BusinessRuleError);
		expect(error.status).toBe(409);
	});
});

describe('archiveMember / reactivateMember', () => {
	it('archive la fiche et désactive le compte lié dans la même transaction', async () => {
		await createBoardAccount('actrice@example.fr');
		const { member, user } = await createBoardAccount('bob@example.fr');

		await archiveMember(member.id, null);

		const [archived] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, member.id));
		expect(archived.deletedAt).not.toBeNull();
		expect((await getUser(user.id)).active).toBe(false);
		expect(await auditActions()).toEqual(['member.archived', 'user.deactivated']);
	});

	it('refuse d’archiver la fiche du dernier compte actif', async () => {
		const { member, user } = await createBoardAccount('seule@example.fr');

		await expect(archiveMember(member.id, user.id)).rejects.toThrow(LAST_ACCOUNT_ERROR);

		const [kept] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, member.id));
		expect(kept.deletedAt).toBeNull();
		expect((await getUser(user.id)).active).toBe(true);
	});

	it('réactive la fiche sans réactiver le compte lié', async () => {
		await createBoardAccount('actrice@example.fr');
		const { member, user } = await createBoardAccount('bob@example.fr');
		await archiveMember(member.id, null);

		await reactivateMember(member.id, null);

		const [reactivated] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, member.id));
		expect(reactivated.deletedAt).toBeNull();
		expect((await getUser(user.id)).active).toBe(false);
	});

	it('signale une fiche introuvable ou déjà archivée (404)', async () => {
		const error = await archiveMember(9999, null).catch((e) => e);
		expect(error).toBeInstanceOf(BusinessRuleError);
		expect(error.status).toBe(404);
	});
});
