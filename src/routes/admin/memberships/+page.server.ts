import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { desc, eq, sql, gte } from 'drizzle-orm';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canManageFinances, canReadFinances } from '$lib/server/roles';
import { sendMembershipReminders } from '$lib/server/services/notifications';
import { sendMembershipReminderEmail } from '$lib/server/email';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	assertAuthorized(locals.user, canReadFinances);
	const year = parseInt(url.searchParams.get('year') || new Date().getFullYear().toString(), 10);

	const membershipsList = await db
		.select({
			id: schema.memberships.id,
			amount: schema.memberships.amount,
			startDate: schema.memberships.startDate,
			endDate: schema.memberships.endDate,
			paymentDate: schema.memberships.paymentDate,
			label: schema.memberships.label,
			year: schema.memberships.year,
			paymentMethod: schema.memberships.paymentMethod,
			memberId: schema.members.id,
			memberFirstname: schema.members.firstname,
			memberLastname: schema.members.lastname
		})
		.from(schema.memberships)
		.innerJoin(schema.members, eq(schema.memberships.memberId, schema.members.id))
		.where(year ? eq(schema.memberships.year, year) : undefined)
		.orderBy(desc(schema.memberships.startDate));

	// Stats par année
	const yearStats = await db
		.select({
			year: schema.memberships.year,
			count: sql<number>`count(*)::int`,
			total: sql<string>`coalesce(sum(${schema.memberships.amount}), 0)::text`
		})
		.from(schema.memberships)
		.groupBy(schema.memberships.year)
		.orderBy(desc(schema.memberships.year));

	// Années disponibles pour le filtre
	const years = yearStats.map((y) => y.year).filter(Boolean) as number[];

	return {
		memberships: membershipsList,
		yearStats: yearStats.map((y) => ({
			year: y.year,
			count: y.count,
			total: parseFloat(y.total)
		})),
		years,
		selectedYear: year
	};
};

export const actions: Actions = {
	sendReminders: async ({ locals }) => {
		const denied = authorize(locals.user, canManageFinances);
		if (denied) return denied;
		const reminders = await sendMembershipReminders(sendMembershipReminderEmail);
		return { success: true, reminders };
	}
};
