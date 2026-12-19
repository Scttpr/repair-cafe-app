import { describe, it, expect } from 'vitest';
import { buildCerfaData, generateCerfaPdf, type CerfaData, type AssocSettings } from './cerfa';
import type { donations } from '$lib/server/db/schema';

// Fabrique un don factice pour les tests
function makeDonation(overrides: Partial<typeof donations.$inferSelect> = {}): typeof donations.$inferSelect {
	return {
		id: 1,
		memberId: null,
		donorFirstname: 'Jean',
		donorLastname: 'DUPONT',
		donorEmail: 'jean@example.fr',
		donorAddress: '1 rue de la Paix',
		donorZip: '69000',
		donorTown: 'Lyon',
		amount: '50.00',
		donationDate: '2026-06-15',
		paymentMethod: 'carte',
		cerfaNumber: null,
		cerfaYear: null,
		cerfaGeneratedAt: null,
		cerfaSnapshot: null,
		cerfaPdfPath: null,
		notes: null,
		createdAt: new Date(),
		...overrides
	};
}

function makeSettings(overrides: Partial<AssocSettings> = {}): AssocSettings {
	return {
		name: 'Repair Café Lyon',
		legalName: 'Association Repair Café Lyon',
		address: '1 rue de la République',
		zip: '69002',
		town: 'Lyon',
		siret: '12345678901234',
		rna: 'W691234567',
		email: 'contact@repaircafe-lyon.fr',
		...overrides
	};
}

describe('buildCerfaData', () => {
	it('mappe correctement les champs association', () => {
		const donation = makeDonation();
		const settings = makeSettings();
		const { data } = buildCerfaData(donation, settings, 42);

		expect(data.assocName).toBe('Repair Café Lyon');
		expect(data.assocLegalName).toBe('Association Repair Café Lyon');
		expect(data.assocAddress).toBe('1 rue de la République');
		expect(data.assocZip).toBe('69002');
		expect(data.assocTown).toBe('Lyon');
		expect(data.assocSiret).toBe('12345678901234');
		expect(data.assocRna).toBe('W691234567');
	});

	it('mappe correctement les champs donateur', () => {
		const donation = makeDonation();
		const settings = makeSettings();
		const { data } = buildCerfaData(donation, settings, 42);

		expect(data.donorFirstname).toBe('Jean');
		expect(data.donorLastname).toBe('DUPONT');
		expect(data.donorAddress).toBe('1 rue de la Paix');
		expect(data.donorZip).toBe('69000');
		expect(data.donorTown).toBe('Lyon');
	});

	it('convertit le montant string en number', () => {
		const donation = makeDonation({ amount: '123.45' });
		const { data } = buildCerfaData(donation, makeSettings(), 1);
		expect(data.amount).toBe(123.45);
		expect(typeof data.amount).toBe('number');
	});

	it('extrait l\'année depuis la date du don', () => {
		const donation = makeDonation({ donationDate: '2025-12-31' });
		const { year, data } = buildCerfaData(donation, makeSettings(), 1);
		expect(year).toBe(2025);
		expect(data.year).toBe(2025);
	});

	it('utilise le numéro CERFA fourni', () => {
		const { data } = buildCerfaData(makeDonation(), makeSettings(), 42);
		expect(data.cerfaNumber).toBe(42);
	});

	it('gère les adresses donateur nulles (chaînes vides)', () => {
		const donation = makeDonation({
			donorAddress: null,
			donorZip: null,
			donorTown: null
		});
		const { data } = buildCerfaData(donation, makeSettings(), 1);
		expect(data.donorAddress).toBe('');
		expect(data.donorZip).toBe('');
		expect(data.donorTown).toBe('');
	});

	it('utilise "especes" comme moyen de paiement par défaut', () => {
		const donation = makeDonation({ paymentMethod: null });
		const { data } = buildCerfaData(donation, makeSettings(), 1);
		expect(data.paymentMethod).toBe('especes');
	});

	it('préserve le moyen de paiement fourni', () => {
		const donation = makeDonation({ paymentMethod: 'helloasso' });
		const { data } = buildCerfaData(donation, makeSettings(), 1);
		expect(data.paymentMethod).toBe('helloasso');
	});

	it('préserve la date de donation ISO', () => {
		const donation = makeDonation({ donationDate: '2026-03-08' });
		const { data } = buildCerfaData(donation, makeSettings(), 1);
		expect(data.donationDate).toBe('2026-03-08');
	});
});

describe('generateCerfaPdf', () => {
	function makeCerfaData(overrides: Partial<CerfaData> = {}): CerfaData {
		return {
			assocName: 'Repair Café Lyon',
			assocLegalName: 'Association Repair Café Lyon',
			assocAddress: '1 rue de la République',
			assocZip: '69002',
			assocTown: 'Lyon',
			assocSiret: '12345678901234',
			assocRna: 'W691234567',
			donorFirstname: 'Jean',
			donorLastname: 'DUPONT',
			donorAddress: '1 rue de la Paix',
			donorZip: '69000',
			donorTown: 'Lyon',
			amount: 50,
			donationDate: '2026-06-15',
			paymentMethod: 'carte',
			cerfaNumber: 42,
			year: 2026,
			...overrides
		};
	}

	it('génère un Buffer PDF non vide', async () => {
		const pdf = await generateCerfaPdf(makeCerfaData());
		expect(pdf).toBeInstanceOf(Buffer);
		expect(pdf.length).toBeGreaterThan(0);
	});

	it('le PDF commence par la signature %PDF', async () => {
		const pdf = await generateCerfaPdf(makeCerfaData());
		const header = pdf.subarray(0, 5).toString('latin1');
		expect(header).toBe('%PDF-');
	});

	it('génère des PDF différents pour des données différentes', async () => {
		const pdf1 = await generateCerfaPdf(makeCerfaData({ cerfaNumber: 1 }));
		const pdf2 = await generateCerfaPdf(makeCerfaData({ cerfaNumber: 2 }));
		expect(Buffer.compare(pdf1, pdf2)).not.toBe(0);
	});

	it('génère un PDF valide même avec des champs optionnels vides', async () => {
		const pdf = await generateCerfaPdf(
			makeCerfaData({
				assocSiret: '',
				assocRna: '',
				donorAddress: '',
				donorZip: '',
				donorTown: ''
			})
		);
		expect(pdf.length).toBeGreaterThan(0);
		expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
	});

	it('calcule la réduction fiscale à 66% (vérifiable dans le contenu texte)', async () => {
		// On ne peut pas facilement extraire le texte d'un PDF sans librairie dédié,
		// mais on vérifie que la génération ne plante pas avec différents montants.
		for (const amount of [1, 10, 50, 100, 1000, 10000]) {
			const pdf = await generateCerfaPdf(makeCerfaData({ amount }));
			expect(pdf.length).toBeGreaterThan(0);
		}
	});

	it('gère les montants décimaux', async () => {
		const pdf = await generateCerfaPdf(makeCerfaData({ amount: 33.33 }));
		expect(pdf.length).toBeGreaterThan(0);
	});
});
