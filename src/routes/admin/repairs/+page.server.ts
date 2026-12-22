import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { desc, eq, sql } from 'drizzle-orm';
import { assertAuthorized } from '$lib/server/guards';
import { parsePositiveInt, parseYear } from '$lib/params';
import { todayStr } from '$lib/dates';
import { repairReferenceDate, repairReferenceYear } from '$lib/server/services/repairs';
import type { PageServerLoad } from './$types';

const RESULTS = ['repaired', 'unrepairable', 'in_progress', 'abandoned', 'pending_parts'] as const;
type RepairResult = (typeof RESULTS)[number];

export const load: PageServerLoad = async ({ url, locals }) => {
	assertAuthorized(locals.user);
	const year = parseYear(url.searchParams.get('year'), Number(todayStr().slice(0, 4)));
	const resultParam = url.searchParams.get('result') || '';
	const result = (RESULTS as readonly string[]).includes(resultParam) ? (resultParam as RepairResult) : '';
	const page = parsePositiveInt(url.searchParams.get('page'), 1);
	const perPage = 50;
	const offset = (page - 1) * perPage;

	// L'année suit la date de séance (à défaut, la date de création).
	const conditions = [sql`${repairReferenceYear} = ${year}`];
	if (result) {
		conditions.push(eq(schema.repairs.result, result));
	}
	const whereClause = sql`(${sql.join(conditions, sql` AND `)})`;

	const [{ count: total }] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(schema.repairs)
		.leftJoin(schema.sessions, eq(schema.repairs.sessionId, schema.sessions.id))
		.where(whereClause);

	const repairsList = await db
		.select({
			id: schema.repairs.id,
			objectDescription: schema.repairs.objectDescription,
			category: schema.repairs.category,
			result: schema.repairs.result,
			weightKg: schema.repairs.weightKg,
			co2SavedKg: schema.repairs.co2SavedKg,
			repairerName: schema.repairs.repairerName,
			createdAt: schema.repairs.createdAt,
			memberFirstname: schema.members.firstname,
			memberLastname: schema.members.lastname,
			memberId: schema.members.id,
			sessionId: schema.sessions.id,
			sessionDate: schema.sessions.date
		})
		.from(schema.repairs)
		.leftJoin(schema.members, eq(schema.repairs.memberId, schema.members.id))
		.leftJoin(schema.sessions, eq(schema.repairs.sessionId, schema.sessions.id))
		.where(whereClause)
		.orderBy(desc(repairReferenceDate), desc(schema.repairs.id))
		.limit(perPage)
		.offset(offset);

	// Stats globales par année
	const yearStats = await db
		.select({
			year: repairReferenceYear,
			count: sql<number>`count(*)::int`,
			repaired: sql<number>`count(*) filter (where ${schema.repairs.result} = 'repaired')::int`,
			weight: sql<string>`coalesce(sum(${schema.repairs.weightKg}), 0)::text`,
			co2: sql<string>`coalesce(sum(${schema.repairs.co2SavedKg}), 0)::text`
		})
		.from(schema.repairs)
		.leftJoin(schema.sessions, eq(schema.repairs.sessionId, schema.sessions.id))
		.groupBy(repairReferenceYear)
		.orderBy(desc(repairReferenceYear));

	// Stats par catégorie (année sélectionnée)
	const categoryStats = await db
		.select({
			category: schema.repairs.category,
			count: sql<number>`count(*)::int`
		})
		.from(schema.repairs)
		.leftJoin(schema.sessions, eq(schema.repairs.sessionId, schema.sessions.id))
		.where(sql`${repairReferenceYear} = ${year}`)
		.groupBy(schema.repairs.category)
		.orderBy(desc(sql`count(*)`));

	return {
		repairs: repairsList,
		total,
		page,
		perPage,
		totalPages: Math.max(1, Math.ceil(total / perPage)),
		yearStats: yearStats.map((y) => ({
			year: y.year,
			count: y.count,
			repaired: y.repaired,
			weight: parseFloat(y.weight),
			co2: parseFloat(y.co2)
		})),
		categoryStats,
		selectedYear: year,
		selectedResult: result
	};
};
