import { fail, redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import {
	peekMagicLink,
	validateMagicLink,
	createSession,
	generateSessionToken,
	setSessionTokenCookie,
	SESSION_DURATION
} from '$lib/server/auth';
import { eq, sql } from 'drizzle-orm';
import { safeInternalPath } from '$lib/server/tokens';
import type { Actions, PageServerLoad } from './$types';

/**
 * GET : page de confirmation, qui NE consomme PAS le lien. Les scanners de
 * liens (messageries, antivirus) ouvrent les URL en GET : seule l'action POST,
 * déclenchée par un clic, consomme le jeton et crée la session.
 */
export const load: PageServerLoad = async ({ url }) => {
	const token = url.searchParams.get('token');
	if (!token) {
		redirect(303, '/login?error=missing_token');
	}
	if (!(await peekMagicLink(token))) {
		redirect(303, '/login?error=invalid_token');
	}
	return {
		token,
		redirectTo: safeInternalPath(url.searchParams.get('redirect'))
	};
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		const formData = await request.formData();
		const token = formData.get('token')?.toString();
		const redirectTo = safeInternalPath(formData.get('redirect')?.toString() ?? null);

		if (!token) {
			return fail(400, { error: 'missing_token' });
		}

		const magicLink = await validateMagicLink(token);
		if (!magicLink) {
			redirect(303, '/login?error=invalid_token');
		}

		// Trouver l'utilisateur (par identifiant, sinon par email)
		let user: typeof schema.users.$inferSelect | undefined;
		if (magicLink.userId) {
			[user] = await db
				.select()
				.from(schema.users)
				.where(eq(schema.users.id, magicLink.userId))
				.limit(1);
		}
		if (!user) {
			[user] = await db
				.select()
				.from(schema.users)
				.where(sql`lower(${schema.users.email}) = ${magicLink.email.toLowerCase()}`)
				.limit(1);
		}
		if (!user || !user.active) {
			redirect(303, '/login?error=unauthorized');
		}

		const sessionToken = generateSessionToken();
		await createSession(sessionToken, user.id);
		setSessionTokenCookie(cookies, sessionToken, new Date(Date.now() + SESSION_DURATION));

		redirect(303, redirectTo);
	}
};
