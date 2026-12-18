import { fail } from '@sveltejs/kit';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { accueilLookupSchema, accueilSchema, firstError } from '$lib/validation';
import { generateCerfaForDonation } from '$lib/server/cerfa';
import { sendCerfaEmail } from '$lib/server/email';
import { clientIp, rateLimiter } from '$lib/server/rate-limit';
import { logger } from '$lib/server/logger';
import { todayStr, addMonths } from '$lib/dates';
import { buildLookup } from '$lib/server/services/members';
import { getSetting } from '$lib/server/services/settings';
import { registerArrival, type AccueilRecap } from '$lib/server/services/accueil';
import QRCode from 'qrcode';
import type { Actions, PageServerLoad } from './$types';

// Types partagés avec la page (import type côté client), défini dans les services.
export type { LookupResult } from '$lib/server/services/members';
export type { AccueilRecap } from '$lib/server/services/accueil';

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

export const load: PageServerLoad = async () => {
	const today = todayStr();

	// Séance Repair Café en cours aujourd'hui (pour rattacher les fiches objet)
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

	const defaultAmount = await getSetting('default_membership_amount', '10.00');
	const durationMonths = parseInt(
		await getSetting('default_membership_duration_months', '12'),
		10
	);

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
		defaultMembershipAmount: defaultAmount,
		defaultMembershipDurationMonths: Number.isNaN(durationMonths) ? 12 : durationMonths,
		defaultEndDate: addMonths(today, Number.isNaN(durationMonths) ? 12 : durationMonths),
		qrCodeDataUrl,
		accueilUrl
	};
};

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export const actions: Actions = {
	// Étape 1 : identifier le visiteur (email + nom)
	lookup: async ({ request, getClientAddress }) => {
		// Rate limiting généreux : à la permanence, les visiteurs partagent l'IP du lieu.
		if (!rateLimiter.allow(`accueil:lookup:${clientIp(getClientAddress)}`, 120, 10 * 60 * 1000)) {
			return fail(429, { error: 'Trop de requêtes. Réessayez dans quelques minutes.' });
		}

		const formData = await request.formData();
		const raw = {
			email: String(formData.get('email') ?? '')
				.trim()
				.toLowerCase(),
			lastname: String(formData.get('lastname') ?? '').trim()
		};

		const parsed = accueilLookupSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: firstError(parsed), values: raw });
		}

		const lookup = await buildLookup(parsed.data.email, parsed.data.lastname);
		return { lookup, values: raw };
	},

	// Étape finale : tout est re-dérivé côté serveur depuis email + nom.
	// Le client ne fournit jamais d'identifiant de membre : impossible de
	// usurper une fiche en modifiant les champs cachés.
	// La logique métier (membre, cotisation, don, fiche objet, présence) est
	// dans le service registerArrival ; ici : parsing, validation, puis
	// reçu fiscal / email / QR code après commit.
	submit: async ({ request, getClientAddress }) => {
		if (!rateLimiter.allow(`accueil:submit:${clientIp(getClientAddress)}`, 60, 10 * 60 * 1000)) {
			return fail(429, { error: 'Trop de requêtes. Réessayez dans quelques minutes.' });
		}

		const formData = await request.formData();

		const str = (key: string) => {
			const v = formData.get(key);
			if (v === null) return undefined;
			const s = String(v).trim();
			return s === '' ? undefined : s;
		};

		const raw = {
			email: (str('email') ?? '').toLowerCase(),
			lastname: str('lastname') ?? '',
			firstname: str('firstname'),
			phoneMobile: str('phoneMobile'),
			address: str('address'),
			zip: str('zip'),
			town: str('town'),
			consentEmail: formData.get('consentEmail') === 'on',
			cotisationAmount: str('cotisationAmount'),
			cotisationPaymentMethod: str('cotisationPaymentMethod'),
			donAmount: str('donAmount'),
			donPaymentMethod: str('donPaymentMethod'),
			donAddress: str('donAddress'),
			donZip: str('donZip'),
			donTown: str('donTown'),
			objectDescription: str('objectDescription') ?? '',
			category: str('category'),
			breakageDescription: str('breakageDescription'),
			view: str('view')
		};

		// Contexte d'identification pour réafficher la bonne étape en cas d'erreur
		const lookup =
			raw.email && raw.lastname ? await buildLookup(raw.email, raw.lastname) : null;
		const failWith = (error: string, status = 400) =>
			fail(status, { error, values: raw, lookup });

		const parsed = accueilSchema.safeParse(raw);
		if (!parsed.success) {
			return failWith(firstError(parsed));
		}
		const data = parsed.data;
		const today = todayStr();
		const year = parseInt(today.slice(0, 4), 10);

		// Toutes les écritures (membre, cotisation, don, fiche objet, présence)
		// sont atomiques dans le service : une erreur métier annule tout.
		const result = await registerArrival(data);

		if (!result.ok) {
			return failWith(result.error);
		}

		// --- Reçu fiscal + email (après commit) ------------------------------
		// Un échec ne bloque pas l'enregistrement (le reçu reste disponible
		// dans l'admin, renvoi possible par le trésorier).
		let don: AccueilRecap['don'] = null;

		if (result.donationId !== null && result.donAmount !== null) {
			let cerfaNumber: number | null = null;
			let cerfaEmailSent = false;
			try {
				const cerfa = await generateCerfaForDonation(result.donationId);
				cerfaNumber = cerfa.cerfaNumber;
				try {
					await sendCerfaEmail(
						data.email,
						`${result.member.firstname} ${result.member.lastname}`,
						result.donAmount,
						cerfaNumber,
						year,
						cerfa.pdfBuffer
					);
					cerfaEmailSent = true;
				} catch (err) {
					logger.error("Échec envoi reçu fiscal (accueil)", err);
				}
			} catch (err) {
				logger.error('Échec génération reçu fiscal (accueil)', err);
			}

			don = { amount: result.donAmount, cerfaNumber, cerfaEmailSent };
		}

		// QR code pointant vers la fiche objet pour attribution à une table (réparateur)
		const appUrl = process.env.APP_URL || 'http://localhost:3000';
		const repairUrl = `${appUrl}/admin/repairs/${result.repairId}`;
		const repairQrCodeDataUrl = await QRCode.toDataURL(repairUrl, {
			width: 300,
			margin: 2,
			color: { dark: '#2d2e82', light: '#ffffff' }
		});

		const recap: AccueilRecap = {
			firstname: result.member.firstname,
			lastname: result.member.lastname,
			email: data.email,
			isNew: result.isNew,
			cotisationAdded: result.cotisationAdded,
			cotisationAmount: result.cotisationAmount,
			membershipEndsAt: result.membershipEndsAt,
			don,
			objectDescription: data.objectDescription,
			category: data.category ?? null,
			sessionDate: result.todaySession?.date ?? null,
			sessionLocation: result.todaySession?.location ?? null,
			repairId: result.repairId,
			repairQrCodeDataUrl
		};

		return { success: true, recap };
	}
};
