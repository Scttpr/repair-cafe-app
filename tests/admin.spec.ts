import { test, expect } from '@playwright/test';
import { e2eAdminEmail, pollMagicLinkToken } from './e2e-helpers';

/**
 * Parcours admin : protection des routes, connexion par magic link
 * (email intercepté par Mailpit) et navigation authentifiée.
 *
 * L'admin éphémère est créé par le globalSetup ; ses sessions et magic
 * links sont supprimés en cascade au teardown.
 */
test(' /admin redirige vers /login sans session', async ({ page }) => {
	await page.goto('/admin');
	await expect(page).toHaveURL(/\/login/);
});

test('connexion par magic link puis navigation admin', async ({ page }) => {
	const email = e2eAdminEmail();

	// Demande du magic link
	await page.goto('/login');
	await page.fill('input[name="email"]', email);
	await page.click('button[type="submit"]');
	await expect(page.getByRole('heading', { name: 'Vérifiez votre boîte mail' })).toBeVisible();

	// Le lien arrive dans Mailpit (aucun email réel n'est envoyé)
	const token = await pollMagicLinkToken(email);

	// Validation du lien : session créée, redirection vers /admin
	await page.goto(`/auth/verify?token=${token}`);
	await expect(page).toHaveURL(/\/admin/);
	await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();

	// Navigation authentifiée : la liste des membres se charge
	await page.goto('/admin/members');
	await expect(page).toHaveURL(/\/admin\/members/);
	await expect(page.getByRole('heading', { name: 'Membres' })).toBeVisible();
});
