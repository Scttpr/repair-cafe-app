import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { memberSchema, memberFormInput } from '$lib/validation';
import { archiveMember, reactivateMember, updateMember } from '$lib/server/services/members';
import { BusinessRuleError } from '$lib/server/services/errors';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	assertAuthorized(locals.user);
	const memberId = parseInt(params.id, 10);
	if (isNaN(memberId)) error(404, 'Membre introuvable');

	const [member] = await db
		.select()
		.from(schema.members)
		.where(eq(schema.members.id, memberId))
		.limit(1);

	if (!member) error(404, 'Membre introuvable');
	return { member };
};

export const actions: Actions = {
	update: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const memberId = parseInt(params.id, 10);
		if (isNaN(memberId)) error(404, 'Membre introuvable');

		const formData = await request.formData();
		const raw = memberFormInput(formData);

		const parsed = memberSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message, values: raw });
		}

		try {
			await updateMember(memberId, parsed.data, locals.user!.id);
		} catch (err) {
			if (err instanceof BusinessRuleError) {
				if (err.status === 404) error(404, err.message);
				return fail(err.status, { error: err.message, values: raw });
			}
			throw err;
		}

		redirect(303, `/admin/members/${memberId}`);
	},

	delete: async ({ params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const memberId = parseInt(params.id, 10);
		if (isNaN(memberId)) error(404, 'Membre introuvable');

		try {
			await archiveMember(memberId, locals.user!.id);
		} catch (err) {
			if (err instanceof BusinessRuleError) {
				if (err.status === 404) error(404, err.message);
				return fail(err.status, { error: err.message });
			}
			throw err;
		}
		redirect(303, '/admin/members');
	},

	reactivate: async ({ params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const memberId = parseInt(params.id, 10);
		if (isNaN(memberId)) error(404, 'Membre introuvable');

		try {
			await reactivateMember(memberId, locals.user!.id);
		} catch (err) {
			if (err instanceof BusinessRuleError) {
				if (err.status === 404) error(404, err.message);
				return fail(err.status, { error: err.message });
			}
			throw err;
		}
		redirect(303, `/admin/members/${memberId}`);
	}
};
