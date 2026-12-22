import { fail } from '@sveltejs/kit';
import { eq, asc, isNull } from 'drizzle-orm';
import { db, withTransaction } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { recordAuditLog } from '$lib/server/audit';
import {
	assertNotLastActiveAccount,
	isAccountEligible
} from '$lib/server/services/accounts';
import { validateSettingValue } from '$lib/server/services/settings';
import { BusinessRuleError, isUniqueViolation } from '$lib/server/services/errors';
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
	'assoc_object',
	'cerfa_prefix',
	'default_membership_amount',
	'default_membership_duration_months',
	'default_session_location',
	'default_session_start',
	'default_session_end',
	'co2_factor_kg_per_kg'
]);

/** Clés de la section « Informations de l'association » (affichées même sans ligne en base). */
const ASSOCIATION_KEYS = [
	'assoc_name',
	'assoc_legal_name',
	'assoc_address',
	'assoc_zip',
	'assoc_town',
	'assoc_email',
	'assoc_siret',
	'assoc_rna'
];

/** Clés de la section « Reçus fiscaux » (affichées même sans ligne en base). */
const CERFA_KEYS = ['cerfa_prefix', 'assoc_object'];

/** Paramètres éditables connus, dans l'ordre voulu ; valeur vide si la ligne n'existe pas encore. */
function knownSettings(keys: string[], rows: { key: string; value: string | null }[]) {
	const byKey = new Map(rows.map((r) => [r.key, r.value]));
	return keys.map((key) => ({ key, value: byKey.get(key) ?? '' }));
}

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user);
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
			status: schema.members.status,
			deletedAt: schema.members.deletedAt
		})
		.from(schema.members)
		.where(isNull(schema.members.deletedAt))
		.orderBy(asc(schema.members.lastname));

	const membersById = new Map(membersList.map((m) => [m.id, m]));
	const linkedMemberIds = new Set(
		usersList.map((u) => u.memberId).filter((id): id is number => id !== null)
	);

	// Règle d'accès : seuls les membres du bureau actifs sans compte peuvent en recevoir un.
	const eligibleMembers = membersList
		.filter((m) => isAccountEligible(m) && !linkedMemberIds.has(m.id))
		.map(({ id, firstname, lastname, email }) => ({ id, firstname, lastname, email }));

	// Regrouper les settings par catégorie
	const settings = {
		association: knownSettings(ASSOCIATION_KEYS, settingsRows),
		cerfa: knownSettings(CERFA_KEYS, settingsRows),
		membership: settingsRows.filter((s) => s.key.startsWith('default_membership')),
		session: settingsRows.filter(
			(s) => s.key.startsWith('default_session') || s.key === 'co2_factor_kg_per_kg'
		)
	};

	return {
		settings,
		users: usersList.map((u) => {
			const member = u.memberId ? (membersById.get(u.memberId) ?? null) : null;
			return {
				...u,
				member,
				// Fiche archivée (absente de membersById) ou plus éligible : compte non réactivable.
				memberEligible: member ? isAccountEligible(member) : false
			};
		}),
		eligibleMembers
	};
};

export const actions: Actions = {
	updateSettings: async ({ request, locals }) => {
		const denied = authorize(locals.user);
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
			const invalid = validateSettingValue(settingKey, normalized);
			if (invalid) return fail(400, { error: invalid });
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
		const denied = authorize(locals.user);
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

		// Règle d'accès : seul un membre du bureau actif obtient un compte.
		if (!isAccountEligible(member)) {
			return fail(403, {
				error: 'Seuls les membres du bureau actifs peuvent avoir un compte'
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
		const email = (emailInput || member.email || '').trim().toLowerCase();
		const name = nameInput || `${member.firstname} ${member.lastname}`.trim();

		if (!email) {
			return fail(400, { error: 'Email requis : la fiche membre n’en renseigne pas' });
		}
		if (!name) {
			return fail(400, { error: 'Nom requis' });
		}

		try {
			await withTransaction(db, async (tx) => {
				// Revérifie l'éligibilité sous verrou : une modification concurrente
				// de la fiche (retrait du bureau) est sérialisée avec la création.
				const [locked] = await tx
					.select()
					.from(schema.members)
					.where(eq(schema.members.id, memberId))
					.limit(1)
					.for('update');
				if (!locked || !isAccountEligible(locked)) {
					throw new BusinessRuleError(
						'Seuls les membres du bureau actifs peuvent avoir un compte',
						403
					);
				}
				const [inserted] = await tx
					.insert(schema.users)
					.values({ email, name, memberId, active: true })
					.returning({ id: schema.users.id });
				await recordAuditLog(
					{
						actorUserId: locals.user!.id,
						action: 'user.created',
						entityType: 'user',
						entityId: inserted.id,
						metadata: { memberId }
					},
					tx
				);
			});
		} catch (err) {
			if (err instanceof BusinessRuleError) return fail(err.status, { error: err.message });
			// Unicité : email (insensible à la casse) ou fiche déjà liée à un compte.
			if (isUniqueViolation(err)) {
				return fail(400, { error: 'Un utilisateur avec cet email ou cette fiche existe déjà' });
			}
			throw err;
		}

		return { success: true, userAdded: true };
	},

	toggleUser: async ({ request, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const formData = await request.formData();
		const userId = parseInt(formData.get('userId')?.toString() || '', 10);
		const active = formData.get('active') === 'true';

		if (isNaN(userId)) return fail(400, { error: 'ID invalide' });

		// Ne pas se désactiver soi-même (authorize garantit locals.user non null)
		if (userId === locals.user?.id && !active) {
			return fail(400, { error: 'Vous ne pouvez pas désactiver votre propre compte' });
		}

		try {
			await withTransaction(db, async (tx) => {
				const [target] = await tx
					.select()
					.from(schema.users)
					.where(eq(schema.users.id, userId))
					.limit(1)
					.for('update');
				if (!target) throw new BusinessRuleError('Utilisateur introuvable', 404);
				if (target.active === active) return;

				if (active) {
					// Le compte suit la fiche : pas de réactivation sans fiche du bureau active.
					const [member] = target.memberId
						? await tx
								.select()
								.from(schema.members)
								.where(eq(schema.members.id, target.memberId))
								.limit(1)
								.for('update')
						: [];
					if (!member) {
						throw new BusinessRuleError(
							'Liez d’abord ce compte à une fiche membre du bureau active.',
							409
						);
					}
					if (!isAccountEligible(member)) {
						throw new BusinessRuleError(
							'La fiche liée n’est plus celle d’un membre du bureau actif : impossible d’activer ce compte.',
							409
						);
					}
				} else {
					await assertNotLastActiveAccount(userId, tx);
				}

				await tx
					.update(schema.users)
					.set({ active, updatedAt: new Date() })
					.where(eq(schema.users.id, userId));
				await recordAuditLog(
					{
						actorUserId: locals.user!.id,
						action: active ? 'user.activated' : 'user.deactivated',
						entityType: 'user',
						entityId: userId,
						metadata: active ? { memberId: target.memberId } : { reason: 'manual' }
					},
					tx
				);
			});
		} catch (err) {
			if (err instanceof BusinessRuleError) return fail(err.status, { error: err.message });
			throw err;
		}

		return { success: true };
	},

	/** Lie un compte historique (sans fiche) à une fiche du bureau active sans compte. */
	linkMember: async ({ request, locals }) => {
		const denied = authorize(locals.user);
		if (denied) return denied;

		const formData = await request.formData();
		const userId = parseInt(formData.get('userId')?.toString() || '', 10);
		const memberId = parseInt(formData.get('memberId')?.toString() || '', 10);
		if (isNaN(userId)) return fail(400, { error: 'ID invalide' });
		if (isNaN(memberId)) return fail(400, { error: 'Sélectionnez une fiche membre' });

		try {
			await withTransaction(db, async (tx) => {
				const [target] = await tx
					.select()
					.from(schema.users)
					.where(eq(schema.users.id, userId))
					.limit(1)
					.for('update');
				if (!target) throw new BusinessRuleError('Utilisateur introuvable', 404);
				if (target.memberId !== null) {
					throw new BusinessRuleError('Ce compte est déjà lié à une fiche membre', 409);
				}

				const [member] = await tx
					.select()
					.from(schema.members)
					.where(eq(schema.members.id, memberId))
					.limit(1)
					.for('update');
				if (!member || !isAccountEligible(member)) {
					throw new BusinessRuleError(
						'Seule une fiche de membre du bureau active peut être liée à un compte',
						400
					);
				}

				await tx
					.update(schema.users)
					.set({ memberId, updatedAt: new Date() })
					.where(eq(schema.users.id, userId));
				await recordAuditLog(
					{
						actorUserId: locals.user!.id,
						action: 'user.linked',
						entityType: 'user',
						entityId: userId,
						metadata: { memberId }
					},
					tx
				);
			});
		} catch (err) {
			if (err instanceof BusinessRuleError) return fail(err.status, { error: err.message });
			if (isUniqueViolation(err)) {
				return fail(400, { error: 'Cette fiche est déjà liée à un autre compte' });
			}
			throw err;
		}

		return { success: true, userLinked: true };
	}
};
