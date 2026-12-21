import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';

// Mock le module db pour que les services d'accueil utilisent la base de test
// avec leurs paramètres par défaut (comme en production) : withTransaction
// crée alors la transaction et les BusinessRuleError sont converties en
// { ok: false } par le service lui-même.
vi.mock('$lib/server/db', async () => {
	const { testDb } = await import('$lib/server/db/test-db');
	return {
		db: testDb,
		withTransaction: async (database: any, fn: any) => {
			if (database === testDb) {
				return testDb.transaction((tx: any) => fn(tx));
			}
			return fn(database);
		}
	};
});

import {
	createArrivalRequest,
	getArrivalRequestByToken,
	lookupArrivalEmail,
	presentArrivalRequest,
	validateArrivalRequest,
	rejectArrivalRequest,
	expirePendingArrivalRequests
} from './accueil';
import { hashOpaqueToken } from '$lib/server/tokens';
import type { Role } from '$lib/server/roles';
import { todayStr, addMonths } from '$lib/dates';
import type { AccueilInput, ArrivalValidationInput } from '$lib/validation';

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

// ---------------------------------------------------------------------------
// Helpers / factories
// ---------------------------------------------------------------------------

async function createUser(overrides: Partial<typeof schema.users.$inferInsert> = {}) {
	const [user] = await testDb
		.insert(schema.users)
		.values({
			email: 'equipe@example.fr',
			name: 'Équipe Accueil',
			role: 'treasurer',
			...overrides
		})
		.returning();
	return user;
}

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

async function createTable(sessionId: number, name = 'Table 1') {
	const [table] = await testDb
		.insert(schema.sessionTables)
		.values({ sessionId, name })
		.returning();
	return table;
}

async function countTable(table: any): Promise<number> {
	const rows = await testDb.select().from(table);
	return rows.length;
}

/** Counts des écritures métier : toutes doivent rester à zéro avant validation. */
async function countBusinessWrites() {
	return {
		members: await countTable(schema.members),
		memberships: await countTable(schema.memberships),
		donations: await countTable(schema.donations),
		repairs: await countTable(schema.repairs),
		attendances: await countTable(schema.attendances)
	};
}

function expectNoBusinessWrites(counts: Awaited<ReturnType<typeof countBusinessWrites>>) {
	expect(counts).toEqual({ members: 0, memberships: 0, donations: 0, repairs: 0, attendances: 0 });
}

/** Acteur authentifié tel que attendu par les services d'accueil. */
function actorFor(user: typeof schema.users.$inferSelect): { id: number; role: Role } {
	return { id: user.id, role: user.role };
}

function validAccueilInput(overrides: Partial<AccueilInput> = {}): AccueilInput {
	return {
		clientRequestId: crypto.randomUUID(),
		firstname: 'Marie',
		lastname: 'Martin',
		email: 'marie@example.fr',
		consentEmail: true,
		objectDescription: 'Grille-pain qui ne chauffe plus',
		...overrides
	};
}

function validValidationInput(
	overrides: Partial<ArrivalValidationInput> = {}
): ArrivalValidationInput {
	const today = todayStr();
	return {
		sessionId: 1,
		tableId: 1,
		firstname: 'Marie',
		lastname: 'Martin',
		email: 'marie@example.fr',
		consentEmail: true,
		cotisationStartDate: today,
		cotisationEndDate: addMonths(today, 12),
		objectDescription: 'Grille-pain qui ne chauffe plus',
		...overrides
	};
}

/** Séance repair du jour + table + demande pending déposée publiquement. */
async function setupPendingRequest(inputOverrides: Partial<AccueilInput> = {}) {
	const session = await createSession();
	const table = await createTable(session.id);
	const created = await createArrivalRequest(validAccueilInput(inputOverrides));
	if (!created.ok) throw new Error(`Échec du dépôt de test : ${created.error}`);
	return { session, table, created };
}

async function getRequestRow(requestId: number) {
	const [row] = await testDb
		.select()
		.from(schema.arrivalRequests)
		.where(eq(schema.arrivalRequests.id, requestId));
	return row;
}

// ---------------------------------------------------------------------------
// createArrivalRequest — dépôt public
// ---------------------------------------------------------------------------

describe('createArrivalRequest — dépôt public sans écritures métier', () => {
	it("n'écrit aucune fiche membre/cotisation/don/réparation/présence et rattache la séance du jour", async () => {
		const session = await createSession({ type: 'repair', date: todayStr() });

		const result = await createArrivalRequest(
			validAccueilInput({
				email: 'Marie@Example.FR',
				cotisationAmount: 10,
				cotisationPaymentMethod: 'especes',
				donAmount: 5,
				donPaymentMethod: 'carte'
			})
		);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.duplicate).toBe(false);
			expect(result.sessionId).toBe(session.id);
			expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
			expect(result.token.length).toBeGreaterThan(0);
		}

		// Seule la demande d'accueil est enregistrée : aucune écriture métier.
		expectNoBusinessWrites(await countBusinessWrites());

		const rows = await testDb.select().from(schema.arrivalRequests);
		expect(rows.length).toBe(1);
		expect(rows[0].status).toBe('pending');
		expect(rows[0].sessionId).toBe(session.id);
		expect(rows[0].email).toBe('marie@example.fr'); // normalisé en minuscules
		expect(rows[0].lastname).toBe('Martin'); // tel que déclaré, non validé
		// Les montants sont des déclarations à confirmer, pas des paiements.
		expect(rows[0].cotisationAmount).toBe('10.00');
		expect(rows[0].donAmount).toBe('5.00');
		expect(rows[0].memberId).toBeNull();
		expect(rows[0].repairId).toBeNull();
		expect(rows[0].donationId).toBeNull();
	});

	it('fonctionne sans séance du jour (sessionId null)', async () => {
		const result = await createArrivalRequest(validAccueilInput());

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.sessionId).toBeNull();
		}
		const rows = await testDb.select().from(schema.arrivalRequests);
		expect(rows[0].sessionId).toBeNull();
		expectNoBusinessWrites(await countBusinessWrites());
	});

	it('ignore les séances qui ne sont pas de type repair', async () => {
		await createSession({ type: 'training', date: todayStr() });
		await createSession({ type: 'meeting', date: todayStr() });

		const result = await createArrivalRequest(validAccueilInput());

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.sessionId).toBeNull();
		}
	});

	it('stocke le hash du token et jamais le token brut en base', async () => {
		const result = await createArrivalRequest(validAccueilInput());
		expect(result.ok).toBe(true);
		if (!result.ok) return;

		const row = await getRequestRow(result.requestId);
		expect(row.tokenHash).toBe(hashOpaqueToken(result.token));
		expect(row.tokenHash).not.toBe(result.token);

		// Le token brut n'apparaît dans aucune colonne de la ligne.
		const rawStrings = Object.values(row).filter((v): v is string => typeof v === 'string');
		expect(rawStrings).not.toContain(result.token);
	});
});

describe('createArrivalRequest — retry idempotent (clientRequestId)', () => {
	it('ne duplique pas la demande et retourne le même token', async () => {
		const input = validAccueilInput();

		const first = await createArrivalRequest(input);
		const second = await createArrivalRequest(input);

		expect(first.ok).toBe(true);
		expect(second.ok).toBe(true);
		if (first.ok && second.ok) {
			expect(first.duplicate).toBe(false);
			expect(second.duplicate).toBe(true);
			expect(second.requestId).toBe(first.requestId);
			expect(second.token).toBe(first.token);
			expect(second.sessionId).toBe(first.sessionId);
		}

		// Une seule ligne en base malgré les deux appels.
		expect(await countTable(schema.arrivalRequests)).toBe(1);
		expectNoBusinessWrites(await countBusinessWrites());
	});

	it('crée une nouvelle demande pour un clientRequestId différent', async () => {
		const first = await createArrivalRequest(validAccueilInput());
		const second = await createArrivalRequest(validAccueilInput());

		expect(first.ok).toBe(true);
		expect(second.ok).toBe(true);
		if (first.ok && second.ok) {
			expect(second.duplicate).toBe(false);
			expect(second.requestId).not.toBe(first.requestId);
			expect(second.token).not.toBe(first.token);
		}
		expect(await countTable(schema.arrivalRequests)).toBe(2);
	});
});

// ---------------------------------------------------------------------------
// lookupArrivalEmail — étape 1 du parcours public (branchement du scénario)
// ---------------------------------------------------------------------------

describe('lookupArrivalEmail', () => {
	it("retourne 'new' pour un email inconnu", async () => {
		expect(await lookupArrivalEmail('inconnu@example.fr')).toEqual({ status: 'new' });
	});

	it('retourne known + cotisationAjour pour un membre à jour (fiche)', async () => {
		await createMember({ email: 'jean@example.fr', membershipEndsAt: '2099-12-31' });
		expect(await lookupArrivalEmail('jean@example.fr')).toEqual({
			status: 'known',
			cotisationAjour: true
		});
	});

	it('retourne known + cotisationAjour via une cotisation en base, email insensible à la casse', async () => {
		const member = await createMember({ email: 'jean@example.fr' });
		await testDb.insert(schema.memberships).values({
			memberId: member.id,
			amount: '10.00',
			startDate: todayStr(),
			endDate: '2099-12-31'
		});
		expect(await lookupArrivalEmail('Jean@Example.FR')).toEqual({
			status: 'known',
			cotisationAjour: true
		});
	});

	it('retourne known + cotisation échue pour un membre expiré', async () => {
		await createMember({ email: 'jean@example.fr', membershipEndsAt: '2000-01-01' });
		expect(await lookupArrivalEmail('jean@example.fr')).toEqual({
			status: 'known',
			cotisationAjour: false
		});
	});

	it('retourne known + cotisation échue pour un membre sans aucune cotisation', async () => {
		await createMember({ email: 'jean@example.fr' });
		expect(await lookupArrivalEmail('jean@example.fr')).toEqual({
			status: 'known',
			cotisationAjour: false
		});
	});
});

// ---------------------------------------------------------------------------
// createArrivalRequest — résolution de l'identité (anti-usurpation)
// ---------------------------------------------------------------------------

describe('createArrivalRequest — identité résolue par le serveur', () => {
	it("recopie l'identité depuis la fiche membre et ignore l'identité déclarée", async () => {
		await createMember({
			email: 'jean@example.fr',
			firstname: 'Jean',
			lastname: 'DUPONT',
			phoneMobile: '0612345678',
			consentEmail: true
		});

		const result = await createArrivalRequest(
			validAccueilInput({
				email: 'jean@example.fr',
				firstname: 'Pirate',
				lastname: 'FAUX',
				consentEmail: false
			})
		);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const row = await getRequestRow(result.requestId);
		expect(row.firstname).toBe('Jean');
		expect(row.lastname).toBe('DUPONT');
		expect(row.phoneMobile).toBe('0612345678');
		expect(row.consentEmail).toBe(true);
		// Seule la fiche membre préexistante : aucune nouvelle écriture métier.
		expect(await countBusinessWrites()).toEqual({
			members: 1,
			memberships: 0,
			donations: 0,
			repairs: 0,
			attendances: 0
		});
	});

	it("accepte un dépôt sans identité pour un email connu (étapes sautées)", async () => {
		await createMember({ email: 'jean@example.fr', firstname: 'Jean', lastname: 'DUPONT' });

		const input = validAccueilInput({ email: 'jean@example.fr' });
		delete input.firstname;
		delete input.lastname;
		const result = await createArrivalRequest(input);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const row = await getRequestRow(result.requestId);
		expect(row.firstname).toBe('Jean');
		expect(row.lastname).toBe('DUPONT');
	});

	it("refuse un email inconnu sans prénom (400) sans écriture", async () => {
		const input = validAccueilInput();
		delete input.firstname;
		const result = await createArrivalRequest(input);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(400);
			expect(result.error).toContain('Prénom et nom');
		}
		expect(await countTable(schema.arrivalRequests)).toBe(0);
		expectNoBusinessWrites(await countBusinessWrites());
	});

	it("refuse un email inconnu sans nom (400) sans écriture", async () => {
		const input = validAccueilInput();
		delete input.lastname;
		const result = await createArrivalRequest(input);

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.status).toBe(400);
		expect(await countTable(schema.arrivalRequests)).toBe(0);
	});

	it('ne stocke pas de moyen de paiement sans montant déclaré', async () => {
		const result = await createArrivalRequest(
			validAccueilInput({ cotisationPaymentMethod: 'especes', donPaymentMethod: 'carte' })
		);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const row = await getRequestRow(result.requestId);
		expect(row.cotisationAmount).toBeNull();
		expect(row.cotisationPaymentMethod).toBeNull();
		expect(row.donAmount).toBeNull();
		expect(row.donPaymentMethod).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// getArrivalRequestByToken
// ---------------------------------------------------------------------------

describe('getArrivalRequestByToken', () => {
	it('retrouve la demande par son token', async () => {
		const { created } = await setupPendingRequest();

		const found = await getArrivalRequestByToken(created.token);

		expect(found).not.toBeNull();
		expect(found?.id).toBe(created.requestId);
		expect(found?.status).toBe('pending');
		expect(found?.tokenHash).toBe(hashOpaqueToken(created.token));
	});

	it('retourne null pour un token inconnu', async () => {
		await setupPendingRequest();
		expect(await getArrivalRequestByToken('token-inexistant')).toBeNull();
	});

	it('marque une demande périmée comme expired et le persiste', async () => {
		const { created } = await setupPendingRequest();
		await testDb
			.update(schema.arrivalRequests)
			.set({ expiresAt: new Date(Date.now() - 60_000) })
			.where(eq(schema.arrivalRequests.id, created.requestId));

		const found = await getArrivalRequestByToken(created.token);

		expect(found?.status).toBe('expired');
		expect((await getRequestRow(created.requestId)).status).toBe('expired');
	});
});

describe('presentArrivalRequest — filtrage du payload navigateur', () => {
	it('retire les secrets et toutes les données financières pour un volunteer', async () => {
		const { created } = await setupPendingRequest({
			cotisationAmount: 10,
			cotisationPaymentMethod: 'especes',
			donAmount: 5,
			donPaymentMethod: 'carte',
			donAddress: '1 rue du Test',
			donZip: '75001',
			donTown: 'Paris'
		});
		const row = await getRequestRow(created.requestId);

		const view = presentArrivalRequest(row, false);

		expect(view).not.toHaveProperty('tokenHash');
		expect(view).not.toHaveProperty('clientRequestId');
		expect(view).toMatchObject({
			email: 'marie@example.fr',
			cotisationAmount: null,
			cotisationPaymentMethod: null,
			donAmount: null,
			donPaymentMethod: null,
			donAddress: null,
			donZip: null,
			donTown: null
		});
	});

	it('conserve les finances pour un trésorier sans jamais exposer les secrets', async () => {
		const { created } = await setupPendingRequest({
			cotisationAmount: 10,
			donAmount: 5,
			donAddress: '1 rue du Test'
		});
		const row = await getRequestRow(created.requestId);

		const view = presentArrivalRequest(row, true);

		expect(view).toMatchObject({
			cotisationAmount: '10.00',
			donAmount: '5.00',
			donAddress: '1 rue du Test'
		});
		expect(view).not.toHaveProperty('tokenHash');
		expect(view).not.toHaveProperty('clientRequestId');
	});
});

// ---------------------------------------------------------------------------
// validateArrivalRequest — habilitations
// ---------------------------------------------------------------------------

describe('validateArrivalRequest — habilitations', () => {
	it('refuse un acteur viewer (403) sans écritures', async () => {
		const viewer = await createUser({ email: 'viewer@example.fr', role: 'viewer' });
		const { session, table, created } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({ sessionId: session.id, tableId: table.id }),
			actorFor(viewer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(403);
			expect(result.error).toContain('Droits insuffisants');
		}
		expectNoBusinessWrites(await countBusinessWrites());
		expect((await getRequestRow(created.requestId)).status).toBe('pending');
	});

	it('interdit à un volunteer de valider une opération financière (403)', async () => {
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const { session, table, created } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				cotisationAmount: 10
			}),
			actorFor(volunteer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(403);
			expect(result.error).toContain('trésorier');
		}
		expectNoBusinessWrites(await countBusinessWrites());
		expect((await getRequestRow(created.requestId)).status).toBe('pending');
	});

	it('interdit à un volunteer de valider un don seul (403)', async () => {
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const { session, table, created } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				donAmount: 20,
				donAddress: '1 rue de la Paix',
				donZip: '69000',
				donTown: 'Lyon'
			}),
			actorFor(volunteer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(403);
		}
		expectNoBusinessWrites(await countBusinessWrites());
	});

	it('accepte un volunteer sans opération financière (membre existant à jour)', async () => {
		const existing = await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31' // cotisation à jour : rien à encaisser
		});
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const { session, table, created } = await setupPendingRequest({
			firstname: 'Jean',
			lastname: 'DUPONT',
			email: 'jean@example.fr'
		});

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				firstname: 'Jean',
				lastname: 'DUPONT',
				email: 'jean@example.fr'
			}),
			actorFor(volunteer)
		);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.memberId).toBe(existing.id);
			expect(result.donationId).toBeNull();
		}

		// Pas de membre dupliqué, pas d'encaissement, mais réparation + présence.
		expect(await countTable(schema.members)).toBe(1);
		expect(await countTable(schema.memberships)).toBe(0);
		expect(await countTable(schema.donations)).toBe(0);
		expect(await countTable(schema.repairs)).toBe(1);
		expect(await countTable(schema.attendances)).toBe(1);
	});
});

// ---------------------------------------------------------------------------
// validateArrivalRequest — validation complète par un trésorier
// ---------------------------------------------------------------------------

describe('validateArrivalRequest — validation treasurer complète', () => {
	it('crée membre + cotisation + don + réparation + présence + table et audite', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest();
		const today = todayStr();
		const endDate = addMonths(today, 12);

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				cotisationAmount: 10,
				cotisationPaymentMethod: 'especes',
				cotisationStartDate: today,
				cotisationEndDate: endDate,
				donAmount: 50,
				donPaymentMethod: 'carte',
				donAddress: '10 avenue Jean Jaurès',
				donZip: '69007',
				donTown: 'Lyon'
			}),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.requestId).toBe(created.requestId);
		expect(result.sessionId).toBe(session.id);
		expect(result.tableId).toBe(table.id);
		expect(result.donationId).not.toBeNull();
		expect(result.donAmount).toBe(50);
		expect(result.donorEmail).toBe('marie@example.fr');
		expect(result.donorName).toBe('Marie Martin');

		// Membre créé, normalisé, puis activé par la cotisation.
		const members = await testDb.select().from(schema.members);
		expect(members.length).toBe(1);
		expect(members[0].id).toBe(result.memberId);
		expect(members[0].lastname).toBe('MARTIN');
		expect(members[0].email).toBe('marie@example.fr');
		expect(members[0].status).toBe('active');
		expect(members[0].membershipEndsAt).toBe(endDate);
		expect(members[0].validatedAt).not.toBeNull();

		// Cotisation encaissée.
		const memberships = await testDb.select().from(schema.memberships);
		expect(memberships.length).toBe(1);
		expect(memberships[0].memberId).toBe(result.memberId);
		expect(memberships[0].amount).toBe('10.00');
		expect(memberships[0].startDate).toBe(today);
		expect(memberships[0].endDate).toBe(endDate);

		// Don avec reçu fiscal (adresse du donateur).
		const donations = await testDb.select().from(schema.donations);
		expect(donations.length).toBe(1);
		expect(donations[0].id).toBe(result.donationId);
		expect(donations[0].memberId).toBe(result.memberId);
		expect(donations[0].amount).toBe('50.00');
		expect(donations[0].donorAddress).toBe('10 avenue Jean Jaurès');
		expect(donations[0].donorEmail).toBe('marie@example.fr');

		// Réparation rattachée à la séance et à la table.
		const repairs = await testDb.select().from(schema.repairs);
		expect(repairs.length).toBe(1);
		expect(repairs[0].id).toBe(result.repairId);
		expect(repairs[0].memberId).toBe(result.memberId);
		expect(repairs[0].sessionId).toBe(session.id);
		expect(repairs[0].tableId).toBe(table.id);
		expect(repairs[0].result).toBe('in_progress');
		expect(repairs[0].objectDescription).toBe('Grille-pain qui ne chauffe plus');

		// Présence visiteur à la table.
		const attendances = await testDb.select().from(schema.attendances);
		expect(attendances.length).toBe(1);
		expect(attendances[0].memberId).toBe(result.memberId);
		expect(attendances[0].sessionId).toBe(session.id);
		expect(attendances[0].tableId).toBe(table.id);
		expect(attendances[0].role).toBe('visiteur');

		// Demande marquée validée et reliée aux écritures produites.
		const row = await getRequestRow(created.requestId);
		expect(row.status).toBe('validated');
		expect(row.memberId).toBe(result.memberId);
		expect(row.repairId).toBe(result.repairId);
		expect(row.donationId).toBe(result.donationId);
		expect(row.tableId).toBe(table.id);
		expect(row.sessionId).toBe(session.id);
		expect(row.validatedByUserId).toBe(treasurer.id);
		expect(row.validatedAt).not.toBeNull();

		// Journal d'audit.
		const audits = await testDb.select().from(schema.auditLogs);
		expect(audits.length).toBe(1);
		expect(audits[0].action).toBe('arrival.validated');
		expect(audits[0].entityType).toBe('arrival_request');
		expect(audits[0].entityId).toBe(String(created.requestId));
		expect(audits[0].actorUserId).toBe(treasurer.id);
	});
});

// ---------------------------------------------------------------------------
// validateArrivalRequest — règles métier et atomicité
// ---------------------------------------------------------------------------

describe('validateArrivalRequest — règles métier et rollback', () => {
	it("refuse une table appartenant à une autre séance (400) sans écritures", async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, created } = await setupPendingRequest();
		const otherSession = await createSession({ startTime: '14:00' });
		const otherTable = await createTable(otherSession.id, "Table de l'autre séance");

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: otherTable.id, // table d'une AUTRE séance
				cotisationAmount: 10
			}),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(400);
			expect(result.error).toContain("n'appartient pas");
		}

		// Rollback : aucune écriture métier, demande toujours pending.
		expectNoBusinessWrites(await countBusinessWrites());
		expect((await getRequestRow(created.requestId)).status).toBe('pending');
		expect(await countTable(schema.auditLogs)).toBe(0);
	});

	it('refuse une séance inexistante (404)', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { table, created } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({ sessionId: 9999, tableId: table.id }),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(404);
			expect(result.error).toContain('Séance');
		}
		expectNoBusinessWrites(await countBusinessWrites());
	});

	it('refuse un token inconnu (404)', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			'token-inexistant',
			validValidationInput({ sessionId: session.id, tableId: table.id }),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(404);
			expect(result.error).toBe('Demande introuvable');
		}
	});

	it("refuse un email connu associé à un autre nom (409) sans écritures", async () => {
		await createMember({ email: 'jean@example.fr', lastname: 'DUPONT' });
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest({
			email: 'jean@example.fr',
			lastname: 'DURAND'
		});

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				firstname: 'Jean',
				lastname: 'DURAND',
				email: 'jean@example.fr',
				cotisationAmount: 10
			}),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(409);
			expect(result.error).toContain('autre nom');
		}
		// Seul le membre préexistant demeure, aucune autre écriture.
		expect(await countTable(schema.members)).toBe(1);
		expect(await countTable(schema.memberships)).toBe(0);
		expect(await countTable(schema.repairs)).toBe(0);
		expect(await countTable(schema.attendances)).toBe(0);
		expect((await getRequestRow(created.requestId)).status).toBe('pending');
	});

	it('exige une cotisation pour un nouveau membre (400) avec rollback', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({ sessionId: session.id, tableId: table.id }),
			// pas de cotisationAmount alors que le membre est nouveau
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(400);
			expect(result.error).toContain('cotisation');
		}

		// La création du membre est annulée par le rollback.
		expectNoBusinessWrites(await countBusinessWrites());
		expect((await getRequestRow(created.requestId)).status).toBe('pending');
	});

	it('refuse un don sans adresse complète (400) et annule aussi la cotisation', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				cotisationAmount: 10, // cotisation OK…
				donAmount: 50 // …mais don sans aucune adresse → erreur en cours de transaction
			}),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(400);
			expect(result.error).toContain('Adresse');
		}

		// Atomicité : ni le membre, ni la cotisation déjà insérée ne sont conservés.
		expectNoBusinessWrites(await countBusinessWrites());
		expect((await getRequestRow(created.requestId)).status).toBe('pending');
		expect(await countTable(schema.auditLogs)).toBe(0);
	});

	it('refuse une demande déjà validée (409)', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest();
		const input = validValidationInput({
			sessionId: session.id,
			tableId: table.id,
			cotisationAmount: 10
		});

		const first = await validateArrivalRequest(created.token, input, actorFor(treasurer));
		expect(first.ok).toBe(true);

		const second = await validateArrivalRequest(created.token, input, actorFor(treasurer));
		expect(second.ok).toBe(false);
		if (!second.ok) {
			expect(second.status).toBe(409);
			expect(second.error).toContain('déjà');
		}

		// Pas de doubles écritures métier.
		expect(await countTable(schema.members)).toBe(1);
		expect(await countTable(schema.memberships)).toBe(1);
		expect(await countTable(schema.repairs)).toBe(1);
		expect(await countTable(schema.attendances)).toBe(1);
	});

	it('refuse une demande expirée (410) sans écritures', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest();
		await testDb
			.update(schema.arrivalRequests)
			.set({ expiresAt: new Date(Date.now() - 60_000) })
			.where(eq(schema.arrivalRequests.id, created.requestId));

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				cotisationAmount: 10
			}),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(410);
			expect(result.error).toBe('Cette demande a expiré');
		}
		expectNoBusinessWrites(await countBusinessWrites());
	});
});

// ---------------------------------------------------------------------------
// Corrections d'email, archives et concurrence
// ---------------------------------------------------------------------------

describe('validateArrivalRequest — identité corrigée par le staff', () => {
	it('retrouve la fiche depuis le email du QR puis applique une correction d’email', async () => {
		const existing = await createMember({
			email: 'ancien@example.fr',
			lastname: 'MARTIN',
			membershipEndsAt: '2099-12-31'
		});
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const { session, table, created } = await setupPendingRequest({
			email: 'ancien@example.fr',
			lastname: 'Martin'
		});

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				email: 'nouveau@example.fr',
				lastname: 'Martin'
			}),
			actorFor(volunteer)
		);

		expect(result.ok).toBe(true);
		if (result.ok) expect(result.memberId).toBe(existing.id);
		expect(await countTable(schema.members)).toBe(1);
		const [member] = await testDb.select().from(schema.members);
		expect(member.email).toBe('nouveau@example.fr');
	});

	it('refuse une correction vers le email d’une autre fiche sans écritures', async () => {
		await createMember({ email: 'ancien@example.fr', lastname: 'MARTIN' });
		await createMember({ email: 'autre@example.fr', lastname: 'MARTIN' });
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest({
			email: 'ancien@example.fr',
			lastname: 'Martin'
		});

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				email: 'autre@example.fr',
				lastname: 'Martin',
				cotisationAmount: 10
			}),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.status).toBe(409);
		expect(await countTable(schema.members)).toBe(2);
		expect(await countTable(schema.memberships)).toBe(0);
		expect(await countTable(schema.repairs)).toBe(0);
	});

	it('ne réactive pas une fiche archivée pour un volunteer', async () => {
		await createMember({
			email: 'marie@example.fr',
			lastname: 'MARTIN',
			membershipEndsAt: '2099-12-31',
			deletedAt: new Date()
		});
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const { session, table, created } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({ sessionId: session.id, tableId: table.id }),
			actorFor(volunteer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.status).toBe(409);
		expect(await countTable(schema.repairs)).toBe(0);
		expect((await getRequestRow(created.requestId)).status).toBe('pending');
	});

	it('permet à un treasurer de réactiver explicitement une fiche archivée', async () => {
		const existing = await createMember({
			email: 'marie@example.fr',
			lastname: 'MARTIN',
			membershipEndsAt: '2099-12-31',
			deletedAt: new Date()
		});
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest();

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({ sessionId: session.id, tableId: table.id }),
			actorFor(treasurer)
		);

		expect(result.ok).toBe(true);
		const [member] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, existing.id));
		expect(member.deletedAt).toBeNull();
	});

	it('exige un treasurer même si le volunteer efface un montant déclaré', async () => {
		await createMember({
			email: 'marie@example.fr',
			lastname: 'MARTIN',
			membershipEndsAt: '2099-12-31'
		});
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const { session, table, created } = await setupPendingRequest({ cotisationAmount: 10 });

		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({ sessionId: session.id, tableId: table.id }),
			actorFor(volunteer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.status).toBe(403);
		expect(await countTable(schema.memberships)).toBe(0);
	});

	it('refuse à un volunteer un nouveau profil sans cotisation avec 403, pas 400', async () => {
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const { session, table, created } = await setupPendingRequest();
		const result = await validateArrivalRequest(
			created.token,
			validValidationInput({ sessionId: session.id, tableId: table.id }),
			actorFor(volunteer)
		);
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.status).toBe(403);
		expectNoBusinessWrites(await countBusinessWrites());
	});

	it('ne valide qu’une fois un même QR traité concurremment', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest();
		const input = validValidationInput({
			sessionId: session.id,
			tableId: table.id,
			cotisationAmount: 10
		});

		const results = await Promise.all([
			validateArrivalRequest(created.token, input, actorFor(treasurer)),
			validateArrivalRequest(created.token, input, actorFor(treasurer))
		]);

		expect(results.filter((result) => result.ok)).toHaveLength(1);
		expect(results.filter((result) => !result.ok)).toHaveLength(1);
		expect(await countTable(schema.members)).toBe(1);
		expect(await countTable(schema.memberships)).toBe(1);
		expect(await countTable(schema.repairs)).toBe(1);
		expect(await countTable(schema.attendances)).toBe(1);
	});
});

// ---------------------------------------------------------------------------
// rejectArrivalRequest
// ---------------------------------------------------------------------------

describe('rejectArrivalRequest', () => {
	it('refuse la demande sans écritures métier et audite le refus', async () => {
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const { created } = await setupPendingRequest({
			cotisationAmount: 10,
			donAmount: 5
		});

		const result = await rejectArrivalRequest(
			created.token,
			'Demande en double avec une inscription en ligne',
			actorFor(volunteer)
		);

		expect(result.ok).toBe(true);

		const row = await getRequestRow(created.requestId);
		expect(row.status).toBe('rejected');
		expect(row.rejectionReason).toBe('Demande en double avec une inscription en ligne');
		expect(row.validatedByUserId).toBe(volunteer.id);
		expect(row.validatedAt).not.toBeNull();

		// Aucun membre, cotisation, don, réparation ou présence créé.
		expectNoBusinessWrites(await countBusinessWrites());

		const audits = await testDb.select().from(schema.auditLogs);
		expect(audits.length).toBe(1);
		expect(audits[0].action).toBe('arrival.rejected');
		expect(audits[0].entityType).toBe('arrival_request');
		expect(audits[0].entityId).toBe(String(created.requestId));
		expect(audits[0].actorUserId).toBe(volunteer.id);
	});

	it('refuse un acteur viewer (403)', async () => {
		const viewer = await createUser({ email: 'viewer@example.fr', role: 'viewer' });
		const { created } = await setupPendingRequest();

		const result = await rejectArrivalRequest(created.token, 'Motif valable', actorFor(viewer));

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(403);
		}
		expect((await getRequestRow(created.requestId)).status).toBe('pending');
		expect(await countTable(schema.auditLogs)).toBe(0);
	});

	it('refuse un token inconnu (404)', async () => {
		const volunteer = await createUser({ email: 'benevole@example.fr', role: 'volunteer' });
		const result = await rejectArrivalRequest(
			'token-inexistant',
			'Motif valable',
			actorFor(volunteer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(404);
			expect(result.error).toBe('Demande introuvable');
		}
	});

	it('refuse une demande déjà validée (409)', async () => {
		const treasurer = await createUser({ email: 'tresorier@example.fr', role: 'treasurer' });
		const { session, table, created } = await setupPendingRequest();
		const validated = await validateArrivalRequest(
			created.token,
			validValidationInput({
				sessionId: session.id,
				tableId: table.id,
				cotisationAmount: 10
			}),
			actorFor(treasurer)
		);
		expect(validated.ok).toBe(true);

		const result = await rejectArrivalRequest(
			created.token,
			'Tentative de refus après validation',
			actorFor(treasurer)
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(409);
			expect(result.error).toContain('déjà');
		}
		expect((await getRequestRow(created.requestId)).status).toBe('validated');
	});
});

// ---------------------------------------------------------------------------
// expirePendingArrivalRequests (tâche de nettoyage)
// ---------------------------------------------------------------------------

describe('expirePendingArrivalRequests', () => {
	it("n'expire que les demandes pending périmées", async () => {
		const fresh = await createArrivalRequest(validAccueilInput());
		const stale = await createArrivalRequest(validAccueilInput());
		expect(fresh.ok).toBe(true);
		expect(stale.ok).toBe(true);
		if (!fresh.ok || !stale.ok) return;

		await testDb
			.update(schema.arrivalRequests)
			.set({ expiresAt: new Date(Date.now() - 60_000) })
			.where(eq(schema.arrivalRequests.id, stale.requestId));

		const expiredCount = await expirePendingArrivalRequests();

		expect(expiredCount).toBe(1);
		expect((await getRequestRow(stale.requestId)).status).toBe('expired');
		expect((await getRequestRow(fresh.requestId)).status).toBe('pending');
	});
});
