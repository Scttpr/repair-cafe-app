import { error, fail, redirect } from '@sveltejs/kit';
import { asc, eq, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { donationSchema } from '$lib/validation';
import { cancelCerfaForDonation } from '$lib/server/cerfa';
import { deleteDonation, updateDonation } from '$lib/server/services/donations';
import { BusinessRuleError } from '$lib/server/services/errors';
import { formatCerfaRef } from '$lib/format';
import type { CerfaData } from '$lib/server/cerfa';
import type { Actions, PageServerLoad } from './$types';

function parseId(raw: string): number {
	const id = parseInt(raw, 10);
	if (isNaN(id)) error(404, 'Don introuvable');
	return id;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	assertAuthorized(locals.user);
	const donationId = parseId(params.id);

	const [donation] = await db
		.select()
		.from(schema.donations)
		.where(eq(schema.donations.id, donationId))
		.limit(1);
	if (!donation) error(404, 'Don introuvable');

	// Le formulaire d'édition n'existe que tant qu'aucun reçu n'est émis.
	const members =
		donation.cerfaNumber === null
			? await db
					.select({
						id: schema.members.id,
						firstname: schema.members.firstname,
						lastname: schema.members.lastname,
						email: schema.members.email,
						address: schema.members.address,
						zip: schema.members.zip,
						town: schema.members.town,
						status: schema.members.status
					})
					.from(schema.members)
					.where(isNull(schema.members.deletedAt))
					.orderBy(asc(schema.members.lastname), asc(schema.members.firstname))
			: [];

	// Référence du reçu : préfixe figé dans le snapshot à l'émission.
	const snapshot = donation.cerfaSnapshot as CerfaData | null;
	const cerfaRef =
		donation.cerfaNumber === null
			? null
			: formatCerfaRef(
					donation.cerfaYear ?? parseInt(donation.donationDate.slice(0, 4), 10),
					donation.cerfaNumber,
					snapshot?.cerfaPrefix ?? ''
				);

	return { donation, members, cerfaRef };
};

export const actions: Actions = {
	update: async ({ params, request, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;
		const donationId = parseId(params.id);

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

		try {
			await updateDonation(donationId, parsed.data, locals.user!.id);
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message, values: raw });
			}
			throw cause;
		}
		return { success: true, updated: true };
	},

	delete: async ({ params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;
		const donationId = parseId(params.id);

		try {
			await deleteDonation(donationId, locals.user!.id);
		} catch (cause) {
			if (cause instanceof BusinessRuleError) return fail(cause.status, { error: cause.message });
			throw cause;
		}
		redirect(303, '/admin/donations');
	},

	cancelReceipt: async ({ params, request, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;
		const donationId = parseId(params.id);

		const formData = await request.formData();
		const reason = formData.get('reason')?.toString() ?? '';
		try {
			await cancelCerfaForDonation(donationId, reason, { actorUserId: locals.user!.id });
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message, reason });
			}
			throw cause;
		}
		return { success: true, cancelled: true };
	}
};
