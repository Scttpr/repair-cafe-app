import { fail } from '@sveltejs/kit';
import { eq, asc } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { authorize } from '$lib/server/guards';
import { canManageSettings } from '$lib/server/roles';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	// Seuls les admins accèdent aux paramètres
	if (!locals.user || !canManageSettings(locals.user.role)) {
		return {
			forbidden: true as const,
			settings: {
				association: [],
				cerfa: [],
				membership: [],
				session: []
			},
			users: []
		};
	}

	const settingsRows = await db.select().from(schema.settings).orderBy(asc(schema.settings.key));
	const usersList = await db.select().from(schema.users).orderBy(asc(schema.users.name));

	// Regrouper les settings par catégorie
	const settings = {
		association: settingsRows.filter((s) => s.key.startsWith('assoc_')),
		cerfa: settingsRows.filter((s) => s.key.startsWith('cerfa_')),
		membership: settingsRows.filter((s) => s.key.startsWith('default_membership')),
		session: settingsRows.filter((s) => s.key.startsWith('default_session'))
	};

	return { settings, users: usersList, forbidden: false as const };
};

export const actions: Actions = {
	updateSettings: async ({ request, locals }) => {
		const denied = authorize(locals.user, canManageSettings, 'Droits admin requis');
		if (denied) return denied;

		const formData = await request.formData();
		const updates: { key: string; value: string }[] = [];

		for (const [key, value] of formData.entries()) {
			if (key.startsWith('setting_')) {
				const settingKey = key.replace('setting_', '');
				updates.push({ key: settingKey, value: value.toString() });
			}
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

		return { success: true, settingsUpdated: true };
	},

	addUser: async ({ request, locals }) => {
		const denied = authorize(locals.user, canManageSettings, 'Droits admin requis');
		if (denied) return denied;

		const formData = await request.formData();
		const email = formData.get('email')?.toString().trim().toLowerCase() || '';
		const name = formData.get('name')?.toString().trim() || '';
		const role = formData.get('role')?.toString() || 'viewer';

		if (!email || !name) {
			return fail(400, { error: 'Email et nom requis' });
		}

		if (!['admin', 'treasurer', 'volunteer', 'viewer'].includes(role)) {
			return fail(400, { error: 'Rôle invalide' });
		}

		try {
			await db.insert(schema.users).values({
				email,
				name,
				role: role as 'admin' | 'treasurer' | 'volunteer' | 'viewer',
				active: true
			});
			return { success: true, userAdded: true };
		} catch {
			return fail(400, { error: 'Un utilisateur avec cet email existe déjà' });
		}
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
