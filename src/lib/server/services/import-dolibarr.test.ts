import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import {
	importDolibarrData,
	type DolibarrImportData,
	type MigratedMember,
	type MigratedMembership,
	type MigratedRepair
} from './import-dolibarr';

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

function member(oldId: number, overrides: Partial<MigratedMember> = {}): MigratedMember {
	return {
		old_dolibarr_id: oldId,
		civility: 'mr',
		firstname: 'Jean',
		lastname: 'DUPONT',
		email: `jean${oldId}@example.fr`,
		phone_mobile: null,
		phone_perso: null,
		address: '1 rue du Test',
		zip: '69000',
		town: 'Lyon',
		country_code: 'FR',
		status: 'active',
		member_type: 'standard',
		provenance: null,
		secteur_geo: null,
		consent_sms: false,
		consent_email: true,
		membership_ends_at: '2026-12-31',
		created_at: '2025-01-01T10:00:00Z',
		validated_at: '2025-01-01T10:00:00Z',
		updated_at: '2025-01-01T10:00:00Z',
		...overrides
	};
}

function membership(oldId: number, oldMemberId: number): MigratedMembership {
	return {
		old_dolibarr_id: oldId,
		old_member_id: oldMemberId,
		amount: 10,
		start_date: '2025-01-01',
		end_date: '2026-01-01',
		payment_date: '2025-01-01',
		label: 'Cotisation 2025',
		year: 2025,
		created_at: '2025-01-01T10:00:00Z'
	};
}

function repair(oldId: number, oldMemberId: number, overrides: Partial<MigratedRepair> = {}): MigratedRepair {
	return {
		old_dolibarr_id: oldId,
		old_member_id: oldMemberId,
		session_date: '2025-06-15',
		session_time: '14:00',
		object_description: 'Grille-pain',
		category: 'electromenager',
		breakage_description: 'Ne chauffe plus',
		result: 'repaired',
		resolution_notes: 'Résistance remplacée',
		weight_kg: 2.5,
		co2_saved_kg: 5,
		repairer_ref: 'Paul',
		label: null,
		notes: null,
		location: 'Lyon',
		created_at: '2025-06-15T14:30:00Z',
		...overrides
	};
}

function fixture(): DolibarrImportData {
	return {
		members: [member(1)],
		memberships: [membership(10, 1)],
		repairs: [repair(100, 1), repair(101, 1, { object_description: 'Vélo', category: 'velo' })]
	};
}

describe('importDolibarrData', () => {
	it('ne reprend que les données utiles et convertit le consentement en refus', async () => {
		const data: DolibarrImportData = {
			members: [
				member(1, { phone_perso: '0478000000', consent_email: true }),
				member(2, { phone_mobile: '0612345678', phone_perso: '0478000000', consent_email: false })
			],
			memberships: [],
			repairs: []
		};
		await testDb.transaction((tx) => importDolibarrData(data, tx));
		const rows = await testDb.select().from(schema.members).orderBy(schema.members.oldDolibarrId);
		expect(rows.map((r) => [r.phoneMobile, r.town, r.emailOptOut])).toEqual([
			['0478000000', 'Lyon', false],
			['0612345678', 'Lyon', true]
		]);
		// Civilité, adresse, provenance… ne sont plus stockées.
		expect(rows[0]).not.toHaveProperty('civility');
		expect(rows[0]).not.toHaveProperty('address');
	});

	it('rejoue le même import sans doublon et avec des compteurs exacts', async () => {
		const data = fixture();
		const first = await testDb.transaction((tx) => importDolibarrData(data, tx));
		expect(first).toEqual({
			members: { inserted: 1, existing: 0, skipped: 0 },
			memberships: { inserted: 1, existing: 0, skipped: 0 },
			sessions: { inserted: 1, existing: 0, skipped: 0 },
			repairs: { inserted: 2, existing: 0, skipped: 0 }
		});

		const second = await testDb.transaction((tx) => importDolibarrData(data, tx));
		expect(second).toEqual({
			members: { inserted: 0, existing: 1, skipped: 0 },
			memberships: { inserted: 0, existing: 1, skipped: 0 },
			sessions: { inserted: 0, existing: 1, skipped: 0 },
			repairs: { inserted: 0, existing: 2, skipped: 0 }
		});
		expect(await testDb.select().from(schema.members)).toHaveLength(1);
		expect(await testDb.select().from(schema.memberships)).toHaveLength(1);
		expect(await testDb.select().from(schema.sessions)).toHaveLength(1);
		expect(await testDb.select().from(schema.repairs)).toHaveLength(2);
	});

	it('récupère les mappings existants même si le fichier membres est absent', async () => {
		const data = fixture();
		await testDb.transaction((tx) => importDolibarrData(data, tx));
		const result = await testDb.transaction((tx) =>
			importDolibarrData({ members: [], memberships: data.memberships, repairs: data.repairs }, tx)
		);
		expect(result.memberships.existing).toBe(1);
		expect(result.repairs.existing).toBe(2);
		const repairs = await testDb.select().from(schema.repairs);
		expect(repairs.every((row) => row.memberId !== null && row.sessionId !== null)).toBe(true);
	});

	it('compte les lignes invalides ou orphelines sans les importer', async () => {
		const result = await testDb.transaction((tx) =>
			importDolibarrData(
				{
					members: [member(1, { firstname: null })],
					memberships: [membership(10, 999)],
					repairs: [repair(100, 999, { session_date: null })]
				},
				tx
			)
		);
		expect(result.members.skipped).toBe(1);
		expect(result.memberships.skipped).toBe(1);
		expect(result.repairs.skipped).toBe(1);
		expect(await testDb.select().from(schema.members)).toHaveLength(0);
		expect(await testDb.select().from(schema.memberships)).toHaveLength(0);
		expect(await testDb.select().from(schema.repairs)).toHaveLength(0);
	});

	it('annule tout le lot en cas de conflit de mapping', async () => {
		await testDb.insert(schema.members).values({
			oldDolibarrId: 1,
			firstname: 'Existant',
			lastname: 'EXISTANT',
			email: 'taken@example.fr'
		});
		const data: DolibarrImportData = {
			members: [member(2), member(3, { email: 'taken@example.fr' })],
			memberships: [],
			repairs: []
		};
		await expect(
			testDb.transaction((tx) => importDolibarrData(data, tx))
		).rejects.toThrow(/Conflit/);
		expect(await testDb.select().from(schema.members)).toHaveLength(1);
	});

	it('sérialise deux imports concurrents du même instantané', async () => {
		const data: DolibarrImportData = {
			members: [member(1)],
			memberships: [membership(10, 1)],
			repairs: [repair(100, 1)]
		};
		const results = await Promise.all([
			testDb.transaction((tx) => importDolibarrData(data, tx)),
			testDb.transaction((tx) => importDolibarrData(data, tx))
		]);
		expect(results.reduce((sum, result) => sum + result.members.inserted, 0)).toBe(1);
		expect(results.reduce((sum, result) => sum + result.memberships.inserted, 0)).toBe(1);
		expect(results.reduce((sum, result) => sum + result.sessions.inserted, 0)).toBe(1);
		expect(results.reduce((sum, result) => sum + result.repairs.inserted, 0)).toBe(1);
		expect(await testDb.select().from(schema.members)).toHaveLength(1);
		expect(await testDb.select().from(schema.memberships)).toHaveLength(1);
		expect(await testDb.select().from(schema.sessions)).toHaveLength(1);
		expect(await testDb.select().from(schema.repairs)).toHaveLength(1);
	});
});
