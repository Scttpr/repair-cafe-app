import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { authorize } from '$lib/server/guards';
import { canDelete, canManageMembers } from '$lib/server/roles';
import { memberSchema, memberFormInput } from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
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
		const denied = authorize(locals.user, canManageMembers);
		if (denied) return denied;

		const memberId = parseInt(params.id, 10);
		if (isNaN(memberId)) error(404, 'Membre introuvable');

		const formData = await request.formData();
		const raw = memberFormInput(formData);

		const parsed = memberSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message, values: raw });
		}

		const data = parsed.data;

		try {
			await db
				.update(schema.members)
				.set({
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
					updatedAt: new Date(),
					validatedAt: data.status === 'active' ? new Date() : null
				})
				.where(eq(schema.members.id, memberId));
		} catch (err: unknown) {
			if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
				return fail(400, { error: 'Un membre avec cet email existe déjà', values: raw });
			}
			throw err;
		}

		redirect(303, `/admin/members/${memberId}`);
	},

	delete: async ({ params, locals }) => {
		const denied = authorize(locals.user, canDelete, 'Seul un admin peut supprimer un membre');
		if (denied) return denied;

		const memberId = parseInt(params.id, 10);
		if (isNaN(memberId)) error(404, 'Membre introuvable');

		await db.delete(schema.members).where(eq(schema.members.id, memberId));
		redirect(303, '/admin/members');
	}
};
