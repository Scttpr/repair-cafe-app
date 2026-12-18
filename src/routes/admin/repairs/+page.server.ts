import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { desc, eq, sql } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const year = parseInt(url.searchParams.get('year') || new Date().getFullYear().toString(), 10);
	const result = url.searchParams.get('result') || '';

	const conditions = [
		sql`extract(year from ${schema.repairs.createdAt}) = ${year}`
	];
	if (result && ['repaired', 'unrepairable', 'in_progress', 'abandoned', 'pending_parts'].includes(result)) {
		conditions.push(eq(schema.repairs.result, result as 'repaired' | 'unrepairable' | 'in_progress' | 'abandoned' | 'pending_parts'));
	}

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
		.where(sql`(${sql.join(conditions, sql` AND `)})`)
		.orderBy(desc(schema.repairs.createdAt))
		.limit(100);

	// Stats globales par année
	const yearStats = await db
		.select({
			year: sql<number>`extract(year from ${schema.repairs.createdAt})::int`,
			count: sql<number>`count(*)::int`,
			repaired: sql<number>`count(*) filter (where ${schema.repairs.result} = 'repaired')::int`,
			weight: sql<string>`coalesce(sum(${schema.repairs.weightKg}), 0)::text`,
			co2: sql<string>`coalesce(sum(${schema.repairs.co2SavedKg}), 0)::text`
		})
		.from(schema.repairs)
		.groupBy(sql`extract(year from ${schema.repairs.createdAt})`)
		.orderBy(desc(sql`extract(year from ${schema.repairs.createdAt})`));

	// Stats par catégorie (année sélectionnée)
	const categoryStats = await db
		.select({
			category: schema.repairs.category,
			count: sql<number>`count(*)::int`
		})
		.from(schema.repairs)
		.where(sql`extract(year from ${schema.repairs.createdAt}) = ${year}`)
		.groupBy(schema.repairs.category)
		.orderBy(desc(sql`count(*)`));

	return {
		repairs: repairsList,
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
