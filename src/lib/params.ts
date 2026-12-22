/**
 * Lecture sûre des paramètres d'URL (pagination, année…) : une valeur
 * invalide ne doit jamais produire NaN ni une erreur 500.
 */

/**
 * Entier strictement positif ; `fallback` si la valeur est absente,
 * non numérique, nulle, négative ou décimale. Borne optionnelle `max`.
 */
export function parsePositiveInt(
	value: string | null | undefined,
	fallback: number,
	max = Number.MAX_SAFE_INTEGER
): number {
	if (value == null || !/^\d+$/.test(value.trim())) return fallback;
	const n = Number(value.trim());
	if (!Number.isSafeInteger(n) || n < 1 || n > max) return fallback;
	return n;
}

/** Année plausible (1900-2200) lue dans l'URL ; `fallback` sinon. */
export function parseYear(value: string | null | undefined, fallback: number): number {
	const n = parsePositiveInt(value, fallback, 2200);
	return n < 1900 ? fallback : n;
}
