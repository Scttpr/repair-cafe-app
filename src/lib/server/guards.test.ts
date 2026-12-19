import { describe, it, expect } from 'vitest';
import { authorize, assertAuthorized } from './guards';
import {
	canManageMembers,
	canManageFinances,
	canManageSettings,
	canRecordRepairs,
	canModerateSessions,
	canDelete
} from './roles';
import type { User } from '$lib/server/db/schema';

// Fabrique un utilisateur factice avec le rôle donné
function makeUser(role: 'admin' | 'treasurer' | 'volunteer' | 'viewer'): User {
	return {
		id: 1,
		email: 'test@example.fr',
		name: 'Test',
		role,
		memberId: null,
		active: true,
		createdAt: new Date(),
		updatedAt: new Date()
	};
}

describe('authorize', () => {
	it('retourne null quand utilisateur absent et prédicat non requis', () => {
		// Si user est null, authorize retourne toujours une 403 quel que soit le prédicat
		const result = authorize(null, () => true);
		expect(result).not.toBeNull();
		expect(result?.status).toBe(403);
	});

	it('retourne une 403 quand user est null', () => {
		const result = authorize(null, canManageMembers);
		expect(result).not.toBeNull();
		expect(result?.status).toBe(403);
		if (result) {
			expect(result.data).toEqual({ error: 'Droits insuffisants' });
		}
	});

	it('retourne null quand le rôle satisfait le prédicat', () => {
		expect(authorize(makeUser('admin'), canManageSettings)).toBeNull();
		expect(authorize(makeUser('treasurer'), canManageMembers)).toBeNull();
		expect(authorize(makeUser('volunteer'), canRecordRepairs)).toBeNull();
		expect(authorize(makeUser('viewer'), (r) => r === 'viewer')).toBeNull();
	});

	it('retourne une 403 quand le rôle ne satisfait pas le prédicat', () => {
		const result = authorize(makeUser('viewer'), canManageMembers);
		expect(result).not.toBeNull();
		expect(result?.status).toBe(403);
	});

	it('utilise le message personnalisé si fourni', () => {
		const result = authorize(makeUser('viewer'), canDelete, 'Suppression réservée admin');
		expect(result?.status).toBe(403);
		if (result) {
			expect(result.data).toEqual({ error: 'Suppression réservée admin' });
		}
	});

	it('matrice complète : chaque rôle × chaque permission métier', () => {
		const roles = ['admin', 'treasurer', 'volunteer', 'viewer'] as const;
		const permissions = [
			{ name: 'canManageMembers', fn: canManageMembers, allowed: ['admin', 'treasurer'] },
			{ name: 'canManageFinances', fn: canManageFinances, allowed: ['admin', 'treasurer'] },
			{ name: 'canManageSettings', fn: canManageSettings, allowed: ['admin'] },
			{ name: 'canRecordRepairs', fn: canRecordRepairs, allowed: ['admin', 'treasurer', 'volunteer'] },
			{ name: 'canModerateSessions', fn: canModerateSessions, allowed: ['admin', 'treasurer'] },
			{ name: 'canDelete', fn: canDelete, allowed: ['admin'] }
		];

		for (const perm of permissions) {
			for (const role of roles) {
				const result = authorize(makeUser(role), perm.fn);
				const shouldAllow = perm.allowed.includes(role);
				if (shouldAllow) {
					expect(result, `${perm.name} devrait autoriser ${role}`).toBeNull();
				} else {
					expect(result, `${perm.name} devrait refuser ${role}`).not.toBeNull();
					expect(result?.status).toBe(403);
				}
			}
		}
	});
});

describe('assertAuthorized', () => {
	it('ne lève pas d\'erreur quand autorisé', () => {
		expect(() => assertAuthorized(makeUser('admin'), canManageSettings)).not.toThrow();
		expect(() => assertAuthorized(makeUser('treasurer'), canManageFinances)).not.toThrow();
	});

	it('lève une erreur 403 quand user est null', () => {
		expect(() => assertAuthorized(null, canManageMembers)).toThrow();
	});

	it('lève une erreur 403 quand le rôle est insuffisant', () => {
		expect(() => assertAuthorized(makeUser('viewer'), canDelete)).toThrow();
		expect(() => assertAuthorized(makeUser('volunteer'), canManageSettings)).toThrow();
	});

	it('utilise le message personnalisé', () => {
		try {
			assertAuthorized(makeUser('viewer'), canDelete, 'Action interdite');
			expect.fail('devrait avoir levé une erreur');
		} catch (e: any) {
			expect(e.status).toBe(403);
			expect(e.body?.message).toBe('Action interdite');
		}
	});
});
