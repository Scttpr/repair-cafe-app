import { assertAuthorized } from '$lib/server/guards';
import { listArrivalRequests } from '$lib/server/services/accueil';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user);
	return listArrivalRequests();
};
