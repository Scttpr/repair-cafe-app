import { fail } from '@sveltejs/kit';
import { eq, asc, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { appRoleForMember, canManageSettings } from '$lib/server/roles';
import { recordAuditLog } from '$lib/server/audit';
import type { Actions, PageServerLoad } from './$types';

const EDITABLE_SETTINGS = new Set([
	'assoc_name',
	'assoc_legal_name',
	'assoc_address',
	'assoc_zip',
	'assoc_town',
	'assoc_email',
	'assoc_siret',
	'assoc_rna',
	'cerfa_prefix',
	'default_membership_amount',
	'default_membership_duration_months',
	'default_session_location',
	'default_session_start',
	'default_session_end',
	'co2_factor_kg_per_kg'
]);

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user, canManageSettings, 'Droits admin requis');
	const settingsRows = await db.select().from(schema.settings).orderBy(asc(schema.settings.key));
	const usersList = await db.select().from(schema.users).orderBy(asc(schema.users.name));

	// Fiches membres non supprimées : lien compte ↔ membre et candidats à un compte.
	const membersList = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			email: schema.members.email,
			role: schema.members.role,
			status: schema.members.status
		})
		.from(schema.members)
		.where(isNull(schema.members.deletedAt))
		.orderBy(asc(schema.members.lastname));

	const membersById = new Map(membersList.map((m) => [m.id, m]));
	const linkedMemberIds = new Set(
		usersList.map((u) => u.memberId).filter((id): id is number => id !== null)
	);

	// Règle d'accès : seuls les membres du bureau actifs sans compte peuvent en recevoir un.
	const eligibleMembers = membersList.filter(
		(m) => m.role === 'board' && m.status === 'active' && !linkedMemberIds.has(m.id)
	);

	// Regrouper les settings par catégorie
	const settings = {
		association: settingsRows.filter((s) => s.key.startsWith('assoc_')),
		cerfa: settingsRows.filter((s) => s.key.startsWith('cerfa_')),
		membership: settingsRows.filter((s) => s.key.startsWith('default_membership')),
		session: settingsRows.filter(
			(s) => s.key.startsWith('default_session') || s.key === 'co2_factor_kg_per_kg'
		)
	};

	return {
		settings,
		users: usersList.map((u) => ({
			...u,
			member: u.memberId ? (membersById.get(u.memberId) ?? null) : null
		})),
		eligibleMembers
	};
};

export const actions: Actions = {
	updateSettings: async ({ request, locals }) => {
		const denied = authorize(locals.user, canManageSettings, 'Droits admin requis');
		if (denied) return denied;

		const formData = await request.formData();
		const updates: { key: string; value: string }[] = [];

		for (const [key, value] of formData.entries()) {
			if (!key.startsWith('setting_')) continue;
			const settingKey = key.replace('setting_', '');
			if (!EDITABLE_SETTINGS.has(settingKey)) {
				return fail(400, { error: `Paramètre non éditable : ${settingKey}` });
			}
			const normalized = value.toString().trim();
			if (
				(settingKey === 'default_membership_amount' &&
					(!Number.isFinite(Number(normalized)) || Number(normalized) <= 0)) ||
				(settingKey === 'co2_factor_kg_per_kg' &&
					(!Number.isFinite(Number(normalized)) || Number(normalized) < 0))
			) {
				return fail(400, { error: `Valeur numérique invalide pour ${settingKey}` });
			}
			if (
				settingKey === 'default_membership_duration_months' &&
				(!Number.isInteger(Number(normalized)) || Number(normalized) <= 0)
			) {
				return fail(400, { error: 'Durée d’adhésion invalide' });
			}
			if (
				['default_session_start', 'default_session_end'].includes(settingKey) &&
				!/^([01]\d|2[0-3]):[0-5]\d$/.test(normalized)
			) {
				return fail(400, { error: `Heure invalide pour ${settingKey}` });
			}
			updates.push({ key: settingKey, value: normalized });
		}

		for (const update of updates) {
			await db
				.insert(schema.settings)
				.values({ key: update.key, value: update.value, updatedAt: new Date() })
				.onConflictDoUpdate({
					target: schema.settings.key,
					set: { value: update.value, updatedAt: new Date() }
				});
		}
		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'settings.updated',
			entityType: 'settings',
			entityId: 'association',
			metadata: { keys: updates.map((update) => update.key) }
		});

		return { success: true, settingsUpdated: true };
	},

	addUser: async ({ request, locals }) => {
		const denied = authorize(locals.user, canManageSettings, 'Droits admin requis');
		if (denied) return denied;

		const formData = await request.formData();
		const memberId = parseInt(formData.get('memberId')?.toString() || '', 10);
		const emailInput = formData.get('email')?.toString().trim().toLowerCase() || '';
		const nameInput = formData.get('name')?.toString().trim() || '';

		if (isNaN(memberId)) {
			return fail(400, { error: 'Sélectionnez une fiche membre' });
		}

		const [member] = await db
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, memberId))
			.limit(1);

		if (!member || member.deletedAt) {
			return fail(400, { error: 'Fiche membre introuvable' });
		}

		// Règle d'accès : seul un membre du bureau actif obtient un compte, administrateur.
		const role = appRoleForMember(member.role);
		if (!role || member.status !== 'active') {
			return fail(403, {
				error: 'Seuls les membres du bureau actifs peuvent avoir un compte administrateur'
			});
		}

		const [existingAccount] = await db
			.select({ id: schema.users.id })
			.from(schema.users)
			.where(eq(schema.users.memberId, memberId))
			.limit(1);

		if (existingAccount) {
			return fail(400, { error: 'Ce membre a déjà un compte utilisateur' });
		}

		// Email et nom repris de la fiche membre si les champs sont laissés vides.
		const email = emailInput || member.email || '';
		const name = nameInput || `${member.firstname} ${member.lastname}`.trim();

		if (!email) {
			return fail(400, { error: 'Email requis : la fiche membre n’en renseigne pas' });
		}
		if (!name) {
			return fail(400, { error: 'Nom requis' });
		}

		const inserted = await db
			.insert(schema.users)
			.values({ email, name, role, memberId, active: true })
			.returning({ id: schema.users.id })
			.catch(() => null);

		if (!inserted || !inserted[0]) {
			return fail(400, { error: 'Un utilisateur avec cet email existe déjà' });
		}

		await recordAuditLog({
			actorUserId: locals.user!.id,
			action: 'user.created',
			entityType: 'user',
			entityId: inserted[0].id,
			metadata: { memberId, role }
		});

		return { success: true, userAdded: true };
	},

	toggleUser: async ({ request, locals }) => {
		const denied = authorize(locals.user, canManageSettings, 'Droits admin requis');
		if (denied) return denied;

		const formData = await request.formData();
		const userId = parseInt(formData.get('userId')?.toString() || '', 10);
		const active = formData.get('active') === 'true';

		if (isNaN(userId)) return fail(400, { error: 'ID invalide' });

		// Ne pas se désactiver soi-même (authorize garantit locals.user non null)
		if (userId === locals.user?.id && !active) {
			return fail(400, { error: 'Vous ne pouvez pas désactiver votre propre compte' });
		}

		await db
			.update(schema.users)
			.set({ active, updatedAt: new Date() })
			.where(eq(schema.users.id, userId));

		return { success: true };
	}
};
