import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { registerForSession } from './inscription';
import { BusinessRuleError } from './errors';
import { todayStr, isoDate } from '$lib/dates';
import { eq } from 'drizzle-orm';
import type { InscriptionInput } from '$lib/validation';

const futureSessionDate = isoDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));

// Les tests du nouveau parcours accueil (createArrivalRequest,
// getArrivalRequestByToken, validateArrivalRequest, rejectArrivalRequest)
// ont été déplacés dans ./arrival.test.ts.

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
		const session = await createSession({ type: 'repair', date: futureSessionDate });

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
			expect(result.sessionDate).toBe(futureSessionDate);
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

	it('ne duplique pas la participation ni l’objet lors d’un retry identique', async () => {
		const session = await createSession({ type: 'repair' });
		const input: InscriptionInput = {
			firstname: 'Marie',
			lastname: 'Martin',
			email: 'marie@example.fr',
			sessionId: session.id,
			objectDescription: 'Grille-pain',
			consentEmail: false
		};

		expect((await callRegisterForSession(input)).ok).toBe(true);
		expect((await callRegisterForSession(input)).ok).toBe(true);

		expect(await countTable(schema.members)).toBe(1);
		expect(await countTable(schema.attendances)).toBe(1);
		expect(await countTable(schema.repairs)).toBe(1);
	});

	it('crée un membre et l\'inscrit à une formation (rôle participant)', async () => {
		const session = await createSession({
			type: 'training',
			date: futureSessionDate,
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
		if (result.ok) {
			expect(result.consentEmail).toBe(true);
			expect(result.firstname).toBe('Jean');
			expect(result.email).toBe('jean@example.fr');
			expect(result.attendanceId).toBeGreaterThan(0);
		}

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
