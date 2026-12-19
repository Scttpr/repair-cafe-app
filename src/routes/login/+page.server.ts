import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { createMagicLink } from '$lib/server/auth';
import { sendMagicLinkEmail } from '$lib/server/email';
import { clientIp, rateLimiter } from '$lib/server/rate-limit';
import { logger } from '$lib/server/logger';
import { safeInternalPath } from '$lib/server/tokens';
import type { Actions, PageServerLoad } from './$types';

const emailSchema = z.string().email('Adresse email invalide').min(1, 'Email requis');

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) {
		redirect(303, '/admin');
	}
	return {
		redirect: safeInternalPath(url.searchParams.get('redirect'))
	};
};

export const actions: Actions = {
	request: async ({ request, getClientAddress }) => {
		const formData = await request.formData();
		const email = String(formData.get('email') || '').toLowerCase().trim();
		const redirectTo = safeInternalPath(formData.get('redirect')?.toString() ?? null);

		// Validation
		const parsed = emailSchema.safeParse(email);
		if (!parsed.success) {
			return fail(400, {
				error: parsed.error.issues[0].message,
				email
			});
		}

		// Rate limiting anti email-bombing : par email et par IP
		const ip = clientIp(getClientAddress);
		if (!rateLimiter.allow(`login:email:${email}`, 5, 15 * 60 * 1000)) {
			return fail(429, {
				error: 'Trop de demandes pour cette adresse. Réessayez dans quelques minutes.',
				email
			});
		}
		if (!rateLimiter.allow(`login:ip:${ip}`, 30, 15 * 60 * 1000)) {
			return fail(429, {
				error: 'Trop de demandes. Réessayez dans quelques minutes.',
				email
			});
		}

		// Chercher l'utilisateur
		const users = await db
			.select()
			.from(schema.users)
			.where(eq(schema.users.email, email))
			.limit(1);

		const user = users[0];

		// Pour des raisons de sécurité, on affiche le même message
		// que l'utilisateur existe ou non
		if (!user || !user.active) {
			// On fait semblant d'envoyer pour ne pas révéler quels emails existent
			return { success: true, email };
		}

		// Créer le magic link
		const token = await createMagicLink(email, user.id);

		// Envoyer l'email
		try {
			await sendMagicLinkEmail(email, token, user.name, redirectTo);
		} catch (err) {
			logger.error(`Échec envoi email de connexion à ${email}`, err);
			return fail(500, {
				error: "Erreur lors de l'envoi de l'email. Veuillez réessayer.",
				email
			});
		}

		return { success: true, email };
	}
};
