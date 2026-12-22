import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';

// Mock le module db pour que auth.ts utilise la base de test
vi.mock('$lib/server/db', async () => {
	const { testDb } = await import('$lib/server/db/test-db');
	return {
		db: testDb,
		withTransaction: async (database: any, fn: any) => {
			// Reproduit la logique de withTransaction : si c'est le db global,
			// on wrappe dans une transaction
			if (database === testDb) {
				return testDb.transaction((tx: any) => fn(tx));
			}
			return fn(database);
		}
	};
});

import {
	generateSessionToken,
	createSession,
	validateSessionToken,
	invalidateSession,
	setSessionTokenCookie,
	deleteSessionTokenCookie,
	createMagicLink,
	peekMagicLink,
	validateMagicLink
} from './auth';

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function createUser(overrides: Partial<typeof schema.users.$inferInsert> = {}) {
	const [user] = await testDb
		.insert(schema.users)
		.values({
			email: 'admin@example.fr',
			name: 'Admin',
			active: true,
			...overrides
		})
		.returning();
	return user;
}

// ---------------------------------------------------------------------------
// generateSessionToken
// ---------------------------------------------------------------------------

describe('generateSessionToken', () => {
	it('génère un token non vide', () => {
		const token = generateSessionToken();
		expect(token).toBeDefined();
		expect(token.length).toBeGreaterThan(0);
	});

	it('génère des tokens uniques à chaque appel', () => {
		const tokens = new Set(Array.from({ length: 100 }, () => generateSessionToken()));
		expect(tokens.size).toBe(100);
	});

	it('utilise l\'alphabet base32 minuscules sans padding', () => {
		const token = generateSessionToken();
		// base32 lower case no padding : a-z, 2-7
		expect(token).toMatch(/^[a-z2-7]+$/);
	});

	it('a une longueur cohérente (20 bytes → 32 caractères base32)', () => {
		const token = generateSessionToken();
		// 20 bytes = 160 bits, base32 = 160/5 = 32 caractères
		expect(token.length).toBe(32);
	});
});

// ---------------------------------------------------------------------------
// Session management (avec DB de test)
// ---------------------------------------------------------------------------

describe('createSession + validateSessionToken', () => {
	it('crée une session et la valide avec le bon token', async () => {
		const user = await createUser();
		const token = generateSessionToken();

		await createSession(token, user.id);

		const result = await validateSessionToken(token);
		expect(result.session).not.toBeNull();
		expect(result.user).not.toBeNull();
		expect(result.user?.id).toBe(user.id);
	});

	it('rejette un token inconnu', async () => {
		const result = await validateSessionToken('token-inconnu-xyz');
		expect(result.session).toBeNull();
		expect(result.user).toBeNull();
	});

	it('rejette une session expirée', async () => {
		const user = await createUser();
		const token = generateSessionToken();

		await createSession(token, user.id);

		// Forcer l'expiration en passant dans le passé
		const sessionId = Array.from(token).reduce((acc, c) => acc + c.charCodeAt(0), 0).toString(16);
		// On ne peut pas facilement calculer le hash sans importer sha256,
		// donc on update toutes les sessions pour les expirer
		await testDb
			.update(schema.authSessions)
			.set({ expiresAt: new Date(Date.now() - 1000) });

		const result = await validateSessionToken(token);
		expect(result.session).toBeNull();
		expect(result.user).toBeNull();
	});

	it('rejette un utilisateur inactif', async () => {
		const user = await createUser({ active: false });
		const token = generateSessionToken();

		await createSession(token, user.id);

		const result = await validateSessionToken(token);
		expect(result.session).toBeNull();
		expect(result.user).toBeNull();
	});

	it('étend la session quand elle est à mi-parcours', async () => {
		const user = await createUser();
		const token = generateSessionToken();

		await createSession(token, user.id);

		// Récupérer la session pour connaître son expiresAt
		const sessionsBefore = await testDb.select().from(schema.authSessions);
		const originalExpiry = sessionsBefore[0].expiresAt.getTime();

		// Simuler une session à mi-parcours en réduisant expiresAt
		await testDb
			.update(schema.authSessions)
			.set({ expiresAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000) }); // 10 jours (moins que 15 = moitié de 30)

		const result = await validateSessionToken(token);
		expect(result.session).not.toBeNull();

		// La session a été étendue
		const sessionsAfter = await testDb.select().from(schema.authSessions);
		expect(sessionsAfter[0].expiresAt.getTime()).toBeGreaterThan(
			Date.now() + 10 * 24 * 60 * 60 * 1000
		);
	});
});

describe('invalidateSession', () => {
	it('supprime la session de la base', async () => {
		const user = await createUser();
		const token = generateSessionToken();

		await createSession(token, user.id);

		// Récupérer le sessionId (hash du token)
		const sessions = await testDb.select().from(schema.authSessions);
		expect(sessions.length).toBe(1);

		await invalidateSession(sessions[0].id);

		const remaining = await testDb.select().from(schema.authSessions);
		expect(remaining.length).toBe(0);
	});

	it('après invalidation, le token n\'est plus valide', async () => {
		const user = await createUser();
		const token = generateSessionToken();

		await createSession(token, user.id);

		const sessions = await testDb.select().from(schema.authSessions);
		await invalidateSession(sessions[0].id);

		const result = await validateSessionToken(token);
		expect(result.session).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// Cookies de session
// ---------------------------------------------------------------------------

describe('setSessionTokenCookie / deleteSessionTokenCookie', () => {
	function makeMockCookies() {
		const store: Record<string, { value: string; options: any }> = {};
		return {
			set: vi.fn((name: string, value: string, options: any) => {
				store[name] = { value, options };
			}),
			get: vi.fn((name: string) => store[name]?.value),
			delete: vi.fn((name: string) => {
				delete store[name];
			}),
			_store: store
		};
	}

	it('setSessionTokenCookie définit un cookie httpOnly, sameSite=lax', () => {
		const cookies = makeMockCookies();
		const expiresAt = new Date('2026-12-31');

		setSessionTokenCookie(cookies as any, 'mon-token', expiresAt);

		expect(cookies.set).toHaveBeenCalledWith(
			'session',
			'mon-token',
			expect.objectContaining({
				expires: expiresAt,
				path: '/',
				httpOnly: true,
				sameSite: 'lax'
			})
		);
	});

	it('deleteSessionTokenCookie expire le cookie (maxAge=0)', () => {
		const cookies = makeMockCookies();

		deleteSessionTokenCookie(cookies as any);

		expect(cookies.set).toHaveBeenCalledWith(
			'session',
			'',
			expect.objectContaining({
				maxAge: 0,
				path: '/',
				httpOnly: true,
				sameSite: 'lax'
			})
		);
	});
});

// ---------------------------------------------------------------------------
// Magic links
// ---------------------------------------------------------------------------

describe('createMagicLink + validateMagicLink', () => {
	it('crée un magic link et le valide', async () => {
		const user = await createUser();
		const token = await createMagicLink('jean@example.fr', user.id);

		expect(token).toBeDefined();
		expect(token.length).toBeGreaterThan(0);

		const magicLink = await validateMagicLink(token);
		expect(magicLink).not.toBeNull();
		expect(magicLink?.email).toBe('jean@example.fr');
		expect(magicLink?.userId).toBe(user.id);
	});

	it('peekMagicLink vérifie sans consommer le lien', async () => {
		const user = await createUser();
		const token = await createMagicLink('jean@example.fr', user.id);

		expect(await peekMagicLink(token)).not.toBeNull();
		expect(await peekMagicLink(token)).not.toBeNull();
		// Le lien reste utilisable après les vérifications
		expect(await validateMagicLink(token)).not.toBeNull();
		// Une fois consommé, il n'est plus valide
		expect(await peekMagicLink(token)).toBeNull();
		expect(await peekMagicLink('token-inexistant')).toBeNull();
	});

	it('rejette un token inconnu', async () => {
		const result = await validateMagicLink('token-inexistant');
		expect(result).toBeNull();
	});

	it('marque le token comme utilisé après validation (usage unique)', async () => {
		const user = await createUser();
		const token = await createMagicLink('jean@example.fr', user.id);

		// Première validation : OK
		const first = await validateMagicLink(token);
		expect(first).not.toBeNull();

		// Deuxième validation : refusé (déjà utilisé)
		const second = await validateMagicLink(token);
		expect(second).toBeNull();
	});

	it('invalide les anciens tokens non utilisés du même email', async () => {
		const user = await createUser();

		const token1 = await createMagicLink('jean@example.fr', user.id);
		const token2 = await createMagicLink('jean@example.fr', user.id);

		// token1 a été invalidé par la création de token2
		const result1 = await validateMagicLink(token1);
		expect(result1).toBeNull();

		// token2 est valide
		const result2 = await validateMagicLink(token2);
		expect(result2).not.toBeNull();
	});

	it('invalide les anciens tokens quelle que soit la casse de l\'email', async () => {
		const user = await createUser();

		const token1 = await createMagicLink('Jean@Example.fr', user.id);
		const token2 = await createMagicLink(' jean@example.FR ', user.id);

		expect(await validateMagicLink(token1)).toBeNull();
		const result2 = await validateMagicLink(token2);
		expect(result2?.email).toBe('jean@example.fr');
	});

	it('rejette un token expiré', async () => {
		const user = await createUser();
		const token = await createMagicLink('jean@example.fr', user.id);

		// Forcer l'expiration
		await testDb
			.update(schema.magicLinks)
			.set({ expiresAt: new Date(Date.now() - 1000) });

		const result = await validateMagicLink(token);
		expect(result).toBeNull();
	});

	it('stocke l\'email en minuscules', async () => {
		const user = await createUser();
		const token = await createMagicLink('Jean@Example.FR', user.id);

		const links = await testDb.select().from(schema.magicLinks);
		expect(links[0].email).toBe('jean@example.fr');
	});

	it('accepte userId null (magic link sans compte utilisateur)', async () => {
		const token = await createMagicLink('visiteur@example.fr', null);

		const magicLink = await validateMagicLink(token);
		expect(magicLink).not.toBeNull();
		expect(magicLink?.userId).toBeNull();
	});

	it('le hash du token est stocké, pas le token en clair', async () => {
		const user = await createUser();
		const token = await createMagicLink('jean@example.fr', user.id);

		const links = await testDb.select().from(schema.magicLinks);
		expect(links[0].tokenHash).not.toBe(token);
		expect(links[0].tokenHash.length).toBe(64); // sha256 hex = 64 caractères
	});
});
