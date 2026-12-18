import { sequence } from '@sveltejs/kit/hooks';
import type { Handle } from '@sveltejs/kit';
import { redirect } from '@sveltejs/kit';
import {
	validateSessionToken,
	setSessionTokenCookie,
	deleteSessionTokenCookie
} from '$lib/server/auth';

// Charge la session utilisateur depuis le cookie
const handleSession: Handle = async ({ event, resolve }) => {
	const token = event.cookies.get('session');

	if (!token) {
		event.locals.user = null;
		event.locals.session = null;
		return resolve(event);
	}

	const { session, user } = await validateSessionToken(token);

	if (session === null) {
		deleteSessionTokenCookie(event.cookies);
		event.locals.user = null;
		event.locals.session = null;
		return resolve(event);
	}

	setSessionTokenCookie(event.cookies, token, session.expiresAt);
	event.locals.user = user;
	event.locals.session = session;

	return resolve(event);
};

// Protection des routes
const handleProtection: Handle = async ({ event, resolve }) => {
	const { url } = event;
	const isAdminRoute = url.pathname.startsWith('/admin');

	if (isAdminRoute && !event.locals.user) {
		redirect(303, `/login?redirect=${encodeURIComponent(url.pathname)}`);
	}

	if (url.pathname === '/login' && event.locals.user) {
		redirect(303, '/admin');
	}

	return resolve(event);
};

export const handle = sequence(handleSession, handleProtection);
