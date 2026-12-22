import { describe, it, expect } from 'vitest';
import {
	memberFormInput,
	firstError,
	memberSchema,
	membershipSchema,
	sessionSchema,
	quickRepairSchema,
	donationSchema,
	repairAssignSchema,
	attendanceSchema
} from './validation';

describe('memberFormInput', () => {
	function makeFormData(fields: Record<string, string>): FormData {
		const fd = new FormData();
		for (const [k, v] of Object.entries(fields)) {
			fd.set(k, v);
		}
		return fd;
	}

	it('extrait et trim les champs texte', () => {
		const fd = makeFormData({
			firstname: '  Jean  ',
			lastname: '  DUPONT  ',
			email: '  Jean@Example.FR  '
		});
		const input = memberFormInput(fd);
		expect(input.firstname).toBe('Jean');
		expect(input.lastname).toBe('DUPONT');
		// email est mis en minuscules
		expect(input.email).toBe('jean@example.fr');
	});

	it('convertit les champs vides en null pour les optionnels', () => {
		const fd = makeFormData({
			firstname: 'Jean',
			lastname: 'Dupont',
			email: '',
			phoneMobile: '',
			town: ''
		});
		const input = memberFormInput(fd);
		expect(input.email).toBeNull();
		expect(input.phoneMobile).toBeNull();
		expect(input.town).toBeNull();
	});

	it('convertit la checkbox de refus en booléen', () => {
		const fd = makeFormData({
			firstname: 'Jean',
			lastname: 'Dupont',
			emailOptOut: 'on'
		});
		const input = memberFormInput(fd);
		expect(input.emailOptOut).toBe(true);
	});

	it('checkbox absente = false', () => {
		const fd = makeFormData({
			firstname: 'Jean',
			lastname: 'Dupont'
		});
		const input = memberFormInput(fd);
		expect(input.emailOptOut).toBe(false);
	});

	it('applique les valeurs par défaut pour status et role', () => {
		const fd = makeFormData({
			firstname: 'Jean',
			lastname: 'Dupont'
		});
		const input = memberFormInput(fd);
		expect(input.status).toBe('draft');
		expect(input.role).toBe('member');
	});

	it('respecte les valeurs explicite de status et role', () => {
		const fd = makeFormData({
			firstname: 'Jean',
			lastname: 'Dupont',
			status: 'active',
			role: 'volunteer'
		});
		const input = memberFormInput(fd);
		expect(input.status).toBe('active');
		expect(input.role).toBe('volunteer');
	});

	it('ignore les champs supprimés (civilité, adresse)', () => {
		const fd = makeFormData({
			firstname: 'Jean',
			lastname: 'Dupont',
			civility: 'mr',
			address: '12 rue des lilas'
		});
		const input = memberFormInput(fd);
		expect(input).not.toHaveProperty('civility');
		expect(input).not.toHaveProperty('address');
	});

	it('le résultat est validable par memberSchema', () => {
		const fd = makeFormData({
			firstname: 'Jean',
			lastname: 'Dupont',
			email: 'jean@example.fr',
			status: 'active',
			role: 'member'
		});
		const input = memberFormInput(fd);
		const parsed = memberSchema.safeParse(input);
		expect(parsed.success).toBe(true);
	});
});

describe('firstError', () => {
	it('retourne le message de la première erreur', () => {
		const parsed = memberSchema.safeParse({
			firstname: '',
			lastname: 'Dupont',
			status: 'draft',
			role: 'member'
		});
		expect(parsed.success).toBe(false);
		if (!parsed.success) {
			expect(firstError(parsed)).toBe('Prénom requis');
		}
	});

	it('retourne "Données invalides" si pas d\'issue', () => {
		const fakeParsed = {
			success: false as const,
			error: { issues: [] } as any
		};
		expect(firstError(fakeParsed)).toBe('Données invalides');
	});
});

describe('repairAssignSchema', () => {
	it('accepte une assignation à un membre', () => {
		const parsed = repairAssignSchema.safeParse({ repairerMemberId: '42' });
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.repairerMemberId).toBe(42);
		}
	});

	it('accepte un nom libre', () => {
		const parsed = repairAssignSchema.safeParse({ repairerName: 'Jean Bénévole' });
		expect(parsed.success).toBe(true);
	});

	it('accepte une désassignation (tout null)', () => {
		const parsed = repairAssignSchema.safeParse({
			repairerMemberId: null,
			repairerName: null
		});
		expect(parsed.success).toBe(true);
	});

	it('rejette un memberId invalide', () => {
		expect(repairAssignSchema.safeParse({ repairerMemberId: 'abc' }).success).toBe(false);
		expect(repairAssignSchema.safeParse({ repairerMemberId: '-1' }).success).toBe(false);
	});
});

describe('attendanceSchema', () => {
	it('accepte une participation valide', () => {
		const parsed = attendanceSchema.safeParse({ memberId: '42', role: 'reparateur' });
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.memberId).toBe(42);
			expect(parsed.data.role).toBe('reparateur');
		}
	});

	it('accepte sans rôle', () => {
		expect(attendanceSchema.safeParse({ memberId: '42' }).success).toBe(true);
	});

	it('rejette un memberId invalide', () => {
		expect(attendanceSchema.safeParse({ memberId: '0' }).success).toBe(false);
		expect(attendanceSchema.safeParse({ memberId: 'abc' }).success).toBe(false);
	});
});

describe('memberSchema — edge cases supplémentaires', () => {
	const valid = {
		firstname: 'Jean',
		lastname: 'Dupont',
		status: 'draft',
		role: 'member',
		emailOptOut: false
	};

	it('rejette un prénom trop long (>100)', () => {
		expect(
			memberSchema.safeParse({ ...valid, firstname: 'A'.repeat(101) }).success
		).toBe(false);
	});

	it('rejette un nom trop long (>100)', () => {
		expect(memberSchema.safeParse({ ...valid, lastname: 'B'.repeat(101) }).success).toBe(false);
	});

	it('rejette des notes trop longues (>2000)', () => {
		expect(memberSchema.safeParse({ ...valid, notes: 'N'.repeat(2001) }).success).toBe(false);
	});

	it('ne conserve pas les champs supprimés (civilité, adresse)', () => {
		const parsed = memberSchema.safeParse({ ...valid, civility: 'mr', address: '1 rue X', zip: '69000' });
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data).not.toHaveProperty('civility');
			expect(parsed.data).not.toHaveProperty('address');
			expect(parsed.data).not.toHaveProperty('zip');
		}
	});

	it('accepte tous les statuts métier', () => {
		for (const status of ['active', 'draft', 'resigned']) {
			expect(memberSchema.safeParse({ ...valid, status }).success).toBe(true);
		}
	});

	it('accepte tous les rôles membre métier', () => {
		for (const role of ['member', 'volunteer', 'board']) {
			expect(memberSchema.safeParse({ ...valid, role }).success).toBe(true);
		}
	});

	it("rejette l'ancien rôle membre 'admin'", () => {
		expect(memberSchema.safeParse({ ...valid, role: 'admin' }).success).toBe(false);
	});
});

describe('donationSchema — edge cases', () => {
	const valid = {
		donorFirstname: 'Jean',
		donorLastname: 'Donateur',
		amount: '50',
		donationDate: '2026-12-17'
	};

	it('rejette un montant trop élevé (>1M)', () => {
		expect(
			donationSchema.safeParse({ ...valid, amount: '1000001' }).success
		).toBe(false);
	});

	it('accepte un montant à la limite max (1M)', () => {
		expect(donationSchema.safeParse({ ...valid, amount: '1000000' }).success).toBe(true);
	});

	it('rejette un montant zéro', () => {
		expect(donationSchema.safeParse({ ...valid, amount: '0' }).success).toBe(false);
	});

	it('accepte un email donateur vide (optionnel)', () => {
		expect(donationSchema.safeParse({ ...valid, donorEmail: '' }).success).toBe(true);
	});
});

describe('membershipSchema — edge cases', () => {
	const valid = {
		memberId: '42',
		amount: '10',
		startDate: '2026-01-01',
		endDate: '2027-01-01'
	};

	it('rejette un montant trop élevé (>100000)', () => {
		expect(membershipSchema.safeParse({ ...valid, amount: '100001' }).success).toBe(false);
	});

	it('rejette une date de fin manquante', () => {
		expect(membershipSchema.safeParse({ ...valid, endDate: '' }).success).toBe(false);
	});
});

describe('sessionSchema — edge cases', () => {
	it('rejette une jauge trop élevée (>500)', () => {
		expect(
			sessionSchema.safeParse({
				type: 'training',
				date: '2026-12-20',
				maxParticipants: '501'
			}).success
		).toBe(false);
	});

	it('accepte une jauge à la limite (500)', () => {
		expect(
			sessionSchema.safeParse({
				type: 'training',
				date: '2026-12-20',
				maxParticipants: '500'
			}).success
		).toBe(true);
	});

	it('accepte tous les types de séance', () => {
		for (const type of ['repair', 'training', 'meeting', 'other']) {
			expect(sessionSchema.safeParse({ type, date: '2026-12-20' }).success).toBe(true);
		}
	});
});

describe('quickRepairSchema — edge cases', () => {
	it('rejette une description trop longue (>200)', () => {
		expect(
			quickRepairSchema.safeParse({ objectDescription: 'A'.repeat(201) }).success
		).toBe(false);
	});

	it('rejette un poids négatif', () => {
		expect(
			quickRepairSchema.safeParse({ objectDescription: 'Vélo', weightKg: '-5' }).success
		).toBe(false);
	});

	it('rejette un poids zéro', () => {
		expect(
			quickRepairSchema.safeParse({ objectDescription: 'Vélo', weightKg: '0' }).success
		).toBe(false);
	});

	it('accepte un poids valide', () => {
		const parsed = quickRepairSchema.safeParse({
			objectDescription: 'Vélo',
			weightKg: '12.5'
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.weightKg).toBe(12.5);
		}
	});
});
