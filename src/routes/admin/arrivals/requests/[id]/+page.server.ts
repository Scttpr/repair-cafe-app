import { error } from '@sveltejs/kit';
import { createArrivalActions, loadArrivalPage } from '$lib/server/arrival-page';
import type { ArrivalRef } from '$lib/server/services/accueil';
import type { Actions, PageServerLoad } from './$types';

/** Accès par identifiant (liste des demandes) : le token brut n'est pas stocké. */
function requestRef(params: Record<string, string>): ArrivalRef {
	const id = Number(params.id);
	if (!Number.isInteger(id) || id <= 0) error(404, 'Demande introuvable');
	return { id };
}

export const load: PageServerLoad = ({ params, locals }) =>
	loadArrivalPage(requestRef(params), locals.user);

export const actions: Actions = createArrivalActions(requestRef);
