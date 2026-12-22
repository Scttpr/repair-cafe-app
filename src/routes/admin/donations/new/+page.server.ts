import { fail, redirect } from '@sveltejs/kit';
import { eq, asc, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { donationSchema } from '$lib/validation';
import { todayStr } from '$lib/dates';
import { createDonation } from '$lib/server/services/donations';
import { BusinessRuleError } from '$lib/server/services/errors';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	assertAuthorized(locals.user);

	// Tous les membres non archivés : un ancien membre ou un brouillon peut faire un don.
	const members = await db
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
		.orderBy(asc(schema.members.lastname), asc(schema.members.firstname));

	let initial: Record<string, string | number | null> = { donationDate: todayStr() };

	// « Dupliquer pour correction » : pré-remplit depuis un don existant (reçu annulé).
	const fromId = parseInt(url.searchParams.get('from') ?? '', 10);
	let duplicatedFrom: number | null = null;
	if (!isNaN(fromId)) {
		const [source] = await db
			.select()
			.from(schema.donations)
			.where(eq(schema.donations.id, fromId))
			.limit(1);
		if (source) {
			duplicatedFrom = source.id;
			initial = {
				memberId: source.memberId,
				donorFirstname: source.donorFirstname,
				donorLastname: source.donorLastname,
				donorEmail: source.donorEmail,
				donorAddress: source.donorAddress,
				donorZip: source.donorZip,
				donorTown: source.donorTown,
				amount: source.amount,
				donationDate: source.donationDate,
				paymentMethod: source.paymentMethod,
				notes: source.notes
			};
		}
	}

	if (duplicatedFrom === null) {
		const preselectedId = parseInt(url.searchParams.get('member') ?? '', 10);
		const preselected = members.find((m) => m.id === preselectedId);
		if (preselected) {
			initial = {
				...initial,
				memberId: preselected.id,
				donorFirstname: preselected.firstname,
				donorLastname: preselected.lastname,
				donorEmail: preselected.email,
				donorAddress: preselected.address,
				donorZip: preselected.zip,
				donorTown: preselected.town
			};
		}
	}

	return { members, initial, duplicatedFrom };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const denied = authorize(locals.user);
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

		let donationId: number;
		try {
			({ id: donationId } = await createDonation(parsed.data, locals.user!.id));
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message, values: raw });
			}
			throw cause;
		}

		redirect(303, `/admin/donations/${donationId}/cerfa`);
	}
};
