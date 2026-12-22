import { and, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { db, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { expirePendingArrivalRequests } from '$lib/server/services/accueil';
import { logger } from '$lib/server/logger';

/**
 * Tâches planifiées et purge RGPD. Les fonctions de purge sont exportées
 * séparément pour être testées ; `startScheduledJobs` n'est appelée que par
 * le hook `init` de hooks.server.ts (jamais pendant le build ni sous vitest).
 */

/** Intervalle entre deux exécutions (toutes les heures). */
export const JOBS_INTERVAL_MS = 60 * 60 * 1000;
/** Conservation des demandes d'accueil clôturées (validées, refusées, expirées). */
export const ARRIVAL_RETENTION_DAYS = 30;
/** Conservation des magic links utilisés ou expirés. */
export const MAGIC_LINK_RETENTION_DAYS = 1;
/** Clé du verrou consultatif PostgreSQL garantissant une seule exécution à la fois. */
export const JOBS_ADVISORY_LOCK_KEY = 481516;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Supprime les demandes d'accueil clôturées depuis plus de `ARRIVAL_RETENTION_DAYS` jours. */
export async function purgeClosedArrivalRequests(
	database: DbOrTx = db,
	now: Date = new Date()
): Promise<number> {
	const cutoff = new Date(now.getTime() - ARRIVAL_RETENTION_DAYS * DAY_MS);
	const rows = await database
		.delete(schema.arrivalRequests)
		.where(
			and(
				inArray(schema.arrivalRequests.status, ['validated', 'rejected', 'expired']),
				lt(schema.arrivalRequests.updatedAt, cutoff)
			)
		)
		.returning({ id: schema.arrivalRequests.id });
	return rows.length;
}

/** Supprime les magic links utilisés ou expirés depuis plus de `MAGIC_LINK_RETENTION_DAYS` jour(s). */
export async function purgeMagicLinks(
	database: DbOrTx = db,
	now: Date = new Date()
): Promise<number> {
	const cutoff = new Date(now.getTime() - MAGIC_LINK_RETENTION_DAYS * DAY_MS);
	const rows = await database
		.delete(schema.magicLinks)
		.where(
			or(
				and(isNotNull(schema.magicLinks.usedAt), lt(schema.magicLinks.usedAt, cutoff)),
				lt(schema.magicLinks.expiresAt, cutoff)
			)
		)
		.returning({ id: schema.magicLinks.id });
	return rows.length;
}

/** Supprime les sessions de connexion expirées. */
export async function purgeExpiredAuthSessions(
	database: DbOrTx = db,
	now: Date = new Date()
): Promise<number> {
	const rows = await database
		.delete(schema.authSessions)
		.where(lt(schema.authSessions.expiresAt, now))
		.returning({ id: schema.authSessions.id });
	return rows.length;
}

export interface JobsReport {
	expiredArrivals: number;
	purgedArrivals: number;
	purgedMagicLinks: number;
	purgedSessions: number;
}

/**
 * Exécute toutes les tâches une fois. Un verrou consultatif de transaction
 * (compatible avec le pool de connexions) évite l'exécution simultanée par
 * plusieurs instances : retourne null si une autre instance détient le verrou.
 * Une tâche en échec est journalisée sans empêcher les suivantes.
 */
export async function runScheduledJobs(database: typeof db = db): Promise<JobsReport | null> {
	return database.transaction(async (lockTx) => {
		const [lock] = await lockTx.execute<{ locked: boolean }>(
			sql`select pg_try_advisory_xact_lock(${JOBS_ADVISORY_LOCK_KEY}) as locked`
		);
		if (!lock?.locked) return null;

		const report: JobsReport = {
			expiredArrivals: 0,
			purgedArrivals: 0,
			purgedMagicLinks: 0,
			purgedSessions: 0
		};
		const steps: Array<[keyof JobsReport, () => Promise<number>]> = [
			['expiredArrivals', () => expirePendingArrivalRequests(database)],
			['purgedArrivals', () => purgeClosedArrivalRequests(database)],
			['purgedMagicLinks', () => purgeMagicLinks(database)],
			['purgedSessions', () => purgeExpiredAuthSessions(database)]
		];
		for (const [key, step] of steps) {
			try {
				report[key] = await step();
			} catch (error) {
				logger.error(`Tâche planifiée en échec : ${key}`, error);
			}
		}
		logger.info('Tâches planifiées exécutées', report);
		return report;
	});
}

/** Les tâches sont actives sauf `JOBS_ENABLED=false` ; jamais sous vitest. */
export function scheduledJobsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
	if (env.VITEST) return false;
	return (env.JOBS_ENABLED ?? 'true').trim().toLowerCase() !== 'false';
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Lance une exécution immédiate puis une par heure. Sans effet si déjà démarré ou désactivé. */
export function startScheduledJobs(): void {
	if (timer || !scheduledJobsEnabled()) return;
	const tick = () => {
		runScheduledJobs().catch((error) => logger.error('Échec des tâches planifiées', error));
	};
	timer = setInterval(tick, JOBS_INTERVAL_MS);
	timer.unref();
	tick();
	logger.info('Tâches planifiées démarrées', { intervalMs: JOBS_INTERVAL_MS });
}
