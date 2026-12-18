import { error, fail, redirect } from '@sveltejs/kit';
import { eq, asc } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { authorize } from '$lib/server/guards';
import { canModerateSessions, canRecordRepairs } from '$lib/server/roles';
import { recordRepair, removeRepair } from '$lib/server/services/repairs';
import {
	attendanceSchema,
	quickRepairSchema,
	sessionTableSchema,
	tableAssignmentSchema,
	tableRoleSchema
} from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const sessionId = parseInt(params.id, 10);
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
		.where(eq(schema.members.status, 'active'))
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
	addRepair: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const sessionId = parseInt(params.id, 10);
		if (isNaN(sessionId)) error(404, 'Séance introuvable');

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

		return { success: true, repairAdded: true };
	},

	addAttendance: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const sessionId = parseInt(params.id, 10);
		if (isNaN(sessionId)) error(404, 'Séance introuvable');

		const formData = await request.formData();
		const raw = {
			memberId: formData.get('memberId')?.toString() || '',
			role: formData.get('role')?.toString() || null
		};

		const parsed = attendanceSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message });
		}

		await db
			.insert(schema.attendances)
			.values({
				sessionId,
				memberId: parsed.data.memberId,
				role: parsed.data.role
			})
			.onConflictDoNothing();

		return { success: true, attendanceAdded: true };
	},

	removeAttendance: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const formData = await request.formData();
		const attendanceId = parseInt(formData.get('attendanceId')?.toString() || '', 10);
		if (isNaN(attendanceId)) return fail(400, { error: 'ID invalide' });

		await db.delete(schema.attendances).where(eq(schema.attendances.id, attendanceId));
		return { success: true };
	},

	deleteRepair: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canModerateSessions);
		if (denied) return denied;

		const formData = await request.formData();
		const repairId = parseInt(formData.get('repairId')?.toString() || '', 10);
		if (isNaN(repairId)) return fail(400, { error: 'ID invalide' });

		await removeRepair(repairId);
		return { success: true };
	},

	// -------------------------------------------------------------------------
	// Tables de séance
	// -------------------------------------------------------------------------

	addTable: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const sessionId = parseInt(params.id, 10);
		if (isNaN(sessionId)) error(404, 'Séance introuvable');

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

	deleteTable: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canModerateSessions);
		if (denied) return denied;

		const formData = await request.formData();
		const tableId = parseInt(formData.get('tableId')?.toString() || '', 10);
		if (isNaN(tableId)) return fail(400, { error: 'ID invalide' });

		await db.delete(schema.sessionTables).where(eq(schema.sessionTables.id, tableId));
		return { success: true };
	},

	assignTable: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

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

		// Validate tableRole against enum if provided
		if (tableRole && !tableRoleSchema.safeParse(tableRole).success) {
			return fail(400, { error: 'Rôle de table invalide' });
		}

		await db
			.update(schema.attendances)
			.set({
				tableId: tableId || null,
				tableRole: (tableRole || null) as 'responsable' | 'secondaire' | 'formation' | null
			})
			.where(eq(schema.attendances.id, attendanceId));

		return { success: true, tableAssigned: true };
	},

	assignRepairToTable: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const formData = await request.formData();
		const repairId = parseInt(formData.get('repairId')?.toString() || '', 10);
		const tableId = formData.get('tableId')?.toString() || null;

		if (isNaN(repairId)) return fail(400, { error: 'ID réparation invalide' });

		await db
			.update(schema.repairs)
			.set({ tableId: tableId ? parseInt(tableId, 10) : null })
			.where(eq(schema.repairs.id, repairId));

		return { success: true, repairAssigned: true };
	}
};
