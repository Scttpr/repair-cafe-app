import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { todayStr, isoDate, addMonths, addDays } from './dates';

describe('isoDate', () => {
	it('convertit une Date en chaîne ISO YYYY-MM-DD', () => {
		expect(isoDate(new Date('2026-01-15T10:30:00Z'))).toBe('2026-01-15');
		expect(isoDate(new Date('2026-12-31T23:59:59Z'))).toBe('2026-12-31');
	});

	it('gère les dates en début et fin d\'année', () => {
		expect(isoDate(new Date('2026-01-01T00:00:00Z'))).toBe('2026-01-01');
		expect(isoDate(new Date('2025-12-31T23:59:59Z'))).toBe('2025-12-31');
	});
});

describe('todayStr', () => {
	beforeEach(() => {
		// Horloge figée pour des tests déterministes de changement de date.
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
	});

	it('retourne une date au format ISO YYYY-MM-DD', () => {
		vi.setSystemTime(new Date('2026-01-15T10:30:00Z'));
		expect(todayStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});

	it('utilise Europe/Paris par défaut quand APP_TIMEZONE est absente', () => {
		vi.stubEnv('APP_TIMEZONE', '');
		// 15/01 23:30 UTC = 16/01 00:30 à Paris : le jour a déjà changé à Paris.
		vi.setSystemTime(new Date('2026-01-15T23:30:00Z'));
		expect(todayStr()).toBe('2026-01-16');
	});

	it('suit le fuseau APP_TIMEZONE : minuit local, pas minuit UTC', () => {
		vi.stubEnv('APP_TIMEZONE', 'Europe/Paris');
		// Encore le 15 à Paris (23:59:59) alors que... même date UTC ici.
		vi.setSystemTime(new Date('2026-01-15T22:59:59Z'));
		expect(todayStr()).toBe('2026-01-15');
		// 23:30 UTC = 00:30 le 16 à Paris : nouvelle date côté applicatif.
		vi.setSystemTime(new Date('2026-01-15T23:30:00Z'));
		expect(todayStr()).toBe('2026-01-16');
	});

	it('peut être en retard sur la date UTC (fuseau négatif)', () => {
		vi.stubEnv('APP_TIMEZONE', 'America/New_York');
		// 16/01 04:30 UTC = 15/01 23:30 à New York : l'app est encore au 15.
		vi.setSystemTime(new Date('2026-01-16T04:30:00Z'));
		expect(todayStr()).toBe('2026-01-15');
	});

	it('respecte le passage à l\'heure d\'été (Europe/Paris)', () => {
		vi.stubEnv('APP_TIMEZONE', 'Europe/Paris');
		// Nuit du 28 au 29/03/2026 : passage à l'heure d'été à 02:00.
		// 29/03 23:30 UTC = 30/03 01:30 (heure d'été) : on est bien le 30.
		vi.setSystemTime(new Date('2026-03-29T23:30:00Z'));
		expect(todayStr()).toBe('2026-03-30');
	});

	it('respecte le passage à l\'heure d\'hiver (Europe/Paris)', () => {
		vi.stubEnv('APP_TIMEZONE', 'Europe/Paris');
		// Nuit du 24 au 25/10/2026 : retour à l'heure d'hiver à 03:00.
		// 25/10 23:30 UTC = 26/10 00:30 (heure d'hiver) : on est bien le 26.
		vi.setSystemTime(new Date('2026-10-25T23:30:00Z'));
		expect(todayStr()).toBe('2026-10-26');
	});

	it('retombe sur Europe/Paris si APP_TIMEZONE est un fuseau invalide', () => {
		vi.stubEnv('APP_TIMEZONE', 'Mars/Olympus');
		vi.setSystemTime(new Date('2026-01-15T23:30:00Z'));
		expect(todayStr()).toBe('2026-01-16');
	});

	it('ne dépend pas du fuseau de la machine hôte', () => {
		// Quel que soit le TZ du process, c'est APP_TIMEZONE qui commande.
		vi.stubEnv('APP_TIMEZONE', 'UTC');
		vi.setSystemTime(new Date('2026-01-15T23:30:00Z'));
		expect(todayStr()).toBe('2026-01-15');
		vi.stubEnv('APP_TIMEZONE', 'Pacific/Kiritimati'); // UTC+14
		expect(todayStr()).toBe('2026-01-16');
	});
});

describe('addMonths', () => {
	it('ajoute un nombre de mois positif', () => {
		expect(addMonths('2026-01-15', 1)).toBe('2026-02-15');
		expect(addMonths('2026-01-15', 12)).toBe('2027-01-15');
		expect(addMonths('2026-06-15', 6)).toBe('2026-12-15');
	});

	it('ajoute un nombre de mois négatif', () => {
		expect(addMonths('2026-03-15', -1)).toBe('2026-02-15');
		expect(addMonths('2026-01-15', -12)).toBe('2025-01-15');
	});

	it('gère le passage d\'année en avant', () => {
		expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
		expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
	});

	it('gère le passage d\'année en arrière', () => {
		expect(addMonths('2026-01-15', -2)).toBe('2025-11-15');
		expect(addMonths('2026-02-15', -3)).toBe('2025-11-15');
	});

	it('clamp le jour quand le mois cible est plus court (31 → 30)', () => {
		// 31 janvier + 1 mois → 28/29 février (pas de 31 février)
		expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
		// 31 mars + 1 mois → 30 avril (pas de 31 avril)
		expect(addMonths('2026-03-31', 1)).toBe('2026-04-30');
		// 31 mai + 1 mois → 30 juin
		expect(addMonths('2026-05-31', 1)).toBe('2026-06-30');
	});

	it('gère les années bissextiles (29 février)', () => {
		// 2024 est bissextile : 31 janvier 2024 + 1 mois → 29 février 2024
		expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
		// 2026 n'est pas bissextile : 31 janvier 2026 + 1 mois → 28 février 2026
		expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
		// 31 août + 6 mois → 28/29 février de l'année suivante
		expect(addMonths('2025-08-31', 6)).toBe('2026-02-28');
		expect(addMonths('2023-08-31', 6)).toBe('2024-02-29');
	});

	it('préserve le jour quand le mois cible a assez de jours', () => {
		expect(addMonths('2026-01-30', 1)).toBe('2026-02-28'); // clamp car fév < 30
		expect(addMonths('2026-01-28', 1)).toBe('2026-02-28'); // OK car fév a 28 jours
		expect(addMonths('2026-04-30', 1)).toBe('2026-05-30'); // mai a 31 jours
		expect(addMonths('2026-04-15', 1)).toBe('2026-05-15');
	});

	it('gère addMonths avec 0 mois (identité)', () => {
		expect(addMonths('2026-06-15', 0)).toBe('2026-06-15');
		expect(addMonths('2026-01-31', 0)).toBe('2026-01-31');
	});

	it('cas métier : cotisation annuelle depuis une date quelconque', () => {
		// Scénario réel : quelqu'un paie sa cotisation le 31/01, elle doit finir le 31/01 suivant
		expect(addMonths('2026-01-31', 12)).toBe('2027-01-31');
		// Quelqu'un paie le 15/06, fin le 15/06 suivant
		expect(addMonths('2026-06-15', 12)).toBe('2027-06-15');
	});

	it('cas métier : durée personnalizable (6 mois, 3 mois)', () => {
		expect(addMonths('2026-03-31', 6)).toBe('2026-09-30'); // sept n'a que 30 jours
		expect(addMonths('2026-10-31', 3)).toBe('2027-01-31'); // jan a 31 jours
	});
});

describe('addDays', () => {
	it('ajoute des jours en franchissant mois et année', () => {
		expect(addDays('2026-12-22', 30)).toBe('2027-01-21');
		expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});
});
