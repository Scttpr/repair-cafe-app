import { test, expect } from '@playwright/test';
import { countMembersByEmail, pollEmail } from './e2e-helpers';

/**
 * Parcours publics : landing et inscription à une séance (écriture réelle
 * nettoyée par le teardown global).
 */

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
	await page.check('input[name="consentEmail"]');
	await page.click('button[type="submit"]');

	// Confirmation affichée
	await expect(page.getByText(/Merci E2E/)).toBeVisible();

	// Écriture réelle en base et email réellement reçu dans Mailpit
	expect(await countMembersByEmail(email)).toBe(1);
	const confirmation = await pollEmail(email, 'Confirmation');
	expect(confirmation.Text).toContain('inscription');
});
