import { fail } from '@sveltejs/kit';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { accueilLookupSchema, accueilSchema, firstError } from '$lib/validation';
import { clientIp, rateLimiter } from '$lib/server/rate-limit';
import { todayStr } from '$lib/dates';
import { createArrivalRequest, lookupArrivalEmail } from '$lib/server/services/accueil';
import { getSetting } from '$lib/server/services/settings';
import QRCode from 'qrcode';
import type { Actions, PageServerLoad } from './$types';

export interface AccueilRecap {
	firstname: string | null;
	requestId: number;
	expiresAt: string;
	qrCodeDataUrl: string;
	sessionDate: string | null;
	sessionLocation: string | null;
}

export const load: PageServerLoad = async () => {
	const today = todayStr();
	const [todaySession] = await db
		.select({
			id: schema.sessions.id,
			date: schema.sessions.date,
			startTime: schema.sessions.startTime,
			endTime: schema.sessions.endTime,
			location: schema.sessions.location,
			label: schema.sessions.label
		})
		.from(schema.sessions)
		.where(and(eq(schema.sessions.type, 'repair'), eq(schema.sessions.date, today)))
		.orderBy(asc(schema.sessions.startTime))
		.limit(1);

	const appUrl = process.env.APP_URL || 'http://localhost:3000';
	const accueilUrl = `${appUrl}/accueil`;
	const qrCodeDataUrl = await QRCode.toDataURL(accueilUrl, {
		width: 300,
		margin: 2,
		color: { dark: '#2d2e82', light: '#ffffff' }
	});

	return {
		today,
		todaySession: todaySession ?? null,
		qrCodeDataUrl,
		accueilUrl,
		requestKey: crypto.randomUUID(),
		// Montant habituel de cotisation, pour pré-remplir la déclaration du
		// visiteur (setting public par nature ; vide si non configuré).
		defaultCotisationAmount: await getSetting('default_membership_amount', '')
	};
};

export const actions: Actions = {
	/** Étape 1 : l'email détermine le scénario (nouveau / cotisation due / à jour). */
	lookup: async ({ request, getClientAddress }) => {
		if (!rateLimiter.allow(`accueil:lookup:${clientIp(getClientAddress)}`, 30, 10 * 60 * 1000)) {
			return fail(429, { error: 'Trop de recherches. Réessayez dans quelques minutes.' });
		}

		const formData = await request.formData();
		const parsed = accueilLookupSchema.safeParse({
			email: String(formData.get('email') ?? '')
				.trim()
				.toLowerCase()
		});
		if (!parsed.success) {
			return fail(400, { error: firstError(parsed) });
		}

		const lookup = await lookupArrivalEmail(parsed.data.email);
		return { lookup: { email: parsed.data.email, ...lookup } };
	},

	/** Soumission finale : toutes les étapes sont réunies, le serveur re-vérifie tout. */
	submit: async ({ request, getClientAddress }) => {
		if (!rateLimiter.allow(`accueil:submit:${clientIp(getClientAddress)}`, 20, 10 * 60 * 1000)) {
			return fail(429, { error: 'Trop de demandes. Réessayez dans quelques minutes.' });
		}

		const formData = await request.formData();
		const str = (key: string) => {
			const value = formData.get(key);
			if (value === null) return undefined;
			const normalized = String(value).trim();
			return normalized === '' ? undefined : normalized;
		};
		const raw = {
			clientRequestId: str('clientRequestId') ?? '',
			email: (str('email') ?? '').toLowerCase(),
			firstname: str('firstname'),
			lastname: str('lastname'),
			phoneMobile: str('phoneMobile'),
			address: str('address'),
			zip: str('zip'),
			town: str('town'),
			consentEmail: formData.get('consentEmail') === 'on',
			cotisationAmount: str('cotisationAmount'),
			cotisationPaymentMethod: str('cotisationPaymentMethod'),
			donAmount: str('donAmount'),
			donPaymentMethod: str('donPaymentMethod'),
			objectDescription: str('objectDescription') ?? '',
			category: str('category'),
			breakageDescription: str('breakageDescription')
		};

		const parsed = accueilSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: firstError(parsed), values: raw });
		}

		const result = await createArrivalRequest(parsed.data);
		if (!result.ok) {
			return fail(result.status, { error: result.error, values: raw });
		}

		const appUrl = process.env.APP_URL || 'http://localhost:3000';
		const validationUrl = `${appUrl}/admin/arrivals/${result.token}`;
		const qrCodeDataUrl = await QRCode.toDataURL(validationUrl, {
			width: 320,
			margin: 2,
			color: { dark: '#2d2e82', light: '#ffffff' }
		});
		const [session] = result.sessionId
			? await db
					.select({
						date: schema.sessions.date,
						location: schema.sessions.location
					})
					.from(schema.sessions)
					.where(eq(schema.sessions.id, result.sessionId))
					.limit(1)
			: [];

		const recap: AccueilRecap = {
			// Le prénom n'est restitué que s'il a été saisi dans le formulaire :
			// pour un membre reconnu, l'identité reste côté serveur.
			firstname: parsed.data.firstname ?? null,
			requestId: result.requestId,
			expiresAt: result.expiresAt.toISOString(),
			qrCodeDataUrl,
			sessionDate: session?.date ?? null,
			sessionLocation: session?.location ?? null
		};
		return { success: true, recap };
	}
};
