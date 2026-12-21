import { error, fail } from '@sveltejs/kit';
import { and, asc, eq, gte } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { arrivalRejectSchema, arrivalValidationSchema, firstError } from '$lib/validation';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canManageFinances, canManageMembers, canRecordRepairs } from '$lib/server/roles';
import {
	defaultMembershipDates,
	getArrivalRequestByToken,
	presentArrivalRequest,
	rejectArrivalRequest,
	validateArrivalRequest
} from '$lib/server/services/accueil';
import { findMemberByEmail, findPossibleDuplicates, getMembershipEnd } from '$lib/server/services/members';
import { getSetting } from '$lib/server/services/settings';
import { generateCerfaForDonation } from '$lib/server/cerfa';
import { sendCerfaEmail } from '$lib/server/email';
import { todayStr } from '$lib/dates';
import { logger } from '$lib/server/logger';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	assertAuthorized(locals.user, canRecordRepairs);
	const request = await getArrivalRequestByToken(params.token);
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

	const canFinance = canManageFinances(locals.user!.role);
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
	const defaults = canFinance ? await defaultMembershipDates() : null;
	const defaultAmount = canFinance
		? await getSetting('default_membership_amount', '10.00')
		: null;
	const requiresFinance = Boolean(
		request.cotisationAmount || request.donAmount || !matchedMember || !cotisationAjour
	);

	return {
		request: presentArrivalRequest(request, canFinance),
		sessions,
		tables,
		matchedMember: matchedMember
			? {
					id: matchedMember.id,
					firstname: matchedMember.firstname,
					lastname: matchedMember.lastname,
					membershipEndsAt: canFinance ? membershipEndsAt : null,
					cotisationAjour: canFinance ? cotisationAjour : null,
					deletedAt: matchedMember.deletedAt
				}
			: null,
		possibleDuplicates,
		defaults,
		defaultAmount,
		canFinance,
		canReactivateMember: canManageMembers(locals.user!.role),
		requiresFinance
	};
};

function formString(formData: FormData, key: string): string | undefined {
	const value = formData.get(key);
	if (value === null) return undefined;
	const normalized = String(value).trim();
	return normalized === '' ? undefined : normalized;
}

export const actions: Actions = {
	validate: async ({ request, params, locals }) => {
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;
		const formData = await request.formData();
		// Sans accès financier, ces dates techniques ne sont ni affichées ni
		// sérialisées dans le load ; le schéma les exige encore pour valider.
		const validationDateDefaults = canManageFinances(locals.user!.role)
			? null
			: await defaultMembershipDates();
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
			cotisationStartDate:
				formString(formData, 'cotisationStartDate') ?? validationDateDefaults?.startDate ?? '',
			cotisationEndDate:
				formString(formData, 'cotisationEndDate') ?? validationDateDefaults?.endDate ?? '',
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

		const result = await validateArrivalRequest(params.token, parsed.data, locals.user!);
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
		const denied = authorize(locals.user, canRecordRepairs);
		if (denied) return denied;
		const formData = await request.formData();
		const parsed = arrivalRejectSchema.safeParse({ reason: formString(formData, 'reason') ?? '' });
		if (!parsed.success) return fail(400, { error: firstError(parsed) });

		const result = await rejectArrivalRequest(params.token, parsed.data.reason, locals.user!);
		if (!result.ok) return fail(result.status, { error: result.error });
		return { success: true, rejected: true };
	}
};
