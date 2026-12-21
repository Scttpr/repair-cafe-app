import { test, expect } from '@playwright/test';
import { gotoHydrated } from './e2e-helpers';

/**
 * Parcours publics : landing et accueil en permanence (écritures réelles
 * nettoyées par le teardown global). La page /inscription a été retirée :
 * le parcours public d'arrivée est porté par /accueil (voir arrival.spec.ts).
 */

test('la landing publique se charge', async ({ page }) => {
	await gotoHydrated(page, '/');
	await expect(page).toHaveTitle(/Repair Café/);
});

test('la page /inscription a été retirée', async ({ page }) => {
	const response = await page.goto('/inscription');
	expect(response?.status()).toBe(404);
});
