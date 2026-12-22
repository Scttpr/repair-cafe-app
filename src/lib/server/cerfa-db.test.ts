import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';

vi.mock('$lib/server/db', async () => {
	const { testDb } = await import('$lib/server/db/test-db');
	return {
		db: testDb,
		withTransaction: async (database: any, fn: any) => {
			if (database === testDb) return testDb.transaction((tx: any) => fn(tx));
			return fn(database);
		}
	};
});

import { generateCerfaForDonation, getCerfaDocument } from './cerfa';

beforeEach(async () => {
	await truncateAllTables();
	await testDb.insert(schema.settings).values([
		{ key: 'assoc_name', value: 'Repair Café Test' },
		{ key: 'assoc_legal_name', value: 'Association Repair Café Test' },
		{ key: 'assoc_address', value: '1 rue du Test' },
		{ key: 'assoc_zip', value: '69000' },
		{ key: 'assoc_town', value: 'Lyon' },
		{ key: 'assoc_siret', value: '12345678901234' },
		{ key: 'cerfa_prefix', value: 'RC' }
	]);
});

afterAll(async () => {
	await closeTestDb();
});

async function createDonation(donationDate: string, overrides: Partial<typeof schema.donations.$inferInsert> = {}) {
	const [donation] = await testDb
		.insert(schema.donations)
		.values({
			donorFirstname: 'Jean',
			donorLastname: 'DUPONT',
			donorEmail: 'jean@example.fr',
			donorAddress: '2 rue du Don',
			donorZip: '69001',
			donorTown: 'Lyon',
			amount: '50.00',
			donationDate,
			paymentMethod: 'carte',
			...overrides
		})
		.returning();
	return donation;
}

describe('registre CERFA persistant', () => {
	it('numérote indépendamment chaque année et conserve le préfixe', async () => {
		const first2025 = await createDonation('2025-12-31');
		const second2025 = await createDonation('2025-12-31');
		const first2026 = await createDonation('2026-01-01');

		const a = await generateCerfaForDonation(first2025.id);
		const b = await generateCerfaForDonation(second2025.id);
		const c = await generateCerfaForDonation(first2026.id);

		expect([a.year, a.cerfaNumber]).toEqual([2025, 1]);
		expect([b.year, b.cerfaNumber]).toEqual([2025, 2]);
		expect([c.year, c.cerfaNumber]).toEqual([2026, 1]);
		expect(a.filename).toBe('recu-fiscal-RC-2025-0001.pdf');
		expect(c.filename).toBe('recu-fiscal-RC-2026-0001.pdf');

		const rows = await testDb.select().from(schema.donations);
		expect(new Set(rows.map((row) => `${row.cerfaYear}-${row.cerfaNumber}`)).size).toBe(3);
	});

	it('reprends après le plus grand numéro d’un registre existant', async () => {
		await createDonation('2025-12-31', { cerfaNumber: 7, cerfaYear: 2025 });
		const next = await createDonation('2025-12-31');

		const document = await generateCerfaForDonation(next.id);
		expect(document.cerfaNumber).toBe(8);
	});

	it('sérialise les générations concurrentes sans numéro dupliqué', async () => {
		const donations = await Promise.all(
			Array.from({ length: 5 }, () => createDonation('2026-06-15'))
		);
		const documents = await Promise.all(
			donations.map((donation) => generateCerfaForDonation(donation.id))
		);

		expect(documents.map((document) => document.cerfaNumber).sort((a, b) => a - b)).toEqual([
			1, 2, 3, 4, 5
		]);
		const rows = await testDb.select().from(schema.donations);
		expect(new Set(rows.map((row) => row.cerfaNumber)).size).toBe(5);
	});

	it('ne génère qu’un reçu lorsqu’un même don est traité concurremment', async () => {
		const donation = await createDonation('2026-06-15');
		const results = await Promise.allSettled([
			generateCerfaForDonation(donation.id),
			generateCerfaForDonation(donation.id)
		]);

		expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
		expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
		const [row] = await testDb
			.select()
			.from(schema.donations)
			.where(eq(schema.donations.id, donation.id));
		expect(row.cerfaNumber).toBe(1);
	});

	it('rejoue le PDF depuis le snapshot même si le don et les paramètres changent', async () => {
		const donation = await createDonation('2026-06-15');
		const generated = await generateCerfaForDonation(donation.id);
		await testDb
			.update(schema.donations)
			.set({ donorFirstname: 'Modifié', amount: '999.00' })
			.where(eq(schema.donations.id, donation.id));
		await testDb
			.update(schema.settings)
			.set({ value: 'Autre association' })
			.where(eq(schema.settings.key, 'assoc_legal_name'));

		const document = await getCerfaDocument(donation.id);
		expect(document.data.donorFirstname).toBe('Jean');
		expect(document.data.amount).toBe(50);
		expect(document.data.assocLegalName).toBe('Association Repair Café Test');
		expect(document.cerfaNumber).toBe(generated.cerfaNumber);
	});

	it('enregistre issuedAt et assocObject, et relit un ancien snapshot sans ces champs', async () => {
		const donation = await createDonation('2026-06-15');
		const generated = await generateCerfaForDonation(donation.id);
		expect(generated.data.issuedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		expect(generated.data.assocObject).toBeTruthy();

		// Ancien snapshot : sans issuedAt ni assocObject.
		const { issuedAt: _i, assocObject: _o, ...legacy } = generated.data;
		await testDb
			.update(schema.donations)
			.set({ cerfaSnapshot: legacy, cerfaGeneratedAt: new Date('2026-08-01T10:00:00Z') })
			.where(eq(schema.donations.id, donation.id));
		const document = await getCerfaDocument(donation.id);
		expect(document.data.issuedAt).toBe('2026-08-01');
		expect(document.pdfBuffer.length).toBeGreaterThan(500);
	});

	it('refuse un reçu incomplet sans consommer de numéro', async () => {
		const donation = await createDonation('2026-06-15', { donorAddress: null });
		await expect(generateCerfaForDonation(donation.id)).rejects.toThrow(/Informations requises/);
		const [row] = await testDb
			.select()
			.from(schema.donations)
			.where(eq(schema.donations.id, donation.id));
		expect(row.cerfaNumber).toBeNull();
		expect(await testDb.select().from(schema.cerfaSequence)).toHaveLength(0);
	});
});
