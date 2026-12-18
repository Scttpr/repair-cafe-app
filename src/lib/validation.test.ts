import { describe, it, expect } from 'vitest';
import {
	memberSchema,
	membershipSchema,
	sessionSchema,
	quickRepairSchema,
	donationSchema,
	inscriptionSchema,
	accueilLookupSchema,
	accueilSchema,
	sessionTableSchema,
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

describe('inscriptionSchema', () => {
	const valid = {
		firstname: 'Test',
		lastname: 'Visiteur',
		email: 'test@example.fr',
		sessionId: '3',
		consentEmail: true
	};

	it('accepte une inscription valide', () => {
		const parsed = inscriptionSchema.safeParse(valid);
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.sessionId).toBe(3);
		}
	});

	it('rejette un email invalide', () => {
		expect(inscriptionSchema.safeParse({ ...valid, email: 'nope' }).success).toBe(false);
	});

	it('rejette une séance manquante', () => {
		expect(inscriptionSchema.safeParse({ ...valid, sessionId: '' }).success).toBe(false);
	});
});

describe('accueilLookupSchema', () => {
	it('accepte un email et un nom valides', () => {
		const parsed = accueilLookupSchema.safeParse({
			email: 'jean@example.fr',
			lastname: 'Dupont'
		});
		expect(parsed.success).toBe(true);
	});

	it('rejette un email invalide', () => {
		expect(
			accueilLookupSchema.safeParse({ email: 'nope', lastname: 'Dupont' }).success
		).toBe(false);
	});

	it('rejette un nom vide', () => {
		expect(
			accueilLookupSchema.safeParse({ email: 'jean@example.fr', lastname: '' }).success
		).toBe(false);
	});
});

describe('accueilSchema', () => {
	const valid = {
		email: 'jean@example.fr',
		lastname: 'Dupont',
		objectDescription: 'Grille-pain qui ne chauffe plus'
	};

	it('accepte une soumission minimale (membre existant à jour)', () => {
		expect(accueilSchema.safeParse(valid).success).toBe(true);
	});

	it('accepte une soumission complète (nouveau membre + cotisation + don)', () => {
		const parsed = accueilSchema.safeParse({
			...valid,
			firstname: 'Jean',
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
