/**
 * Utilitaires de normalisation de texte pour les comparaisons
 * (noms de membres saisis sur les formulaires publics).
 */

/** Normalise un nom pour comparaison : trim + minuscules. */
export function normName(s: string): string {
	return s.trim().toLowerCase();
}
