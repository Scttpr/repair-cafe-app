import { and, asc, desc, eq, gte, ne, sql } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { addMonths, todayStr } from '$lib/dates';
import { normName } from '$lib/text';
import type { AccueilInput, ArrivalValidationInput } from '$lib/validation';
import { hashOpaqueToken } from '$lib/server/tokens';
import { createArrivalToken } from '$lib/server/arrival-tokens';
import { recordAuditLog } from '$lib/server/audit';
import { findMemberByEmail, getMembershipEnd } from './members';
import { getSetting } from './settings';
import { recordMembership } from './memberships';
import { recordRepair } from './repairs';
import { BusinessRuleError } from './errors';

const ARRIVAL_TTL_MS = 24 * 60 * 60 * 1000;
/** Fenêtre d'affichage des demandes clôturées dans la liste admin. */
const RECENT_ARRIVALS_DAYS = 7;

/**
 * Adresse du dernier don d'un membre : la fiche membre ne conserve pas
 * d'adresse postale, seul le don (reçu fiscal) en porte une.
 */
async function findLastDonorAddress(
	memberId: number,
	database: DbOrTx
): Promise<{ address: string; zip: string; town: string } | null> {
	const [last] = await database
		.select({
			address: schema.donations.donorAddress,
			zip: schema.donations.donorZip,
			town: schema.donations.donorTown
		})
		.from(schema.donations)
		.where(eq(schema.donations.memberId, memberId))
		.orderBy(desc(schema.donations.donationDate), desc(schema.donations.id))
		.limit(1);
	if (!last?.address || !last.zip || !last.town) return null;
	return { address: last.address, zip: last.zip, town: last.town };
}

/**
 * Désigne une demande d'accueil : par token (QR scanné, jamais stocké en clair)
 * ou par identifiant (liste admin). Une chaîne seule est un token.
 */
export type ArrivalRef = string | { token: string } | { id: number };

function arrivalRefCondition(ref: ArrivalRef) {
	if (typeof ref === 'string') return eq(schema.arrivalRequests.tokenHash, hashOpaqueToken(ref));
	if ('token' in ref) return eq(schema.arrivalRequests.tokenHash, hashOpaqueToken(ref.token));
	return eq(schema.arrivalRequests.id, ref.id);
}

interface CreatedArrivalRequest {
	ok: true;
	requestId: number;
	token: string;
	expiresAt: Date;
	sessionId: number | null;
	duplicate: boolean;
}

type CreateArrivalResult =
	| CreatedArrivalRequest
	| { ok: false; error: string; status: number };

/**
 * Étape 1 du parcours public : l'email seul détermine le scénario suivi.
 * La réponse est volontairement minimale (ni identité, ni dates) pour limiter
 * l'énumération de membres ; l'accueil vérifie l'identité de vive voix lors
 * du scan du QR.
 */
type AccueilEmailLookup = { status: 'new' } | { status: 'known'; cotisationAjour: boolean };

export async function lookupArrivalEmail(
	email: string,
	database: DbOrTx = db
): Promise<AccueilEmailLookup> {
	const member = await findMemberByEmail(email, database);
	if (!member) return { status: 'new' };
	const end = await getMembershipEnd(member.id, member.membershipEndsAt, database);
	return { status: 'known', cotisationAjour: end !== null && end >= todayStr() };
}

/**
 * Enregistre uniquement une demande en attente. Aucune fiche membre, cotisation,
 * donation, réparation ou présence n'est créée avant la validation authentifiée.
 *
 * Identité : lorsque l'email correspond à une fiche membre, celle-ci fait foi
 * (prénom, nom et coordonnées recopiés) et toute identité déclarée
 * dans le formulaire est ignorée — un visiteur ne peut pas usurper une fiche
 * connue. Pour un email inconnu, prénom et nom sont exigés.
 */
export async function createArrivalRequest(
	data: AccueilInput,
	database: DbOrTx = db
): Promise<CreateArrivalResult> {
	const clientRequestId = data.clientRequestId;
	const expiresAt = new Date(Date.now() + ARRIVAL_TTL_MS);
	const isOwnTransaction = database === db;

	try {
		return await withTransaction(database, async (tx) => {
			const token = await createArrivalToken(clientRequestId, tx);
			const tokenHash = hashOpaqueToken(token);
			const [duplicate] = await tx
				.select()
				.from(schema.arrivalRequests)
				.where(eq(schema.arrivalRequests.clientRequestId, clientRequestId))
				.limit(1);
			if (duplicate) {
				return {
					ok: true as const,
					requestId: duplicate.id,
					token,
					expiresAt: duplicate.expiresAt,
					sessionId: duplicate.sessionId,
					duplicate: true
				};
			}

			const member = await findMemberByEmail(data.email, tx);
			let identity: {
				firstname: string;
				lastname: string;
				phoneMobile: string | null;
				town: string | null;
			};
			if (member) {
				identity = {
					firstname: member.firstname,
					lastname: member.lastname,
					phoneMobile: member.phoneMobile,
					town: member.town
				};
			} else {
				if (!data.firstname || !data.lastname) {
					throw new BusinessRuleError('Prénom et nom requis pour une première visite', 400);
				}
				identity = {
					firstname: data.firstname,
					lastname: data.lastname,
					phoneMobile: data.phoneMobile ?? null,
					town: data.town ?? null
				};
			}

			// Adresse du reçu fiscal : uniquement avec un don. Pour un membre connu
			// qui ne la ressaisit pas, on reprend celle de son dernier don.
			let donorAddress: { donAddress: string; donZip: string; donTown: string } | null = null;
			if (data.donAmount) {
				const previous = member ? await findLastDonorAddress(member.id, tx) : null;
				donorAddress = {
					donAddress: data.donAddress || previous?.address || '',
					donZip: data.donZip || previous?.zip || '',
					donTown: data.donTown || previous?.town || ''
				};
			}

			const today = todayStr();
			const [session] = await tx
				.select({ id: schema.sessions.id })
				.from(schema.sessions)
				.where(and(eq(schema.sessions.type, 'repair'), eq(schema.sessions.date, today)))
				.orderBy(asc(schema.sessions.startTime))
				.limit(1);

			const [request] = await tx
				.insert(schema.arrivalRequests)
				.values({
					clientRequestId,
					tokenHash,
					sessionId: session?.id ?? null,
					...identity,
					email: data.email.toLowerCase(),
					cotisationAmount: data.cotisationAmount?.toString() ?? null,
					// Un moyen de paiement n'a de sens qu'avec un montant déclaré.
					cotisationPaymentMethod: data.cotisationAmount
						? (data.cotisationPaymentMethod ?? null)
						: null,
					donAmount: data.donAmount?.toString() ?? null,
					donPaymentMethod: data.donAmount ? (data.donPaymentMethod ?? null) : null,
					donAddress: donorAddress?.donAddress || null,
					donZip: donorAddress?.donZip || null,
					donTown: donorAddress?.donTown || null,
					objectDescription: data.objectDescription,
					category: data.category ?? null,
					breakageDescription: data.breakageDescription ?? null,
					expiresAt
				})
				.returning({ id: schema.arrivalRequests.id });

			return {
				ok: true as const,
				requestId: request.id,
				token,
				expiresAt,
				sessionId: session?.id ?? null,
				duplicate: false
			};
		});
	} catch (error: unknown) {
		if (isOwnTransaction && error instanceof BusinessRuleError) {
			return { ok: false, error: error.message, status: error.status };
		}
		if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
			const [existing] = await database
				.select()
				.from(schema.arrivalRequests)
				.where(eq(schema.arrivalRequests.clientRequestId, clientRequestId))
				.limit(1);
			if (existing) {
				const token = await createArrivalToken(clientRequestId, database);
				return {
					ok: true,
					requestId: existing.id,
					token,
					expiresAt: existing.expiresAt,
					sessionId: existing.sessionId,
					duplicate: true
				};
			}
		}
		throw error;
	}
}

/**
 * Réservé aux routes admin : le token brut n'est jamais stocké en base.
 * Une demande périmée encore « pending » est marquée expirée au passage.
 */
export async function getArrivalRequest(
	ref: ArrivalRef,
	database: DbOrTx = db
): Promise<typeof schema.arrivalRequests.$inferSelect | null> {
	const [request] = await database
		.select()
		.from(schema.arrivalRequests)
		.where(arrivalRefCondition(ref))
		.limit(1);
	if (!request) return null;

	if (request.status === 'pending' && request.expiresAt.getTime() <= Date.now()) {
		await database
			.update(schema.arrivalRequests)
			.set({ status: 'expired', updatedAt: new Date() })
			.where(
				and(
					eq(schema.arrivalRequests.id, request.id),
					eq(schema.arrivalRequests.status, 'pending')
				)
			);
		return { ...request, status: 'expired' };
	}
	return request;
}

export function getArrivalRequestByToken(token: string, database: DbOrTx = db) {
	return getArrivalRequest({ token }, database);
}

/**
 * Liste admin : demandes en attente non expirées (les plus anciennes d'abord,
 * ce sont celles qui attendent depuis le plus longtemps), puis demandes
 * clôturées (validées, refusées, expirées) des derniers jours, récentes d'abord.
 */
export async function listArrivalRequests(database: DbOrTx = db) {
	await expirePendingArrivalRequests(database);
	const columns = {
		id: schema.arrivalRequests.id,
		status: schema.arrivalRequests.status,
		firstname: schema.arrivalRequests.firstname,
		lastname: schema.arrivalRequests.lastname,
		objectDescription: schema.arrivalRequests.objectDescription,
		createdAt: schema.arrivalRequests.createdAt,
		updatedAt: schema.arrivalRequests.updatedAt,
		expiresAt: schema.arrivalRequests.expiresAt
	};
	const pending = await database
		.select(columns)
		.from(schema.arrivalRequests)
		.where(eq(schema.arrivalRequests.status, 'pending'))
		.orderBy(asc(schema.arrivalRequests.createdAt));
	const recent = await database
		.select(columns)
		.from(schema.arrivalRequests)
		.where(
			and(
				ne(schema.arrivalRequests.status, 'pending'),
				gte(schema.arrivalRequests.updatedAt, new Date(Date.now() - RECENT_ARRIVALS_DAYS * 86_400_000))
			)
		)
		.orderBy(desc(schema.arrivalRequests.updatedAt));
	return { pending, recent };
}

/**
 * Données sérialisables pour la page de validation. La ligne DB complète ne
 * doit jamais être retournée au navigateur : elle contient le hash du token
 * et l'identifiant client.
 */
export function presentArrivalRequest(request: typeof schema.arrivalRequests.$inferSelect) {
	return {
		id: request.id,
		status: request.status,
		sessionId: request.sessionId,
		firstname: request.firstname,
		lastname: request.lastname,
		email: request.email,
		phoneMobile: request.phoneMobile,
		town: request.town,
		objectDescription: request.objectDescription,
		category: request.category,
		breakageDescription: request.breakageDescription,
		expiresAt: request.expiresAt,
		createdAt: request.createdAt,
		validatedAt: request.validatedAt,
		rejectionReason: request.rejectionReason,
		memberId: request.memberId,
		repairId: request.repairId,
		tableId: request.tableId,
		cotisationAmount: request.cotisationAmount,
		cotisationPaymentMethod: request.cotisationPaymentMethod,
		donAmount: request.donAmount,
		donPaymentMethod: request.donPaymentMethod,
		donAddress: request.donAddress,
		donZip: request.donZip,
		donTown: request.donTown
	};
}

type ValidateArrivalResult =
	| {
			ok: true;
			requestId: number;
			memberId: number;
			repairId: number;
			donationId: number | null;
			donAmount: number | null;
			donorEmail: string | null;
			donorName: string;
			sessionId: number;
			tableId: number;
	  }
	| { ok: false; error: string; status: number };

/** Utilisateur authentifié qui valide ou refuse l'accueil (tout compte a tous les droits). */
interface ArrivalActor {
	id: number;
}

/** Verrouille la fiche correspondante et refuse les doublons d'email insensibles à la casse. */
async function lockMemberByEmail(
	email: string,
	tx: DbOrTx
): Promise<typeof schema.members.$inferSelect | null> {
	const rows = await tx
		.select()
		.from(schema.members)
		.where(sql`lower(${schema.members.email}) = ${email.trim().toLowerCase()}`)
		.limit(2)
		.for('update');
	if (rows.length > 1) {
		throw new BusinessRuleError(
			'Plusieurs fiches membres portent cet email. Corrigez les doublons avant de valider.',
			409
		);
	}
	return rows[0] ?? null;
}

/** Valide le profil et oriente le visiteur, atomiquement, après scan authentifié. */
export async function validateArrivalRequest(
	ref: ArrivalRef,
	input: ArrivalValidationInput,
	actor: ArrivalActor,
	database: DbOrTx = db
): Promise<ValidateArrivalResult> {
	const isOwnTransaction = database === db;
	try {
		return await withTransaction(database, async (tx): Promise<ValidateArrivalResult> => {
			const [request] = await tx
				.select()
				.from(schema.arrivalRequests)
				.where(arrivalRefCondition(ref))
				.limit(1)
				.for('update');
			if (!request) throw new BusinessRuleError('Demande introuvable', 404);
			if (request.status !== 'pending') {
				throw new BusinessRuleError(`Cette demande est déjà ${request.status}`, 409);
			}
			if (request.expiresAt.getTime() <= Date.now()) {
				throw new BusinessRuleError('Cette demande a expiré', 410);
			}

			const [session] = await tx
				.select({ id: schema.sessions.id })
				.from(schema.sessions)
				.where(and(eq(schema.sessions.id, input.sessionId), eq(schema.sessions.type, 'repair')))
				.limit(1);
			if (!session) throw new BusinessRuleError('Séance Repair Café introuvable', 404);

			const [table] = await tx
				.select({ id: schema.sessionTables.id })
				.from(schema.sessionTables)
				.where(
					and(
						eq(schema.sessionTables.id, input.tableId),
						eq(schema.sessionTables.sessionId, input.sessionId)
					)
				)
				.limit(1);
			if (!table) {
				throw new BusinessRuleError("La table choisie n'appartient pas à cette séance", 400);
			}

			const requestEmail = request.email.trim().toLowerCase();
			const inputEmail = input.email.trim().toLowerCase();
			// On part de l'email réellement déclaré dans le QR, puis on verrouille
			// séparément une éventuelle correction saisie par le staff.
			const declaredMember = await lockMemberByEmail(requestEmail, tx);
			const correctedMember =
				inputEmail === requestEmail ? null : await lockMemberByEmail(inputEmail, tx);
			if (declaredMember && correctedMember && declaredMember.id !== correctedMember.id) {
				throw new BusinessRuleError(
					"L'email corrigé est déjà associé à une autre fiche membre.",
					409
				);
			}
			const existing = declaredMember ?? correctedMember;

			let memberId: number;
			if (existing) {
				if (normName(existing.lastname) !== normName(input.lastname)) {
					throw new BusinessRuleError(
						'Cet email est déjà associé à un autre nom. Vérifiez la fiche avant de valider.',
						409
					);
				}
				memberId = existing.id;
				await tx
					.update(schema.members)
					.set({
						firstname: input.firstname,
						lastname: input.lastname.toUpperCase(),
						email: inputEmail,
						phoneMobile: input.phoneMobile ?? null,
						town: input.town ?? null,
						validatedAt: new Date(),
						deletedAt: null,
						updatedAt: new Date()
					})
					.where(eq(schema.members.id, memberId));
			} else {
				const [created] = await tx
					.insert(schema.members)
					.values({
						firstname: input.firstname,
						lastname: input.lastname.toUpperCase(),
						email: inputEmail,
						phoneMobile: input.phoneMobile ?? null,
						town: input.town ?? null,
						status: 'draft',
						validatedAt: new Date(),
						notes: "Fiche validée via le scan QR de l'accueil"
					})
					.returning({ id: schema.members.id });
				memberId = created.id;
			}

			const today = todayStr();
			const currentEnd = existing
				? await getMembershipEnd(memberId, existing.membershipEndsAt, tx)
				: null;
			const cotisationNeeded = currentEnd === null || currentEnd < today;
			if (cotisationNeeded && !input.cotisationAmount) {
				throw new BusinessRuleError(
					'Confirmez le montant de la cotisation encaissée avant de valider ce profil',
					400
				);
			}

			if (input.cotisationAmount) {
				await recordMembership(
					{
						memberId,
						amount: input.cotisationAmount,
						startDate: input.cotisationStartDate,
						endDate: input.cotisationEndDate,
						paymentDate: input.cotisationPaymentDate ?? today,
						paymentMethod: input.cotisationPaymentMethod ?? null,
						label: `Cotisation ${today.slice(0, 4)} — accueil validé`,
						year: Number(today.slice(0, 4)),
						notes: 'Confirmée par un utilisateur authentifié après scan QR',
						validatedAt: new Date()
					},
					tx
				);
			}

			let donationId: number | null = null;
			if (input.donAmount) {
				const donorAddress = input.donAddress ?? '';
				const donorZip = input.donZip ?? '';
				const donorTown = input.donTown ?? '';
				if (!donorAddress || !donorZip || !donorTown) {
					throw new BusinessRuleError(
						'Adresse complète requise avant de générer le reçu fiscal du don',
						400
					);
				}
				const [donation] = await tx
					.insert(schema.donations)
					.values({
						memberId,
						donorFirstname: input.firstname,
						donorLastname: input.lastname.toUpperCase(),
						donorEmail: input.email.toLowerCase(),
						donorAddress,
						donorZip,
						donorTown,
						amount: input.donAmount.toString(),
						donationDate: today,
						paymentMethod: input.donPaymentMethod ?? null,
						notes: 'Don confirmé après validation authentifiée du QR d’accueil'
					})
					.returning({ id: schema.donations.id });
				donationId = donation.id;
			}

			const { id: repairId } = await recordRepair(
				{
					memberId,
					sessionId: input.sessionId,
					tableId: input.tableId,
					objectDescription: input.objectDescription,
					category: input.category ?? null,
					breakageDescription: input.breakageDescription ?? null,
					result: 'in_progress',
					notes: input.notes ?? 'Fiche validée après scan QR'
				},
				tx
			);

			await tx
				.insert(schema.attendances)
				.values({
					memberId,
					sessionId: input.sessionId,
					tableId: input.tableId,
					role: 'visiteur',
					notes: 'Accueil validé après scan QR'
				})
				.onConflictDoUpdate({
					target: [schema.attendances.memberId, schema.attendances.sessionId],
					set: { tableId: input.tableId, notes: 'Accueil validé après scan QR' }
				});

			await tx
				.update(schema.arrivalRequests)
				.set({
					status: 'validated',
					sessionId: input.sessionId,
					memberId,
					repairId,
					donationId,
					tableId: input.tableId,
					validatedAt: new Date(),
					validatedByUserId: actor.id,
					updatedAt: new Date()
				})
				.where(eq(schema.arrivalRequests.id, request.id));

			await recordAuditLog(
				{
					actorUserId: actor.id,
					action: 'arrival.validated',
					entityType: 'arrival_request',
					entityId: request.id,
					metadata: { memberId, repairId, donationId, sessionId: input.sessionId, tableId: input.tableId }
				},
				tx
			);

			return {
				ok: true,
				requestId: request.id,
				memberId,
				repairId,
				donationId,
				donAmount: input.donAmount ?? null,
				donorEmail: input.donAmount ? input.email.toLowerCase() : null,
				donorName: `${input.firstname} ${input.lastname}`,
				sessionId: input.sessionId,
				tableId: input.tableId
			};
		});
	} catch (error) {
		if (isOwnTransaction && error instanceof BusinessRuleError) {
			return { ok: false, error: error.message, status: error.status };
		}
		throw error;
	}
}

export async function rejectArrivalRequest(
	ref: ArrivalRef,
	reason: string,
	actor: ArrivalActor,
	database: DbOrTx = db
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
	const isOwnTransaction = database === db;
	try {
		return await withTransaction(database, async (tx) => {
			const [request] = await tx
				.select()
				.from(schema.arrivalRequests)
				.where(arrivalRefCondition(ref))
				.limit(1)
				.for('update');
			if (!request) throw new BusinessRuleError('Demande introuvable', 404);
			if (request.status !== 'pending') {
				throw new BusinessRuleError(`Cette demande est déjà ${request.status}`, 409);
			}
			await tx
				.update(schema.arrivalRequests)
				.set({
					status: 'rejected',
					rejectionReason: reason,
					validatedAt: new Date(),
					validatedByUserId: actor.id,
					updatedAt: new Date()
				})
				.where(eq(schema.arrivalRequests.id, request.id));
			await recordAuditLog(
				{
					actorUserId: actor.id,
					action: 'arrival.rejected',
					entityType: 'arrival_request',
					entityId: request.id
				},
				tx
			);
			return { ok: true as const };
		});
	} catch (error) {
		if (isOwnTransaction && error instanceof BusinessRuleError) {
			return { ok: false, error: error.message, status: error.status };
		}
		throw error;
	}
}

/** Durée par défaut proposée à l'écran de validation. */
export async function defaultMembershipDates(
	database: DbOrTx = db
): Promise<{ startDate: string; endDate: string }> {
	const startDate = todayStr();
	const configured = Number.parseInt(
		await getSetting('default_membership_duration_months', '12', database),
		10
	);
	return { startDate, endDate: addMonths(startDate, Number.isNaN(configured) ? 12 : configured) };
}

/** Réutilisé par les tests et les tâches de nettoyage. */
export async function expirePendingArrivalRequests(database: DbOrTx = db): Promise<number> {
	const rows = await database
		.update(schema.arrivalRequests)
		.set({ status: 'expired', updatedAt: new Date() })
		.where(
			and(
				eq(schema.arrivalRequests.status, 'pending'),
				sql`${schema.arrivalRequests.expiresAt} <= now()`
			)
		)
		.returning({ id: schema.arrivalRequests.id });
	return rows.length;
}
