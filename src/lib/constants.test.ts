import { describe, it, expect } from 'vitest';
import {
	REPAIR_CATEGORIES,
	PAYMENT_METHODS,
	MEMBER_ROLE_LABELS,
	categoryLabel,
	paymentMethodLabel,
	ATTENDANCE_ROLES,
	ATTENDANCE_ROLE_VALUES,
	attendanceRoleLabel
} from './constants';

describe('categoryLabel', () => {
	it('retourne le libellé pour une catégorie connue', () => {
		expect(categoryLabel('electromenager')).toBe('Électroménager');
		expect(categoryLabel('informatique')).toBe('Informatique / Téléphone');
		expect(categoryLabel('textile')).toBe('Textile / Couture');
		expect(categoryLabel('velo')).toBe('Vélo');
		expect(categoryLabel('mobilier')).toBe('Mobilier / Bricolage');
		expect(categoryLabel('jouets')).toBe('Jouets');
		expect(categoryLabel('autre')).toBe('Autre');
	});

	it('retourne la valeur brute pour une catégorie inconnue', () => {
		expect(categoryLabel('inconnu')).toBe('inconnu');
		expect(categoryLabel('legacy_category')).toBe('legacy_category');
	});

	it('retourne une chaîne vide pour null/undefined/vide', () => {
		expect(categoryLabel(null)).toBe('');
		expect(categoryLabel(undefined)).toBe('');
		expect(categoryLabel('')).toBe('');
	});

	it('couvre toutes les catégories définies dans REPAIR_CATEGORIES', () => {
		for (const cat of REPAIR_CATEGORIES) {
			expect(categoryLabel(cat.value)).toBe(cat.label);
		}
	});
});

describe('constantes métier', () => {
	it('REPAIR_CATEGORIES a des values uniques', () => {
		const values = REPAIR_CATEGORIES.map((c) => c.value);
		expect(new Set(values).size).toBe(values.length);
	});

	it('PAYMENT_METHODS a des values uniques', () => {
		const values = PAYMENT_METHODS.map((m) => m.value);
		expect(new Set(values).size).toBe(values.length);
	});

	it('MEMBER_ROLE_LABELS couvre tous les rôles membre attendus', () => {
		expect(Object.keys(MEMBER_ROLE_LABELS)).toEqual(
			expect.arrayContaining(['member', 'volunteer', 'board'])
		);
	});

	it('chaque catégorie a un libellé non vide', () => {
		for (const cat of REPAIR_CATEGORIES) {
			expect(cat.label.length).toBeGreaterThan(0);
		}
	});

	it('chaque moyen de paiement a un libellé non vide', () => {
		for (const method of PAYMENT_METHODS) {
			expect(method.label.length).toBeGreaterThan(0);
		}
	});
});

describe('paymentMethodLabel', () => {
	it('retourne le libellé pour un moyen connu', () => {
		expect(paymentMethodLabel('especes')).toBe('Espèces');
		expect(paymentMethodLabel('carte')).toBe('Carte bancaire');
	});

	it('retourne la valeur brute si inconnue et vide si absente', () => {
		expect(paymentMethodLabel('troc')).toBe('troc');
		expect(paymentMethodLabel(null)).toBe('');
		expect(paymentMethodLabel(undefined)).toBe('');
	});
});

describe('attendanceRoleLabel', () => {
	it('retourne le libellé de chaque rôle de présence', () => {
		expect(attendanceRoleLabel('reparateur')).toBe('Réparateur');
		expect(attendanceRoleLabel('cafe')).toBe('Café / logistique');
		expect(attendanceRoleLabel('visiteur')).toBe('Visiteur');
		expect(attendanceRoleLabel('participant')).toBe('Participant');
	});

	it('retourne la valeur brute pour un rôle inconnu et vide pour null', () => {
		expect(attendanceRoleLabel('legacy')).toBe('legacy');
		expect(attendanceRoleLabel(null)).toBe('');
		expect(attendanceRoleLabel(undefined)).toBe('');
	});

	it('expose des valeurs uniques et couvre tous les rôles métier', () => {
		expect(new Set(ATTENDANCE_ROLE_VALUES).size).toBe(ATTENDANCE_ROLES.length);
		for (const role of ['reparateur', 'accueil', 'cafe', 'autre', 'visiteur', 'participant']) {
			expect(ATTENDANCE_ROLE_VALUES).toContain(role);
		}
	});
});
