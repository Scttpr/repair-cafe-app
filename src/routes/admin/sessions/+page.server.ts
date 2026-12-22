import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { desc, asc, eq, sql, isNotNull } from 'drizzle-orm';
import { todayStr } from '$lib/dates';
import { assertAuthorized } from '$lib/server/guards';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user);
	const today = todayStr();

	// Uniquement les permanences Repair Café (les formations ont leur propre module)
	const upcoming = await db
		.select()
		.from(schema.sessions)
		.where(sql`${schema.sessions.date} >= ${today} AND ${schema.sessions.type} = 'repair'`)
		.orderBy(asc(schema.sessions.date));

	const past = await db
		.select()
		.from(schema.sessions)
		.where(sql`${schema.sessions.date} < ${today} AND ${schema.sessions.type} = 'repair'`)
		.orderBy(desc(schema.sessions.date))
		.limit(20);

	// Stats par séance calculées à la volée depuis les réparations.
	// Les anciennes colonnes dénormalisées (repairs_count, total_weight_kg,
	// total_co2_saved_kg) ont été supprimées : plus aucun risque de désynchronisation.
	const rows = await db
		.select({
			sessionId: schema.repairs.sessionId,
			repairsCount: sql<number>`count(*)::int`,
			totalWeightKg: sql<string>`coalesce(sum(${schema.repairs.weightKg}), 0)::text`,
			totalCo2SavedKg: sql<string>`coalesce(sum(${schema.repairs.co2SavedKg}), 0)::text`
		})
		.from(schema.repairs)
		.where(isNotNull(schema.repairs.sessionId))
		.groupBy(schema.repairs.sessionId);

	const statsBySession = new Map(rows.map((r) => [r.sessionId, r]));

	const withStats = <T extends { id: number }>(sessions: T[]) =>
		sessions.map((s) => ({
			...s,
			repairsCount: statsBySession.get(s.id)?.repairsCount ?? 0,
			totalWeightKg: statsBySession.get(s.id)?.totalWeightKg ?? '0',
			totalCo2SavedKg: statsBySession.get(s.id)?.totalCo2SavedKg ?? '0'
		}));

	// Stats globales (permanences uniquement), calculées à la volée
	const [stats] = await db
		.select({
			totalSessions: sql<number>`count(distinct ${schema.sessions.id})::int`,
			totalRepairs: sql<number>`count(${schema.repairs.id})::int`,
			totalWeight: sql<string>`coalesce(sum(${schema.repairs.weightKg}), 0)::text`,
			totalCo2: sql<string>`coalesce(sum(${schema.repairs.co2SavedKg}), 0)::text`
		})
		.from(schema.sessions)
		.leftJoin(schema.repairs, eq(schema.repairs.sessionId, schema.sessions.id))
		.where(eq(schema.sessions.type, 'repair'));

	return {
		upcoming: withStats(upcoming),
		past: withStats(past),
		stats: {
			...stats,
			totalWeight: parseFloat(stats.totalWeight),
			totalCo2: parseFloat(stats.totalCo2)
		}
	};
};
