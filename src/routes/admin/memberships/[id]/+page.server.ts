import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { deleteMembership, updateMembership } from '$lib/server/services/memberships';
import { BusinessRuleError } from '$lib/server/services/errors';
import { membershipSchema } from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

function parseId(raw: string): number {
	const id = parseInt(raw, 10);
	if (isNaN(id)) error(404, 'Cotisation introuvable');
	return id;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	assertAuthorized(locals.user);
	const id = parseId(params.id);

	const [row] = await db
		.select({
			membership: schema.memberships,
			memberId: schema.members.id,
			memberFirstname: schema.members.firstname,
			memberLastname: schema.members.lastname
		})
		.from(schema.memberships)
		.innerJoin(schema.members, eq(schema.memberships.memberId, schema.members.id))
		.where(eq(schema.memberships.id, id))
		.limit(1);
	if (!row) error(404, 'Cotisation introuvable');

	return {
		membership: row.membership,
		member: {
			id: row.memberId,
			firstname: row.memberFirstname,
			lastname: row.memberLastname
		}
	};
};

export const actions: Actions = {
	update: async ({ params, request, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;
		const id = parseId(params.id);

		const [existing] = await db
			.select({ memberId: schema.memberships.memberId })
			.from(schema.memberships)
			.where(eq(schema.memberships.id, id))
			.limit(1);
		if (!existing) error(404, 'Cotisation introuvable');

		const formData = await request.formData();
		const raw = {
			memberId: String(existing.memberId),
			amount: formData.get('amount')?.toString() || '',
			startDate: formData.get('startDate')?.toString() || '',
			endDate: formData.get('endDate')?.toString() || '',
			paymentDate: formData.get('paymentDate')?.toString() || null,
			label: formData.get('label')?.toString().trim() || null,
			paymentMethod: formData.get('paymentMethod')?.toString() || null,
			notes: formData.get('notes')?.toString().trim() || null
		};
		const parsed = membershipSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message, values: raw });
		}

		try {
			await updateMembership(id, parsed.data, locals.user!.id);
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message, values: raw });
			}
			throw cause;
		}
		redirect(303, `/admin/members/${existing.memberId}`);
	},

	delete: async ({ params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;
		const id = parseId(params.id);

		let memberId: number;
		try {
			({ memberId } = await deleteMembership(id, locals.user!.id));
		} catch (cause) {
			if (cause instanceof BusinessRuleError) return fail(cause.status, { error: cause.message });
			throw cause;
		}
		redirect(303, `/admin/members/${memberId}`);
	}
};
