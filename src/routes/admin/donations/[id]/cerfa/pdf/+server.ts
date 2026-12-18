import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { buildCerfaData, generateCerfaPdf, getAssocSettings } from '$lib/server/cerfa';
import { cerfaFilename } from '$lib/format';
import { assertAuthorized } from '$lib/server/guards';
import { canManageFinances } from '$lib/server/roles';
import type { RequestHandler } from './$types';

// GET /admin/donations/[id]/cerfa/pdf — télécharge le PDF du reçu fiscal
export const GET: RequestHandler = async ({ params, locals }) => {
	// Reçu fiscal = document financier avec données personnelles : trésorier et admin.
	assertAuthorized(locals.user, canManageFinances);

	const donationId = parseInt(params.id, 10);
	if (isNaN(donationId)) error(404, 'Don introuvable');

	const [donation] = await db
		.select()
		.from(schema.donations)
		.where(eq(schema.donations.id, donationId))
		.limit(1);

	if (!donation) error(404, 'Don introuvable');
	if (!donation.cerfaNumber) error(400, 'Reçu fiscal non généré pour ce don');

	const settings = await getAssocSettings();
	const { data, year } = buildCerfaData(donation, settings, donation.cerfaNumber);
	const pdfBuffer = await generateCerfaPdf(data);

	const filename = cerfaFilename(year, donation.cerfaNumber);

	return new Response(new Uint8Array(pdfBuffer), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `attachment; filename="${filename}"`
		}
	});
};
