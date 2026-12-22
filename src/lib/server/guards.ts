import { error, fail } from '@sveltejs/kit';
import type { User } from '$lib/server/db/schema';

/**
 * Modèle d'accès « admin unique » : seuls les membres actifs du bureau ont
 * un compte, et tout compte actif dispose de tous les droits. Les gardes
 * vérifient donc uniquement qu'un utilisateur actif est authentifié.
 *
 * Elles restent appelées dans chaque load et action admin (défense en
 * profondeur, en plus de la protection des routes dans hooks.server.ts).
 */
export function isAuthorized(user: User | null | undefined): user is User {
	return Boolean(user && user.active);
}

/**
 * Garde pour les actions serveur : retourne une réponse 403 si aucun
 * utilisateur actif n'est authentifié, null sinon.
 *
 * Usage :
 *   const denied = authorize(locals.user);
 *   if (denied) return denied;
 */
export function authorize(user: User | null | undefined, message = 'Accès réservé au bureau') {
	if (!isAuthorized(user)) {
		return fail(403, { error: message });
	}
	return null;
}

/** Variante pour les load et endpoints : lève une erreur 403. */
export function assertAuthorized(
	user: User | null | undefined,
	message = 'Accès réservé au bureau'
): asserts user is User {
	if (!isAuthorized(user)) {
		error(403, message);
	}
}
