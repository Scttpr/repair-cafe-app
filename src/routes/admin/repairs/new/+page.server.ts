import { fail, redirect } from '@sveltejs/kit';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canRecordRepairs } from '$lib/server/roles';
import { recordRepair, resolveCo2SavedKg } from '$lib/server/services/repairs';
import { BusinessRuleError } from '$lib/server/services/errors';
import { getSetting } from '$lib/server/services/settings';
import { recordAuditLog } from '$lib/server/audit';
import { firstError, repairDetailsSchema } from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user, canRecordRepairs);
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
	const members = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname
		})
		.from(schema.members)
		.where(and(eq(schema.members.status, 'active'), isNull(schema.members.deletedAt)))
		.orderBy(asc(schema.members.lastname), asc(schema.members.firstname));

	return {
		sessions,
		tables,
		members,
		co2Factor: await getSetting('co2_factor_kg_per_kg', '1')
	};
};

function formValue(formData: FormData, key: string): string | null {
	const value = formData.get(key)?.toString().trim();
	return value ? value : null;
}

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;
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
			const repair = await recordRepair({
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
			await recordAuditLog({
				actorUserId: locals.user!.id,
				action: 'repair.created',
				entityType: 'repair',
				entityId: repair.id,
				metadata: { sessionId: data.sessionId ?? null, tableId: data.tableId ?? null }
			});
			redirect(303, `/admin/repairs/${repair.id}`);
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message, values: raw });
			}
			throw cause;
		}
	}
};
