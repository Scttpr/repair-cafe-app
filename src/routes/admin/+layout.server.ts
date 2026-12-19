import { redirect } from '@sveltejs/kit';
import {
	canManageFinances,
	canManageMembers,
	canReadFinances,
	canRecordRepairs,
	canModerateSessions,
	canDelete
} from '$lib/server/roles';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.user) {
		redirect(303, '/login');
	}
	return {
		user: locals.user,
		permissions: {
			readFinances: canReadFinances(locals.user.role),
			manageFinances: canManageFinances(locals.user.role),
			manageMembers: canManageMembers(locals.user.role),
			recordRepairs: canRecordRepairs(locals.user.role),
			moderateSessions: canModerateSessions(locals.user.role),
			delete: canDelete(locals.user.role)
		}
	};
};
