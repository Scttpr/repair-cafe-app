import { fail, redirect } from '@sveltejs/kit';
import { and, eq, asc, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canManageFinances } from '$lib/server/roles';
import { donationSchema } from '$lib/validation';
import { todayStr } from '$lib/dates';
import { recordAuditLog } from '$lib/server/audit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	assertAuthorized(locals.user, canManageFinances);
	const preselectedMember = url.searchParams.get('member');

	const activeMembers = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			email: schema.members.email,
			address: schema.members.address,
			zip: schema.members.zip,
			town: schema.members.town
		})
		.from(schema.members)
		.where(and(eq(schema.members.status, 'active'), isNull(schema.members.deletedAt)))
		.orderBy(asc(schema.members.lastname));

	let preselected: (typeof activeMembers)[0] | null = null;
	if (preselectedMember) {
		preselected = activeMembers.find((m) => m.id === parseInt(preselectedMember, 10)) || null;
	}

	return {
		activeMembers,
		preselectedMember: preselected,
		today: todayStr()
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const denied = authorize(locals.user, canManageFinances);
		if (denied) return denied;

		const formData = await request.formData();
		const raw = {
			memberId: formData.get('memberId')?.toString() || null,
			donorFirstname: formData.get('donorFirstname')?.toString().trim() || '',
			donorLastname: formData.get('donorLastname')?.toString().trim() || '',
			donorEmail: formData.get('donorEmail')?.toString().trim().toLowerCase() || null,
			donorAddress: formData.get('donorAddress')?.toString().trim() || null,
			donorZip: formData.get('donorZip')?.toString().trim() || null,
			donorTown: formData.get('donorTown')?.toString().trim() || null,
			amount: formData.get('amount')?.toString() || '',
			donationDate: formData.get('donationDate')?.toString() || '',
			paymentMethod: formData.get('paymentMethod')?.toString() || null,
			notes: formData.get('notes')?.toString().trim() || null
		};

		const parsed = donationSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message, values: raw });
		}

		const data = parsed.data;
		if (data.memberId) {
			const [member] = await db
				.select({ id: schema.members.id })
				.from(schema.members)
				.where(and(eq(schema.members.id, data.memberId), isNull(schema.members.deletedAt)))
				.limit(1);
			if (!member) return fail(404, { error: 'Membre introuvable ou archivé', values: raw });
		}

		const [donation] = await db
			.insert(schema.donations)
			.values({
				memberId: data.memberId || null,
				donorFirstname: data.donorFirstname,
				donorLastname: data.donorLastname.toUpperCase(),
				donorEmail: data.donorEmail || null,
				donorAddress: data.donorAddress,
				donorZip: data.donorZip,
				donorTown: data.donorTown,
				amount: data.amount.toString(),
				donationDate: data.donationDate,
				paymentMethod: data.paymentMethod,
				notes: data.notes
			})
			.returning({ id: schema.donations.id });
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'donation.created',
			entityType: 'donation',
			entityId: donation.id,
			metadata: { memberId: data.memberId ?? null }
		});

		redirect(303, `/admin/donations/${donation.id}/cerfa`);
	}
};
