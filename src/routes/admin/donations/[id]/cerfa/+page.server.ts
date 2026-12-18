import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { buildCerfaData, generateCerfaForDonation, generateCerfaPdf, getAssocSettings } from '$lib/server/cerfa';
import { sendCerfaEmail } from '$lib/server/email';
import { authorize } from '$lib/server/guards';
import { canManageFinances } from '$lib/server/roles';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const donationId = parseInt(params.id, 10);
	if (isNaN(donationId)) error(404, 'Don introuvable');

	const [donation] = await db
		.select()
		.from(schema.donations)
		.where(eq(schema.donations.id, donationId))
		.limit(1);

	if (!donation) error(404, 'Don introuvable');

	const settings = await getAssocSettings();

	return {
		donation,
		settings,
		year: parseInt(donation.donationDate.slice(0, 4), 10)
	};
};

export const actions: Actions = {
	generate: async ({ params, locals }) => {
		const denied = authorize(locals.user, canManageFinances);
		if (denied) return denied;

		const donationId = parseInt(params.id, 10);
		if (isNaN(donationId)) error(404, 'Don introuvable');

		try {
			const result = await generateCerfaForDonation(donationId);
			return { success: true, cerfaNumber: result.cerfaNumber };
		} catch (err) {
			return { error: err instanceof Error ? err.message : 'Erreur lors de la génération' };
		}
	},

	sendEmail: async ({ params, locals }) => {
		const denied = authorize(locals.user, canManageFinances);
		if (denied) return denied;

		const donationId = parseInt(params.id, 10);
		if (isNaN(donationId)) error(404, 'Don introuvable');

		const [donation] = await db
			.select()
			.from(schema.donations)
			.where(eq(schema.donations.id, donationId))
			.limit(1);

		if (!donation) error(404, 'Don introuvable');
		if (!donation.cerfaNumber) return { error: "Générez d'abord le reçu fiscal" };
		if (!donation.donorEmail) return { error: "Pas d'email pour ce donateur" };

		try {
			const settings = await getAssocSettings();
			const { data, year } = buildCerfaData(donation, settings, donation.cerfaNumber);
			const pdfBuffer = await generateCerfaPdf(data);

			await sendCerfaEmail(
				donation.donorEmail,
				`${donation.donorFirstname} ${donation.donorLastname}`,
				parseFloat(donation.amount),
				donation.cerfaNumber,
				year,
				pdfBuffer
			);

			return { success: true, emailSent: true };
		} catch (err) {
			return { error: err instanceof Error ? err.message : 'Erreur envoi email' };
		}
	}
};
