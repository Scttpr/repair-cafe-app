/**
 * Helpers de rôles et permissions — module pur (aucun import db),
 * testable unitairement et réutilisable côté client si besoin.
 */

export type Role = 'admin' | 'treasurer' | 'volunteer' | 'viewer';

const ROLE_HIERARCHY: Record<Role, number> = {
	viewer: 0,
	volunteer: 1,
	treasurer: 2,
	admin: 3
};

export const ROLES: Role[] = ['admin', 'treasurer', 'volunteer', 'viewer'];

export function isRole(value: string): value is Role {
	return ROLES.includes(value as Role);
}

export function hasRole(userRole: Role, requiredRole: Role): boolean {
	return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[requiredRole];
}

/** Gestion des membres (création, modification) : trésorier et admin. */
export function canManageMembers(userRole: Role): boolean {
	return hasRole(userRole, 'treasurer');
}

/** Gestion financière (cotisations, dons, CERFA) : trésorier et admin. */
export function canManageFinances(userRole: Role): boolean {
	return hasRole(userRole, 'treasurer');
}

/** Lecture financière : trésorier, admin et lecteur ; jamais le bénévole. */
export function canReadFinances(userRole: Role): boolean {
	return userRole === 'admin' || userRole === 'treasurer' || userRole === 'viewer';
}

/** Paramètres de l'application : admin uniquement. */
export function canManageSettings(userRole: Role): boolean {
	return hasRole(userRole, 'admin');
}

/** Saisie des réparations et participations en séance : bénévole et au-dessus. */
export function canRecordRepairs(userRole: Role): boolean {
	return hasRole(userRole, 'volunteer');
}

/** Suppression de données de séance (réparations, tables) : trésorier et admin. */
export function canModerateSessions(userRole: Role): boolean {
	return hasRole(userRole, 'treasurer');
}

/** Suppression de données : admin uniquement. */
export function canDelete(userRole: Role): boolean {
	return hasRole(userRole, 'admin');
}

/**
 * Règle d'accès à l'application, dérivé du rôle associatif de la fiche membre :
 * seul un membre du bureau (board) obtient un compte, avec le rôle admin.
 * Tout autre rôle associatif n'a pas d'accès à l'application.
 */
export function appRoleForMember(memberRole: string): 'admin' | null {
	return memberRole === 'board' ? 'admin' : null;
}
