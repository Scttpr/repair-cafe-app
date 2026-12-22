import { describe, it, expect } from 'vitest';
import {
	memberSchema,
	membershipSchema,
	sessionSchema,
	quickRepairSchema,
	repairDetailsSchema,
	donationSchema,
	accueilLookupSchema,
	accueilSchema,
	arrivalValidationSchema,
	arrivalRejectSchema,
	sessionTableSchema,
	attendanceSchema,
	tableAssignmentSchema,
	tableRoleSchema,
	firstError
} from './validation';

describe('memberSchema', () => {
	it('accepte un membre valide minimal', () => {
		const parsed = memberSchema.safeParse({
			firstname: 'Farida',
			lastname: 'Biyaz',
			status: 'active',
			role: 'member',
			consentEmail: true,
			consentSms: false
		});
		expect(parsed.success).toBe(true);
	});

	it('rejette un prénom vide', () => {
		const parsed = memberSchema.safeParse({
			firstname: '',
			lastname: 'Biyaz',
			status: 'draft',
			role: 'member',
			consentEmail: false,
			consentSms: false
		});
		expect(parsed.success).toBe(false);
		if (!parsed.success) {
			expect(firstError(parsed)).toBe('Prénom requis');
		}
	});

	it('rejette un email invalide', () => {
		const parsed = memberSchema.safeParse({
			firstname: 'Jean',
			lastname: 'Dupont',
			email: 'pas-un-email',
			status: 'draft',
			role: 'member',
			consentEmail: false,
			consentSms: false
		});
		expect(parsed.success).toBe(false);
	});

	it('accepte un email vide (optionnel)', () => {
		const parsed = memberSchema.safeParse({
			firstname: 'Jean',
			lastname: 'Dupont',
			email: '',
			status: 'draft',
			role: 'member',
			consentEmail: false,
			consentSms: false
		});
		expect(parsed.success).toBe(true);
	});

	it('rejette un statut inconnu', () => {
		const parsed = memberSchema.safeParse({
			firstname: 'Jean',
			lastname: 'Dupont',
			status: 'banished',
			role: 'member',
			consentEmail: false,
			consentSms: false
		});
		expect(parsed.success).toBe(false);
	});
});

describe('membershipSchema', () => {
	const valid = {
		memberId: '42',
		amount: '10',
		startDate: '2026-01-01',
		endDate: '2027-01-01'
	};

	it('accepte une cotisation valide et convertit les nombres', () => {
		const parsed = membershipSchema.safeParse(valid);
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.memberId).toBe(42);
			expect(parsed.data.amount).toBe(10);
		}
	});

	it('rejette un montant nul ou négatif', () => {
		expect(membershipSchema.safeParse({ ...valid, amount: '0' }).success).toBe(false);
		expect(membershipSchema.safeParse({ ...valid, amount: '-5' }).success).toBe(false);
	});

	it('rejette un memberId invalide', () => {
		expect(membershipSchema.safeParse({ ...valid, memberId: 'abc' }).success).toBe(false);
		expect(membershipSchema.safeParse({ ...valid, memberId: '0' }).success).toBe(false);
	});

	it('rejette une date de début manquante', () => {
		expect(membershipSchema.safeParse({ ...valid, startDate: '' }).success).toBe(false);
	});

	it('rejette une période incohérente ou une date inexistante', () => {
		expect(membershipSchema.safeParse({ ...valid, endDate: '2025-12-31' }).success).toBe(false);
		expect(membershipSchema.safeParse({ ...valid, startDate: '2026-02-30' }).success).toBe(false);
	});
});

describe('sessionSchema', () => {
	it('accepte une séance repair par défaut', () => {
		const parsed = sessionSchema.safeParse({ date: '2026-12-20' });
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.type).toBe('repair');
		}
	});

	it('accepte une formation avec formateur et jauge', () => {
		const parsed = sessionSchema.safeParse({
			type: 'training',
			date: '2026-12-20',
			label: 'Initiation soudure',
			trainerName: 'Rodolphe',
			maxParticipants: '8'
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.type).toBe('training');
			expect(parsed.data.maxParticipants).toBe(8);
		}
	});

	it('rejette un type de séance inconnu', () => {
		expect(sessionSchema.safeParse({ type: 'party', date: '2026-12-20' }).success).toBe(false);
	});

	it('rejette une jauge négative', () => {
		expect(
			sessionSchema.safeParse({ type: 'training', date: '2026-12-20', maxParticipants: '-3' })
				.success
		).toBe(false);
	});

	it('rejette des horaires invalides ou inversés', () => {
		expect(
			sessionSchema.safeParse({ date: '2026-12-20', startTime: '18:00', endTime: '14:00' })
				.success
		).toBe(false);
		expect(sessionSchema.safeParse({ date: '2026-12-20', startTime: '25:00' }).success).toBe(false);
	});
});

describe('quickRepairSchema', () => {
	it('accepte une réparation minimale', () => {
		const parsed = quickRepairSchema.safeParse({ objectDescription: 'Grille-pain' });
		expect(parsed.success).toBe(true);
	});

	it("rejette une description d'objet vide", () => {
		expect(quickRepairSchema.safeParse({ objectDescription: '' }).success).toBe(false);
	});

	it('rejette un résultat inconnu', () => {
		expect(
			quickRepairSchema.safeParse({ objectDescription: 'Vélo', result: 'fixed' }).success
		).toBe(false);
	});

	it('accepte tous les résultats métier', () => {
		for (const result of ['repaired', 'unrepairable', 'in_progress', 'abandoned', 'pending_parts']) {
			expect(
				quickRepairSchema.safeParse({ objectDescription: 'Vélo', result }).success
			).toBe(true);
		}
	});
});

describe('repairDetailsSchema', () => {
	it('exige une séance lorsqu’une table est choisie', () => {
		expect(
			repairDetailsSchema.safeParse({ objectDescription: 'Vélo', tableId: '2' }).success
		).toBe(false);
		expect(
			repairDetailsSchema.safeParse({
				objectDescription: 'Vélo',
				sessionId: '1',
				tableId: '2',
				co2SavedKg: '0'
			}).success
		).toBe(true);
	});
});

describe('donationSchema', () => {
	const valid = {
		donorFirstname: 'Jean',
		donorLastname: 'Donateur',
		amount: '50',
		donationDate: '2026-12-17'
	};

	it('accepte un don valide sans membre lié', () => {
		expect(donationSchema.safeParse(valid).success).toBe(true);
	});

	it('rejette un montant négatif', () => {
		expect(donationSchema.safeParse({ ...valid, amount: '-10' }).success).toBe(false);
	});

	it('rejette un email donateur invalide', () => {
		expect(donationSchema.safeParse({ ...valid, donorEmail: 'xxx' }).success).toBe(false);
	});

	it('rejette un nom manquant', () => {
		expect(donationSchema.safeParse({ ...valid, donorLastname: '' }).success).toBe(false);
	});
});

describe('accueilLookupSchema', () => {
	it('accepte un email valide', () => {
		expect(accueilLookupSchema.safeParse({ email: 'jean@example.fr' }).success).toBe(true);
	});

	it('rejette un email invalide', () => {
		expect(accueilLookupSchema.safeParse({ email: 'nope' }).success).toBe(false);
	});

	it('rejette un email manquant', () => {
		expect(accueilLookupSchema.safeParse({ email: '' }).success).toBe(false);
		expect(accueilLookupSchema.safeParse({}).success).toBe(false);
	});
});

describe('accueilSchema', () => {
	const valid = {
		clientRequestId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
		firstname: 'Jean',
		lastname: 'Dupont',
		email: 'jean@example.fr',
		objectDescription: 'Grille-pain qui ne chauffe plus'
	};

	it('accepte un dépôt public minimal', () => {
		const parsed = accueilSchema.safeParse(valid);
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.consentEmail).toBe(false); // défaut
		}
	});

	it('accepte un dépôt complet (cotisation + don déclarés)', () => {
		const parsed = accueilSchema.safeParse({
			...valid,
			address: '1 rue de la Paix',
			zip: '69000',
			town: 'Lyon',
			consentEmail: true,
			cotisationAmount: '10',
			cotisationPaymentMethod: 'especes',
			donAmount: '5',
			donPaymentMethod: 'carte'
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.cotisationAmount).toBe(10);
			expect(parsed.data.donAmount).toBe(5);
		}
	});

	it('rejette un clientRequestId qui n’est pas un UUID', () => {
		expect(accueilSchema.safeParse({ ...valid, clientRequestId: 'pas-un-uuid' }).success).toBe(
			false
		);
	});

	it('rejette un clientRequestId manquant', () => {
		const { clientRequestId: _omitted, ...sansId } = valid;
		expect(accueilSchema.safeParse(sansId).success).toBe(false);
	});

	it('accepte un dépôt sans identité (email connu : le service recopie la fiche membre)', () => {
		const { firstname: _f, lastname: _l, ...sansIdentite } = valid;
		expect(accueilSchema.safeParse(sansIdentite).success).toBe(true);
	});

	it('rejette un prénom vide (défense en profondeur, la route normalise déjà)', () => {
		expect(accueilSchema.safeParse({ ...valid, firstname: '' }).success).toBe(false);
	});

	it("rejette une description d'objet manquante", () => {
		expect(accueilSchema.safeParse({ ...valid, objectDescription: '' }).success).toBe(false);
	});

	it('rejette un montant de cotisation négatif', () => {
		expect(accueilSchema.safeParse({ ...valid, cotisationAmount: '-10' }).success).toBe(false);
	});

	it('rejette un email invalide', () => {
		expect(accueilSchema.safeParse({ ...valid, email: 'xxx' }).success).toBe(false);
	});
});

describe('arrivalValidationSchema', () => {
	const valid = {
		sessionId: '3',
		tableId: '7',
		firstname: 'Jean',
		lastname: 'Dupont',
		email: 'jean@example.fr',
		cotisationStartDate: '2026-12-20',
		cotisationEndDate: '2027-12-20',
		objectDescription: 'Grille-pain qui ne chauffe plus'
	};

	it('accepte une validation minimale et convertit les identifiants', () => {
		const parsed = arrivalValidationSchema.safeParse(valid);
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.sessionId).toBe(3);
			expect(parsed.data.tableId).toBe(7);
			expect(parsed.data.consentEmail).toBe(false); // défaut
		}
	});

	it('accepte une validation complète (cotisation + don)', () => {
		const parsed = arrivalValidationSchema.safeParse({
			...valid,
			cotisationAmount: '10',
			cotisationPaymentMethod: 'especes',
			cotisationPaymentDate: '2026-12-20',
			donAmount: '50',
			donPaymentMethod: 'carte',
			donAddress: '1 rue de la Paix',
			donZip: '69000',
			donTown: 'Lyon'
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.cotisationAmount).toBe(10);
			expect(parsed.data.donAmount).toBe(50);
		}
	});

	it('rejette une fin de cotisation antérieure au début', () => {
		const parsed = arrivalValidationSchema.safeParse({
			...valid,
			cotisationStartDate: '2027-12-20',
			cotisationEndDate: '2026-12-20'
		});
		expect(parsed.success).toBe(false);
		if (!parsed.success) {
			expect(firstError(parsed)).toBe('La fin de cotisation doit être postérieure à son début');
			expect(parsed.error.issues[0]?.path).toEqual(['cotisationEndDate']);
		}
	});

	it('rejette une fin de cotisation égale au début', () => {
		expect(
			arrivalValidationSchema.safeParse({
				...valid,
				cotisationStartDate: '2026-12-20',
				cotisationEndDate: '2026-12-20'
			}).success
		).toBe(false);
	});

	it('rejette une date de cotisation qui n’est pas au format ISO', () => {
		expect(
			arrivalValidationSchema.safeParse({ ...valid, cotisationStartDate: '20/12/2026' }).success
		).toBe(false);
		expect(
			arrivalValidationSchema.safeParse({ ...valid, cotisationEndDate: '2026-12-20T10:00' })
				.success
		).toBe(false);
	});

	it('rejette une table manquante', () => {
		expect(arrivalValidationSchema.safeParse({ ...valid, tableId: '' }).success).toBe(false);
	});

	it('rejette une séance invalide', () => {
		expect(arrivalValidationSchema.safeParse({ ...valid, sessionId: '-2' }).success).toBe(false);
	});

	it('rejette un montant de don négatif', () => {
		expect(arrivalValidationSchema.safeParse({ ...valid, donAmount: '-5' }).success).toBe(false);
	});

	it('rejette un email invalide', () => {
		expect(arrivalValidationSchema.safeParse({ ...valid, email: 'xxx' }).success).toBe(false);
	});

	it("rejette une description d'objet vide", () => {
		expect(arrivalValidationSchema.safeParse({ ...valid, objectDescription: '' }).success).toBe(
			false
		);
	});
});

describe('arrivalRejectSchema', () => {
	it('accepte un motif valide', () => {
		const parsed = arrivalRejectSchema.safeParse({ reason: 'Demande en double' });
		expect(parsed.success).toBe(true);
	});

	it('rejette un motif trop court', () => {
		expect(arrivalRejectSchema.safeParse({ reason: 'ab' }).success).toBe(false);
	});

	it('rejette un motif manquant', () => {
		expect(arrivalRejectSchema.safeParse({}).success).toBe(false);
	});

	it('rejette un motif trop long', () => {
		expect(arrivalRejectSchema.safeParse({ reason: 'x'.repeat(501) }).success).toBe(false);
	});
});

describe('sessionTableSchema', () => {
	it('accepte une table valide minimale', () => {
		const parsed = sessionTableSchema.safeParse({ name: 'Table 1' });
		expect(parsed.success).toBe(true);
	});

	it('accepte une table avec notes', () => {
		const parsed = sessionTableSchema.safeParse({
			name: 'Table vélo',
			notes: 'Spécialité réparations cycles'
		});
		expect(parsed.success).toBe(true);
	});

	it('rejette un nom vide', () => {
		expect(sessionTableSchema.safeParse({ name: '' }).success).toBe(false);
	});

	it('rejette un nom trop long', () => {
		expect(sessionTableSchema.safeParse({ name: 'A'.repeat(101) }).success).toBe(false);
	});
});

describe('tableRoleSchema', () => {
	it('accepte tous les rôles métier', () => {
		for (const role of ['responsable', 'secondaire', 'formation']) {
			expect(tableRoleSchema.safeParse(role).success).toBe(true);
		}
	});

	it('rejette un rôle inconnu', () => {
		expect(tableRoleSchema.safeParse('chef').success).toBe(false);
	});
});

describe('tableAssignmentSchema', () => {
	it('accepte une assignation valide', () => {
		const parsed = tableAssignmentSchema.safeParse({
			attendanceId: '42',
			tableId: '3',
			tableRole: 'responsable'
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.attendanceId).toBe(42);
			expect(parsed.data.tableId).toBe(3);
			expect(parsed.data.tableRole).toBe('responsable');
		}
	});

	it('accepte une désassignation (tableId null)', () => {
		const parsed = tableAssignmentSchema.safeParse({
			attendanceId: '42',
			tableId: null,
			tableRole: null
		});
		expect(parsed.success).toBe(true);
	});

	it('rejette un attendanceId invalide', () => {
		expect(
			tableAssignmentSchema.safeParse({ attendanceId: 'abc', tableId: '3' }).success
		).toBe(false);
	});

	it('rejette un tableRole invalide', () => {
		expect(
			tableAssignmentSchema.safeParse({
				attendanceId: '42',
				tableId: '3',
				tableRole: 'invalid'
			}).success
		).toBe(false);
	});
});

describe('quickRepairSchema with tableId', () => {
	it('accepte une réparation avec tableId', () => {
		const parsed = quickRepairSchema.safeParse({
			objectDescription: 'Grille-pain',
			tableId: '5'
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.tableId).toBe(5);
		}
	});

	it('accepte une réparation sans tableId', () => {
		const parsed = quickRepairSchema.safeParse({
			objectDescription: 'Grille-pain'
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.tableId).toBeUndefined();
		}
	});
});

describe('attendanceSchema', () => {
	it('accepte un rôle de présence connu ou absent', () => {
		expect(attendanceSchema.safeParse({ memberId: '3', role: 'reparateur' }).success).toBe(true);
		expect(attendanceSchema.safeParse({ memberId: '3', role: 'visiteur' }).success).toBe(true);
		expect(attendanceSchema.safeParse({ memberId: '3', role: null }).success).toBe(true);
		expect(attendanceSchema.safeParse({ memberId: '3' }).success).toBe(true);
	});

	it('refuse un rôle inconnu', () => {
		expect(attendanceSchema.safeParse({ memberId: '3', role: 'chef' }).success).toBe(false);
	});
});

describe('énumérations category / paymentMethod', () => {
	const donation = {
		donorFirstname: 'Jean',
		donorLastname: 'Dupont',
		amount: '20',
		donationDate: '2026-03-01'
	};

	it('accepte les valeurs des constantes', () => {
		expect(quickRepairSchema.safeParse({ objectDescription: 'x', category: 'velo' }).success).toBe(true);
		expect(donationSchema.safeParse({ ...donation, paymentMethod: 'cheque' }).success).toBe(true);
		expect(
			membershipSchema.safeParse({
				memberId: '1',
				amount: '10',
				startDate: '2026-01-01',
				endDate: '2027-01-01',
				paymentMethod: 'helloasso'
			}).success
		).toBe(true);
	});

	it('rejette une valeur hors liste', () => {
		expect(quickRepairSchema.safeParse({ objectDescription: 'x', category: 'inconnue' }).success).toBe(false);
		expect(donationSchema.safeParse({ ...donation, paymentMethod: 'bitcoin' }).success).toBe(false);
	});

	it("rejette une valeur hors liste dans l'accueil", () => {
		const base = {
			clientRequestId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
			email: 'a@example.fr',
			firstname: 'A',
			lastname: 'B',
			objectDescription: 'Grille-pain'
		};
		expect(accueilSchema.safeParse({ ...base, category: 'textile' }).success).toBe(true);
		expect(accueilSchema.safeParse({ ...base, category: 'zzz' }).success).toBe(false);
		expect(accueilSchema.safeParse({ ...base, cotisationPaymentMethod: 'zzz' }).success).toBe(false);
	});
});
