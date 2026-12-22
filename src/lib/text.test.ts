import { describe, it, expect } from 'vitest';
import { normName, levenshtein, escapeLike } from './text';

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

describe('levenshtein', () => {
	it('retourne 0 pour des chaînes identiques', () => {
		expect(levenshtein('jean@example.fr', 'jean@example.fr')).toBe(0);
		expect(levenshtein('', '')).toBe(0);
	});

	it('compte les insertions, suppressions et substitutions', () => {
		expect(levenshtein('chat', 'chats')).toBe(1); // insertion
		expect(levenshtein('chats', 'chat')).toBe(1); // suppression
		expect(levenshtein('chat', 'chut')).toBe(1); // substitution
		expect(levenshtein('kitten', 'sitting')).toBe(3); // cas classique
	});

	it('gère les chaînes vides', () => {
		expect(levenshtein('', 'abc')).toBe(3);
		expect(levenshtein('abc', '')).toBe(3);
	});

	it('cas métier : repère une coquille de domaine email', () => {
		// gmail.com saisi gmail.co (une suppression)
		expect(levenshtein('jean@gmail.com', 'jean@gmail.co')).toBe(1);
		// un point en trop dans l'identifiant
		expect(levenshtein('jeandupont@e2e.test', 'jean.dupont@e2e.test')).toBe(1);
		// deux emails sans rapport restent lointains
		expect(levenshtein('jean@example.fr', 'marie@exemple.org')).toBeGreaterThan(2);
	});
});

describe('escapeLike', () => {
	it('échappe %, _ et \\', () => {
		expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
	});
	it('laisse le texte ordinaire intact', () => {
		expect(escapeLike('Jean Dupont')).toBe('Jean Dupont');
	});
});
