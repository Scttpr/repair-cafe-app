import { redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import {
	validateMagicLink,
	createSession,
	generateSessionToken,
	setSessionTokenCookie
} from '$lib/server/auth';
import { eq } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, cookies, locals }) => {
	const token = url.searchParams.get('token');
	const redirectParam = url.searchParams.get('redirect') || '/admin';
	// Open redirect : n'accepter que des chemins internes (commençant par / mais pas //)
	const redirectTo =
		redirectParam.startsWith('/') && !redirectParam.startsWith('//') ? redirectParam : '/admin';

	if (!token) {
		redirect(303, '/login?error=missing_token');
	}

	// Valider le magic link
	const magicLink = await validateMagicLink(token);

	if (!magicLink) {
		redirect(303, '/login?error=invalid_token');
	}

	// Trouver ou créer l'utilisateur
	let user = null;

	if (magicLink.userId) {
		const users = await db
			.select()
			.from(schema.users)
			.where(eq(schema.users.id, magicLink.userId))
			.limit(1);
		user = users[0] || null;
	}

	if (!user) {
		// Chercher par email
		const users = await db
			.select()
			.from(schema.users)
			.where(eq(schema.users.email, magicLink.email))
			.limit(1);
		user = users[0] || null;
	}

	if (!user || !user.active) {
		redirect(303, '/login?error=unauthorized');
	}

	// Créer la session
	const sessionToken = generateSessionToken();
	await createSession(sessionToken, user.id);

	const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
	setSessionTokenCookie(cookies, sessionToken, expiresAt);

	redirect(303, redirectTo);
};
