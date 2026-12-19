import { describe, it, expect } from 'vitest';
import {
	formatDate,
	formatTime,
	formatTimeRange,
	formatCurrency,
	formatNumber,
	formatCerfaRef,
	cerfaFilename
} from './format';

describe('formatDate', () => {
	it('retourne "—" pour null/undefined/vide', () => {
		expect(formatDate(null)).toBe('—');
		expect(formatDate(undefined)).toBe('—');
		expect(formatDate('')).toBe('—');
	});

	it('formate une date ISO seule sans décalage de fuseau horaire', () => {
		// Le bug classique : new Date('2026-01-15') est interprété comme UTC minuit,
		// ce qui donne 14 janvier en France (UTC+1). On vérifie que ce n'est pas le cas.
		const result = formatDate('2026-01-15');
		// En fr-FR format long : "15 janvier 2026"
		expect(result).toContain('15');
		expect(result).toContain('janvier');
		expect(result).toContain('2026');
		// Ne doit PAS contenir "14" (décalage TZ)
		expect(result).not.toContain('14');
	});

	it('formate avec différents styles', () => {
		const full = formatDate('2026-01-15', 'full');
		const long = formatDate('2026-01-15', 'long');
		const medium = formatDate('2026-01-15', 'medium');
		const short = formatDate('2026-01-15', 'short');

		// Tous doivent contenir l'année et le jour
		for (const r of [full, long, medium, short]) {
			expect(r).toContain('2026');
		}
		// short est le plus compact
		expect(short.length).toBeLessThan(long.length);
	});

	it('accepte une datetime ISO complète', () => {
		const result = formatDate('2026-06-15T14:30:00Z');
		expect(result).toContain('2026');
		expect(result).toContain('juin');
	});

	it('gère les dates limites (1er janvier, 31 décembre)', () => {
		expect(formatDate('2026-01-01')).toContain('1');
		expect(formatDate('2026-12-31')).toContain('31');
		expect(formatDate('2026-12-31')).toContain('décembre');
	});
});

describe('formatTime', () => {
	it('retourne "?" pour null/undefined', () => {
		expect(formatTime(null)).toBe('?');
		expect(formatTime(undefined)).toBe('?');
	});

	it('formate "HH:MM" en "HHhMM"', () => {
		expect(formatTime('14:30')).toBe('14h30');
		expect(formatTime('09:05')).toBe('09h05');
		expect(formatTime('23:59')).toBe('23h59');
	});

	it('omet les minutes quand elles sont à 00', () => {
		expect(formatTime('14:00')).toBe('14h');
		expect(formatTime('09:00')).toBe('09h');
		expect(formatTime('00:00')).toBe('00h');
	});

	it('retourne la chaîne brute si le format ne matche pas', () => {
		expect(formatTime('invalid')).toBe('invalid');
		expect(formatTime('14h30')).toBe('14h30'); // déjà formaté
	});

	it('gère les heures à un chiffre', () => {
		expect(formatTime('9:30')).toBe('9h30');
		expect(formatTime('9:00')).toBe('9h');
	});
});

describe('formatTimeRange', () => {
	it('formate une plage horaire', () => {
		expect(formatTimeRange('14:00', '18:00')).toBe('14h – 18h');
		expect(formatTimeRange('09:30', '12:00')).toBe('09h30 – 12h');
		expect(formatTimeRange('14:00', '17:30')).toBe('14h – 17h30');
	});

	it('gère les valeurs nulles', () => {
		expect(formatTimeRange(null, null)).toBe('? – ?');
		expect(formatTimeRange('14:00', null)).toBe('14h – ?');
	});
});

describe('formatCurrency', () => {
	it('formate un nombre en euros français', () => {
		const result = formatCurrency(50);
		expect(result).toContain('50');
		// Le format fr-FR : "50,00 €" avec espace insécable avant €
		expect(result).toMatch(/50,00[\s\u00A0\u202F]€/);
	});

	it('accepte une string numérique', () => {
		const result = formatCurrency('50.50');
		expect(result).toContain('50');
		expect(result).toMatch(/50[.,]50/);
	});

	it('formate les centimes', () => {
		const result = formatCurrency(10.5);
		expect(result).toMatch(/10[.,]50/);
	});

	it('formate zéro', () => {
		const result = formatCurrency(0);
		expect(result).toContain('0');
	});

	it('formate les grands montants avec séparateur de milliers', () => {
		const result = formatCurrency(1234567.89);
		// fr-FR utilise espace comme séparateur de milliers
		expect(result).toMatch(/1[\s\u00A0\u202F]234[\s\u00A0\u202F]567/);
	});
});

describe('formatNumber', () => {
	it('formate avec le nombre de décimales demandé', () => {
		expect(formatNumber(12.5, 1)).toBe('12,5');
		expect(formatNumber(12.567, 2)).toBe('12,57');
		expect(formatNumber(12, 0)).toBe('12');
	});

	it('accepte une string', () => {
		expect(formatNumber('12.5', 1)).toBe('12,5');
	});

	it('ajoute des zéros si nécessaire', () => {
		expect(formatNumber(12, 2)).toBe('12,00');
		expect(formatNumber(12.5, 2)).toBe('12,50');
	});

	it('formate les milliers avec espace', () => {
		const result = formatNumber(1234.56, 2);
		expect(result).toMatch(/1[\s\u00A0\u202F]234,56/);
	});

	it('utilise 0 décimales par défaut', () => {
		expect(formatNumber(42)).toBe('42');
		expect(formatNumber(42.7)).toBe('43'); // arrondi
	});
});

describe('formatCerfaRef', () => {
	it('formate la référence avec padding à 4 chiffres', () => {
		expect(formatCerfaRef(2026, 1)).toBe('2026-0001');
		expect(formatCerfaRef(2026, 42)).toBe('2026-0042');
		expect(formatCerfaRef(2026, 999)).toBe('2026-0999');
	});

	it('ne tronque pas les numéros à 4+ chiffres', () => {
		expect(formatCerfaRef(2026, 1234)).toBe('2026-1234');
		expect(formatCerfaRef(2026, 12345)).toBe('2026-12345');
	});

	it('gère le changement d\'année', () => {
		expect(formatCerfaRef(2025, 1)).toBe('2025-0001');
		expect(formatCerfaRef(2027, 1)).toBe('2027-0001');
	});
});

describe('cerfaFilename', () => {
	it('génère un nom de fichier correct', () => {
		expect(cerfaFilename(2026, 1)).toBe('recu-fiscal-2026-0001.pdf');
		expect(cerfaFilename(2026, 42)).toBe('recu-fiscal-2026-0042.pdf');
	});

	it('cohérent avec formatCerfaRef', () => {
		const ref = formatCerfaRef(2026, 42);
		expect(cerfaFilename(2026, 42)).toBe(`recu-fiscal-${ref}.pdf`);
	});
});
