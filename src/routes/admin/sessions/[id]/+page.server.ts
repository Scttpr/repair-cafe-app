import { error, fail, redirect } from '@sveltejs/kit';
import { and, eq, asc, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { recordRepair, removeRepair } from '$lib/server/services/repairs';
import { registerAttendance, unregisterAttendance } from '$lib/server/services/attendances';
import { BusinessRuleError } from '$lib/server/services/errors';
import { createDefaultTables } from '$lib/server/services/session-tables';
import { recordAuditLog } from '$lib/server/audit';
import {
	attendanceSchema,
	quickRepairSchema,
	sessionSchema,
	firstError,
	sessionTableSchema,
	tableAssignmentSchema,
	tableRoleSchema
} from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

function parseSessionId(value: string): number {
	const sessionId = Number(value);
	if (!Number.isInteger(sessionId) || sessionId <= 0) error(404, 'Séance introuvable');
	return sessionId;
}

async function requireRepairSession(sessionId: number) {
	const [session] = await db
		.select({ id: schema.sessions.id, type: schema.sessions.type })
		.from(schema.sessions)
		.where(and(eq(schema.sessions.id, sessionId), eq(schema.sessions.type, 'repair')))
		.limit(1);
	if (!session) error(404, 'Séance Repair Café introuvable');
	return session;
}

async function requireSessionTable(tableId: number, sessionId: number) {
	const [table] = await db
		.select({ id: schema.sessionTables.id })
		.from(schema.sessionTables)
		.where(
			and(
				eq(schema.sessionTables.id, tableId),
				eq(schema.sessionTables.sessionId, sessionId)
			)
		)
		.limit(1);
	if (!table) error(400, "La table n'appartient pas à cette séance");
	return table;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	assertAuthorized(locals.user);
	const sessionId = parseSessionId(params.id);
	if (isNaN(sessionId)) error(404, 'Séance introuvable');

	const [session] = await db
		.select()
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1);

	if (!session) error(404, 'Séance introuvable');

	// Une formation se gère dans le module dédié
	if (session.type === 'training') {
		redirect(303, `/admin/trainings/${sessionId}`);
	}

	// Réparations de la séance
	const repairs = await db
		.select({
			id: schema.repairs.id,
			objectDescription: schema.repairs.objectDescription,
			category: schema.repairs.category,
			result: schema.repairs.result,
			weightKg: schema.repairs.weightKg,
			co2SavedKg: schema.repairs.co2SavedKg,
			repairerName: schema.repairs.repairerName,
			tableId: schema.repairs.tableId,
			notes: schema.repairs.notes,
			memberFirstname: schema.members.firstname,
			memberLastname: schema.members.lastname,
			memberId: schema.members.id
		})
		.from(schema.repairs)
		.leftJoin(schema.members, eq(schema.repairs.memberId, schema.members.id))
		.where(eq(schema.repairs.sessionId, sessionId))
		.orderBy(asc(schema.repairs.createdAt));

	// Participations (bénévoles présents)
	const attendances = await db
		.select({
			id: schema.attendances.id,
			role: schema.attendances.role,
			tableId: schema.attendances.tableId,
			tableRole: schema.attendances.tableRole,
			memberId: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname
		})
		.from(schema.attendances)
		.innerJoin(schema.members, eq(schema.attendances.memberId, schema.members.id))
		.where(eq(schema.attendances.sessionId, sessionId))
		.orderBy(asc(schema.members.lastname));

	// Tables de la séance
	const tables = await db
		.select()
		.from(schema.sessionTables)
		.where(eq(schema.sessionTables.sessionId, sessionId))
		.orderBy(asc(schema.sessionTables.createdAt));

	// Membres actifs pour les selects (réparation + participation)
	const activeMembers = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			role: schema.members.role
		})
		.from(schema.members)
		.where(and(eq(schema.members.status, 'active'), isNull(schema.members.deletedAt)))
		.orderBy(asc(schema.members.lastname));

	// Stats de la séance
	const totalWeight = repairs.reduce((s, r) => s + parseFloat(r.weightKg || '0'), 0);
	const totalCo2 = repairs.reduce((s, r) => s + parseFloat(r.co2SavedKg || '0'), 0);
	const repairedCount = repairs.filter((r) => r.result === 'repaired').length;

	return {
		session,
		repairs,
		attendances,
		tables,
		activeMembers,
		stats: {
			repairsCount: repairs.length,
			repairedCount,
			totalWeight,
			totalCo2
		}
	};
};

export const actions: Actions = {
	update: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;
		const sessionId = parseSessionId(params.id);
		await requireRepairSession(sessionId);
		const formData = await request.formData();
		const raw = {
			type: 'repair',
			date: formData.get('date')?.toString() || '',
			startTime: formData.get('startTime')?.toString() || null,
			endTime: formData.get('endTime')?.toString() || null,
			location: formData.get('location')?.toString().trim() || null,
			label: formData.get('label')?.toString().trim() || null,
			notes: formData.get('notes')?.toString().trim() || null
		};
		const parsed = sessionSchema.safeParse(raw);
		if (!parsed.success) return fail(400, { error: firstError(parsed), values: raw });
		const data = parsed.data;
		const updated = await db
			.update(schema.sessions)
			.set({
				date: data.date,
				startTime: data.startTime,
				endTime: data.endTime,
				location: data.location,
				label: data.label,
				notes: data.notes
			})
			.where(and(eq(schema.sessions.id, sessionId), eq(schema.sessions.type, 'repair')))
			.returning({ id: schema.sessions.id });
		if (updated.length === 0) error(404, 'Séance introuvable');
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'session.updated',
			entityType: 'session',
			entityId: sessionId
		});
		return { success: true, updated: true };
	},

	delete: async ({ params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;
		const sessionId = parseSessionId(params.id);
		await requireRepairSession(sessionId);
		const [[repairs], [attendances]] = await Promise.all([
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(schema.repairs)
				.where(eq(schema.repairs.sessionId, sessionId)),
			db
				.select({ count: sql<number>`count(*)::int` })
				.from(schema.attendances)
				.where(eq(schema.attendances.sessionId, sessionId))
		]);
		if (repairs.count + attendances.count > 0) {
			return fail(409, {
				error: 'Cette séance contient de l’historique. Conservez-la pour préserver les réparations et participations.'
			});
		}
		const deleted = await db
			.delete(schema.sessions)
			.where(and(eq(schema.sessions.id, sessionId), eq(schema.sessions.type, 'repair')))
			.returning({ id: schema.sessions.id });
		if (deleted.length === 0) error(404, 'Séance introuvable');
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'session.deleted',
			entityType: 'session',
			entityId: sessionId
		});
		redirect(303, '/admin/sessions');
	},

	addRepair: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		await requireRepairSession(sessionId);

		const formData = await request.formData();
		const raw = {
			objectDescription: formData.get('objectDescription')?.toString().trim() || '',
			category: formData.get('category')?.toString() || null,
			memberId: formData.get('memberId')?.toString() || null,
			tableId: formData.get('tableId')?.toString() || null,
			result: formData.get('result')?.toString() || null,
			weightKg: formData.get('weightKg')?.toString() || null,
			repairerName: formData.get('repairerName')?.toString().trim() || null,
			notes: formData.get('notes')?.toString().trim() || null
		};

		const parsed = quickRepairSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message, repairForm: raw });
		}

		const data = parsed.data;

		try {
			await recordRepair({
				sessionId,
				memberId: data.memberId || null,
				tableId: data.tableId || null,
				objectDescription: data.objectDescription,
				category: data.category,
				result: data.result || null,
				weightKg: data.weightKg?.toString() || null,
				repairerName: data.repairerName,
				notes: data.notes
			});
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message, repairForm: raw });
			}
			throw cause;
		}

		return { success: true, repairAdded: true };
	},

	addAttendance: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		await requireRepairSession(sessionId);

		const formData = await request.formData();
		const raw = {
			memberId: formData.get('memberId')?.toString() || '',
			role: formData.get('role')?.toString() || null
		};

		const parsed = attendanceSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message });
		}

		const result = await registerAttendance({
			sessionId,
			memberId: parsed.data.memberId,
			role: parsed.data.role,
			expectedType: 'repair'
		});
		if (!result.ok) return fail(400, { error: result.error });

		return { success: true, attendanceAdded: true };
	},

	removeAttendance: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		const formData = await request.formData();
		const attendanceId = parseInt(formData.get('attendanceId')?.toString() || '', 10);
		if (isNaN(attendanceId)) return fail(400, { error: 'ID invalide' });

		const removed = await unregisterAttendance(attendanceId, db, sessionId);
		if (!removed) return fail(404, { error: 'Participation introuvable dans cette séance' });
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'attendance.deleted',
			entityType: 'attendance',
			entityId: attendanceId,
			metadata: { sessionId }
		});
		return { success: true };
	},

	deleteRepair: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		const formData = await request.formData();
		const repairId = parseInt(formData.get('repairId')?.toString() || '', 10);
		if (isNaN(repairId)) return fail(400, { error: 'ID invalide' });

		const removed = await removeRepair(repairId, db, sessionId);
		if (!removed) return fail(404, { error: 'Réparation introuvable dans cette séance' });
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'repair.deleted',
			entityType: 'repair',
			entityId: repairId,
			metadata: { sessionId }
		});
		return { success: true };
	},

	// -------------------------------------------------------------------------
	// Tables de séance
	// -------------------------------------------------------------------------

	addTable: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		await requireRepairSession(sessionId);

		const formData = await request.formData();
		const raw = {
			name: formData.get('name')?.toString().trim() || '',
			notes: formData.get('notes')?.toString().trim() || null
		};

		const parsed = sessionTableSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message });
		}

		await db.insert(schema.sessionTables).values({
			sessionId,
			name: parsed.data.name,
			notes: parsed.data.notes
		});

		return { success: true, tableAdded: true };
	},

	/** Crée « Table 1 » … « Table N » ; les noms déjà présents ne sont pas recréés. */
	createDefaultTables: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		await requireRepairSession(sessionId);
		const formData = await request.formData();
		const count = Number(formData.get('count')?.toString() || '');

		try {
			const created = await createDefaultTables(sessionId, count, locals.user!);
			return { success: true, tablesCreated: created.length };
		} catch (cause) {
			if (cause instanceof BusinessRuleError) return fail(cause.status, { error: cause.message });
			throw cause;
		}
	},

	deleteTable: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		const formData = await request.formData();
		const tableId = parseInt(formData.get('tableId')?.toString() || '', 10);
		if (isNaN(tableId)) return fail(400, { error: 'ID invalide' });

		const deleted = await db
			.delete(schema.sessionTables)
			.where(
				and(eq(schema.sessionTables.id, tableId), eq(schema.sessionTables.sessionId, sessionId))
			)
			.returning({ id: schema.sessionTables.id });
		if (deleted.length === 0) return fail(404, { error: 'Table introuvable dans cette séance' });
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'session_table.deleted',
			entityType: 'session_table',
			entityId: tableId,
			metadata: { sessionId }
		});
		return { success: true };
	},

	assignTable: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		await requireRepairSession(sessionId);
		const formData = await request.formData();
		const raw = {
			attendanceId: formData.get('attendanceId')?.toString() || '',
			tableId: formData.get('tableId')?.toString() || null,
			tableRole: formData.get('tableRole')?.toString() || null
		};

		const parsed = tableAssignmentSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message });
		}

		const { attendanceId, tableId, tableRole } = parsed.data;
		if (tableId) await requireSessionTable(tableId, sessionId);

		// Validate tableRole against enum if provided
		if (tableRole && !tableRoleSchema.safeParse(tableRole).success) {
			return fail(400, { error: 'Rôle de table invalide' });
		}

		const updated = await db
			.update(schema.attendances)
			.set({
				tableId: tableId || null,
				tableRole: (tableRole || null) as 'responsable' | 'secondaire' | 'formation' | null
			})
			.where(
				and(eq(schema.attendances.id, attendanceId), eq(schema.attendances.sessionId, sessionId))
			)
			.returning({ id: schema.attendances.id });
		if (updated.length === 0) {
			return fail(404, { error: 'Participation introuvable dans cette séance' });
		}

		return { success: true, tableAssigned: true };
	},

	assignRepairToTable: async ({ request, params, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const sessionId = parseSessionId(params.id);
		await requireRepairSession(sessionId);
		const formData = await request.formData();
		const repairId = Number(formData.get('repairId'));
		const rawTableId = formData.get('tableId')?.toString() || null;
		const tableId = rawTableId ? Number(rawTableId) : null;

		if (!Number.isInteger(repairId) || repairId <= 0) {
			return fail(400, { error: 'ID réparation invalide' });
		}
		if (tableId !== null && (!Number.isInteger(tableId) || tableId <= 0)) {
			return fail(400, { error: 'ID table invalide' });
		}
		if (tableId) await requireSessionTable(tableId, sessionId);

		const updated = await db
			.update(schema.repairs)
			.set({ tableId, updatedAt: new Date() })
			.where(and(eq(schema.repairs.id, repairId), eq(schema.repairs.sessionId, sessionId)))
			.returning({ id: schema.repairs.id });
		if (updated.length === 0) {
			return fail(404, { error: 'Réparation introuvable dans cette séance' });
		}

		return { success: true, repairAssigned: true };
	}
};
