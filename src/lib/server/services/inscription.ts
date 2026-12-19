import { eq, sql } from 'drizzle-orm';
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

			// Contrôle de jauge pour les formations (avant toute écriture)
			if (session.type === 'training' && session.maxParticipants !== null) {
				const [count] = await tx
					.select({ count: sql<number>`count(*)::int` })
					.from(schema.attendances)
					.where(eq(schema.attendances.sessionId, session.id));
				if (count.count >= session.maxParticipants) {
					throw new BusinessRuleError(
						"Cette formation est complète. Contactez-nous pour être mis sur liste d'attente."
					);
				}
			}

			const isTraining = session.type === 'training';

			// Identifier ou créer le membre (règle anti-usurpation : le nom doit
			// correspondre pour une fiche existante, qui n'est jamais modifiée)
			const existing = await findMemberByEmail(data.email, tx);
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
						email: data.email,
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
							: null
				},
				tx
			);
			if (!attendance.ok) {
				throw new BusinessRuleError(attendance.error);
			}

			// Pour une permanence Repair Café uniquement : pré-créer la fiche réparation
			if (!isTraining && data.objectDescription) {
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

			return {
				ok: true,
				isTraining,
				sessionDate: session.date,
				sessionLocation: session.location,
				sessionLabel: session.label
			};
		});
	} catch (e) {
		if (isOwnTransaction && e instanceof BusinessRuleError) {
			return { ok: false, error: e.message };
		}
		throw e;
	}
}
