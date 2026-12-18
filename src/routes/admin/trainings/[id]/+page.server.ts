import { error, fail, redirect } from '@sveltejs/kit';
import { eq, asc, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { attendanceSchema, sessionSchema, firstError } from '$lib/validation';
import { authorize } from '$lib/server/guards';
import { canDelete, canManageMembers, canRecordRepairs } from '$lib/server/roles';
import { getCapacity, registerAttendance, unregisterAttendance } from '$lib/server/services/attendances';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const sessionId = parseInt(params.id, 10);
	if (isNaN(sessionId)) error(404, 'Formation introuvable');

	const [training] = await db
		.select()
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1);

	if (!training) error(404, 'Formation introuvable');
	if (training.type !== 'training') {
		// Rediriger vers la vue séance si ce n'est pas une formation
		redirect(303, `/admin/sessions/${sessionId}`);
	}

	// Inscrits
	const registrations = await db
		.select({
			id: schema.attendances.id,
			role: schema.attendances.role,
			notes: schema.attendances.notes,
			memberId: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			email: schema.members.email,
			phoneMobile: schema.members.phoneMobile
		})
		.from(schema.attendances)
		.innerJoin(schema.members, eq(schema.attendances.memberId, schema.members.id))
		.where(eq(schema.attendances.sessionId, sessionId))
		.orderBy(asc(schema.members.lastname));

	// Membres actifs non déjà inscrits (pour le select d'ajout)
	const registeredIds = registrations.map((r) => r.memberId);
	const allActive = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname
		})
		.from(schema.members)
		.where(eq(schema.members.status, 'active'))
		.orderBy(asc(schema.members.lastname));

	const availableMembers = allActive.filter((m) => !registeredIds.includes(m.id));

	return {
		training,
		registrations,
		availableMembers,
		registeredCount: registrations.length,
		isFull:
			training.maxParticipants !== null && registrations.length >= training.maxParticipants
	};
};

export const actions: Actions = {
	register: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const sessionId = parseInt(params.id, 10);
		if (isNaN(sessionId)) error(404, 'Formation introuvable');

		// Vérifier que c'est bien une formation et que la jauge n'est pas atteinte
		const capacity = await getCapacity(sessionId);
		if (!capacity.exists || capacity.type !== 'training') error(404, 'Formation introuvable');
		if (capacity.isFull) {
			return fail(400, { error: 'Formation complète — jauge atteinte' });
		}

		const formData = await request.formData();
		const parsed = attendanceSchema.safeParse({
			memberId: formData.get('memberId')?.toString() || '',
			role: formData.get('role')?.toString() || 'participant'
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message });
		}

		const result = await registerAttendance({
			sessionId,
			memberId: parsed.data.memberId,
			role: parsed.data.role || 'participant'
		});
		if (!result.ok) {
			return fail(400, { error: result.error });
		}

		return { success: true, registered: true };
	},

	unregister: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const formData = await request.formData();
		const attendanceId = parseInt(formData.get('attendanceId')?.toString() || '', 10);
		if (isNaN(attendanceId)) return fail(400, { error: 'ID invalide' });

		await unregisterAttendance(attendanceId);
		return { success: true };
	},

	update: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canManageMembers);
		if (denied) return denied;

		const sessionId = parseInt(params.id, 10);
		if (isNaN(sessionId)) error(404, 'Formation introuvable');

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
			return fail(400, { error: firstError(parsed) });
		}

		const data = parsed.data;
		await db
			.update(schema.sessions)
			.set({
				date: data.date,
				startTime: data.startTime,
				endTime: data.endTime,
				location: data.location,
				label: data.label,
				notes: data.notes,
				trainerName: data.trainerName,
				maxParticipants: data.maxParticipants
			})
			.where(eq(schema.sessions.id, sessionId));

		return { success: true, updated: true };
	},

	delete: async ({ params, locals }) => {
		const denied = authorize(locals.user, canDelete, 'Seul un admin peut supprimer une formation');
		if (denied) return denied;

		const sessionId = parseInt(params.id, 10);
		if (isNaN(sessionId)) error(404, 'Formation introuvable');

		await db.delete(schema.sessions).where(eq(schema.sessions.id, sessionId));
		redirect(303, '/admin/trainings');
	}
};
