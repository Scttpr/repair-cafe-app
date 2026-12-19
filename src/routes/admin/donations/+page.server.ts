import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { desc, eq, sql } from 'drizzle-orm';
import { assertAuthorized } from '$lib/server/guards';
import { canReadFinances } from '$lib/server/roles';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	assertAuthorized(locals.user, canReadFinances);
	const year = parseInt(url.searchParams.get('year') || new Date().getFullYear().toString(), 10);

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
			memberId: schema.donations.memberId
		})
		.from(schema.donations)
		.where(sql`extract(year from ${schema.donations.donationDate}::date) = ${year}`)
		.orderBy(desc(schema.donations.donationDate));

	// Stats par année
	const yearStats = await db
		.select({
			year: sql<number>`extract(year from ${schema.donations.donationDate}::date)::int`,
			count: sql<number>`count(*)::int`,
			total: sql<string>`coalesce(sum(${schema.donations.amount}), 0)::text`,
			withCerfa: sql<number>`count(*) filter (where ${schema.donations.cerfaNumber} is not null)::int`
		})
		.from(schema.donations)
		.groupBy(sql`extract(year from ${schema.donations.donationDate}::date)`)
		.orderBy(desc(sql`extract(year from ${schema.donations.donationDate}::date)`));

	const totalYear = donationsList.reduce((s, d) => s + parseFloat(d.amount), 0);
	const withCerfaCount = donationsList.filter((d) => d.cerfaNumber).length;

	return {
		donations: donationsList,
		yearStats: yearStats.map((y) => ({
			year: y.year,
			count: y.count,
			total: parseFloat(y.total),
			withCerfa: y.withCerfa
		})),
		selectedYear: year,
		totalYear,
		withCerfaCount
	};
};
