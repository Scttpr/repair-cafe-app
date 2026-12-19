import { fail, redirect } from '@sveltejs/kit';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canRecordRepairs } from '$lib/server/roles';
import { getSetting } from '$lib/server/services/settings';
import { sessionSchema } from '$lib/validation';
import { isoDate } from '$lib/dates';
import { recordAuditLog } from '$lib/server/audit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user, canRecordRepairs);
	const now = new Date();
	const dayOfWeek = now.getDay();
	const daysUntilSaturday = (6 - dayOfWeek + 7) % 7 || 7;
	const nextSaturday = new Date(now.getTime() + daysUntilSaturday * 24 * 60 * 60 * 1000);

	const [defaultLocation, defaultStart, defaultEnd] = await Promise.all([
		getSetting('default_session_location', ''),
		getSetting('default_session_start', '14:00'),
		getSetting('default_session_end', '18:00')
	]);

	return {
		suggestedDate: isoDate(nextSaturday),
		defaultLocation,
		defaultStart,
		defaultEnd
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const formData = await request.formData();
		const raw = {
			date: formData.get('date')?.toString() || '',
			startTime: formData.get('startTime')?.toString() || null,
			endTime: formData.get('endTime')?.toString() || null,
			location: formData.get('location')?.toString().trim() || null,
			label: formData.get('label')?.toString().trim() || null,
			notes: formData.get('notes')?.toString().trim() || null
		};

		const parsed = sessionSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message, values: raw });
		}

		const data = parsed.data;
		const [duplicate] = await db
			.select({ id: schema.sessions.id })
			.from(schema.sessions)
			.where(
				and(
					eq(schema.sessions.type, 'repair'),
					eq(schema.sessions.date, data.date),
					sql`${schema.sessions.startTime} IS NOT DISTINCT FROM ${data.startTime}`,
					sql`${schema.sessions.location} IS NOT DISTINCT FROM ${data.location}`
				)
			)
			.limit(1);
		if (duplicate) return fail(409, { error: 'Une séance identique existe déjà', values: raw });

		const [session] = await db
			.insert(schema.sessions)
			.values({
				type: 'repair',
				date: parsed.data.date,
				startTime: parsed.data.startTime,
				endTime: parsed.data.endTime,
				location: parsed.data.location,
				label: parsed.data.label,
				notes: parsed.data.notes
			})
			.returning({ id: schema.sessions.id });
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'session.created',
			entityType: 'session',
			entityId: session.id
		});

		redirect(303, `/admin/sessions/${session.id}`);
	}
};
