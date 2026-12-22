/**
 * Utilitaires de dates partagés (format ISO YYYY-MM-DD).
 * todayStr() est la référence « aujourd'hui » de toute l'application :
 * ne pas la redéfinir localement dans les routes.
 */

/** Fuseau applicatif par défaut, si APP_TIMEZONE est absente ou invalide. */
const DEFAULT_TIMEZONE = 'Europe/Paris';

/**
 * Fuseau horaire applicatif : variable d'environnement APP_TIMEZONE
 * (défaut Europe/Paris, cf. docker-compose.yml et .env.example).
 * Lu à chaque appel pour rester surchargeable en test. Côté navigateur
 * `process` n'existe pas : le défaut s'applique (todayStr n'y est de toute
 * façon pas utilisé, seul isoDate y est importé).
 */
export function appTimezone(): string {
	if (typeof process === 'undefined') return DEFAULT_TIMEZONE;
	return process.env.APP_TIMEZONE || DEFAULT_TIMEZONE;
}

/** Formateurs Intl mis en cache par fuseau (leur création est coûteuse). */
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
	let formatter = formatters.get(timeZone);
	if (!formatter) {
		try {
			formatter = new Intl.DateTimeFormat('en-US', {
				timeZone,
				year: 'numeric',
				month: '2-digit',
				day: '2-digit'
			});
		} catch {
			// Fuseau inconnu (RangeError) : repli sur le défaut plutôt que de
			// faire échouer les requêtes à cause d'une variable mal configurée.
			formatter = new Intl.DateTimeFormat('en-US', {
				timeZone: DEFAULT_TIMEZONE,
				year: 'numeric',
				month: '2-digit',
				day: '2-digit'
			});
		}
		formatters.set(timeZone, formatter);
	}
	return formatter;
}

/**
 * Date du jour au format ISO (YYYY-MM-DD), dans le fuseau applicatif
 * (APP_TIMEZONE, défaut Europe/Paris) : l'application suit l'horloge locale
 * de l'association, pas UTC — une séance vue « aujourd'hui » à 00h30 à Paris
 * l'est bien le lendemain de la veille UTC. Intl gère les changements
 * d'heure été/hiver du fuseau.
 */
export function todayStr(): string {
	const parts = formatterFor(appTimezone()).formatToParts(new Date());
	const year = parts.find((p) => p.type === 'year')?.value;
	const month = parts.find((p) => p.type === 'month')?.value;
	const day = parts.find((p) => p.type === 'day')?.value;
	return `${year}-${month}-${day}`;
}

/** Convertit une Date en chaîne ISO (YYYY-MM-DD), en UTC. */
export function isoDate(d: Date): string {
	return d.toISOString().split('T')[0];
}

/**
 * Ajoute des mois à une date ISO. Calcul calendaire pur sur la chaîne
 * (année/mois/jour), indépendant du fuseau horaire.
 */
export function addMonths(dateStr: string, months: number): string {
	const d = new Date(`${dateStr}T00:00:00Z`);
	const day = d.getUTCDate();
	d.setUTCDate(1);
	d.setUTCMonth(d.getUTCMonth() + months);
	const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
	d.setUTCDate(Math.min(day, daysInMonth));
	return d.toISOString().split('T')[0];
}

/** Ajoute des jours à une date ISO (calcul calendaire pur, indépendant du fuseau). */
export function addDays(dateStr: string, days: number): string {
	const d = new Date(`${dateStr}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().split('T')[0];
}
