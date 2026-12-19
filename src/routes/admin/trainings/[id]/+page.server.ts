import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq, asc, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { attendanceSchema, sessionSchema, firstError } from '$lib/validation';
import { authorize } from '$lib/server/guards';
import { canDelete, canManageMembers, canRecordRepairs } from '$lib/server/roles';
import { registerAttendance, unregisterAttendance } from '$lib/server/services/attendances';
import { recordAuditLog } from '$lib/server/audit';
import type { Actions, PageServerLoad } from './$types';

function parseTrainingId(value: string): number {
	const sessionId = Number(value);
	if (!Number.isInteger(sessionId) || sessionId <= 0) error(404, 'Formation introuvable');
	return sessionId;
}

export const load: PageServerLoad = async ({ params }) => {
	const sessionId = parseTrainingId(params.id);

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
		.where(and(eq(schema.members.status, 'active'), isNull(schema.members.deletedAt)))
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

		const sessionId = parseTrainingId(params.id);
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
			role: parsed.data.role || 'participant',
			expectedType: 'training'
		});
		if (!result.ok) {
			const status = result.error === 'Séance introuvable' ? 404 : 400;
			return fail(status, { error: result.error });
		}

		return { success: true, registered: true };
	},

	unregister: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const sessionId = parseTrainingId(params.id);
		const formData = await request.formData();
		const attendanceId = Number(formData.get('attendanceId'));
		if (!Number.isInteger(attendanceId) || attendanceId <= 0) {
			return fail(400, { error: 'ID invalide' });
		}

		const removed = await unregisterAttendance(attendanceId, db, sessionId);
		if (!removed) return fail(404, { error: 'Inscription introuvable dans cette formation' });
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'attendance.deleted',
			entityType: 'attendance',
			entityId: attendanceId,
			metadata: { sessionId }
		});
		return { success: true };
	},

	update: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canManageMembers);
		if (denied) return denied;

		const sessionId = parseTrainingId(params.id);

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
		const [registrations] = await db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.attendances)
			.where(eq(schema.attendances.sessionId, sessionId));
		if (data.maxParticipants != null && data.maxParticipants < registrations.count) {
			return fail(400, {
				error: `La jauge ne peut pas être inférieure aux ${registrations.count} inscriptions existantes`
			});
		}
		const updated = await db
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
			.where(and(eq(schema.sessions.id, sessionId), eq(schema.sessions.type, 'training')))
			.returning({ id: schema.sessions.id });
		if (updated.length === 0) error(404, 'Formation introuvable');
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'training.updated',
			entityType: 'session',
			entityId: sessionId
		});

		return { success: true, updated: true };
	},

	delete: async ({ params, locals }) => {
		const denied = authorize(locals.user, canDelete, 'Seul un admin peut supprimer une formation');
		if (denied) return denied;

		const sessionId = parseTrainingId(params.id);
		const [registrations] = await db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.attendances)
			.where(eq(schema.attendances.sessionId, sessionId));
		if (registrations.count > 0) {
			return fail(409, {
				error: 'Cette formation a des inscrits. Conservez-la pour préserver leur historique.'
			});
		}
		const deleted = await db
			.delete(schema.sessions)
			.where(and(eq(schema.sessions.id, sessionId), eq(schema.sessions.type, 'training')))
			.returning({ id: schema.sessions.id });
		if (deleted.length === 0) error(404, 'Formation introuvable');
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'training.deleted',
			entityType: 'session',
			entityId: sessionId
		});
		redirect(303, '/admin/trainings');
	}
};
