import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canDelete, canManageMembers } from '$lib/server/roles';
import { memberSchema, memberFormInput } from '$lib/validation';
import { recordAuditLog } from '$lib/server/audit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	assertAuthorized(locals.user, canManageMembers);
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
		const [current] = await db
			.select({ deletedAt: schema.members.deletedAt })
			.from(schema.members)
			.where(eq(schema.members.id, memberId))
			.limit(1);
		if (!current) error(404, 'Membre introuvable');
		if (current.deletedAt) {
			return fail(409, { error: 'Cette fiche est archivée. Réactivez-la avant de la modifier.' });
		}

		const formData = await request.formData();
		const raw = memberFormInput(formData);

		const parsed = memberSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message, values: raw });
		}

		const data = parsed.data;

		try {
			const updated = await db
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
				.where(and(eq(schema.members.id, memberId), isNull(schema.members.deletedAt)))
				.returning({ id: schema.members.id });
			if (updated.length === 0) {
				return fail(409, { error: 'Cette fiche a été archivée entre-temps.' });
			}
			await recordAuditLog({
				actorUserId: locals.user!.id,
				action: 'member.updated',
				entityType: 'member',
				entityId: memberId
			});
		} catch (err: unknown) {
			if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
				return fail(400, { error: 'Un membre avec cet email existe déjà', values: raw });
			}
			throw err;
		}

		redirect(303, `/admin/members/${memberId}`);
	},

	delete: async ({ params, locals }) => {
		const denied = authorize(locals.user, canDelete, 'Seul un admin peut archiver un membre');
		if (denied) return denied;

		const memberId = parseInt(params.id, 10);
		if (isNaN(memberId)) error(404, 'Membre introuvable');

		const archived = await db
			.update(schema.members)
			.set({ deletedAt: new Date(), updatedAt: new Date() })
			.where(and(eq(schema.members.id, memberId), isNull(schema.members.deletedAt)))
			.returning({ id: schema.members.id });
		if (archived.length === 0) error(404, 'Membre introuvable ou déjà archivé');
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'member.archived',
			entityType: 'member',
			entityId: memberId,
			metadata: { softDelete: true }
		});
		redirect(303, '/admin/members');
	},

	reactivate: async ({ params, locals }) => {
		const denied = authorize(locals.user, canManageMembers);
		if (denied) return denied;

		const memberId = parseInt(params.id, 10);
		if (isNaN(memberId)) error(404, 'Membre introuvable');
		const reactivated = await db
			.update(schema.members)
			.set({ deletedAt: null, validatedAt: new Date(), updatedAt: new Date() })
			.where(eq(schema.members.id, memberId))
			.returning({ id: schema.members.id });
		if (reactivated.length === 0) error(404, 'Membre introuvable');
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'member.reactivated',
			entityType: 'member',
			entityId: memberId
		});
		redirect(303, `/admin/members/${memberId}`);
	}
};
