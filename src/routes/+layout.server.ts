import { getSetting } from '$lib/server/services/settings';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	// Identité de l'association, configurable dans Admin > Paramètres.
	// Exposée à toutes les pages via les données de layout.
	const [assocName, assocTown, assocEmail] = await Promise.all([
		getSetting('assoc_name', 'Repair Café'),
		getSetting('assoc_town', ''),
		getSetting('assoc_email', '')
	]);

	return {
		user: locals.user,
		assocName,
		assocTown,
		assocEmail
	};
};
