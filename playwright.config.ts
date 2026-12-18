import { defineConfig } from '@playwright/test';

/**
 * Tests e2e contre une instance qui tourne (dev : http://localhost:5173,
 * build de prod : http://localhost:3000) et sa base PostgreSQL.
 *
 * Prérequis : app + base + Mailpit lancés (docker compose dev), puis
 *   npx playwright install chromium
 *   npm run test:e2e
 *
 * Variables d'environnement :
 *   E2E_BASE_URL    URL de l'app (défaut http://localhost:5173)
 *   E2E_MAILPIT_URL API Mailpit   (défaut http://localhost:8025)
 *   DATABASE_URL    pour le setup/teardown DB (défaut base dev locale)
 *   E2E_CHROMIUM_PATH  binaire Chromium à utiliser (utile sous NixOS :
 *                      nix-shell -p chromium nodejs_22 --run
 *                      "E2E_CHROMIUM_PATH=$(which chromium) npm run test:e2e")
 *
 * Les tests créent des données jetables (@e2e.test) supprimées au teardown.
 */
export default defineConfig({
	testDir: './tests',
	timeout: 30_000,
	// Les tests partagent la base : pas de parallélisme.
	fullyParallel: false,
	workers: 1,
	globalSetup: './tests/global-setup.ts',
	globalTeardown: './tests/global-teardown.ts',
	use: {
		baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
		headless: true,
		launchOptions: process.env.E2E_CHROMIUM_PATH
			? { executablePath: process.env.E2E_CHROMIUM_PATH }
			: undefined
	},
	projects: [{ name: 'chromium', use: { browserName: 'chromium' } }]
});
