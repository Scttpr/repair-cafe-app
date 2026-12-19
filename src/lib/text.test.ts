import { describe, it, expect } from 'vitest';
import { normName } from './text';

describe('normName', () => {
	it('met en minuscules', () => {
		expect(normName('DUPONT')).toBe('dupont');
		expect(normName('Dupont')).toBe('dupont');
		expect(normName('duPont')).toBe('dupont');
	});

	it('trim les espaces en début et fin', () => {
		expect(normName('  Dupont  ')).toBe('dupont');
		expect(normName('\tDupont\n')).toBe('dupont');
	});

	it('combine trim + minuscules', () => {
		expect(normName('  DUPONT  ')).toBe('dupont');
		expect(normName('  Jean-Pierre  ')).toBe('jean-pierre');
	});

	it('préserve les espaces internes', () => {
		expect(normName('Jean Pierre')).toBe('jean pierre');
		expect(normName('  Jean   Pierre  ')).toBe('jean   pierre');
	});

	it('gère les chaînes vides', () => {
		expect(normName('')).toBe('');
		expect(normName('   ')).toBe('');
	});

	it('gère les accents (ne les normalise pas — comportement documenté)', () => {
		// normName ne fait pas de normalisation Unicode : c'est intentionnel,
		// la comparaison se fait sur la forme saisie. On documente ce comportement.
		expect(normName('Émile')).toBe('émile');
		expect(normName('émile')).toBe('émile');
		// 'Émile' et 'emile' (sans accent) ne sont PAS égaux après normName
		expect(normName('Émile')).not.toBe(normName('emile'));
	});

	it('cas métier : comparaison de noms saisis par des utilisateurs', () => {
		// L'utilisateur saisit "dupont" alors que la fiche contient "DUPONT"
		expect(normName('DUPONT') === normName('dupont')).toBe(true);
		// L'utilisateur saisit " Dupont " avec des espaces
		expect(normName('DUPONT') === normName('  Dupont  ')).toBe(true);
		// Mais "Dupont" et "Durand" restent différents
		expect(normName('Dupont') === normName('Durand')).toBe(false);
	});
});
