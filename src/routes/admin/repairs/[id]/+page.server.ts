import { error, fail } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canRecordRepairs } from '$lib/server/roles';
import { assignRepairer } from '$lib/server/services/repairs';
import { repairAssignSchema } from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	assertAuthorized(locals.user, canRecordRepairs);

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
		.where(eq(schema.members.status, 'active'))
		.orderBy(asc(schema.members.lastname));

	// Filtrer côté serveur sur les rôles habilités à réparer
	const availableRepairers = repairers.filter((m) =>
		['volunteer', 'board', 'admin'].includes(m.role)
	);

	return {
		repair,
		repairers: availableRepairers
	};
};

export const actions: Actions = {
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

		await assignRepairer(repairId, { repairerMemberId, repairerName });

		return { success: true, assigned: true };
	}
};
