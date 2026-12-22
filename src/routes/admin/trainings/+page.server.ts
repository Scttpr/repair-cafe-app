import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { desc, asc, eq, sql } from 'drizzle-orm';
import { todayStr } from '$lib/dates';
import { assertAuthorized } from '$lib/server/guards';
import type { PageServerLoad } from './$types';

const registeredCount = sql<number>`(SELECT count(*)::int FROM ${schema.attendances} WHERE ${schema.attendances.sessionId} = ${schema.sessions.id})`;

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user);
	const today = todayStr();

	// Formations à venir avec nombre d'inscrits
	const upcoming = await db
		.select({
			id: schema.sessions.id,
			date: schema.sessions.date,
			startTime: schema.sessions.startTime,
			endTime: schema.sessions.endTime,
			location: schema.sessions.location,
			label: schema.sessions.label,
			trainerName: schema.sessions.trainerName,
			maxParticipants: schema.sessions.maxParticipants,
			notes: schema.sessions.notes,
			registeredCount
		})
		.from(schema.sessions)
		.where(sql`${schema.sessions.type} = 'training' AND ${schema.sessions.date} >= ${today}`)
		.orderBy(asc(schema.sessions.date));

	// Historique des formations passées
	const past = await db
		.select({
			id: schema.sessions.id,
			date: schema.sessions.date,
			label: schema.sessions.label,
			trainerName: schema.sessions.trainerName,
			maxParticipants: schema.sessions.maxParticipants,
			registeredCount
		})
		.from(schema.sessions)
		.where(sql`${schema.sessions.type} = 'training' AND ${schema.sessions.date} < ${today}`)
		.orderBy(desc(schema.sessions.date))
		.limit(20);

	// Stats globales formations
	const [stats] = await db
		.select({
			total: sql<number>`count(*)::int`,
			totalRegistrations: sql<number>`(SELECT count(*)::int FROM ${schema.attendances} a JOIN ${schema.sessions} s ON a.session_id = s.id WHERE s.type = 'training')`
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.type, 'training'));

	return { upcoming, past, stats };
};
