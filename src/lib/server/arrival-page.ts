import { error, fail, type Actions } from '@sveltejs/kit';
import { and, asc, eq, gte } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import {
	arrivalRejectSchema,
	arrivalValidationSchema,
	firstError,
	sessionTableSchema
} from '$lib/validation';
import { assertAuthorized, authorize } from '$lib/server/guards';
import {
	defaultMembershipDates,
	getArrivalRequest,
	presentArrivalRequest,
	rejectArrivalRequest,
	validateArrivalRequest,
	type ArrivalRef
} from '$lib/server/services/accueil';
import { ensureSessionTable } from '$lib/server/services/session-tables';
import { BusinessRuleError } from '$lib/server/services/errors';
import {
	findMemberByEmail,
	findPossibleDuplicates,
	getMembershipEnd
} from '$lib/server/services/members';
import { getDefaultMembershipAmount } from '$lib/server/services/settings';
import { generateCerfaForDonation } from '$lib/server/cerfa';
import { sendCerfaEmail } from '$lib/server/email';
import { todayStr } from '$lib/dates';
import { logger } from '$lib/server/logger';
import type { User } from '$lib/server/db/schema';

/**
 * Logique commune des pages de validation d'accueil : par token
 * (/admin/arrivals/[token], QR scanné) et par identifiant
 * (/admin/arrivals/requests/[id], depuis la liste). Les deux routes ne
 * diffèrent que par la manière de désigner la demande.
 */

export async function loadArrivalPage(ref: ArrivalRef, user: User | null | undefined) {
	assertAuthorized(user);
	const request = await getArrivalRequest(ref);
	if (!request) error(404, 'Demande introuvable');

	const today = todayStr();
	const sessions = await db
		.select()
		.from(schema.sessions)
		.where(and(eq(schema.sessions.type, 'repair'), gte(schema.sessions.date, today)))
		.orderBy(asc(schema.sessions.date), asc(schema.sessions.startTime));
	const tables = await db
		.select({
			id: schema.sessionTables.id,
			sessionId: schema.sessionTables.sessionId,
			name: schema.sessionTables.name
		})
		.from(schema.sessionTables)
		.innerJoin(schema.sessions, eq(schema.sessionTables.sessionId, schema.sessions.id))
		.where(and(eq(schema.sessions.type, 'repair'), gte(schema.sessions.date, today)))
		.orderBy(asc(schema.sessionTables.name));

	const matchedMember = request.status === 'pending' ? await findMemberByEmail(request.email) : null;
	// Alerte anti-doublon : sans correspondance exacte, repère les fiches
	// proches (coquille d'email, réinscription avec un autre email) pour que
	// l'accueil vérifie avant de créer une nouvelle fiche.
	const possibleDuplicates =
		request.status === 'pending' && !matchedMember
			? await findPossibleDuplicates(request.email, request.firstname, request.lastname)
			: [];
	const membershipEndsAt = matchedMember
		? await getMembershipEnd(matchedMember.id, matchedMember.membershipEndsAt)
		: null;
	const cotisationAjour = Boolean(membershipEndsAt && membershipEndsAt >= today);
	const defaults = await defaultMembershipDates();
	const defaultAmount = await getDefaultMembershipAmount();

	return {
		request: presentArrivalRequest(request),
		sessions,
		tables,
		matchedMember: matchedMember
			? {
					id: matchedMember.id,
					firstname: matchedMember.firstname,
					lastname: matchedMember.lastname,
					membershipEndsAt,
					cotisationAjour,
					deletedAt: matchedMember.deletedAt
				}
			: null,
		possibleDuplicates,
		defaults,
		defaultAmount
	};
}

export type ArrivalPageData = Awaited<ReturnType<typeof loadArrivalPage>>;

function formString(formData: FormData, key: string): string | undefined {
	const value = formData.get(key);
	if (value === null) return undefined;
	const normalized = String(value).trim();
	return normalized === '' ? undefined : normalized;
}

/**
 * Actions communes (validate, reject, createTable). `resolveRef` extrait la
 * référence de la demande des paramètres de la route (404 si invalide).
 */
export function createArrivalActions(
	resolveRef: (params: Record<string, string>) => ArrivalRef
): Actions {
	return {
		validate: async ({ request, params, locals }) => {
			const denied = authorize(locals.user);
			if (denied) return denied;
			const ref = resolveRef(params);
			const formData = await request.formData();
			const raw = {
				sessionId: formString(formData, 'sessionId') ?? '',
				tableId: formString(formData, 'tableId') ?? '',
				firstname: formString(formData, 'firstname') ?? '',
				lastname: formString(formData, 'lastname') ?? '',
				email: (formString(formData, 'email') ?? '').toLowerCase(),
				phoneMobile: formString(formData, 'phoneMobile'),
				address: formString(formData, 'address'),
				zip: formString(formData, 'zip'),
				town: formString(formData, 'town'),
				consentEmail: formData.get('consentEmail') === 'on',
				cotisationAmount: formString(formData, 'cotisationAmount'),
				cotisationPaymentMethod: formString(formData, 'cotisationPaymentMethod'),
				cotisationStartDate: formString(formData, 'cotisationStartDate') ?? '',
				cotisationEndDate: formString(formData, 'cotisationEndDate') ?? '',
				cotisationPaymentDate: formString(formData, 'cotisationPaymentDate'),
				donAmount: formString(formData, 'donAmount'),
				donPaymentMethod: formString(formData, 'donPaymentMethod'),
				donAddress: formString(formData, 'donAddress'),
				donZip: formString(formData, 'donZip'),
				donTown: formString(formData, 'donTown'),
				objectDescription: formString(formData, 'objectDescription') ?? '',
				category: formString(formData, 'category'),
				breakageDescription: formString(formData, 'breakageDescription'),
				notes: formString(formData, 'notes')
			};
			const parsed = arrivalValidationSchema.safeParse(raw);
			if (!parsed.success) {
				return fail(400, { error: firstError(parsed), values: raw });
			}

			const result = await validateArrivalRequest(ref, parsed.data, locals.user!);
			if (!result.ok) {
				return fail(result.status, { error: result.error, values: raw });
			}

			let cerfaNumber: number | null = null;
			let cerfaEmailSent = false;
			let warning: string | null = null;
			if (result.donationId && result.donAmount !== null) {
				try {
					const cerfa = await generateCerfaForDonation(result.donationId, {
						actorUserId: locals.user!.id
					});
					cerfaNumber = cerfa.cerfaNumber;
					if (result.donorEmail) {
						try {
							await sendCerfaEmail(result.donorEmail, cerfa.data, cerfa.pdfBuffer);
							cerfaEmailSent = true;
						} catch (emailError) {
							logger.error('Échec envoi reçu fiscal après validation QR', emailError);
							warning = 'Le reçu est généré, mais son envoi par email a échoué.';
						}
					}
				} catch (cerfaError) {
					logger.error('Échec génération reçu fiscal après validation QR', cerfaError);
					warning = "L'accueil est validé, mais le reçu fiscal n'a pas pu être généré.";
				}
			}

			return {
				success: true,
				validated: true,
				memberId: result.memberId,
				repairId: result.repairId,
				sessionId: result.sessionId,
				tableId: result.tableId,
				cerfaNumber,
				cerfaEmailSent,
				warning
			};
		},

		reject: async ({ request, params, locals }) => {
			const denied = authorize(locals.user);
			if (denied) return denied;
			const ref = resolveRef(params);
			const formData = await request.formData();
			const parsed = arrivalRejectSchema.safeParse({ reason: formString(formData, 'reason') ?? '' });
			if (!parsed.success) return fail(400, { error: firstError(parsed) });

			const result = await rejectArrivalRequest(ref, parsed.data.reason, locals.user!);
			if (!result.ok) return fail(result.status, { error: result.error });
			return { success: true, rejected: true };
		},

		/** Création rapide d'une table dans la séance choisie, sans quitter la page. */
		createTable: async ({ request, locals }) => {
			const denied = authorize(locals.user);
			if (denied) return denied;
			const formData = await request.formData();
			const sessionId = Number(formString(formData, 'sessionId'));
			if (!Number.isInteger(sessionId) || sessionId <= 0) {
				return fail(400, { error: 'Séance requise pour créer une table' });
			}
			const parsed = sessionTableSchema.safeParse({
				name: formString(formData, 'name') ?? '',
				notes: null
			});
			if (!parsed.success) return fail(400, { error: firstError(parsed) });
			try {
				const table = await ensureSessionTable(sessionId, parsed.data.name, locals.user!);
				return { success: true, tableCreated: true, createdTableId: table.id };
			} catch (cause) {
				if (cause instanceof BusinessRuleError) return fail(cause.status, { error: cause.message });
				throw cause;
			}
		}
	};
}
