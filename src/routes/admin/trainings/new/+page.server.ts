import { fail, redirect } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { sessionSchema, firstError } from '$lib/validation';
import { authorize } from '$lib/server/guards';
import { canRecordRepairs } from '$lib/server/roles';
import { getSetting } from '$lib/server/services/settings';
import { isoDate } from '$lib/dates';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const now = new Date();
	const dayOfWeek = now.getDay();
	const daysUntilSaturday = (6 - dayOfWeek + 7) % 7 || 7;
	const nextSaturday = new Date(now.getTime() + daysUntilSaturday * 24 * 60 * 60 * 1000);

	// Bénévoles actifs : candidats formateurs
	const trainers = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname
		})
		.from(schema.members)
		.where(sql`${schema.members.status} = 'active' AND ${schema.members.role} IN ('volunteer', 'board', 'admin')`)
		.orderBy(schema.members.lastname);

	const defaultLocation = await getSetting('default_session_location', '');

	return {
		suggestedDate: isoDate(nextSaturday),
		defaultLocation,
		trainers
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const formData = await request.formData();
		const raw = {
			type: 'training',
			date: formData.get('date')?.toString() || '',
			startTime: formData.get('startTime')?.toString() || null,
			endTime: formData.get('endTime')?.toString() || null,
			location: formData.get('location')?.toString().trim() || null,
			label: formData.get('label')?.toString().trim() || null,
			notes: formData.get('notes')?.toString().trim() || null,
			trainerName: formData.get('trainerName')?.toString().trim() || null,
			maxParticipants: formData.get('maxParticipants')?.toString() || null
		};

		const parsed = sessionSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: firstError(parsed), values: raw });
		}

		const data = parsed.data;

		const [session] = await db
			.insert(schema.sessions)
			.values({
				type: 'training',
				date: data.date,
				startTime: data.startTime,
				endTime: data.endTime,
				location: data.location,
				label: data.label,
				notes: data.notes,
				trainerName: data.trainerName,
				maxParticipants: data.maxParticipants
			})
			.returning({ id: schema.sessions.id });

		redirect(303, `/admin/trainings/${session.id}`);
	}
};
