import { fail, redirect } from '@sveltejs/kit';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { memberSchema, memberFormInput } from '$lib/validation';
import { createMember } from '$lib/server/services/members';
import { BusinessRuleError } from '$lib/server/services/errors';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user);
	return {};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const formData = await request.formData();
		const raw = memberFormInput(formData);

		const parsed = memberSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, {
				error: parsed.error.issues[0].message,
				values: raw
			});
		}

		let memberId: number;
		try {
			const member = await createMember(parsed.data, locals.user!.id);
			memberId = member.id;
		} catch (err) {
			if (err instanceof BusinessRuleError) {
				return fail(err.status, { error: err.message, values: raw });
			}
			throw err;
		}

		redirect(303, `/admin/members/${memberId}`);
	}
};
