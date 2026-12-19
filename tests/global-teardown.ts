import { cleanupE2eData } from './e2e-helpers';

/**
 * Teardown global e2e : supprime toutes les données de test créées,
 * y compris la séance jetable du setup (label marqueur) — sans toucher
 * aux autres données.
 */
export default async function globalTeardown() {
	await cleanupE2eData();
}
