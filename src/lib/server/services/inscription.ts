import { and, eq } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { normName } from '$lib/text';
import type { InscriptionInput } from '$lib/validation';
import { findMemberByEmail } from './members';
import { registerAttendance } from './attendances';
import { recordRepair } from './repairs';
import { BusinessRuleError } from './errors';

export type RegisterForSessionResult =
	| {
			ok: true;
			isTraining: boolean;
			sessionDate: string;
			sessionLocation: string | null;
			sessionLabel: string | null;
			attendanceId: number;
			consentEmail: boolean;
			firstname: string;
			email: string;
	  }
	| { ok: false; error: string };

/**
 * Inscrit un visiteur à une séance ou une formation depuis le formulaire
 * public /inscription : vérifie la séance et la jauge, identifie ou crée
 * le membre, enregistre la participation et pré-crée la fiche objet pour
 * les permanences — le tout dans une seule transaction.
 *
 * Règle anti-usurpation (partagée avec /accueil) : une fiche existante
 * n'est jamais écrasée sur simple connaissance de l'email — le nom doit
 * correspondre, et identité/consentements ne sont pas modifiés.
 */
export async function registerForSession(
	data: InscriptionInput,
	database: DbOrTx = db
): Promise<RegisterForSessionResult> {
	// Si on nous passe une transaction externe, on laisse BusinessRuleError
	// se propager pour que l'appelant puisse rollback. Sinon on crée notre
	// propre transaction et on convertit l'erreur métier en résultat.
	const isOwnTransaction = database === db;

	try {
		return await withTransaction(database, async (tx): Promise<RegisterForSessionResult> => {
			// Vérifier que la séance existe
			const [session] = await tx
				.select()
				.from(schema.sessions)
				.where(eq(schema.sessions.id, data.sessionId))
				.limit(1);

			if (!session) {
				throw new BusinessRuleError('Séance introuvable');
			}

			if (session.type !== 'repair' && session.type !== 'training') {
				throw new BusinessRuleError("Ce type de séance n'est pas ouvert à l'inscription publique");
			}
			const isTraining = session.type === 'training';

			// Identifier ou créer le membre (règle anti-usurpation : le nom doit
			// correspondre pour une fiche existante, qui n'est jamais modifiée)
			const email = data.email.trim().toLowerCase();
			const existing = await findMemberByEmail(email, tx);
			let memberId: number;

			if (existing) {
				if (normName(existing.lastname) !== normName(data.lastname)) {
					throw new BusinessRuleError(
						"Cet email est déjà associé à un autre nom. Adressez-vous à l'accueil pour mettre à jour votre fiche."
					);
				}
				memberId = existing.id;
			} else {
				const [newMember] = await tx
					.insert(schema.members)
					.values({
						firstname: data.firstname,
						lastname: data.lastname.toUpperCase(),
						email,
						status: 'draft',
						consentEmail: data.consentEmail,
						notes: data.notes ?? null
					})
					.returning({ id: schema.members.id });
				memberId = newMember.id;
			}

			// Enregistrer la participation à la séance
			const attendance = await registerAttendance(
				{
					sessionId: data.sessionId,
					memberId,
					role: isTraining ? 'participant' : 'visiteur',
					notes:
						!isTraining && data.objectDescription
							? `Objet apporté : ${data.objectDescription}${data.category ? ` (${data.category})` : ''}`
							: null,
					expectedType: isTraining ? 'training' : 'repair'
				},
				tx
			);
			if (!attendance.ok) {
				throw new BusinessRuleError(attendance.error);
			}

			// Pour une permanence Repair Café uniquement : pré-créer la fiche réparation.
			// Un retry de la même soumission ne duplique pas l'objet.
			if (!isTraining && data.objectDescription) {
				const [existingRepair] = await tx
					.select({ id: schema.repairs.id })
					.from(schema.repairs)
					.where(
						and(
							eq(schema.repairs.memberId, memberId),
							eq(schema.repairs.sessionId, data.sessionId),
							eq(schema.repairs.objectDescription, data.objectDescription),
							eq(schema.repairs.notes, 'Pré-inscription en ligne')
						)
					)
					.limit(1);
				if (!existingRepair) {
					await recordRepair(
						{
							memberId,
							sessionId: data.sessionId,
							objectDescription: data.objectDescription,
							category: data.category ?? null,
							result: 'in_progress',
							notes: 'Pré-inscription en ligne'
						},
						tx
					);
				}
			}

			const [attendanceRow] = await tx
				.select({ id: schema.attendances.id })
				.from(schema.attendances)
				.where(
					and(
						eq(schema.attendances.sessionId, data.sessionId),
						eq(schema.attendances.memberId, memberId)
					)
				)
				.limit(1);
			if (!attendanceRow) throw new BusinessRuleError('Participation introuvable après inscription');

			return {
				ok: true,
				isTraining,
				sessionDate: session.date,
				sessionLocation: session.location,
				sessionLabel: session.label,
				attendanceId: attendanceRow.id,
				consentEmail: existing ? existing.consentEmail : (data.consentEmail ?? false),
				firstname: existing?.firstname ?? data.firstname,
				email: existing?.email ?? email
			};
		});
	} catch (e) {
		if (isOwnTransaction && e instanceof BusinessRuleError) {
			return { ok: false, error: e.message };
		}
		throw e;
	}
}
