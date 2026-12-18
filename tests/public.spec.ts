import { test, expect } from '@playwright/test';
import { countMembersByEmail, cleanupE2eData } from './e2e-helpers';

/**
 * Parcours publics : landing, inscription à une séance (écriture réelle
 * nettoyée au teardown) et identification sur le formulaire d'accueil.
 */
test.afterAll(async () => {
	await cleanupE2eData();
});

test('la landing publique se charge', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveTitle(/Repair Café/);
});

test('inscription : un nouvel arrivant est enregistré et reçoit une confirmation', async ({
	page
}) => {
	const email = `e2e-inscription-${Date.now()}@e2e.test`;

	await page.goto('/inscription');

	// La liste des séances à venir est proposée (première option = placeholder)
	const sessionSelect = page.locator('select[name="sessionId"]');
	await expect(sessionSelect).toBeVisible();
	const optionValues = await sessionSelect.locator('option').evaluateAll((opts) =>
		opts.map((o) => (o as HTMLOptionElement).value)
	);
	const firstSessionValue = optionValues.find((v) => v !== '');
	expect(firstSessionValue).toBeTruthy();

	await page.fill('input[name="firstname"]', 'E2E');
	await page.fill('input[name="lastname"]', 'Testeur');
	await page.fill('input[name="email"]', email);
	await page.selectOption('select[name="sessionId"]', firstSessionValue!);
	await page.fill('input[name="objectDescription"]', 'Grille-pain e2e');
	await page.click('button[type="submit"]');

	// Confirmation affichée
	await expect(page.getByText(/Merci E2E/)).toBeVisible();

	// Écriture réelle en base (membre créé)
	expect(await countMembersByEmail(email)).toBe(1);
});

test('accueil : un email inconnu propose la création de fiche', async ({ page }) => {
	await page.goto('/accueil');

	await page.fill('input[name="email"]', `e2e-inconnu-${Date.now()}@e2e.test`);
	await page.fill('input[name="lastname"]', 'Inconnu');
	await page.click('button[type="submit"]');

	// Étape « nouveaux membres » : le champ prénom apparaît
	await expect(page.locator('input[name="firstname"]')).toBeVisible();
});
