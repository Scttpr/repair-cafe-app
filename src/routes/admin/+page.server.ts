import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { eq, sql, gte, and, desc, isNull } from 'drizzle-orm';
import { isoDate } from '$lib/dates';
import { canReadFinances, canRecordRepairs } from '$lib/server/roles';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const financesReadable = locals.user ? canReadFinances(locals.user.role) : false;
	const repairsWritable = locals.user ? canRecordRepairs(locals.user.role) : false;
	const now = new Date();
	const startOfYear = new Date(now.getFullYear(), 0, 1);
	const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

	// Stats membres
	const [membersStats] = await db
		.select({
			total: sql<number>`count(*)::int`,
			active: sql<number>`count(*) filter (where ${schema.members.status} = 'active')::int`,
			draft: sql<number>`count(*) filter (where ${schema.members.status} = 'draft')::int`
		})
		.from(schema.members)
		.where(isNull(schema.members.deletedAt));

	// Stats cotisations (année en cours), absentes pour les bénévoles.
	const membershipsStats = financesReadable
		? await db
				.select({
					count: sql<number>`count(*)::int`,
					total: sql<string>`coalesce(sum(${schema.memberships.amount}), 0)::text`
				})
				.from(schema.memberships)
				.where(gte(schema.memberships.startDate, isoDate(startOfYear)))
				.then((rows) => rows[0])
		: null;

	// Stats réparations (année en cours)
	const [repairsStats] = await db
		.select({
			count: sql<number>`count(*)::int`,
			repaired: sql<number>`count(*) filter (where ${schema.repairs.result} = 'repaired')::int`,
			totalWeight: sql<string>`coalesce(sum(${schema.repairs.weightKg}), 0)::text`,
			totalCo2: sql<string>`coalesce(sum(${schema.repairs.co2SavedKg}), 0)::text`
		})
		.from(schema.repairs)
		.where(gte(schema.repairs.createdAt, startOfYear));

	const donationsStats = financesReadable
		? await db
				.select({
					count: sql<number>`count(*)::int`,
					total: sql<string>`coalesce(sum(${schema.donations.amount}), 0)::text`
				})
				.from(schema.donations)
				.where(gte(schema.donations.donationDate, isoDate(startOfYear)))
				.then((rows) => rows[0])
		: null;

	// Dernières réparations
	const recentRepairs = await db
		.select({
			id: schema.repairs.id,
			objectDescription: schema.repairs.objectDescription,
			result: schema.repairs.result,
			createdAt: schema.repairs.createdAt,
			memberFirstname: schema.members.firstname,
			memberLastname: schema.members.lastname
		})
		.from(schema.repairs)
		.leftJoin(schema.members, eq(schema.repairs.memberId, schema.members.id))
		.orderBy(desc(schema.repairs.createdAt))
		.limit(5);

	// Prochaines séances
	const upcomingSessions = await db
		.select()
		.from(schema.sessions)
		.where(gte(schema.sessions.date, isoDate(now)))
		.orderBy(schema.sessions.date)
		.limit(3);

	// Cotisations expirant bientôt (30 jours)
	const expiringDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
	const expiringMemberships = financesReadable
		? await db
				.select({
					id: schema.members.id,
					firstname: schema.members.firstname,
					lastname: schema.members.lastname,
					email: schema.members.email,
					membershipEndsAt: schema.members.membershipEndsAt
				})
				.from(schema.members)
				.where(
					and(
						eq(schema.members.status, 'active'),
						isNull(schema.members.deletedAt),
						gte(schema.members.membershipEndsAt, isoDate(now)),
						sql`${schema.members.membershipEndsAt} <= ${isoDate(expiringDate)}`
					)
				)
				.orderBy(schema.members.membershipEndsAt)
				.limit(10)
		: [];

	return {
		user: locals.user,
		financesReadable,
		repairsWritable,
		stats: {
			members: membersStats,
			memberships: membershipsStats
				? {
						count: membershipsStats.count,
						total: parseFloat(membershipsStats.total)
					}
				: null,
			repairs: {
				count: repairsStats.count,
				repaired: repairsStats.repaired,
				totalWeight: parseFloat(repairsStats.totalWeight),
				totalCo2: parseFloat(repairsStats.totalCo2)
			},
			donations: donationsStats
				? {
						count: donationsStats.count,
						total: parseFloat(donationsStats.total)
					}
				: null
		},
		recentRepairs,
		upcomingSessions,
		expiringMemberships
	};
};
