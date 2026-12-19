import { fail, redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canManageMembers } from '$lib/server/roles';
import { memberSchema, memberFormInput } from '$lib/validation';
import { recordAuditLog } from '$lib/server/audit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user, canManageMembers);
	return {};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		// Vérifier les droits
		const denied = authorize(locals.user, canManageMembers);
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

		const data = parsed.data;

		try {
			const [member] = await db
				.insert(schema.members)
				.values({
					civility: data.civility || null,
					firstname: data.firstname,
					lastname: data.lastname.toUpperCase(),
					email: data.email || null,
					phoneMobile: data.phoneMobile,
					phonePerso: data.phonePerso,
					address: data.address,
					zip: data.zip,
					town: data.town,
					status: data.status,
					role: data.role,
					membershipEndsAt: data.membershipEndsAt || null,
					consentEmail: data.consentEmail,
					consentSms: data.consentSms,
					notes: data.notes,
					validatedAt: data.status === 'active' ? new Date() : null
				})
				.returning({ id: schema.members.id });
			await recordAuditLog({
				actorUserId: locals.user!.id,
				action: 'member.created',
				entityType: 'member',
				entityId: member.id
			});

			redirect(303, `/admin/members/${member.id}`);
		} catch (err: unknown) {
			if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
				return fail(400, {
					error: 'Un membre avec cet email existe déjà',
					values: raw
				});
			}
			throw err;
		}
	}
};
