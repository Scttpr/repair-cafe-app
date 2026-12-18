import { error, fail } from '@sveltejs/kit';
import type { User } from '$lib/server/db/schema';
import type { Role } from './roles';

/**
 * Garde d'autorisation unique pour les actions serveur.
 * Retourne une réponse 403 si l'utilisateur est absent ou si son rôle ne
 * satisfait pas le prédicat, null sinon.
 *
 * Usage :
 *   const denied = authorize(locals.user, canRecordRepairs);
 *   if (denied) return denied;
 */
export function authorize(
	user: User | null,
	can: (role: Role) => boolean,
	message = 'Droits insuffisants'
) {
	if (!user || !can(user.role)) {
		return fail(403, { error: message });
	}
	return null;
}

/** Variante pour les load et endpoints : lève une erreur 403. */
export function assertAuthorized(
	user: User | null,
	can: (role: Role) => boolean,
	message = 'Droits insuffisants'
): void {
	if (!user || !can(user.role)) {
		error(403, message);
	}
}
