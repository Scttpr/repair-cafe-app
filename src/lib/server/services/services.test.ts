import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { getSetting } from './settings';
import { findMemberByEmail, getMembershipEnd, buildLookup, findPossibleDuplicates } from './members';
import { recordMembership } from './memberships';
import {
	recordRepair,
	assignRepairer,
	removeRepair,
	resolveCo2SavedKg,
	updateRepair
} from './repairs';
import { getCapacity, registerAttendance, unregisterAttendance } from './attendances';
import { eq } from 'drizzle-orm';
import { todayStr } from '$lib/dates';

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

// ---------------------------------------------------------------------------
// Helpers de création de données de test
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

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------

describe('getSetting', () => {
	it('retourne la valeur stockée si la clé existe', async () => {
		await testDb.insert(schema.settings).values({ key: 'test_key', value: 'test_value' });
		expect(await getSetting('test_key', 'fallback', testDb)).toBe('test_value');
	});

	it('retourne le fallback si la clé est absente', async () => {
		expect(await getSetting('missing_key', 'fallback_value', testDb)).toBe('fallback_value');
	});

	it('retourne le fallback si la valeur est NULL', async () => {
		await testDb.insert(schema.settings).values({ key: 'null_key', value: null });
		expect(await getSetting('null_key', 'fallback', testDb)).toBe('fallback');
	});
});

// ---------------------------------------------------------------------------
// members : findMemberByEmail
// ---------------------------------------------------------------------------

describe('findMemberByEmail', () => {
	it('trouve un membre par email exact', async () => {
		const member = await createMember({ email: 'jean@example.fr' });
		const found = await findMemberByEmail('jean@example.fr', testDb);
		expect(found).not.toBeNull();
		expect(found?.id).toBe(member.id);
	});

	it('recherche insensible à la casse', async () => {
		await createMember({ email: 'jean@example.fr' });
		expect(await findMemberByEmail('JEAN@EXAMPLE.FR', testDb)).not.toBeNull();
		expect(await findMemberByEmail('Jean@Example.Fr', testDb)).not.toBeNull();
	});

	it('ignore les espaces autour de l\'email', async () => {
		await createMember({ email: 'jean@example.fr' });
		expect(await findMemberByEmail('  jean@example.fr  ', testDb)).not.toBeNull();
	});

	it('retourne null si aucun membre ne correspond', async () => {
		expect(await findMemberByEmail('inconnu@example.fr', testDb)).toBeNull();
	});

	it('retourne null si la table est vide', async () => {
		expect(await findMemberByEmail('jean@example.fr', testDb)).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// members : getMembershipEnd
// ---------------------------------------------------------------------------

describe('getMembershipEnd', () => {
	it('retourne la date de la fiche membre si pas de cotisation', async () => {
		const member = await createMember({ membershipEndsAt: '2026-06-15' });
		const end = await getMembershipEnd(member.id, member.membershipEndsAt, testDb);
		expect(end).toBe('2026-06-15');
	});

	it('retourne la date max des cotisations si plus récente que la fiche', async () => {
		const member = await createMember({ membershipEndsAt: '2026-01-01' });
		await testDb.insert(schema.memberships).values({
			memberId: member.id,
			amount: '10.00',
			startDate: '2026-01-01',
			endDate: '2027-01-01'
		});
		const end = await getMembershipEnd(member.id, member.membershipEndsAt, testDb);
		expect(end).toBe('2027-01-01');
	});

	it('retourne la date de la fiche si plus récente que les cotisations', async () => {
		const member = await createMember({ membershipEndsAt: '2028-06-15' });
		await testDb.insert(schema.memberships).values({
			memberId: member.id,
			amount: '10.00',
			startDate: '2026-01-01',
			endDate: '2027-01-01'
		});
		const end = await getMembershipEnd(member.id, member.membershipEndsAt, testDb);
		expect(end).toBe('2028-06-15');
	});

	it('retourne null si aucune date nulle part', async () => {
		const member = await createMember({ membershipEndsAt: null });
		const end = await getMembershipEnd(member.id, null, testDb);
		expect(end).toBeNull();
	});

	it('prend le max parmi plusieurs cotisations', async () => {
		const member = await createMember({ membershipEndsAt: null });
		await testDb.insert(schema.memberships).values([
			{ memberId: member.id, amount: '10.00', startDate: '2024-01-01', endDate: '2025-01-01' },
			{ memberId: member.id, amount: '10.00', startDate: '2025-01-01', endDate: '2026-01-01' },
			{ memberId: member.id, amount: '10.00', startDate: '2026-01-01', endDate: '2027-06-15' }
		]);
		const end = await getMembershipEnd(member.id, null, testDb);
		expect(end).toBe('2027-06-15');
	});
});

// ---------------------------------------------------------------------------
// members : buildLookup (règle anti-usurpation)
// ---------------------------------------------------------------------------

describe('buildLookup', () => {
	it('retourne not_found si email inconnu', async () => {
		const result = await buildLookup('inconnu@example.fr', 'DUPONT', testDb);
		expect(result).toEqual({ status: 'not_found' });
	});

	it('retourne mismatch si email connu mais nom différent', async () => {
		await createMember({ email: 'jean@example.fr', lastname: 'DUPONT' });
		const result = await buildLookup('jean@example.fr', 'DURAND', testDb);
		expect(result).toEqual({ status: 'mismatch' });
	});

	it('retourne mismatch si le nom ne correspond pas (casse ignorée)', async () => {
		await createMember({ email: 'jean@example.fr', lastname: 'DUPONT' });
		// "dupont" en minuscules doit matcher "DUPONT"
		const result = await buildLookup('jean@example.fr', 'dupont', testDb);
		expect(result.status).toBe('found');
	});

	it('retourne found avec les infos du membre si email + nom correspondent', async () => {
		const member = await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			firstname: 'Jean',
			membershipEndsAt: '2027-01-01',
			address: '1 rue de la Paix',
			zip: '69000',
			town: 'Lyon'
		});
		const result = await buildLookup('jean@example.fr', 'DUPONT', testDb);
		expect(result.status).toBe('found');
		if (result.status === 'found') {
			expect(result.firstname).toBe('Jean');
			expect(result.lastname).toBe('DUPONT');
			expect(result.membershipEndsAt).toBe('2027-01-01');
			expect(result.hasAddress).toBe(true);
			expect(result.address).toBe('1 rue de la Paix');
		}
	});

	it('cotisationAjour = true si la date de fin est dans le futur', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2099-12-31'
		});
		const result = await buildLookup('jean@example.fr', 'DUPONT', testDb);
		expect(result.status).toBe('found');
		if (result.status === 'found') {
			expect(result.cotisationAjour).toBe(true);
		}
	});

	it('cotisationAjour = false si la date de fin est dépassée', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2020-01-01'
		});
		const result = await buildLookup('jean@example.fr', 'DUPONT', testDb);
		expect(result.status).toBe('found');
		if (result.status === 'found') {
			expect(result.cotisationAjour).toBe(false);
		}
	});

	it('cotisationAjour = false si aucune date de fin', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: null
		});
		const result = await buildLookup('jean@example.fr', 'DUPONT', testDb);
		expect(result.status).toBe('found');
		if (result.status === 'found') {
			expect(result.cotisationAjour).toBe(false);
		}
	});

	it('hasAddress = false si adresse incomplète', async () => {
		await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			address: '1 rue de la Paix',
			zip: null,
			town: null
		});
		const result = await buildLookup('jean@example.fr', 'DUPONT', testDb);
		expect(result.status).toBe('found');
		if (result.status === 'found') {
			expect(result.hasAddress).toBe(false);
		}
	});

	it('utilise le max(fiche, cotisations) pour cotisationAjour', async () => {
		const member = await createMember({
			email: 'jean@example.fr',
			lastname: 'DUPONT',
			membershipEndsAt: '2020-01-01' // fiche expirée
		});
		// Mais une cotisation récente en base
		await testDb.insert(schema.memberships).values({
			memberId: member.id,
			amount: '10.00',
			startDate: '2026-01-01',
			endDate: '2099-12-31'
		});
		const result = await buildLookup('jean@example.fr', 'DUPONT', testDb);
		expect(result.status).toBe('found');
		if (result.status === 'found') {
			expect(result.cotisationAjour).toBe(true);
			expect(result.membershipEndsAt).toBe('2099-12-31');
		}
	});
});

// ---------------------------------------------------------------------------
// members : findPossibleDuplicates (alerte anti-doublon à la validation)
// ---------------------------------------------------------------------------

describe('findPossibleDuplicates', () => {
	it("détecte un même identifiant email avec un domaine différent", async () => {
		const existing = await createMember({ email: 'jean@gmail.com', lastname: 'DUPONT' });
		const results = await findPossibleDuplicates('jean@gmail.co', 'Jean', 'DUPONT', testDb);
		expect(results.length).toBe(1);
		expect(results[0].id).toBe(existing.id);
		expect(results[0].reason).toContain('domaine différent');
	});

	it('détecte un email à petite distance (coquille)', async () => {
		const existing = await createMember({ email: 'jeandupont@example.fr', lastname: 'MARTIN' });
		const results = await findPossibleDuplicates('jean.dupont@example.fr', 'Paul', 'DURAND', testDb);
		expect(results.length).toBe(1);
		expect(results[0].id).toBe(existing.id);
		expect(results[0].reason).toContain('email proche');
	});

	it('détecte un même nom complet avec un autre email', async () => {
		const existing = await createMember({
			email: 'jean.dupont@work.fr',
			firstname: 'Jean',
			lastname: 'DUPONT'
		});
		const results = await findPossibleDuplicates('j.dupont@mail.fr', 'Jean', 'Dupont', testDb);
		expect(results.length).toBe(1);
		expect(results[0].id).toBe(existing.id);
		expect(results[0].reason).toContain('même nom complet');
	});

	it("ignore la correspondance exacte d'email (gérée en amont)", async () => {
		await createMember({ email: 'jean@example.fr', firstname: 'Jean', lastname: 'DUPONT' });
		const results = await findPossibleDuplicates('jean@example.fr', 'Jean', 'DUPONT', testDb);
		expect(results).toEqual([]);
	});

	it('ne détecte pas un simple homonyme (même nom de famille seul)', async () => {
		await createMember({ email: 'pierre@example.fr', firstname: 'Pierre', lastname: 'DUPONT' });
		const results = await findPossibleDuplicates('jean@autre.fr', 'Jean', 'DUPONT', testDb);
		expect(results).toEqual([]);
	});

	it('ne retourne rien sans fiche proche', async () => {
		await createMember({ email: 'marie@example.fr', firstname: 'Marie', lastname: 'MARTIN' });
		const results = await findPossibleDuplicates('jean@autre.fr', 'Jean', 'DUPONT', testDb);
		expect(results).toEqual([]);
	});

	it('limite à 3 suggestions en privilégiant les signaux email', async () => {
		// 4 fiches avec le même identifiant, domaines différents
		for (const domain of ['a.fr', 'b.fr', 'c.fr', 'd.fr']) {
			await createMember({ email: `jean@${domain}`, lastname: 'DUPONT' });
		}
		const results = await findPossibleDuplicates('jean@e.fr', 'Jean', 'DUPONT', testDb);
		expect(results.length).toBe(3);
		expect(results.every((r) => r.reason.includes('domaine différent'))).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// memberships : recordMembership
// ---------------------------------------------------------------------------

describe('recordMembership', () => {
	it('crée une cotisation et met à jour la fiche membre', async () => {
		const member = await createMember({ status: 'draft', membershipEndsAt: null });

		const result = await recordMembership(
			{
				memberId: member.id,
				amount: 20,
				startDate: '2026-01-01',
				endDate: '2027-01-01'
			},
			testDb
		);

		expect(result.id).toBeDefined();

		// Vérifier que la cotisation est en base
		const [membership] = await testDb
			.select()
			.from(schema.memberships)
			.where(eq(schema.memberships.id, result.id));
		expect(membership).toBeDefined();
		expect(membership.amount).toBe('20.00');
		expect(membership.memberId).toBe(member.id);

		// Vérifier que la fiche membre est mise à jour
		const [updatedMember] = await testDb
			.select()
			.from(schema.members)
			.where(eq(schema.members.id, member.id));
		expect(updatedMember.status).toBe('active');
		expect(updatedMember.membershipEndsAt).toBe('2027-01-01');
		expect(updatedMember.validatedAt).not.toBeNull();
	});

	it('utilise l\'année de startDate par défaut', async () => {
		const member = await createMember();
		const result = await recordMembership(
			{
				memberId: member.id,
				amount: 10,
				startDate: '2026-06-15',
				endDate: '2027-06-15'
			},
			testDb
		);

		const [membership] = await testDb
			.select()
			.from(schema.memberships)
			.where(eq(schema.memberships.id, result.id));
		expect(membership.year).toBe(2026);
	});

	it('utilise le label par défaut avec l\'année', async () => {
		const member = await createMember();
		const result = await recordMembership(
			{
				memberId: member.id,
				amount: 10,
				startDate: '2026-01-01',
				endDate: '2027-01-01'
			},
			testDb
		);

		const [membership] = await testDb
			.select()
			.from(schema.memberships)
			.where(eq(schema.memberships.id, result.id));
		expect(membership.label).toBe('Adhésion / cotisation 2026');
	});

	it('accepte un label personnalisé', async () => {
		const member = await createMember();
		const result = await recordMembership(
			{
				memberId: member.id,
				amount: 10,
				startDate: '2026-01-01',
				endDate: '2027-01-01',
				label: 'Cotisation réduite'
			},
			testDb
		);

		const [membership] = await testDb
			.select()
			.from(schema.memberships)
			.where(eq(schema.memberships.id, result.id));
		expect(membership.label).toBe('Cotisation réduite');
	});

	it('accepte une année explicite différente de startDate', async () => {
		const member = await createMember();
		const result = await recordMembership(
			{
				memberId: member.id,
				amount: 10,
				startDate: '2026-01-01',
				endDate: '2027-01-01',
				year: 2025
			},
			testDb
		);

		const [membership] = await testDb
			.select()
			.from(schema.memberships)
			.where(eq(schema.memberships.id, result.id));
		expect(membership.year).toBe(2025);
	});

	it('refuse un membre archivé et une période invalide', async () => {
		const archived = await createMember({ deletedAt: new Date() });
		await expect(
			recordMembership(
				{
					memberId: archived.id,
					amount: 10,
					startDate: '2026-01-01',
					endDate: '2027-01-01'
				},
				testDb
			)
		).rejects.toThrow('archivé');
		const member = await createMember({ email: 'valid@example.fr' });
		await expect(
			recordMembership(
				{
					memberId: member.id,
					amount: 10,
					startDate: '2027-01-01',
					endDate: '2026-01-01'
				},
				testDb
			)
		).rejects.toThrow('Période');
		expect(await testDb.select().from(schema.memberships)).toHaveLength(0);
	});
});

// ---------------------------------------------------------------------------
// repairs : recordRepair, assignRepairer, removeRepair
// ---------------------------------------------------------------------------

describe('recordRepair', () => {
	it('crée une fiche réparation minimale', async () => {
		const result = await recordRepair(
			{ objectDescription: 'Grille-pain' },
			testDb
		);
		expect(result.id).toBeDefined();

		const [repair] = await testDb
			.select()
			.from(schema.repairs)
			.where(eq(schema.repairs.id, result.id));
		expect(repair.objectDescription).toBe('Grille-pain');
		expect(repair.result).toBeNull();
		expect(repair.memberId).toBeNull();
		expect(repair.sessionId).toBeNull();
	});

	it('crée une fiche réparation complète', async () => {
		const member = await createMember();
		const session = await createSession();

		const result = await recordRepair(
			{
				memberId: member.id,
				sessionId: session.id,
				objectDescription: 'Vélo',
				category: 'velo',
				breakageDescription: 'Freins HS',
				result: 'repaired',
				weightKg: '12.5',
				repairerName: 'Jean Réparateur',
				notes: 'RAS'
			},
			testDb
		);

		const [repair] = await testDb
			.select()
			.from(schema.repairs)
			.where(eq(schema.repairs.id, result.id));
		expect(repair.memberId).toBe(member.id);
		expect(repair.sessionId).toBe(session.id);
		expect(repair.category).toBe('velo');
		expect(repair.result).toBe('repaired');
		expect(repair.weightKg).toBe('12.50');
		expect(repair.repairerName).toBe('Jean Réparateur');
	});
});

describe('recordRepair — cohérence des objets', () => {
	it("refuse une table appartenant à une autre séance", async () => {
		const session = await createSession();
		const otherSession = await createSession({ startTime: '18:00' });
		const [otherTable] = await testDb
			.insert(schema.sessionTables)
			.values({ sessionId: otherSession.id, name: 'Autre table' })
			.returning();

		await expect(
			recordRepair(
				{
					sessionId: session.id,
					tableId: otherTable.id,
					objectDescription: 'Vélo'
				},
				testDb
			)
		).rejects.toThrow("n'appartient pas");
		expect(await testDb.select().from(schema.repairs)).toHaveLength(0);
	});

	it('refuse un membre archivé', async () => {
		const member = await createMember({ deletedAt: new Date() });
		const session = await createSession();
		await expect(
			recordRepair({ memberId: member.id, sessionId: session.id, objectDescription: 'Vélo' }, testDb)
		).rejects.toThrow('archivé');
		expect(await testDb.select().from(schema.repairs)).toHaveLength(0);
	});
});

describe('updateRepair et CO₂', () => {
	it('met à jour le résultat, le poids, le CO₂ et la résolution', async () => {
		const member = await createMember();
		const session = await createSession();
		const { id } = await recordRepair(
			{ memberId: member.id, sessionId: session.id, objectDescription: 'Vélo', result: 'in_progress' },
			testDb
		);

		expect(
			await updateRepair(
				id,
				{
					memberId: member.id,
					sessionId: session.id,
					objectDescription: 'Vélo électrique',
					result: 'repaired',
					resolutionNotes: 'Batterie remplacée',
					weightKg: '12.50',
					co2SavedKg: '30.00'
				},
				testDb
			)
		).toBe(true);
		const [repair] = await testDb.select().from(schema.repairs).where(eq(schema.repairs.id, id));
		expect(repair.objectDescription).toBe('Vélo électrique');
		expect(repair.result).toBe('repaired');
		expect(repair.resolutionNotes).toBe('Batterie remplacée');
		expect(repair.weightKg).toBe('12.50');
		expect(repair.co2SavedKg).toBe('30.00');
	});

	it('calcule le CO₂ avec le facteur configuré et préserve une valeur manuelle', async () => {
		await testDb.insert(schema.settings).values({ key: 'co2_factor_kg_per_kg', value: '2.5' });
		expect(await resolveCo2SavedKg('10', null, testDb)).toBe('25.00');
		expect(await resolveCo2SavedKg('10', '7.25', testDb)).toBe('7.25');
		expect(await resolveCo2SavedKg(null, null, testDb)).toBeNull();
	});
});

describe('assignRepairer', () => {
	it('assigne un réparateur par nom libre', async () => {
		const { id } = await recordRepair({ objectDescription: 'Vélo' }, testDb);

		await assignRepairer(id, { repairerName: 'Paul Bénévole' }, testDb);

		const [repair] = await testDb
			.select()
			.from(schema.repairs)
			.where(eq(schema.repairs.id, id));
		expect(repair.repairerName).toBe('Paul Bénévole');
		expect(repair.repairerMemberId).toBeNull();
	});

	it('assigne un réparateur membre et déduit son nom', async () => {
		const member = await createMember({ firstname: 'Marie', lastname: 'CURIE' });
		const { id } = await recordRepair({ objectDescription: 'Vélo' }, testDb);

		await assignRepairer(id, { repairerMemberId: member.id }, testDb);

		const [repair] = await testDb
			.select()
			.from(schema.repairs)
			.where(eq(schema.repairs.id, id));
		expect(repair.repairerMemberId).toBe(member.id);
		expect(repair.repairerName).toBe('Marie CURIE');
	});

	it('le nom du membre écrase le nom libre si les deux sont fournis', async () => {
		const member = await createMember({ firstname: 'Marie', lastname: 'CURIE' });
		const { id } = await recordRepair({ objectDescription: 'Vélo' }, testDb);

		await assignRepairer(
			id,
			{ repairerMemberId: member.id, repairerName: 'Nom Libre' },
			testDb
		);

		const [repair] = await testDb
			.select()
			.from(schema.repairs)
			.where(eq(schema.repairs.id, id));
		expect(repair.repairerName).toBe('Marie CURIE');
	});

	it('désassigne en passant null', async () => {
		const { id } = await recordRepair(
			{ objectDescription: 'Vélo', repairerName: 'Paul' },
			testDb
		);

		await assignRepairer(id, { repairerMemberId: null, repairerName: null }, testDb);

		const [repair] = await testDb
			.select()
			.from(schema.repairs)
			.where(eq(schema.repairs.id, id));
		expect(repair.repairerName).toBeNull();
		expect(repair.repairerMemberId).toBeNull();
	});
});

describe('removeRepair', () => {
	it('supprime une fiche réparation', async () => {
		const { id } = await recordRepair({ objectDescription: 'Vélo' }, testDb);

		await removeRepair(id, testDb);

		const [repair] = await testDb
			.select()
			.from(schema.repairs)
			.where(eq(schema.repairs.id, id));
		expect(repair).toBeUndefined();
	});

	it('ne supprime pas une réparation via une autre séance', async () => {
		const session = await createSession();
		const otherSession = await createSession({ startTime: '18:00' });
		const { id } = await recordRepair(
			{ sessionId: session.id, objectDescription: 'Vélo' },
			testDb
		);

		expect(await removeRepair(id, testDb, otherSession.id)).toBe(false);
		expect(await testDb.select().from(schema.repairs)).toHaveLength(1);
		expect(await removeRepair(id, testDb, session.id)).toBe(true);
		expect(await testDb.select().from(schema.repairs)).toHaveLength(0);
	});
});

// ---------------------------------------------------------------------------
// attendances : getCapacity, registerAttendance, unregisterAttendance
// ---------------------------------------------------------------------------

describe('getCapacity', () => {
	it('retourne exists=false pour une séance inexistante', async () => {
		const cap = await getCapacity(9999, testDb);
		expect(cap.exists).toBe(false);
		expect(cap.isFull).toBe(false);
	});

	it('retourne les infos d\'une séance repair sans jauge', async () => {
		const session = await createSession({ type: 'repair' });
		const cap = await getCapacity(session.id, testDb);
		expect(cap.exists).toBe(true);
		expect(cap.type).toBe('repair');
		expect(cap.maxParticipants).toBeNull();
		expect(cap.registeredCount).toBe(0);
		expect(cap.isFull).toBe(false);
	});

	it('compte les inscrits', async () => {
		const session = await createSession({ type: 'training', maxParticipants: 5 });
		const m1 = await createMember({ email: 'a@a.fr' });
		const m2 = await createMember({ email: 'b@b.fr' });

		await testDb.insert(schema.attendances).values([
			{ memberId: m1.id, sessionId: session.id },
			{ memberId: m2.id, sessionId: session.id }
		]);

		const cap = await getCapacity(session.id, testDb);
		expect(cap.registeredCount).toBe(2);
		expect(cap.isFull).toBe(false);
	});

	it('isFull=true quand la jauge est atteinte', async () => {
		const session = await createSession({ type: 'training', maxParticipants: 2 });
		const m1 = await createMember({ email: 'a@a.fr' });
		const m2 = await createMember({ email: 'b@b.fr' });

		await testDb.insert(schema.attendances).values([
			{ memberId: m1.id, sessionId: session.id },
			{ memberId: m2.id, sessionId: session.id }
		]);

		const cap = await getCapacity(session.id, testDb);
		expect(cap.registeredCount).toBe(2);
		expect(cap.isFull).toBe(true);
	});

	it('isFull=false pour une séance repair même avec beaucoup d\'inscrits (pas de jauge)', async () => {
		const session = await createSession({ type: 'repair', maxParticipants: null });
		const m1 = await createMember({ email: 'a@a.fr' });

		await testDb.insert(schema.attendances).values([
			{ memberId: m1.id, sessionId: session.id }
		]);

		const cap = await getCapacity(session.id, testDb);
		expect(cap.isFull).toBe(false);
	});
});

describe('registerAttendance', () => {
	it('inscrit un membre à une séance repair', async () => {
		const session = await createSession({ type: 'repair' });
		const member = await createMember();

		const result = await registerAttendance(
			{ sessionId: session.id, memberId: member.id, role: 'visiteur' },
			testDb
		);
		expect(result).toEqual({ ok: true });

		const [attendance] = await testDb
			.select()
			.from(schema.attendances)
			.where(eq(schema.attendances.sessionId, session.id));
		expect(attendance).toBeDefined();
		expect(attendance.role).toBe('visiteur');
	});

	it('refuse si la séance n\'existe pas', async () => {
		const member = await createMember();
		const result = await registerAttendance(
			{ sessionId: 9999, memberId: member.id },
			testDb
		);
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toBe('Séance introuvable');
		}
	});

	it('refuse si la formation est complète', async () => {
		const session = await createSession({ type: 'training', maxParticipants: 1 });
		const m1 = await createMember({ email: 'a@a.fr' });
		const m2 = await createMember({ email: 'b@b.fr' });

		// Premier inscrit : OK
		const r1 = await registerAttendance(
			{ sessionId: session.id, memberId: m1.id },
			testDb
		);
		expect(r1.ok).toBe(true);

		// Deuxième inscrit : refusé (jauge atteinte)
		const r2 = await registerAttendance(
			{ sessionId: session.id, memberId: m2.id },
			testDb
		);
		expect(r2.ok).toBe(false);
		if (!r2.ok) {
			expect(r2.error).toContain('complète');
		}
	});

	it('n\'écrit rien en base si la jauge est atteinte', async () => {
		const session = await createSession({ type: 'training', maxParticipants: 1 });
		const m1 = await createMember({ email: 'a@a.fr' });
		const m2 = await createMember({ email: 'b@b.fr' });

		await registerAttendance({ sessionId: session.id, memberId: m1.id }, testDb);
		await registerAttendance({ sessionId: session.id, memberId: m2.id }, testDb);

		const count = await testDb
			.select()
			.from(schema.attendances)
			.where(eq(schema.attendances.sessionId, session.id));
		expect(count.length).toBe(1); // seul le premier est inscrit
	});

	it('ignore les doublons (même membre, même séance) grâce à onConflictDoNothing', async () => {
		const session = await createSession({ type: 'repair' });
		const member = await createMember();

		await registerAttendance({ sessionId: session.id, memberId: member.id }, testDb);
		await registerAttendance({ sessionId: session.id, memberId: member.id }, testDb);

		const rows = await testDb
			.select()
			.from(schema.attendances)
			.where(eq(schema.attendances.sessionId, session.id));
		expect(rows.length).toBe(1);
	});

	it('autorise l\'inscription à une séance repair sans limite de jauge', async () => {
		const session = await createSession({ type: 'repair', maxParticipants: null });
		const members = await Promise.all([
			createMember({ email: 'a@a.fr' }),
			createMember({ email: 'b@b.fr' }),
			createMember({ email: 'c@c.fr' })
		]);

		for (const m of members) {
			const result = await registerAttendance(
				{ sessionId: session.id, memberId: m.id },
				testDb
			);
			expect(result.ok).toBe(true);
		}
	});
});

describe('registerAttendance — concurrence', () => {
	it('ne dépasse pas la jauge lorsque deux derniers inscrits arrivent ensemble', async () => {
		const session = await createSession({ type: 'training', maxParticipants: 1 });
		const first = await createMember({ email: 'first@example.fr' });
		const second = await createMember({ email: 'second@example.fr' });

		const results = await Promise.all(
			[first, second].map((member) =>
				testDb.transaction((tx) =>
					registerAttendance({ sessionId: session.id, memberId: member.id }, tx)
				)
			)
		);

		expect(results.filter((result) => result.ok)).toHaveLength(1);
		expect(results.filter((result) => !result.ok)).toHaveLength(1);
		expect(
			await testDb
				.select()
				.from(schema.attendances)
				.where(eq(schema.attendances.sessionId, session.id))
		).toHaveLength(1);
	});
});

describe('unregisterAttendance', () => {
	it('supprime une participation', async () => {
		const session = await createSession();
		const member = await createMember();

		await registerAttendance({ sessionId: session.id, memberId: member.id }, testDb);

		const [attendance] = await testDb
			.select()
			.from(schema.attendances)
			.where(eq(schema.attendances.sessionId, session.id));

		await unregisterAttendance(attendance.id, testDb);

		const remaining = await testDb
			.select()
			.from(schema.attendances)
			.where(eq(schema.attendances.sessionId, session.id));
		expect(remaining.length).toBe(0);
	});

	it('ne supprime pas une participation via une autre séance', async () => {
		const session = await createSession();
		const otherSession = await createSession({ startTime: '18:00' });
		const member = await createMember();
		await registerAttendance({ sessionId: session.id, memberId: member.id }, testDb);
		const [attendance] = await testDb.select().from(schema.attendances);

		expect(await unregisterAttendance(attendance.id, testDb, otherSession.id)).toBe(false);
		expect(await testDb.select().from(schema.attendances)).toHaveLength(1);
		expect(await unregisterAttendance(attendance.id, testDb, session.id)).toBe(true);
		expect(await testDb.select().from(schema.attendances)).toHaveLength(0);
	});
});
