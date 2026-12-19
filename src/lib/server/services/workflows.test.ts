import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { registerArrival } from './accueil';
import { registerForSession } from './inscription';
import { BusinessRuleError } from './errors';
import { todayStr, addMonths } from '$lib/dates';
import { eq } from 'drizzle-orm';
import type { AccueilInput, InscriptionInput } from '$lib/validation';

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function createMember(overrides: Partial<typeof schema.members.$inferInsert> = {}) {
	const [member] = await testDb
		.insert(schema.members)
		.values({
			firstname: 'Jean',
			lastname: 'DUPONT',
			email: 'jean@example.fr',
			status: 'active',
			...overrides
		})
		.returning();
	return member;
}

async function createSession(overrides: Partial<typeof schema.sessions.$inferInsert> = {}) {
	const [session] = await testDb
		.insert(schema.sessions)
		.values({
			type: 'repair',
			date: todayStr(),
			...overrides
		})
		.returning();
	return session;
}

async function countTable(table: any): Promise<number> {
	const rows = await testDb.select().from(table);
	return rows.length;
}

/**
 * Appelle registerArrival dans une transaction de test.
 * En production, l'appel se fait avec `db` (défaut) et withTransaction
 * crée la transaction. En test, on reproduit ce comportement en wrappant
 * dans testDb.transaction() : si une BusinessRuleError est levée, le
 * rollback est effectif et on la convertit en { ok: false } comme le
 * ferait le catch de registerArrival en production.
 */
async function callRegisterArrival(
	input: AccueilInput
): Promise<Awaited<ReturnType<typeof registerArrival>>> {
	try {
		return await testDb.transaction(async (tx) => {
			return registerArrival(input, tx);
		});
	} catch (e) {
		if (e instanceof BusinessRuleError) {
			return { ok: false, error: e.message };
		}
		throw e;
	}
}

async function callRegisterForSession(
	input: InscriptionInput
): Promise<Awaited<ReturnType<typeof registerForSession>>> {
	try {
		return await testDb.transaction(async (tx) => {
			return registerForSession(input, tx);
		});
	} catch (e) {
		if (e instanceof BusinessRuleError) {
			return { ok: false, error: e.message };
		}
		throw e;
	}
}

// ---------------------------------------------------------------------------
// registerArrival (accueil en permanence)
// ---------------------------------------------------------------------------

describe('registerArrival — nouveau membre', () => {
	it('crée un nouveau membre avec cotisation et fiche objet', async () => {
		const today = todayStr();
		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			firstname: 'Marie',
			objectDescription: 'Grille-pain',
			cotisationAmount: 10,
			consentEmail: true
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.isNew).toBe(true);
			expect(result.cotisationAdded).toBe(true);
			expect(result.cotisationAmount).toBe(10);
			expect(result.member.firstname).toBe('Marie');
			expect(result.member.lastname).toBe('MARTIN'); // majuscules
			expect(result.member.status).toBe('draft');
		}

		// Vérifier en base : membre créé
		const members = await testDb.select().from(schema.members);
		expect(members.length).toBe(1);
		expect(members[0].email).toBe('nouveau@example.fr');

		// Cotisation créée
		const memberships = await testDb.select().from(schema.memberships);
		expect(memberships.length).toBe(1);
		expect(memberships[0].amount).toBe('10.00');

		// Fiche membre mise à jour (statut active, date de fin)
		expect(members[0].status).toBe('active');
		expect(members[0].membershipEndsAt).not.toBeNull();

		// Fiche réparation créée
		const repairs = await testDb.select().from(schema.repairs);
		expect(repairs.length).toBe(1);
		expect(repairs[0].objectDescription).toBe('Grille-pain');
		expect(repairs[0].result).toBe('in_progress');
	});

	it('refuse si le prénom est manquant pour un nouveau membre', async () => {
		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			objectDescription: 'Grille-pain',
			cotisationAmount: 10
			// firstname manquant
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('Prénom requis');
		}

		// Rien n'a été écrit en base (transaction annulée)
		expect(await countTable(schema.members)).toBe(0);
		expect(await countTable(schema.memberships)).toBe(0);
		expect(await countTable(schema.repairs)).toBe(0);
	});

	it('refuse si la cotisation est manquante pour un nouveau membre', async () => {
		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			firstname: 'Marie',
			objectDescription: 'Grille-pain'
			// cotisationAmount manquant
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('cotisation');
		}

		// Rien n'a été écrit
		expect(await countTable(schema.members)).toBe(0);
	});

	it('calcule la date de fin de cotisation avec la durée par défaut (12 mois)', async () => {
		const today = todayStr();
		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			firstname: 'Marie',
			objectDescription: 'Grille-pain',
			cotisationAmount: 10
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			const expectedEnd = addMonths(today, 12);
			expect(result.membershipEndsAt).toBe(expectedEnd);
		}
	});

	it('utilise la durée personnalizable depuis les settings', async () => {
		await testDb.insert(schema.settings).values({
			key: 'default_membership_duration_months',
			value: '6'
		});

		const today = todayStr();
		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			firstname: 'Marie',
			objectDescription: 'Grille-pain',
			cotisationAmount: 10
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			const expectedEnd = addMonths(today, 6);
			expect(result.membershipEndsAt).toBe(expectedEnd);
		}
	});
});

describe('registerArrival — membre existant', () => {
	it('retrouve un membre existant par email + nom', async () => {
		const existing = await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31' // cotisation à jour
		});

		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo'
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.isNew).toBe(false);
			expect(result.member.id).toBe(existing.id);
			// Pas de nouvelle cotisation car déjà à jour
			expect(result.cotisationAdded).toBe(false);
		}

		// Pas de nouveau membre créé
		expect(await countTable(schema.members)).toBe(1);
	});

	it('applique la règle anti-usurpation : email connu + nom différent = refus', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT'
		});

		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DURAND', // nom différent !
			objectDescription: 'Vélo',
			cotisationAmount: 10
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('autre nom');
		}

		// Rien n'a été modifié
		expect(await countTable(schema.members)).toBe(1);
		expect(await countTable(schema.repairs)).toBe(0);
	});

	it('demande une cotisation si l\'adhésion est expirée', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2020-01-01' // expirée
		});

		// Sans cotisation : refus
		const inputSansCotisation: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo'
		};
		const resultSans = await callRegisterArrival(inputSansCotisation);
		expect(resultSans.ok).toBe(false);
		if (!resultSans.ok) {
			expect(resultSans.error).toContain('cotisation');
		}

		// Avec cotisation : OK
		const inputAvecCotisation: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo',
			cotisationAmount: 15
		};
		const resultAvec = await callRegisterArrival(inputAvecCotisation);
		expect(resultAvec.ok).toBe(true);
		if (resultAvec.ok) {
			expect(resultAvec.cotisationAdded).toBe(true);
			expect(resultAvec.cotisationAmount).toBe(15);
		}
	});

	it('ne demande pas de cotisation si l\'adhésion est à jour', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31' // à jour
		});

		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo'
			// pas de cotisationAmount, et c'est OK
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.cotisationAdded).toBe(false);
		}
	});

	it('ignore la casse du nom pour la correspondance anti-usurpation', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31' // cotisation à jour pour isoler le test sur le nom
		});

		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'dupont', // minuscules
			objectDescription: 'Vélo'
		};

		const result = await callRegisterArrival(input);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.isNew).toBe(false);
		}
	});
});

describe('registerArrival — don optionnel', () => {
	it('enregistre un don avec adresse complète', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31',
			address: '1 rue de la Paix',
			zip: '69000',
			town: 'Lyon'
		});

		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo',
			donAmount: 50,
			donPaymentMethod: 'carte'
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.donationId).not.toBeNull();
			expect(result.donAmount).toBe(50);
		}

		const donations = await testDb.select().from(schema.donations);
		expect(donations.length).toBe(1);
		expect(donations[0].amount).toBe('50.00');
		expect(donations[0].donorAddress).toBe('1 rue de la Paix');
	});

	it('refuse un don sans adresse complète', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31'
			// pas d'adresse sur la fiche
		});

		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo',
			donAmount: 50
			// pas d'adresse de don fournie non plus
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('Adresse');
		}

		// Transaction annulée : pas de don, pas de réparation
		expect(await countTable(schema.donations)).toBe(0);
		expect(await countTable(schema.repairs)).toBe(0);
	});

	it('utilise l\'adresse de don fournie si la fiche membre n\'en a pas', async () => {
		const member = await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31'
			// pas d'adresse
		});

		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo',
			donAmount: 50,
			donAddress: '10 avenue Jean Jaurès',
			donZip: '69007',
			donTown: 'Lyon'
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);

		// L'adresse du don est enregistrée
		const donations = await testDb.select().from(schema.donations);
		expect(donations[0].donorAddress).toBe('10 avenue Jean Jaurès');

		// Et conservée sur la fiche membre (qui n'avait pas d'adresse)
		const [updatedMember] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, member.id));
		expect(updatedMember.address).toBe('10 avenue Jean Jaurès');
		expect(updatedMember.zip).toBe('69007');
		expect(updatedMember.town).toBe('Lyon');
	});

	it('n\'écrase pas l\'adresse existante de la fiche membre', async () => {
		const member = await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31',
			address: '1 rue existante',
			zip: '69001',
			town: 'Lyon'
		});

		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo',
			donAmount: 50,
			donAddress: '10 avenue nouvelle',
			donZip: '69007',
			donTown: 'Lyon'
		};

		await callRegisterArrival(input);

		// L'adresse de la fiche membre n'a pas changé
		const [updatedMember] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, member.id));
		expect(updatedMember.address).toBe('1 rue existante');

		// Mais le don utilise l'adresse fournie
		const donations = await testDb.select().from(schema.donations);
		expect(donations[0].donorAddress).toBe('10 avenue nouvelle');
	});
});

describe('registerArrival — séance du jour et présence', () => {
	it('rattache la réparation à la séance repair du jour si elle existe', async () => {
		const today = todayStr();
		const session = await createSession({ type: 'repair', date: today });

		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			firstname: 'Marie',
			objectDescription: 'Grille-pain',
			cotisationAmount: 10
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.todaySession?.id).toBe(session.id);
		}

		// La réparation est rattachée à la séance
		const repairs = await testDb.select().from(schema.repairs);
		expect(repairs[0].sessionId).toBe(session.id);

		// La présence est enregistrée
		const attendances = await testDb.select().from(schema.attendances);
		expect(attendances.length).toBe(1);
		expect(attendances[0].sessionId).toBe(session.id);
		expect(attendances[0].role).toBe('visiteur');
	});

	it('fonctionne sans séance du jour (réparation sans sessionId)', async () => {
		// Pas de séance créée
		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			firstname: 'Marie',
			objectDescription: 'Grille-pain',
			cotisationAmount: 10
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.todaySession).toBeNull();
		}

		// La réparation existe mais sans sessionId
		const repairs = await testDb.select().from(schema.repairs);
		expect(repairs.length).toBe(1);
		expect(repairs[0].sessionId).toBeNull();

		// Pas de présence enregistrée
		expect(await countTable(schema.attendances)).toBe(0);
	});

	it('ignore les séances qui ne sont pas de type repair', async () => {
		const today = todayStr();
		await createSession({ type: 'training', date: today });
		await createSession({ type: 'meeting', date: today });

		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			firstname: 'Marie',
			objectDescription: 'Grille-pain',
			cotisationAmount: 10
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.todaySession).toBeNull();
		}
	});

	it('choisit la séance repair la plus tôt si plusieurs le même jour', async () => {
		const today = todayStr();
		const lateSession = await createSession({
			type: 'repair',
			date: today,
			startTime: '14:00'
		});
		const earlySession = await createSession({
			type: 'repair',
			date: today,
			startTime: '09:00'
		});

		const input: AccueilInput = {
			email: 'nouveau@example.fr',
			lastname: 'Martin',
			firstname: 'Marie',
			objectDescription: 'Grille-pain',
			cotisationAmount: 10
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.todaySession?.id).toBe(earlySession.id);
		}
	});
});

describe('registerArrival — atomicité transactionnelle', () => {
	it('annule tout si une erreur survient en cours de transaction', async () => {
		// Membre existant avec adhésion expirée
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2020-01-01'
		});

		// Don sans adresse → erreur métier en cours de transaction
		const input: AccueilInput = {
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			objectDescription: 'Vélo',
			cotisationAmount: 10, // cotisation OK
			donAmount: 50 // mais don sans adresse → erreur
		};

		const result = await callRegisterArrival(input);

		expect(result.ok).toBe(false);

		// La cotisation n'a PAS été enregistrée (rollback)
		expect(await countTable(schema.memberships)).toBe(0);
		// La réparation n'a PAS été créée
		expect(await countTable(schema.repairs)).toBe(0);
		// Le don n'a PAS été créé
		expect(await countTable(schema.donations)).toBe(0);
	});
});

// ---------------------------------------------------------------------------
// registerForSession (inscription publique)
// ---------------------------------------------------------------------------

describe('registerForSession — séance introuvable', () => {
	it('refuse si la séance n\'existe pas', async () => {
		const input: InscriptionInput = {
			firstname: 'Jean',
			lastname: 'Visiteur',
			email: 'jean@example.fr',
			sessionId: 9999,
			consentEmail: false
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toBe('Séance introuvable');
		}
	});
});

describe('registerForSession — nouveau membre', () => {
	it('crée un membre et l\'inscrit à une permanence repair', async () => {
		const session = await createSession({ type: 'repair', date: '2026-12-20' });

		const input: InscriptionInput = {
			firstname: 'Marie',
			lastname: 'Martin',
			email: 'marie@example.fr',
			sessionId: session.id,
			objectDescription: 'Grille-pain',
			category: 'electromenager',
			consentEmail: true
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.isTraining).toBe(false);
			expect(result.sessionDate).toBe('2026-12-20');
		}

		// Membre créé
		const members = await testDb.select().from(schema.members);
		expect(members.length).toBe(1);
		expect(members[0].lastname).toBe('MARTIN'); // majuscules
		expect(members[0].status).toBe('draft');

		// Participation créée avec rôle visiteur
		const attendances = await testDb.select().from(schema.attendances);
		expect(attendances.length).toBe(1);
		expect(attendances[0].role).toBe('visiteur');

		// Fiche réparation pré-créée
		const repairs = await testDb.select().from(schema.repairs);
		expect(repairs.length).toBe(1);
		expect(repairs[0].objectDescription).toBe('Grille-pain');
		expect(repairs[0].result).toBe('in_progress');
	});

	it('crée un membre et l\'inscrit à une formation (rôle participant)', async () => {
		const session = await createSession({
			type: 'training',
			date: '2026-12-20',
			maxParticipants: 10
		});

		const input: InscriptionInput = {
			firstname: 'Marie',
			lastname: 'Martin',
			email: 'marie@example.fr',
			sessionId: session.id,
			consentEmail: false
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.isTraining).toBe(true);
		}

		// Participation avec rôle participant
		const attendances = await testDb.select().from(schema.attendances);
		expect(attendances[0].role).toBe('participant');

		// Pas de fiche réparation pour une formation
		expect(await countTable(schema.repairs)).toBe(0);
	});

	it('ne pré-crée pas de fiche réparation si pas de description d\'objet', async () => {
		const session = await createSession({ type: 'repair' });

		const input: InscriptionInput = {
			firstname: 'Marie',
			lastname: 'Martin',
			email: 'marie@example.fr',
			sessionId: session.id,
			consentEmail: false
			// pas d'objectDescription
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(true);
		expect(await countTable(schema.repairs)).toBe(0);
	});
});

describe('registerForSession — membre existant (anti-usurpation)', () => {
	it('retrouve un membre existant et l\'inscrit sans modifier sa fiche', async () => {
		const existing = await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			firstname: 'Jean',
			status: 'active',
			consentEmail: true
		});
		const session = await createSession({ type: 'repair' });

		const input: InscriptionInput = {
			firstname: 'Hacked', // tente de changer le prénom
			lastname: 'DUPONT',
			email: 'jean@example.fr',
			sessionId: session.id,
			consentEmail: false // tente de changer le consentement
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(true);

		// La fiche membre n'a PAS été modifiée
		const [member] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, existing.id));
		expect(member.firstname).toBe('Jean'); // inchangé
		expect(member.consentEmail).toBe(true); // inchangé
		expect(member.status).toBe('active'); // inchangé

		// Mais la participation est créée
		expect(await countTable(schema.attendances)).toBe(1);
	});

	it('refuse si l\'email est connu mais le nom ne correspond pas', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT'
		});
		const session = await createSession({ type: 'repair' });

		const input: InscriptionInput = {
			firstname: 'Jean',
			lastname: 'DURAND', // nom différent
			email: 'jean@example.fr',
			sessionId: session.id
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('autre nom');
		}

		// Aucune écriture
		expect(await countTable(schema.attendances)).toBe(0);
		expect(await countTable(schema.repairs)).toBe(0);
	});
});

describe('registerForSession — jauge des formations', () => {
	it('refuse l\'inscription si la formation est complète', async () => {
		const session = await createSession({
			type: 'training',
			maxParticipants: 2
		});
		const m1 = await createMember({ email: 'a@a.fr' });
		const m2 = await createMember({ email: 'b@b.fr' });

		// Remplir la formation
		await testDb.insert(schema.attendances).values([
			{ memberId: m1.id, sessionId: session.id },
			{ memberId: m2.id, sessionId: session.id }
		]);

		const input: InscriptionInput = {
			firstname: 'Marie',
			lastname: 'Martin',
			email: 'marie@example.fr',
			sessionId: session.id
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain('complète');
		}

		// Aucun nouveau membre créé
		expect(await countTable(schema.members)).toBe(2); // seulement m1 et m2
	});

	it('accepte l\'inscription si la formation a encore de la place', async () => {
		const session = await createSession({
			type: 'training',
			maxParticipants: 3
		});
		const m1 = await createMember({ email: 'a@a.fr' });

		await testDb.insert(schema.attendances).values([
			{ memberId: m1.id, sessionId: session.id }
		]);

		const input: InscriptionInput = {
			firstname: 'Marie',
			lastname: 'Martin',
			email: 'marie@example.fr',
			sessionId: session.id
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(true);
	});

	it('n\'applique pas de jauge aux permanences repair (même si maxParticipants est défini)', async () => {
		const session = await createSession({
			type: 'repair',
			maxParticipants: 1 // jauge définie mais ne s'applique qu'aux formations
		});
		const m1 = await createMember({ email: 'a@a.fr' });

		await testDb.insert(schema.attendances).values([
			{ memberId: m1.id, sessionId: session.id }
		]);

		// L'inscription reste possible car c'est une permanence repair,
		// pas une formation — la jauge ne s'applique qu'aux trainings.
		const input: InscriptionInput = {
			firstname: 'Marie',
			lastname: 'Martin',
			email: 'marie@example.fr',
			sessionId: session.id
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(true);
	});
});

describe('registerForSession — atomicité', () => {
	it('annule tout si l\'inscription échoue en cours de route', async () => {
		const session = await createSession({
			type: 'training',
			maxParticipants: 1
		});
		const m1 = await createMember({ email: 'a@a.fr' });

		// Formation déjà complète
		await testDb.insert(schema.attendances).values([
			{ memberId: m1.id, sessionId: session.id }
		]);

		const input: InscriptionInput = {
			firstname: 'Marie',
			lastname: 'Martin',
			email: 'marie@example.fr',
			sessionId: session.id,
			objectDescription: 'Grille-pain'
		};

		const result = await callRegisterForSession(input);

		expect(result.ok).toBe(false);

		// Le membre n'a pas été créé (rollback de la transaction)
		const members = await testDb.select().from(schema.members);
		expect(members.length).toBe(1); // seul m1 existe
		expect(members[0].email).toBe('a@a.fr');
	});
});
