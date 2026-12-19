import { fail } from '@sveltejs/kit';
import { gte, asc, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { inscriptionSchema, firstError } from '$lib/validation';
import { clientIp, rateLimiter } from '$lib/server/rate-limit';
import { todayStr } from '$lib/dates';
import { registerForSession } from '$lib/server/services/inscription';
import { notifySessionConfirmation } from '$lib/server/services/notifications';
import { sendSessionConfirmationEmail } from '$lib/server/email';
import { logger } from '$lib/server/logger';
import QRCode from 'qrcode';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const today = todayStr();

	// Séances et formations à venir, avec nombre d'inscrits pour les jauges
	const upcomingSessions = await db
		.select({
			id: schema.sessions.id,
			date: schema.sessions.date,
			startTime: schema.sessions.startTime,
			endTime: schema.sessions.endTime,
			location: schema.sessions.location,
			label: schema.sessions.label,
			type: schema.sessions.type,
			trainerName: schema.sessions.trainerName,
			maxParticipants: schema.sessions.maxParticipants,
			registeredCount: sql<number>`(SELECT count(*)::int FROM ${schema.attendances} WHERE ${schema.attendances.sessionId} = ${schema.sessions.id})`
		})
		.from(schema.sessions)
		.where(gte(schema.sessions.date, today))
		.orderBy(asc(schema.sessions.date))
		.limit(20);

	const appUrl = process.env.APP_URL || 'http://localhost:3000';
	const inscriptionUrl = `${appUrl}/inscription`;
	const qrCodeDataUrl = await QRCode.toDataURL(inscriptionUrl, {
		width: 300,
		margin: 2,
		color: { dark: '#2d2e82', light: '#ffffff' }
	});

	const preselectedSession = url.searchParams.get('session');

	return {
		sessions: upcomingSessions,
		qrCodeDataUrl,
		inscriptionUrl,
		preselectedSession: preselectedSession ? parseInt(preselectedSession, 10) : null
	};
};

export const actions: Actions = {
	default: async ({ request, getClientAddress }) => {
		const formData = await request.formData();

		const raw = {
			firstname: String(formData.get('firstname') ?? '').trim(),
			lastname: String(formData.get('lastname') ?? '').trim(),
			email: String(formData.get('email') ?? '').trim().toLowerCase(),
			sessionId: String(formData.get('sessionId') ?? ''),
			objectDescription: String(formData.get('objectDescription') ?? '').trim() || undefined,
			category: String(formData.get('category') ?? '').trim() || undefined,
			consentEmail: formData.get('consentEmail') === 'on',
			notes: String(formData.get('notes') ?? '').trim() || undefined
		};

		const parsed = inscriptionSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: firstError(parsed), values: raw });
		}

		// Rate limiting après parsing pour renvoyer values en cas de 429
		// (contrat attendu par la page pour réafficher le formulaire).
		if (!rateLimiter.allow(`inscription:${clientIp(getClientAddress)}`, 10, 10 * 60 * 1000)) {
			return fail(429, {
				error: 'Trop de requêtes. Réessayez dans quelques minutes.',
				values: raw
			});
		}

		const data = parsed.data;

		// Logique métier (séance, jauge, membre, participation, fiche objet)
		// dans le service registerForSession — transaction atomique.
		const result = await registerForSession(data);

		if (!result.ok) {
			return fail(400, { error: result.error, values: raw });
		}

		let confirmationEmail: 'sent' | 'duplicate' | 'failed' | null = null;
		let emailWarning: string | null = null;
		if (result.consentEmail) {
			try {
				confirmationEmail = await notifySessionConfirmation(
					{
						attendanceId: result.attendanceId,
						email: result.email,
						firstname: result.firstname,
						sessionDate: result.sessionDate,
						sessionLocation: result.sessionLocation,
						sessionLabel: result.sessionLabel,
						isTraining: result.isTraining
					},
					sendSessionConfirmationEmail
				);
			} catch (error) {
				confirmationEmail = 'failed';
				emailWarning = 'Inscription enregistrée, mais le email de confirmation n’a pas pu être envoyé.';
				logger.error('Échec email confirmation inscription', error);
			}
		}

		return {
			success: true,
			firstname: result.firstname,
			sessionDate: result.sessionDate,
			sessionLocation: result.sessionLocation,
			sessionLabel: result.sessionLabel,
			isTraining: result.isTraining,
			confirmationEmail,
			emailWarning
		};
	}
};
