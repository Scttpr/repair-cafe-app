import { describe, it, expect } from 'vitest';
import {
	hasRole,
	canManageMembers,
	canManageFinances,
	canReadFinances,
	canManageSettings,
	canRecordRepairs,
	canModerateSessions,
	canDelete,
	isRole,
	ROLES,
	appRoleForMember
} from './roles';

describe('roles', () => {
	describe('hasRole — hiérarchie', () => {
		it('admin satisfait tous les rôles requis', () => {
			expect(hasRole('admin', 'admin')).toBe(true);
			expect(hasRole('admin', 'treasurer')).toBe(true);
			expect(hasRole('admin', 'volunteer')).toBe(true);
			expect(hasRole('admin', 'viewer')).toBe(true);
		});

		it('treasurer ne satisfait pas admin', () => {
			expect(hasRole('treasurer', 'admin')).toBe(false);
			expect(hasRole('treasurer', 'treasurer')).toBe(true);
		});

		it('volunteer ne satisfait ni treasurer ni admin', () => {
			expect(hasRole('volunteer', 'treasurer')).toBe(false);
			expect(hasRole('volunteer', 'volunteer')).toBe(true);
			expect(hasRole('volunteer', 'viewer')).toBe(true);
		});

		it('viewer ne satisfait que viewer', () => {
			expect(hasRole('viewer', 'viewer')).toBe(true);
			expect(hasRole('viewer', 'volunteer')).toBe(false);
			expect(hasRole('viewer', 'treasurer')).toBe(false);
			expect(hasRole('viewer', 'admin')).toBe(false);
		});
	});

	describe('permissions métier', () => {
		it('canManageMembers : treasurer et admin uniquement', () => {
			expect(canManageMembers('admin')).toBe(true);
			expect(canManageMembers('treasurer')).toBe(true);
			expect(canManageMembers('volunteer')).toBe(false);
			expect(canManageMembers('viewer')).toBe(false);
		});

		it('canManageFinances : treasurer et admin uniquement', () => {
			expect(canManageFinances('admin')).toBe(true);
			expect(canManageFinances('treasurer')).toBe(true);
			expect(canManageFinances('volunteer')).toBe(false);
			expect(canManageFinances('viewer')).toBe(false);
		});

		it('canReadFinances : lecteur, treasurer et admin, jamais volunteer', () => {
			expect(canReadFinances('admin')).toBe(true);
			expect(canReadFinances('treasurer')).toBe(true);
			expect(canReadFinances('viewer')).toBe(true);
			expect(canReadFinances('volunteer')).toBe(false);
		});

		it('canManageSettings : admin uniquement', () => {
			expect(canManageSettings('admin')).toBe(true);
			expect(canManageSettings('treasurer')).toBe(false);
			expect(canManageSettings('volunteer')).toBe(false);
		});

		it('canRecordRepairs : bénévole et au-dessus', () => {
			expect(canRecordRepairs('admin')).toBe(true);
			expect(canRecordRepairs('treasurer')).toBe(true);
			expect(canRecordRepairs('volunteer')).toBe(true);
			expect(canRecordRepairs('viewer')).toBe(false);
		});

		it('canModerateSessions : trésorier et admin', () => {
			expect(canModerateSessions('admin')).toBe(true);
			expect(canModerateSessions('treasurer')).toBe(true);
			expect(canModerateSessions('volunteer')).toBe(false);
			expect(canModerateSessions('viewer')).toBe(false);
		});

		it('canDelete : admin uniquement', () => {
			expect(canDelete('admin')).toBe(true);
			expect(canDelete('treasurer')).toBe(false);
		});
	});

	describe('isRole', () => {
		it('reconnaît les rôles valides', () => {
			for (const role of ROLES) {
				expect(isRole(role)).toBe(true);
			}
		});

		it('rejette les valeurs invalides', () => {
			expect(isRole('superadmin')).toBe(false);
			expect(isRole('')).toBe(false);
			expect(isRole('ADMIN')).toBe(false);
		});
	});

	describe('appRoleForMember — accès application dérivé du rôle associatif', () => {
		it('bureau donne un compte administrateur', () => {
			expect(appRoleForMember('board')).toBe('admin');
		});

		it('les autres rôles associatifs n’ont pas d’accès', () => {
			expect(appRoleForMember('member')).toBeNull();
			expect(appRoleForMember('volunteer')).toBeNull();
		});

		it('rejette les valeurs inconnues', () => {
			expect(appRoleForMember('admin')).toBeNull();
			expect(appRoleForMember('')).toBeNull();
		});
	});
});
