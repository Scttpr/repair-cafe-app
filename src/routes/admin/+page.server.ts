import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { eq, sql, gte, lte, and, desc, isNull } from 'drizzle-orm';
import { todayStr, addDays } from '$lib/dates';
import { assertAuthorized } from '$lib/server/guards';
import { repairReferenceDate, repairReferenceYear } from '$lib/server/services/repairs';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user);
	// « Aujourd'hui » et l'année en cours suivent le fuseau applicatif.
	const today = todayStr();
	const year = Number(today.slice(0, 4));
	const startOfYear = `${year}-01-01`;

	// Stats membres
	const [membersStats] = await db
		.select({
			total: sql<number>`count(*)::int`,
			active: sql<number>`count(*) filter (where ${schema.members.status} = 'active')::int`,
			draft: sql<number>`count(*) filter (where ${schema.members.status} = 'draft')::int`
		})
		.from(schema.members)
		.where(isNull(schema.members.deletedAt));

	// Stats cotisations (année en cours)
	const [membershipsStats] = await db
		.select({
			count: sql<number>`count(*)::int`,
			total: sql<string>`coalesce(sum(${schema.memberships.amount}), 0)::text`
		})
		.from(schema.memberships)
		.where(gte(schema.memberships.startDate, startOfYear));

	// Stats réparations (année en cours)
	const [repairsStats] = await db
		.select({
			count: sql<number>`count(*)::int`,
			repaired: sql<number>`count(*) filter (where ${schema.repairs.result} = 'repaired')::int`,
			totalWeight: sql<string>`coalesce(sum(${schema.repairs.weightKg}), 0)::text`,
			totalCo2: sql<string>`coalesce(sum(${schema.repairs.co2SavedKg}), 0)::text`
		})
		.from(schema.repairs)
		.leftJoin(schema.sessions, eq(schema.repairs.sessionId, schema.sessions.id))
		.where(sql`${repairReferenceYear} = ${year}`);

	const [donationsStats] = await db
		.select({
			count: sql<number>`count(*)::int`,
			total: sql<string>`coalesce(sum(${schema.donations.amount}), 0)::text`
		})
		.from(schema.donations)
		.where(
			and(
				gte(schema.donations.donationDate, startOfYear),
				// Les dons dont le reçu est annulé sont exclus des totaux
				isNull(schema.donations.cancelledAt)
			)
		);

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
		.leftJoin(schema.sessions, eq(schema.repairs.sessionId, schema.sessions.id))
		.orderBy(desc(repairReferenceDate), desc(schema.repairs.id))
		.limit(5);

	// Prochaines séances
	const upcomingSessions = await db
		.select()
		.from(schema.sessions)
		.where(gte(schema.sessions.date, today))
		.orderBy(schema.sessions.date)
		.limit(3);

	// Cotisations expirant bientôt (30 jours), sur la fin de couverture
	// effective : max(fin portée par la fiche, fin de la dernière cotisation).
	const effectiveEnd = sql<string>`greatest(${schema.members.membershipEndsAt}, (select max(${schema.memberships.endDate}) from ${schema.memberships} where ${schema.memberships.memberId} = ${schema.members.id}))`;
	const expiringMemberships = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			email: schema.members.email,
			membershipEndsAt: effectiveEnd
		})
		.from(schema.members)
		.where(
			and(
				eq(schema.members.status, 'active'),
				isNull(schema.members.deletedAt),
				gte(effectiveEnd, today),
				lte(effectiveEnd, addDays(today, 30))
			)
		)
		.orderBy(effectiveEnd)
		.limit(10);

	return {
		user: locals.user,
		year,
		stats: {
			members: membersStats,
			memberships: {
				count: membershipsStats.count,
				total: parseFloat(membershipsStats.total)
			},
			repairs: {
				count: repairsStats.count,
				repaired: repairsStats.repaired,
				totalWeight: parseFloat(repairsStats.totalWeight),
				totalCo2: parseFloat(repairsStats.totalCo2)
			},
			donations: {
				count: donationsStats.count,
				total: parseFloat(donationsStats.total)
			}
		},
		recentRepairs,
		upcomingSessions,
		expiringMemberships
	};
};
