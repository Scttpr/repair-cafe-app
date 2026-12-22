import { test, expect } from '@playwright/test';
import { e2eAdminEmail, gotoHydrated, pollMagicLinkToken } from './e2e-helpers';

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
	await gotoHydrated(page, '/login');
	await page.fill('input[name="email"]', email);
	await page.click('button[type="submit"]');
	await expect(page.getByRole('heading', { name: 'Vérifiez votre boîte mail' })).toBeVisible();

	// Le lien arrive dans Mailpit (aucun email réel n'est envoyé)
	const token = await pollMagicLinkToken(email);

	// Validation du lien : session créée, redirection vers /admin
	await gotoHydrated(page, `/auth/verify?token=${token}`);
	// Le GET ne consomme pas le lien : la connexion exige un clic de confirmation.
	await page.getByRole('button', { name: 'Me connecter' }).click();
	await expect(page).toHaveURL(/\/admin/);
	await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();

	// Navigation authentifiée : la liste des membres se charge
	await gotoHydrated(page, '/admin/members');
	await expect(page).toHaveURL(/\/admin\/members/);
	await expect(page.getByRole('heading', { name: 'Membres' })).toBeVisible();
});

test('lien de connexion invalide : message d’erreur affiché sur /login', async ({ page }) => {
	// Le GET d'un lien inconnu redirige directement vers /login avec l'erreur.
	await page.goto('/auth/verify?token=lien-invalide-e2e');
	await expect(page).toHaveURL(/\/login\?error=invalid_token/);
	await expect(page.getByRole('alert')).toContainText('invalide, expiré ou déjà utilisé');

	// Sans session créée : l'admin reste protégé.
	await page.goto('/admin');
	await expect(page).toHaveURL(/\/login/);
});
