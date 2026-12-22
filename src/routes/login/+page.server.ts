import { fail, redirect } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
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

/**
 * Recherche le compte, crée le lien et l'envoie. Exécuté en tâche de fond :
 * la réponse HTTP ne dépend ni de l'existence du compte ni du temps d'envoi,
 * ce qui empêche d'énumérer les comptes par la réponse ou par la latence.
 */
async function sendLoginLink(email: string, redirectTo: string): Promise<void> {
	const [user] = await db
		.select()
		.from(schema.users)
		.where(sql`lower(${schema.users.email}) = ${email}`)
		.limit(1);
	if (!user || !user.active) return;

	const token = await createMagicLink(email, user.id);
	await sendMagicLinkEmail(email, token, user.name, redirectTo);
}

/** Messages affichés pour les erreurs renvoyées par /auth/verify (?error=…). */
const VERIFY_ERRORS: Record<string, string> = {
	missing_token: 'Le lien de connexion est incomplet. Demandez un nouveau lien.',
	invalid_token: 'Ce lien de connexion est invalide, expiré ou déjà utilisé. Demandez un nouveau lien.',
	unauthorized: "Ce compte n'est pas autorisé à se connecter. Contactez le bureau de l'association."
};

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) {
		redirect(303, '/admin');
	}
	const errorCode = url.searchParams.get('error');
	return {
		verifyError: errorCode && errorCode in VERIFY_ERRORS ? VERIFY_ERRORS[errorCode] : null,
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

		// Anti-énumération : recherche, création du lien et envoi en tâche de
		// fond (non attendue). Réponse identique, en temps quasi constant, que
		// le compte existe ou non ; les erreurs sont seulement journalisées.
		void sendLoginLink(email, redirectTo).catch((err) => {
			logger.error("Échec de l'envoi du lien de connexion", err);
		});

		return { success: true, email };
	}
};
