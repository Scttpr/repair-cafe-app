/**
 * Utilitaires de formatage français (dates, heures, devises).
 * Centralise les formats pour garantir la cohérence dans toute l'application.
 */

/**
 * Formate une date ISO (YYYY-MM-DD) en français.
 * Gère les dates seules (YYYY-MM-DD) en les interprétant comme heure locale
 * pour éviter un décalage d'un jour dû au fuseau horaire.
 */
export function formatDate(
	dateStr: string | null | undefined,
	style: 'full' | 'long' | 'medium' | 'short' = 'long'
): string {
	if (!dateStr) return '—';
	// Si c'est une date seule (YYYY-MM-DD), on ajoute T00:00:00 pour éviter
	// que new Date() l'interprète comme UTC minuit (décalage d'un jour en France)
	const normalized = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? `${dateStr}T00:00:00` : dateStr;
	return new Intl.DateTimeFormat('fr-FR', { dateStyle: style }).format(new Date(normalized));
}

/**
 * Formate une heure "HH:MM" en format français "HHhMM" (ou "HHh" si minutes = 00).
 * Exemples : "14:00" -> "14h", "14:30" -> "14h30", "09:05" -> "09h05"
 */
export function formatTime(timeStr: string | null | undefined): string {
	if (!timeStr) return '?';
	const match = timeStr.match(/^(\d{1,2}):(\d{2})/);
	if (!match) return timeStr;
	const [, hours, minutes] = match;
	return minutes === '00' ? `${hours}h` : `${hours}h${minutes}`;
}

/** Formate une plage horaire "HH:MM" – "HH:MM" en "HHhMM – HHhMM". */
export function formatTimeRange(
	startTime: string | null | undefined,
	endTime: string | null | undefined
): string {
	return `${formatTime(startTime)} – ${formatTime(endTime)}`;
}

/** Formate un montant en euros au format français. Accepte number ou string. */
export function formatCurrency(amount: number | string): string {
	const n = typeof amount === 'string' ? parseFloat(amount) : amount;
	return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n);
}

/**
 * Formate un nombre décimal au format français (virgule comme séparateur).
 * Exemples : formatNumber(12.5, 1) -> "12,5" ; formatNumber(1234.56, 2) -> "1 234,56"
 */
export function formatNumber(value: number | string, decimals: number = 0): string {
	const n = typeof value === 'string' ? parseFloat(value) : value;
	return new Intl.NumberFormat('fr-FR', {
		minimumFractionDigits: decimals,
		maximumFractionDigits: decimals
	}).format(n);
}

/** Numéro de reçu fiscal formaté, avec préfixe optionnel : « RC-2026-0042 ». */
export function formatCerfaRef(year: number, cerfaNumber: number, prefix = ''): string {
	const normalizedPrefix = prefix.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
	const reference = `${year}-${String(cerfaNumber).padStart(4, '0')}`;
	return normalizedPrefix ? `${normalizedPrefix}-${reference}` : reference;
}

/** Nom de fichier PDF du reçu fiscal. */
export function cerfaFilename(year: number, cerfaNumber: number, prefix = ''): string {
	return `recu-fiscal-${formatCerfaRef(year, cerfaNumber, prefix)}.pdf`;
}
