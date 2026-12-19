import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { assertAuthorized } from '$lib/server/guards';
import { canRecordRepairs } from '$lib/server/roles';
import { clientIp, rateLimiter } from '$lib/server/rate-limit';
import type { Actions, PageServerLoad } from './$types';

const tokenSchema = z.string().regex(/^[a-z2-7]{52}$/, 'Token QR invalide');

export const load: PageServerLoad = async ({ locals }) => {
	assertAuthorized(locals.user, canRecordRepairs);
	return {};
};

function extractToken(input: string): string | null {
	const value = input.trim();
	if (tokenSchema.safeParse(value).success) return value;

	try {
		const appUrl = new URL(process.env.APP_URL || 'http://localhost:3000');
		const url = new URL(value, appUrl);
		if (url.origin !== appUrl.origin) return null;
		const match = url.pathname.match(/^\/admin\/arrivals\/([a-z2-7]{52})\/?$/);
		return match?.[1] ?? null;
	} catch {
		return null;
	}
}

export const actions: Actions = {
	default: async ({ request, locals, getClientAddress }) => {
		assertAuthorized(locals.user, canRecordRepairs);
		if (!rateLimiter.allow(`arrival:scan:${clientIp(getClientAddress)}`, 60, 10 * 60 * 1000)) {
			return fail(429, { error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
		}
		const formData = await request.formData();
		const token = extractToken(String(formData.get('tokenOrUrl') ?? ''));
		if (!token) return fail(400, { error: 'Scannez ou collez un QR code de demande valide.' });
		redirect(303, `/admin/arrivals/${token}`);
	}
};
