import { error, fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { generateCerfaForDonation, getAssocSettings, getCerfaDocument } from '$lib/server/cerfa';
import { sendCerfaEmail } from '$lib/server/email';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canManageFinances } from '$lib/server/roles';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	assertAuthorized(locals.user, canManageFinances);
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
			const result = await generateCerfaForDonation(donationId, {
				actorUserId: locals.user!.id
			});
			return { success: true, cerfaNumber: result.cerfaNumber };
		} catch (err) {
			return fail(400, { error: err instanceof Error ? err.message : 'Erreur lors de la génération' });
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
		if (!donation.cerfaNumber) return fail(400, { error: "Générez d'abord le reçu fiscal" });
		if (!donation.donorEmail) return fail(400, { error: "Pas d'email pour ce donateur" });

		try {
			const document = await getCerfaDocument(donationId);
			await sendCerfaEmail(donation.donorEmail, document.data, document.pdfBuffer);
			return { success: true, emailSent: true };
		} catch (err) {
			return fail(500, { error: err instanceof Error ? err.message : 'Erreur envoi email' });
		}
	}
};
