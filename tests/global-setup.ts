import { createE2eAdmin, createE2eSession, cleanupE2eData, writeE2eAdminEmail } from './e2e-helpers';

/**
 * Setup global e2e : nettoie les restes de runs précédents, crée un
 * utilisateur admin éphémère à l'email unique de ce run (évite le rate
 * limiting du login entre runs rapprochés) et une séance repair future
 * jetable pour que le test public d'inscription soit autonome.
 */
export default async function globalSetup() {
	await cleanupE2eData();
	const email = `e2e-admin-${Date.now()}@e2e.test`;
	await createE2eAdmin(email);
	await createE2eSession();
	writeE2eAdminEmail(email);
}
