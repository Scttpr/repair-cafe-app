import { cleanupE2eData } from './e2e-helpers';

/** Teardown global e2e : supprime toutes les données de test créées. */
export default async function globalTeardown() {
	await cleanupE2eData();
}
