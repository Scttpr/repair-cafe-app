import { and, asc, eq } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { addMonths, todayStr } from '$lib/dates';
import { normName } from '$lib/text';
import type { AccueilInput } from '$lib/validation';
import { findMemberByEmail, getMembershipEnd, type Member } from './members';
import { getSetting } from './settings';
import { recordMembership } from './memberships';
import { recordRepair } from './repairs';
import { BusinessRuleError } from './errors';

/** Récapitulatif affiché après une arrivée enregistrée via /accueil. */
export interface AccueilRecap {
	firstname: string;
	lastname: string;
	email: string;
	isNew: boolean;
	cotisationAdded: boolean;
	cotisationAmount: number | null;
	membershipEndsAt: string | null;
	don: { amount: number; cerfaNumber: number | null; cerfaEmailSent: boolean } | null;
	objectDescription: string;
	category: string | null;
	sessionDate: string | null;
	sessionLocation: string | null;
	repairId: number;
	repairQrCodeDataUrl: string;
}

export type RegisterArrivalResult =
	| {
			ok: true;
			member: Member;
			isNew: boolean;
			cotisationAdded: boolean;
			cotisationAmount: number | null;
			membershipEndsAt: string | null;
			donationId: number | null;
			donAmount: number | null;
			repairId: number;
			todaySession: typeof schema.sessions.$inferSelect | null;
	  }
	| { ok: false; error: string };

/**
 * Enregistre une arrivée à la permanence : identifie ou crée le membre,
 * encaisse la cotisation si nécessaire, enregistre le don optionnel,
 * crée la fiche objet et pointe la présence — le tout dans une seule
 * transaction (une erreur métier annule tout).
 *
 * Le reçu fiscal et l'email sont volontairement hors de cette transaction :
 * ils sont générés par l'appelant après commit (non bloquants).
 *
 * Règle anti-usurpation : tout est re-dérivé depuis email + nom, le client
 * ne fournit jamais d'identifiant de membre.
 */
export async function registerArrival(
	data: AccueilInput,
	database: DbOrTx = db
): Promise<RegisterArrivalResult> {
	const today = todayStr();
	const year = parseInt(today.slice(0, 4), 10);

	// Si on nous passe une transaction externe, on laisse BusinessRuleError
	// se propager pour que l'appelant puisse rollback. Sinon on crée notre
	// propre transaction et on convertit l'erreur métier en résultat.
	const isOwnTransaction = database === db;

	try {
		return await withTransaction(database, async (tx): Promise<RegisterArrivalResult> => {
			// --- 1. Identifier / créer le membre -----------------------------
			let member = await findMemberByEmail(data.email, tx);
			let isNew = false;

			if (member) {
				if (normName(member.lastname) !== normName(data.lastname)) {
					throw new BusinessRuleError(
						"Ce email est déjà associé à un autre nom. Vérifiez votre saisie ou adressez-vous à l'accueil."
					);
				}
			} else {
				if (!data.firstname) {
					throw new BusinessRuleError('Prénom requis pour créer votre fiche.');
				}
				const [created] = await tx
					.insert(schema.members)
					.values({
						firstname: data.firstname,
						lastname: data.lastname.toUpperCase(),
						email: data.email,
						phoneMobile: data.phoneMobile ?? null,
						address: data.address ?? null,
						zip: data.zip ?? null,
						town: data.town ?? null,
						status: 'draft',
						consentEmail: data.consentEmail,
						notes: "Fiche créée via le formulaire d'accueil"
					})
					.returning();
				member = created;
				isNew = true;
			}
			const memberId = member.id;

			// --- 2. Cotisation --------------------------------------------------
			const currentEnd = isNew
				? null
				: await getMembershipEnd(memberId, member.membershipEndsAt, tx);
			const cotisationNeeded = currentEnd === null || currentEnd < today;

			let cotisationAdded = false;
			let cotisationAmount: number | null = null;
			let membershipEndsAt = currentEnd;

			if (cotisationNeeded) {
				if (!data.cotisationAmount) {
					throw new BusinessRuleError(
						"Merci d'indiquer le montant de la cotisation (réglée à l'accueil)."
					);
				}
				const durationMonths = parseInt(
					await getSetting('default_membership_duration_months', '12', tx),
					10
				);
				const endDate = addMonths(today, Number.isNaN(durationMonths) ? 12 : durationMonths);

				await recordMembership(
					{
						memberId,
						amount: data.cotisationAmount,
						startDate: today,
						endDate,
						paymentDate: today,
						label: `Cotisation ${year} — accueil`,
						year,
						paymentMethod: data.cotisationPaymentMethod ?? null,
						notes: "Saisie via le formulaire d'accueil",
						validatedAt: member.validatedAt ?? undefined
					},
					tx
				);

				cotisationAdded = true;
				cotisationAmount = data.cotisationAmount;
				membershipEndsAt = endDate;
			}

			// --- 3. Don optionnel (le reçu fiscal est généré après commit) ------
			let donationId: number | null = null;

			if (data.donAmount) {
				const donorAddress = data.donAddress ?? member.address ?? '';
				const donorZip = data.donZip ?? member.zip ?? '';
				const donorTown = data.donTown ?? member.town ?? '';

				if (!donorAddress || !donorZip || !donorTown) {
					throw new BusinessRuleError(
						'Adresse complète requise pour éditer le reçu fiscal du don.'
					);
				}

				const [donation] = await tx
					.insert(schema.donations)
					.values({
						memberId,
						donorFirstname: member.firstname,
						donorLastname: member.lastname,
						donorEmail: data.email,
						donorAddress,
						donorZip,
						donorTown,
						amount: data.donAmount.toString(),
						donationDate: today,
						paymentMethod: data.donPaymentMethod ?? null,
						notes: "Don saisi via le formulaire d'accueil"
					})
					.returning({ id: schema.donations.id });
				donationId = donation.id;

				// Conserver l'adresse sur la fiche membre si elle était absente
				if (!member.address) {
					await tx
						.update(schema.members)
						.set({ address: donorAddress, zip: donorZip, town: donorTown, updatedAt: new Date() })
						.where(eq(schema.members.id, memberId));
				}
			}

			// --- 4. Fiche objet minimale + rattachement à la séance du jour -----
			const [todaySession] = await tx
				.select()
				.from(schema.sessions)
				.where(and(eq(schema.sessions.type, 'repair'), eq(schema.sessions.date, today)))
				.orderBy(asc(schema.sessions.startTime))
				.limit(1);

			const { id: repairId } = await recordRepair(
				{
					memberId,
					sessionId: todaySession?.id ?? null,
					objectDescription: data.objectDescription,
					category: data.category ?? null,
					breakageDescription: data.breakageDescription ?? null,
					result: 'in_progress',
					notes: "Fiche objet saisie via le formulaire d'accueil"
				},
				tx
			);

			if (todaySession) {
				await tx
					.insert(schema.attendances)
					.values({
						memberId,
						sessionId: todaySession.id,
						role: 'visiteur',
						notes: "Arrivée via le formulaire d'accueil"
					})
					.onConflictDoNothing();
			}

			return {
				ok: true,
				member,
				isNew,
				cotisationAdded,
				cotisationAmount,
				membershipEndsAt,
				donationId,
				donAmount: data.donAmount ?? null,
				repairId,
				todaySession: todaySession ?? null
			};
		});
	} catch (e) {
		if (isOwnTransaction && e instanceof BusinessRuleError) {
			return { ok: false, error: e.message };
		}
		throw e;
	}
}
