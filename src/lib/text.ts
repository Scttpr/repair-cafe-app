/**
 * Utilitaires de normalisation de texte pour les comparaisons
 * (noms de membres saisis sur les formulaires publics).
 */

/** Normalise un nom pour comparaison : trim + minuscules. */
export function normName(s: string): string {
	return s.trim().toLowerCase();
}

/**
 * Distance de Levenshtein entre deux chaînes (insertions, suppressions,
 * substitutions). Utilisée pour repérer les emails/noms proches saisis avec
 * une coquille (anti-doublon à la validation d'accueil).
 */
export function levenshtein(a: string, b: string): number {
	if (a === b) return 0;
	if (a.length === 0) return b.length;
	if (b.length === 0) return a.length;

	let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			current[j] = Math.min(
				previous[j] + 1, // suppression
				current[j - 1] + 1, // insertion
				previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1) // substitution
			);
		}
		previous = current;
	}
	return previous[b.length];
}

/**
 * Échappe `%`, `_` et `\` pour un motif LIKE/ILIKE (recherche littérale :
 * « 100% » ne doit pas matcher tout ce qui commence par « 100 »).
 * Le caractère d'échappement par défaut de PostgreSQL est l'antislash.
 */
export function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, '\\$&');
}
