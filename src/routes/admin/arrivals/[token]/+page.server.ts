import { createArrivalActions, loadArrivalPage } from '$lib/server/arrival-page';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) =>
	loadArrivalPage({ token: params.token }, locals.user);

export const actions: Actions = createArrivalActions((params) => ({ token: params.token }));
