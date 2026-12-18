/**
 * Rate limiting simple en mémoire, pour une instance unique de l'application.
 * Si l'app est déployée en multi-instances, remplacer par un stockage partagé
 * (Redis ou table DB). Les compteurs expirés sont purgés quand la map grandit.
 */

interface HitEntry {
	count: number;
	resetAt: number;
}

export class RateLimiter {
	private hits = new Map<string, HitEntry>();

	constructor(private readonly now: () => number = () => Date.now()) {}

	/**
	 * true si la requête est autorisée, false si la limite est dépassée.
	 * La fenêtre est fixe : elle démarre à la première requête de la période.
	 */
	allow(key: string, limit: number, windowMs: number): boolean {
		const now = this.now();

		// Purge périodique des entrées expirées pour borner la mémoire.
		if (this.hits.size > 10000) {
			for (const [k, v] of this.hits) {
				if (v.resetAt <= now) this.hits.delete(k);
			}
		}

		const entry = this.hits.get(key);
		if (!entry || entry.resetAt <= now) {
			this.hits.set(key, { count: 1, resetAt: now + windowMs });
			return true;
		}
		if (entry.count >= limit) {
			return false;
		}
		entry.count += 1;
		return true;
	}
}

/** Instance partagée par toute l'application. */
export const rateLimiter = new RateLimiter();

/** IP du client pour les clés de rate limiting (repli sur 'unknown'). */
export function clientIp(getClientAddress: () => string): string {
	try {
		return getClientAddress();
	} catch {
		return 'unknown';
	}
}
