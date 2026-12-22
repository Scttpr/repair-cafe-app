import { describe, it, expect } from 'vitest';
import { authorize, assertAuthorized, isAuthorized } from './guards';
import type { User } from '$lib/server/db/schema';

// Fabrique un utilisateur factice
function makeUser(active = true): User {
	return {
		id: 1,
		email: 'test@example.fr',
		name: 'Test',
		memberId: null,
		active,
		createdAt: new Date(),
		updatedAt: new Date()
	};
}

describe('isAuthorized', () => {
	it('accepte un utilisateur actif', () => {
		expect(isAuthorized(makeUser())).toBe(true);
	});

	it('refuse un utilisateur absent ou désactivé', () => {
		expect(isAuthorized(null)).toBe(false);
		expect(isAuthorized(undefined)).toBe(false);
		expect(isAuthorized(makeUser(false))).toBe(false);
	});
});

describe('authorize', () => {
	it('retourne une 403 quand user est null', () => {
		const result = authorize(null);
		expect(result?.status).toBe(403);
		expect(result?.data).toEqual({ error: 'Accès réservé au bureau' });
	});

	it('retourne une 403 pour un compte désactivé', () => {
		expect(authorize(makeUser(false))?.status).toBe(403);
	});

	it('retourne null pour un utilisateur actif', () => {
		expect(authorize(makeUser())).toBeNull();
	});

	it('utilise le message personnalisé si fourni', () => {
		const result = authorize(null, 'Connexion requise');
		expect(result?.data).toEqual({ error: 'Connexion requise' });
	});
});

describe('assertAuthorized', () => {
	it("ne lève pas d'erreur pour un utilisateur actif", () => {
		expect(() => assertAuthorized(makeUser())).not.toThrow();
	});

	it('lève une erreur 403 quand user est null ou désactivé', () => {
		for (const user of [null, makeUser(false)]) {
			try {
				assertAuthorized(user);
				expect.fail('devrait avoir levé une erreur');
			} catch (e: any) {
				expect(e.status).toBe(403);
				expect(e.body?.message).toBe('Accès réservé au bureau');
			}
		}
	});
});
