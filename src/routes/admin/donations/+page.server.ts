import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { desc, sql } from 'drizzle-orm';
import { getDonationYearStats } from '$lib/server/services/donations';
import { assertAuthorized } from '$lib/server/guards';
import { parseYear } from '$lib/params';
import { todayStr } from '$lib/dates';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	assertAuthorized(locals.user);
	const year = parseYear(url.searchParams.get('year'), Number(todayStr().slice(0, 4)));

	const donationsList = await db
		.select({
			id: schema.donations.id,
			donorFirstname: schema.donations.donorFirstname,
			donorLastname: schema.donations.donorLastname,
			donorEmail: schema.donations.donorEmail,
			amount: schema.donations.amount,
			donationDate: schema.donations.donationDate,
			paymentMethod: schema.donations.paymentMethod,
			cerfaNumber: schema.donations.cerfaNumber,
			cerfaGeneratedAt: schema.donations.cerfaGeneratedAt,
			cancelledAt: schema.donations.cancelledAt,
			cancellationReason: schema.donations.cancellationReason,
			memberId: schema.donations.memberId
		})
		.from(schema.donations)
		.where(sql`extract(year from ${schema.donations.donationDate}::date) = ${year}`)
		.orderBy(desc(schema.donations.donationDate));

	// Stats par année (dons au reçu annulé exclus)
	const yearStats = await getDonationYearStats();

	// Les dons au reçu annulé restent listés (barrés) mais ne comptent pas.
	const counted = donationsList.filter((d) => !d.cancelledAt);
	const totalYear = counted.reduce((s, d) => s + parseFloat(d.amount), 0);
	const withCerfaCount = counted.filter((d) => d.cerfaNumber).length;
	const countedCount = counted.length;

	return {
		donations: donationsList,
		yearStats,
		selectedYear: year,
		totalYear,
		withCerfaCount,
		countedCount
	};
};
