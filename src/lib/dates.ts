/**
 * Utilitaires de dates partagés (format ISO YYYY-MM-DD).
 * todayStr() est la référence « aujourd'hui » de toute l'application :
 * ne pas la redéfinir localement dans les routes.
 */

/** Date du jour au format ISO (YYYY-MM-DD), en UTC. */
export function todayStr(): string {
	return isoDate(new Date());
}

/** Convertit une Date en chaîne ISO (YYYY-MM-DD), en UTC. */
export function isoDate(d: Date): string {
	return d.toISOString().split('T')[0];
}

/** Ajoute des mois à une date ISO (calcul en UTC, cohérent avec todayStr). */
export function addMonths(dateStr: string, months: number): string {
	const d = new Date(`${dateStr}T00:00:00Z`);
	const day = d.getUTCDate();
	d.setUTCDate(1);
	d.setUTCMonth(d.getUTCMonth() + months);
	const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
	d.setUTCDate(Math.min(day, daysInMonth));
	return d.toISOString().split('T')[0];
}
