import { error, fail } from '@sveltejs/kit';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { authorize } from '$lib/server/guards';
import { canRecordRepairs } from '$lib/server/roles';
import {
	assignRepairer,
	resolveCo2SavedKg,
	updateRepair
} from '$lib/server/services/repairs';
import { BusinessRuleError } from '$lib/server/services/errors';
import { getSetting } from '$lib/server/services/settings';
import { recordAuditLog } from '$lib/server/audit';
import { firstError, repairAssignSchema, repairDetailsSchema } from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const repairId = parseInt(params.id, 10);
	if (isNaN(repairId)) error(404, 'Réparation introuvable');

	// Fiche réparation avec membre et séance liés
	const [repair] = await db
		.select({
			id: schema.repairs.id,
			objectDescription: schema.repairs.objectDescription,
			category: schema.repairs.category,
			breakageDescription: schema.repairs.breakageDescription,
			result: schema.repairs.result,
			weightKg: schema.repairs.weightKg,
			co2SavedKg: schema.repairs.co2SavedKg,
			repairerMemberId: schema.repairs.repairerMemberId,
			repairerName: schema.repairs.repairerName,
			tableId: schema.repairs.tableId,
			resolutionNotes: schema.repairs.resolutionNotes,
			notes: schema.repairs.notes,
			createdAt: schema.repairs.createdAt,
			memberId: schema.members.id,
			memberFirstname: schema.members.firstname,
			memberLastname: schema.members.lastname,
			memberEmail: schema.members.email,
			sessionId: schema.sessions.id,
			sessionDate: schema.sessions.date,
			sessionLocation: schema.sessions.location,
			sessionLabel: schema.sessions.label
		})
		.from(schema.repairs)
		.leftJoin(schema.members, eq(schema.repairs.memberId, schema.members.id))
		.leftJoin(schema.sessions, eq(schema.repairs.sessionId, schema.sessions.id))
		.where(eq(schema.repairs.id, repairId))
		.limit(1);

	if (!repair) error(404, 'Réparation introuvable');

	// Réparateurs potentiels : membres actifs avec rôle bénévole, bureau ou admin
	const repairers = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			role: schema.members.role
		})
		.from(schema.members)
		.where(and(eq(schema.members.status, 'active'), isNull(schema.members.deletedAt)))
		.orderBy(asc(schema.members.lastname));

	// Filtrer côté serveur sur les rôles habilités à réparer
	const availableRepairers = repairers.filter((m) =>
		['volunteer', 'board', 'admin'].includes(m.role)
	);

	const sessions = await db
		.select()
		.from(schema.sessions)
		.where(eq(schema.sessions.type, 'repair'))
		.orderBy(desc(schema.sessions.date), asc(schema.sessions.startTime))
		.limit(100);
	const tables = await db
		.select({
			id: schema.sessionTables.id,
			sessionId: schema.sessionTables.sessionId,
			name: schema.sessionTables.name
		})
		.from(schema.sessionTables)
		.innerJoin(schema.sessions, eq(schema.sessionTables.sessionId, schema.sessions.id))
		.where(eq(schema.sessions.type, 'repair'))
		.orderBy(asc(schema.sessionTables.name));

	return {
		repair,
		repairers: availableRepairers,
		members: repairers,
		sessions,
		tables,
		co2Factor: await getSetting('co2_factor_kg_per_kg', '1')
	};
};

function formValue(formData: FormData, key: string): string | null {
	const value = formData.get(key)?.toString().trim();
	return value ? value : null;
}

export const actions: Actions = {
	update: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;
		const repairId = Number(params.id);
		if (!Number.isInteger(repairId) || repairId <= 0) error(404, 'Réparation introuvable');
		const formData = await request.formData();
		const raw = {
			objectDescription: formValue(formData, 'objectDescription') ?? '',
			category: formValue(formData, 'category'),
			memberId: formValue(formData, 'memberId'),
			sessionId: formValue(formData, 'sessionId'),
			tableId: formValue(formData, 'tableId'),
			breakageDescription: formValue(formData, 'breakageDescription'),
			result: formValue(formData, 'result'),
			resolutionNotes: formValue(formData, 'resolutionNotes'),
			weightKg: formValue(formData, 'weightKg'),
			co2SavedKg: formValue(formData, 'co2SavedKg'),
			repairerName: formValue(formData, 'repairerName'),
			notes: formValue(formData, 'notes')
		};
		const parsed = repairDetailsSchema.safeParse(raw);
		if (!parsed.success) return fail(400, { error: firstError(parsed), values: raw });
		const data = parsed.data;

		try {
			const weightKg = data.weightKg?.toString() ?? null;
			const co2SavedKg = await resolveCo2SavedKg(
				weightKg,
				data.co2SavedKg?.toString() ?? null
			);
			const updated = await updateRepair(repairId, {
				sessionId: data.sessionId ?? null,
				memberId: data.memberId ?? null,
				tableId: data.tableId ?? null,
				objectDescription: data.objectDescription,
				category: data.category ?? null,
				breakageDescription: data.breakageDescription ?? null,
				result: data.result ?? null,
				resolutionNotes: data.resolutionNotes ?? null,
				weightKg,
				co2SavedKg,
				repairerName: data.repairerName ?? null,
				notes: data.notes ?? null
			});
			if (!updated) error(404, 'Réparation introuvable');
			await recordAuditLog({
				actorUserId: locals.user!.id,
				action: 'repair.updated',
				entityType: 'repair',
				entityId: repairId,
				metadata: { sessionId: data.sessionId ?? null, tableId: data.tableId ?? null }
			});
			return { success: true, updated: true };
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message, values: raw });
			}
			throw cause;
		}
	},

	assign: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;

		const repairId = parseInt(params.id, 10);
		if (isNaN(repairId)) error(404, 'Réparation introuvable');

		const formData = await request.formData();
		const raw = {
			repairerMemberId: formData.get('repairerMemberId')?.toString() || null,
			repairerName: formData.get('repairerName')?.toString().trim() || null
		};

		const parsed = repairAssignSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message });
		}

		const { repairerMemberId, repairerName } = parsed.data;

		try {
			await assignRepairer(repairId, { repairerMemberId, repairerName });
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message });
			}
			throw cause;
		}

		return { success: true, assigned: true };
	}
};
