import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { eq } from 'drizzle-orm';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import { recordMembership, updateMembership, deleteMembership } from './memberships';
import {
	createDonation,
	updateDonation,
	deleteDonation,
	getDonationYearStats,
	type DonationInput
} from './donations';
import { BusinessRuleError } from './errors';
import { cancelCerfaForDonation, generateCerfaForDonation, getCerfaDocument } from '$lib/server/cerfa';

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

async function memberRow(id: number) {
	const [row] = await testDb.select().from(schema.members).where(eq(schema.members.id, id));
	return row;
}

async function auditActions(): Promise<string[]> {
	const rows = await testDb.select({ action: schema.auditLogs.action }).from(schema.auditLogs);
	return rows.map((r) => r.action);
}

// ---------------------------------------------------------------------------
// Cotisations : modification et suppression
// ---------------------------------------------------------------------------

describe('updateMembership / deleteMembership', () => {
	async function twoMemberships() {
		const member = await createMember({ membershipEndsAt: null });
		const older = await recordMembership(
			{ memberId: member.id, amount: 10, startDate: '2025-01-01', endDate: '2026-01-01' },
			testDb
		);
		const latest = await recordMembership(
			{ memberId: member.id, amount: 10, startDate: '2026-01-01', endDate: '2027-01-01' },
			testDb
		);
		return { member, older, latest };
	}

	it('modifie la cotisation, recalcule la fin sur la fiche et audite', async () => {
		const { member, latest } = await twoMemberships();
		expect((await memberRow(member.id)).membershipEndsAt).toBe('2027-01-01');

		await updateMembership(
			latest.id,
			{ amount: 15, startDate: '2026-01-01', endDate: '2026-07-01', paymentMethod: 'cheque' },
			null,
			testDb
		);

		const [row] = await testDb
			.select()
			.from(schema.memberships)
			.where(eq(schema.memberships.id, latest.id));
		expect(row.amount).toBe('15.00');
		expect(row.endDate).toBe('2026-07-01');
		expect(row.paymentMethod).toBe('cheque');
		expect((await memberRow(member.id)).membershipEndsAt).toBe('2026-07-01');
		expect(await auditActions()).toContain('membership.updated');
	});

	it('une cotisation rétroactive ne fait pas reculer une fin importée', async () => {
		const member = await createMember({ membershipEndsAt: '2027-03-31' });
		await recordMembership(
			{ memberId: member.id, amount: 10, startDate: '2025-01-01', endDate: '2025-12-31' },
			testDb
		);
		expect((await memberRow(member.id)).membershipEndsAt).toBe('2027-03-31');
	});

	it('met à jour le libellé automatique quand l’année change, garde un libellé personnalisé', async () => {
		const member = await createMember({ membershipEndsAt: null });
		const auto = await recordMembership(
			{ memberId: member.id, amount: 10, startDate: '2025-01-01', endDate: '2026-01-01' },
			testDb
		);
		await updateMembership(
			auto.id,
			{
				amount: 10,
				startDate: '2026-01-01',
				endDate: '2027-01-01',
				label: 'Adhésion / cotisation 2025'
			},
			null,
			testDb
		);
		const [row] = await testDb
			.select()
			.from(schema.memberships)
			.where(eq(schema.memberships.id, auto.id));
		expect(row.label).toBe('Adhésion / cotisation 2026');
		expect(row.year).toBe(2026);

		await updateMembership(
			auto.id,
			{ amount: 10, startDate: '2026-01-01', endDate: '2027-01-01', label: 'Tarif solidaire' },
			null,
			testDb
		);
		const [custom] = await testDb
			.select()
			.from(schema.memberships)
			.where(eq(schema.memberships.id, auto.id));
		expect(custom.label).toBe('Tarif solidaire');
	});

	it('refuse une période invalide', async () => {
		const { latest } = await twoMemberships();
		await expect(
			updateMembership(
				latest.id,
				{ amount: 10, startDate: '2026-05-01', endDate: '2026-01-01' },
				null,
				testDb
			)
		).rejects.toBeInstanceOf(BusinessRuleError);
	});

	it('supprime la dernière cotisation : la fin devient celle de la précédente', async () => {
		const { member, latest } = await twoMemberships();
		const result = await deleteMembership(latest.id, null, testDb);
		expect(result.memberId).toBe(member.id);
		expect((await memberRow(member.id)).membershipEndsAt).toBe('2026-01-01');
		expect(await auditActions()).toContain('membership.deleted');
	});

	it("remet la fin à null quand il ne reste aucune cotisation", async () => {
		const member = await createMember({ membershipEndsAt: null });
		const only = await recordMembership(
			{ memberId: member.id, amount: 10, startDate: '2026-01-01', endDate: '2027-01-01' },
			testDb
		);
		await deleteMembership(only.id, null, testDb);
		expect((await memberRow(member.id)).membershipEndsAt).toBeNull();
	});

	it('conserve une date importée sans cotisation correspondante', async () => {
		const member = await createMember({ membershipEndsAt: '2030-06-30' });
		const [m] = await testDb
			.insert(schema.memberships)
			.values({
				memberId: member.id,
				amount: '10.00',
				startDate: '2026-01-01',
				endDate: '2027-01-01',
				year: 2026
			})
			.returning();
		await deleteMembership(m.id, null, testDb);
		expect((await memberRow(member.id)).membershipEndsAt).toBe('2030-06-30');
	});

	it('refuse une cotisation inconnue', async () => {
		await expect(deleteMembership(999999, null, testDb)).rejects.toMatchObject({ status: 404 });
	});
});

// ---------------------------------------------------------------------------
// Dons : modification, suppression, annulation de reçu
// ---------------------------------------------------------------------------

const donationInput: DonationInput = {
	donorFirstname: 'Jean',
	donorLastname: 'Dupont',
	donorEmail: 'jean@example.fr',
	donorAddress: '2 rue du Don',
	donorZip: '69001',
	donorTown: 'Lyon',
	amount: 50,
	donationDate: '2026-06-15',
	paymentMethod: 'carte',
	notes: null
};

describe('updateDonation / deleteDonation', () => {
	it('modifie un don sans reçu et audite', async () => {
		const { id } = await createDonation(donationInput, null, testDb);
		await updateDonation(id, { ...donationInput, amount: 80 }, null, testDb);
		const [row] = await testDb.select().from(schema.donations).where(eq(schema.donations.id, id));
		expect(row.amount).toBe('80.00');
		expect(row.donorLastname).toBe('DUPONT');
		expect(await auditActions()).toEqual(
			expect.arrayContaining(['donation.created', 'donation.updated'])
		);
	});

	it('supprime un don sans reçu et audite', async () => {
		const { id } = await createDonation(donationInput, null, testDb);
		await deleteDonation(id, null, testDb);
		expect(await testDb.select().from(schema.donations)).toHaveLength(0);
		expect(await auditActions()).toContain('donation.deleted');
	});

	it('refuse modification et suppression une fois le reçu émis', async () => {
		const { id } = await createDonation(donationInput, null, testDb);
		await generateCerfaForDonation(id, { database: testDb });

		await expect(updateDonation(id, { ...donationInput, amount: 80 }, null, testDb)).rejects.toMatchObject({
			status: 409
		});
		await expect(deleteDonation(id, null, testDb)).rejects.toMatchObject({ status: 409 });
		const [row] = await testDb.select().from(schema.donations).where(eq(schema.donations.id, id));
		expect(row.amount).toBe('50.00');
	});

	it('refuse un membre archivé', async () => {
		const member = await createMember({ deletedAt: new Date() });
		await expect(
			createDonation({ ...donationInput, memberId: member.id }, null, testDb)
		).rejects.toMatchObject({ status: 404 });
	});
});

/** Texte brut des flux de contenu du PDF (flux Flate, chaînes WinAnsi en hexadécimal). */
function pdfContentHex(pdf: Buffer): string {
	const raw = pdf.toString('latin1');
	const out: string[] = [];
	for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
		try {
			out.push(
				Buffer.from(inflateSync(Buffer.from(m[1], 'latin1'))).toString('latin1')
			);
		} catch {
			// flux non compressé ou police : ignoré
		}
	}
	return out.join('\n').toUpperCase();
}

const ANNULE_HEX = '414E4E554CC9'; // « ANNULÉ » en WinAnsi

describe('annulation de reçu fiscal', () => {
	it('conserve le numéro, exclut le don des stats et audite', async () => {
		const first = await createDonation(donationInput, null, testDb);
		const second = await createDonation({ ...donationInput, amount: 20 }, null, testDb);
		const generated = await generateCerfaForDonation(first.id, { database: testDb });
		await generateCerfaForDonation(second.id, { database: testDb });

		await cancelCerfaForDonation(first.id, '  Erreur de montant ', { database: testDb });

		const [row] = await testDb
			.select()
			.from(schema.donations)
			.where(eq(schema.donations.id, first.id));
		expect(row.cerfaNumber).toBe(generated.cerfaNumber);
		expect(row.cancelledAt).not.toBeNull();
		expect(row.cancellationReason).toBe('Erreur de montant');
		expect(await auditActions()).toContain('cerfa.cancelled');

		const stats = await getDonationYearStats(testDb);
		expect(stats).toEqual([{ year: 2026, count: 1, total: 20, withCerfa: 1 }]);

		// Le numéro annulé n'est jamais réutilisé.
		const third = await createDonation(donationInput, null, testDb);
		const thirdReceipt = await generateCerfaForDonation(third.id, { database: testDb });
		expect(thirdReceipt.cerfaNumber).toBe(3);
	});

	it('exige un motif, un reçu émis et refuse la double annulation', async () => {
		const { id } = await createDonation(donationInput, null, testDb);
		await expect(cancelCerfaForDonation(id, 'raison', { database: testDb })).rejects.toMatchObject({
			status: 409
		});
		await generateCerfaForDonation(id, { database: testDb });
		await expect(cancelCerfaForDonation(id, '   ', { database: testDb })).rejects.toMatchObject({
			status: 400
		});
		await cancelCerfaForDonation(id, 'raison', { database: testDb });
		await expect(cancelCerfaForDonation(id, 'raison', { database: testDb })).rejects.toMatchObject({
			status: 409
		});
	});

	it('le PDF d\'un reçu annulé reste téléchargeable et porte la mention ANNULÉ', async () => {
		const { id } = await createDonation(donationInput, null, testDb);
		const generated = await generateCerfaForDonation(id, { database: testDb });
		// Garde-fou : le décodage des flux fonctionne (titre « REÇU FISCAL » retrouvé).
		expect(pdfContentHex(generated.pdfBuffer)).toContain('5245C7552046495343414C');
		expect(pdfContentHex(generated.pdfBuffer)).not.toContain(ANNULE_HEX);

		await cancelCerfaForDonation(id, 'Doublon', { database: testDb });
		const document = await getCerfaDocument(id, testDb);
		expect(document.cerfaNumber).toBe(generated.cerfaNumber);
		expect(document.data.cancelled?.reason).toBe('Doublon');
		expect(pdfContentHex(document.pdfBuffer)).toContain(ANNULE_HEX);
	});
});
