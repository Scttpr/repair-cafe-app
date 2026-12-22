import { test, expect } from '@playwright/test';
import { createHash, createHmac } from 'node:crypto';
import { encodeBase32LowerCaseNoPadding } from '@oslojs/encoding';
import {
	createE2eAdmin,
	countMembersByEmail,
	E2E_SESSION_LABEL,
	gotoHydrated,
	pollMagicLinkToken,
	withDb
} from './e2e-helpers';

async function arrivalToken(email: string): Promise<{ token: string; requestId: number }> {
	return withDb(async (sql) => {
		const [request] = await sql`
			select id, client_request_id, token_hash from arrival_requests
			where email = ${email} order by id desc limit 1
		`;
		const [setting] = await sql`select value from settings where key = 'arrival_token_pepper'`;
		if (!request || !setting?.value) throw new Error('Demande ou pepper e2e introuvable');
		const digest = createHmac('sha256', setting.value)
			.update(`arrival-request:${request.client_request_id}`)
			.digest();
		const token = encodeBase32LowerCaseNoPadding(new Uint8Array(digest));
		const hash = createHash('sha256').update(token).digest('hex');
		expect(hash).toBe(request.token_hash);
		return { token, requestId: request.id as number };
	});
}

/** Seed d'un membre jetable avec une cotisation qui expire dans `days` jours. */
async function seedMember(email: string, firstname: string, lastname: string, days: number) {
	const endsAt = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
	await withDb(
		(sql) => sql`
			insert into members (firstname, lastname, email, status, membership_ends_at)
			values (${firstname}, ${lastname}, ${email}, 'active', ${endsAt})
		`
	);
}

test('accueil QR : parcours à étapes d’un nouveau visiteur puis validation et orientation par un admin', async ({
	page
}) => {
	test.setTimeout(90_000);
	const email = `e2e-arrival-${Date.now()}@e2e.test`;
	// Montant habituel configuré par l'association (pré-remplissage attendu).
	const [cotisationSetting] = await withDb(
		(sql) => sql`select value from settings where key = 'default_membership_amount'`
	);
	const expectedCotisation = cotisationSetting?.value ?? '';

	// Étape 1 : email inconnu → étape inscription
	await gotoHydrated(page, '/accueil');
	await page.fill('input[name="email"]', email);
	await page.getByRole('button', { name: 'Continuer' }).click();
	await expect(page.getByRole('heading', { name: /Première visite/ })).toBeVisible();

	// Étape 2 : coordonnées minimales, sans adresse ni case de consentement
	await expect(page.locator('input#donAddress')).toHaveCount(0);
	await expect(page.locator('input[type="checkbox"]')).toHaveCount(0);
	await page.fill('input#firstname', 'E2E');
	await page.fill('input#lastname', 'Arrivant');
	await page.getByRole('button', { name: 'Continuer' }).click();

	// Étape 3 : cotisation pré-remplie avec le montant habituel + don en complément optionnel
	await expect(page.getByRole('heading', { name: 'Cotisation' })).toBeVisible();
	await expect(page.locator('input#cotisationAmount')).toHaveValue(expectedCotisation);
	await expect(page.locator('input#donAmount')).toHaveValue(''); // facultatif, vide par défaut
	await page.fill('input#cotisationAmount', '10');
	await expect(page.locator('input#donAddress')).toHaveCount(0);
	await page.fill('input#donAmount', '5');
	// L'adresse n'est demandée qu'avec un don, pour le reçu fiscal.
	await page.fill('input#donAddress', '1 rue des Tests');
	await page.getByRole('button', { name: 'Continuer' }).click();

	// Étape 4 : objet + soumission finale en une seule requête
	await expect(page.getByRole('heading', { name: /Votre objet à réparer/ })).toBeVisible();
	const clientRequestId = await page.locator('input[name="clientRequestId"]').inputValue();
	expect(clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
	await page.fill('input[name="objectDescription"]', 'Grille-pain QR e2e');
	await page.getByRole('button', { name: /Terminer et afficher mon QR code/ }).click();

	await expect(page.getByText(/Votre demande n° .* est en attente/)).toBeVisible();
	await expect(page.getByText(/Aucun paiement n'est enregistré/)).toBeVisible();
	await expect(page.getByAltText(/QR code à présenter/)).toBeVisible();
	expect(await countMembersByEmail(email)).toBe(0);

	// Les déclarations (cotisation + don en complément) sont stockées comme
	// déclarations à confirmer, pas comme des paiements.
	const [declared] = await withDb(
		(sql) => sql`
			select cotisation_amount, don_amount, don_address from arrival_requests
			where email = ${email} order by id desc limit 1
		`
	);
	expect(declared.cotisation_amount).toBe('10.00');
	expect(declared.don_amount).toBe('5.00');
	expect(declared.don_address).toBe('1 rue des Tests');
	const { token, requestId } = await arrivalToken(email);

	// Admin propre à ce test : aucun ancien magic link ne peut être relu.
	const adminEmail = `e2e-admin-arrival-${Date.now()}@e2e.test`;
	await createE2eAdmin(adminEmail);
	await gotoHydrated(page, '/login');
	await page.fill('input[name="email"]', adminEmail);
	await page.click('button[type="submit"]');
	await expect(page.getByRole('heading', { name: 'Vérifiez votre boîte mail' })).toBeVisible();
	const magicToken = await pollMagicLinkToken(adminEmail);
	await gotoHydrated(page, `/auth/verify?token=${magicToken}`);
	// Le GET ne consomme pas le lien : la connexion exige un clic de confirmation.
	await page.getByRole('button', { name: 'Me connecter' }).click();
	await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();

	const [orientation] = await withDb(
		(sql) => sql`
			select s.id as session_id, t.id as table_id
			from sessions s join session_tables t on t.session_id = s.id
			where s.label = ${E2E_SESSION_LABEL} limit 1
		`
	);
	if (!orientation) throw new Error('Orientation e2e introuvable');
	await gotoHydrated(page, `/admin/arrivals/${token}`);
	await expect(page.getByRole('heading', { name: /Demande d'accueil #/ })).toBeVisible();
	await expect(page.locator('input[name="donAddress"]')).toHaveValue('1 rue des Tests');
	await page.selectOption('select[name="sessionId"]', String(orientation.session_id));
	await page.selectOption('select[name="tableId"]', String(orientation.table_id));
	await page.fill('input[name="cotisationAmount"]', '10');
	// Le don déclaré par le visiteur est pré-rempli dans le formulaire : le staff
	// ne confirme que ce qui a réellement été encaissé — ici, rien.
	await page.fill('input[name="donAmount"]', '');
	const submit = page.getByRole('button', { name: /Valider le profil et orienter/ });
	await expect(submit).toBeEnabled();
	await submit.click();

	await expect(page.getByText(/Profil validé et visiteur orienté/)).toBeVisible();
	expect(await countMembersByEmail(email)).toBe(1);

	// Le visiteur est intégré à la feuille de séance, à sa table.
	await gotoHydrated(page, `/admin/sessions/${orientation.session_id}`);
	await expect(page.locator('body')).toContainText('ARRIVANT');

	const [validated] = await withDb(
		(sql) => sql`
			select status, member_id, repair_id, table_id from arrival_requests where id = ${requestId}
		`
	);
	if (!validated) throw new Error('Demande validée introuvable');
	expect(validated.status).toBe('validated');
	expect(validated.member_id).toBeTruthy();
	expect(validated.repair_id).toBeTruthy();
	expect(validated.table_id).toBe(orientation.table_id);

	// Le même QR ne permet aucune seconde écriture.
	await gotoHydrated(page, `/admin/arrivals/${token}`);
	await expect(page.getByText(/Cette demande a déjà été traitée/)).toBeVisible();
	expect(await countMembersByEmail(email)).toBe(1);
	const [counts] = await withDb(
		(sql) => sql`
			select
				(select count(*)::int from repairs where member_id = ${validated.member_id}) as repairs,
				(select count(*)::int from memberships where member_id = ${validated.member_id}) as memberships,
				(select count(*)::int from attendances where member_id = ${validated.member_id}) as attendances,
				(select count(*)::int from donations where member_id = ${validated.member_id}) as donations
		`
	);
	// Le don déclaré n'est pas devenu un paiement sans confirmation du staff.
	expect(counts).toEqual({ repairs: 1, memberships: 1, attendances: 1, donations: 0 });
});

test('accueil QR : membre connu à jour de cotisation va directement à l’objet', async ({ page }) => {
	const email = `e2e-member-ok-${Date.now()}@e2e.test`;
	await seedMember(email, 'Jeanne', 'DUPONT', 30);

	await gotoHydrated(page, '/accueil');
	await page.fill('input[name="email"]', email);
	await page.getByRole('button', { name: 'Continuer' }).click();

	// Ni étape inscription ni étape cotisation : directement l'objet.
	await expect(page.getByRole('heading', { name: /Votre objet à réparer/ })).toBeVisible();
	await page.fill('input[name="objectDescription"]', 'Lampe e2e');
	await page.getByRole('button', { name: /Terminer et afficher mon QR code/ }).click();
	await expect(page.getByText(/Votre demande n° .* est en attente/)).toBeVisible();

	// L'identité de la demande est recopiée depuis la fiche membre : le
	// formulaire ne l'a jamais demandée et ne peut pas l'écraser. Et comme
	// l'étape cotisation est sautée, aucune déclaration financière par défaut
	// ne fuite dans la demande.
	const [row] = await withDb(
		(sql) => sql`
			select firstname, lastname, cotisation_amount, don_amount from arrival_requests
			where email = ${email} order by id desc limit 1
		`
	);
	expect(row.firstname).toBe('Jeanne');
	expect(row.lastname).toBe('DUPONT');
	expect(row.cotisation_amount).toBeNull();
	expect(row.don_amount).toBeNull();
	expect(await countMembersByEmail(email)).toBe(1);
});

test('accueil QR : membre connu avec cotisation échue passe par l’étape cotisation', async ({
	page
}) => {
	const email = `e2e-member-due-${Date.now()}@e2e.test`;
	await seedMember(email, 'Marc', 'DURAND', -10);

	await gotoHydrated(page, '/accueil');
	await page.fill('input[name="email"]', email);
	await page.getByRole('button', { name: 'Continuer' }).click();

	// Pas de ressaisie d'identité : cotisation puis objet.
	await expect(page.getByRole('heading', { name: 'Cotisation' })).toBeVisible();
	await page.getByRole('button', { name: 'Continuer' }).click();
	await expect(page.getByRole('heading', { name: /Votre objet à réparer/ })).toBeVisible();
	await page.fill('input[name="objectDescription"]', 'Aspireur e2e');
	await page.getByRole('button', { name: /Terminer et afficher mon QR code/ }).click();
	await expect(page.getByText(/Votre demande n° .* est en attente/)).toBeVisible();

	const [row] = await withDb(
		(sql) => sql`
			select firstname, lastname from arrival_requests
			where email = ${email} order by id desc limit 1
		`
	);
	expect(row.firstname).toBe('Marc');
	expect(row.lastname).toBe('DURAND');
	expect(await countMembersByEmail(email)).toBe(1);
});

test('accueil QR : une fiche proche est signalée à la validation (anti-doublon)', async ({
	page
}) => {
	test.setTimeout(90_000);
	// Fiche existante dont l'email est à une coquille près de celui que le
	// visiteur va déclarer (un « e » en trop) — même nom complet en plus.
	// Emails fixes en @e2e.test : nettoyés par le setup/teardown global.
	const existingEmail = 'jean.dupont@e2e.test';
	const visitorEmail = 'jean.duponte@e2e.test';
	const [existing] = await withDb(
		(sql) => sql`
			insert into members (firstname, lastname, email, status)
			values ('Jean', 'DUPONT', ${existingEmail}, 'active')
			returning id
		`
	);

	// Parcours visiteur : pas de correspondance exacte → inscription complète.
	await gotoHydrated(page, '/accueil');
	await page.fill('input[name="email"]', visitorEmail);
	await page.getByRole('button', { name: 'Continuer' }).click();
	await expect(page.getByRole('heading', { name: /Première visite/ })).toBeVisible();
	await page.fill('input#firstname', 'Jean');
	await page.fill('input#lastname', 'DUPONT');
	await page.getByRole('button', { name: 'Continuer' }).click();
	await expect(page.getByRole('heading', { name: 'Cotisation' })).toBeVisible();
	await page.getByRole('button', { name: 'Continuer' }).click();
	await expect(page.getByRole('heading', { name: /Votre objet à réparer/ })).toBeVisible();
	await page.fill('input[name="objectDescription"]', 'Grille-pain doublon e2e');
	await page.getByRole('button', { name: /Terminer et afficher mon QR code/ }).click();
	await expect(page.getByText(/Votre demande n° .* est en attente/)).toBeVisible();
	const { token } = await arrivalToken(visitorEmail);

	// Connexion admin (email propre à ce test).
	const adminEmail = `e2e-admin-doublon-${Date.now()}@e2e.test`;
	await createE2eAdmin(adminEmail);
	await gotoHydrated(page, '/login');
	await page.fill('input[name="email"]', adminEmail);
	await page.click('button[type="submit"]');
	await expect(page.getByRole('heading', { name: 'Vérifiez votre boîte mail' })).toBeVisible();
	const magicToken = await pollMagicLinkToken(adminEmail);
	await gotoHydrated(page, `/auth/verify?token=${magicToken}`);
	// Le GET ne consomme pas le lien : la connexion exige un clic de confirmation.
	await page.getByRole('button', { name: 'Me connecter' }).click();
	await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();

	// La page de validation alerte sur la fiche proche, avec lien vers elle.
	await gotoHydrated(page, `/admin/arrivals/${token}`);
	await expect(page.getByText(/Fiches proches détectées/)).toBeVisible();
	const warningItem = page.getByRole('listitem').filter({ hasText: existingEmail });
	await expect(warningItem).toBeVisible();
	await expect(warningItem).toContainText('email proche');
	await expect(page.locator(`a[href="/admin/members/${existing.id}"]`)).toBeVisible();

	// Sans validation, aucune fiche dupliquée n'est créée.
	expect(await countMembersByEmail(visitorEmail)).toBe(0);
	expect(await countMembersByEmail(existingEmail)).toBe(1);
});
