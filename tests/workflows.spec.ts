import { test, expect, type Page } from '@playwright/test';
import {
	E2E_SESSION_LABEL,
	E2E_WORKFLOW_PREFIX,
	ensureCerfaAssocSettings,
	gotoHydrated,
	loginAsNewAdmin,
	withDb
} from './e2e-helpers';

/**
 * Parcours métier du back-office : cotisations, dons et reçus CERFA, séances,
 * paramètres et comptes, accueil sans QR, journal d'audit. Chaque test se
 * connecte avec son propre admin éphémère (@e2e.test) ; tout est nettoyé au
 * teardown global.
 *
 * Attention : générer un reçu CERFA consomme un numéro du registre. À lancer
 * sur une base jetable, jamais sur une base de production.
 */

const today = () => new Date().toISOString().slice(0, 10);
const stamp = () => String(Date.now());

/** Montant affiché (« 1 234,56 € ») → nombre. */
function parseEuros(text: string): number {
	return parseFloat(text.replace(/[\s  €]/g, '').replace(',', '.'));
}

async function insertMember(values: {
	email: string;
	firstname: string;
	lastname: string;
	status?: string;
	role?: string;
}): Promise<number> {
	const [row] = await withDb(
		(sql) => sql`
			insert into members (firstname, lastname, email, status, role)
			values (${values.firstname}, ${values.lastname}, ${values.email},
				${values.status ?? 'active'}, ${values.role ?? 'member'})
			returning id
		`
	);
	return row.id as number;
}

async function totalCollected(page: Page): Promise<number> {
	const text =
		(await page
			.getByText(/collectés en/)
			.first()
			.textContent()) ?? '';
	const match = text.match(/([\d\s  ]+(?:,\d+)?)\s*€\s*collectés/);
	if (!match) throw new Error(`Total des dons introuvable dans : ${text}`);
	return parseEuros(match[1]);
}

test('cotisation : création pour un brouillon puis modification et suppression', async ({
	page
}) => {
	const email = `e2e-cotis-${stamp()}@e2e.test`;
	const memberId = await insertMember({
		email,
		firstname: 'Brouillon',
		lastname: 'E2ECOTIS',
		status: 'draft'
	});
	await loginAsNewAdmin(page, 'cotis');

	// Un membre en brouillon est proposé dans le formulaire.
	await gotoHydrated(page, '/admin/memberships/new');
	await page.selectOption('select#memberId', String(memberId));
	await page.fill('input#amount', '12');
	await page.getByRole('button', { name: 'Enregistrer la cotisation' }).click();
	await expect(page).not.toHaveURL(/memberships\/new/);

	const [created] = await withDb(
		(sql) => sql`select id, amount from memberships where member_id = ${memberId}`
	);
	expect(created.amount).toBe('12.00');

	// Modification
	await gotoHydrated(page, `/admin/memberships/${created.id}`);
	await page.fill('input#amount', '15');
	await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
	await expect
		.poll(async () => {
			const [row] = await withDb(
				(sql) => sql`select amount from memberships where id = ${created.id}`
			);
			return row.amount;
		})
		.toBe('15.00');

	// Suppression (confirmation navigateur)
	await gotoHydrated(page, `/admin/memberships/${created.id}`);
	page.once('dialog', (dialog) => dialog.accept());
	await page.getByRole('button', { name: 'Supprimer la cotisation' }).click();
	await expect
		.poll(async () => {
			const rows = await withDb(
				(sql) => sql`select id from memberships where member_id = ${memberId}`
			);
			return rows.length;
		})
		.toBe(0);
});

test('don : reçu CERFA, PDF, annulation avec motif et duplication pour correction', async ({
	page
}) => {
	test.setTimeout(90_000);
	const donorEmail = `e2e-donor-${stamp()}@e2e.test`;
	// Le reçu exige les informations de l'association : complétées si vides, restaurées ensuite.
	const restoreAssoc = await ensureCerfaAssocSettings();
	try {
		await loginAsNewAdmin(page, 'don');

		await gotoHydrated(page, '/admin/donations/new');
		await page.fill('input#donorFirstname', 'Donatrice');
		await page.fill('input#donorLastname', 'E2EDON');
		await page.fill('input#donorEmail', donorEmail);
		await page.fill('textarea#donorAddress', '1 rue des Tests');
		await page.fill('input#donorZip', '75001');
		await page.fill('input#donorTown', 'Paris');
		await page.fill('input#amount', '123.45');
		await page.fill('input#donationDate', today());
		await page.getByRole('button', { name: 'Enregistrer et générer le reçu fiscal' }).click();
		await expect(page).toHaveURL(/\/admin\/donations\/\d+\/cerfa/);
		const donationId = Number(page.url().match(/donations\/(\d+)\/cerfa/)![1]);

		// Génération du reçu
		await page.getByRole('button', { name: 'Générer le reçu fiscal' }).click();
		await expect(page.getByText(/Reçu fiscal généré avec le numéro/)).toBeVisible();

		// Téléchargement du PDF (même session que le navigateur)
		const pdf = await page.request.get(`/admin/donations/${donationId}/cerfa/pdf`);
		expect(pdf.status()).toBe(200);
		expect(pdf.headers()['content-type']).toContain('application/pdf');
		expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF');

		// Le don compte dans le total de l'année ; on retient le total avant annulation.
		await gotoHydrated(page, '/admin/donations');
		const totalBefore = await totalCollected(page);

		// Annulation du reçu avec motif
		await gotoHydrated(page, `/admin/donations/${donationId}`);
		page.once('dialog', (dialog) => dialog.accept());
		await page.fill('textarea#reason', 'Erreur de saisie e2e');
		await page.getByRole('button', { name: 'Annuler le reçu' }).click();
		await expect(page.getByText('Reçu annulé', { exact: true }).first()).toBeVisible();
		await expect(page.getByText(/Motif : Erreur de saisie e2e/)).toBeVisible();

		// Exclu du total de l'année, ligne barrée dans la liste.
		await gotoHydrated(page, '/admin/donations');
		const totalAfter = await totalCollected(page);
		expect(totalBefore - totalAfter).toBeCloseTo(123.45, 2);
		await expect(page.locator('tr.line-through', { hasText: donorEmail })).toBeVisible();

		// Dupliquer pour correction : formulaire pré-rempli depuis le don annulé.
		await gotoHydrated(page, `/admin/donations/${donationId}`);
		await page.getByRole('link', { name: 'Dupliquer pour correction' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/donations/new\\?from=${donationId}`));
		await expect(page.locator('input#donorLastname')).toHaveValue('E2EDON');
		await expect(page.locator('input#donorEmail')).toHaveValue(donorEmail);
		await expect(page.locator('input#amount')).toHaveValue('123.45');
		await expect(page.locator('input#donorTown')).toHaveValue('Paris');
	} finally {
		await restoreAssoc();
	}
});

test('séance : création, tables numérotées et bénévole présent', async ({ page }) => {
	const label = `${E2E_WORKFLOW_PREFIX} — séance ${stamp()}`;
	const volunteerEmail = `e2e-benevole-${stamp()}@e2e.test`;
	const volunteerId = await insertMember({
		email: volunteerEmail,
		firstname: 'Bénévole',
		lastname: 'E2EBEN',
		role: 'volunteer'
	});
	await loginAsNewAdmin(page, 'seance');

	await gotoHydrated(page, '/admin/sessions/new');
	await page.fill('input#label', label);
	// Lieu unique : évite le refus « séance identique » entre tests.
	await page.fill('input#location', `Salle ${label}`);
	await page.getByRole('button', { name: 'Créer la séance' }).click();
	await expect(page).toHaveURL(/\/admin\/sessions\/\d+$/);
	const sessionId = Number(page.url().match(/sessions\/(\d+)/)![1]);
	await expect(page.getByText(label, { exact: true })).toBeVisible();

	// « Créer N tables »
	await page.fill('input#defaultTablesCount', '3');
	await page.getByRole('button', { name: 'Créer 3 tables' }).click();
	await expect(page.getByText('Table 3', { exact: true })).toBeVisible();
	const [{ n }] = await withDb(
		(sql) => sql`select count(*)::int as n from session_tables where session_id = ${sessionId}`
	);
	expect(n).toBe(3);

	// Bénévole présent
	await page.getByRole('button', { name: '+ Ajouter' }).click();
	await page.selectOption('select#attendanceMemberId', String(volunteerId));
	await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
	await expect
		.poll(async () => {
			const rows = await withDb(
				(sql) =>
					sql`select id from attendances where session_id = ${sessionId} and member_id = ${volunteerId}`
			);
			return rows.length;
		})
		.toBe(1);
});

test('paramètres : cerfa_prefix et assoc_object, puis comptes liés aux fiches du bureau', async ({
	page
}) => {
	test.setTimeout(90_000);
	const originals = await withDb(
		(sql) => sql`select key, value from settings where key in ('cerfa_prefix', 'assoc_object')`
	);
	const boardEmail = `e2e-admin-board-${stamp()}@e2e.test`;
	const boardId = await insertMember({
		email: boardEmail,
		firstname: 'Bureau',
		lastname: 'E2EBUREAU',
		role: 'board'
	});
	try {
		await loginAsNewAdmin(page, 'settings');
		await gotoHydrated(page, '/admin/settings');

		// Reçus fiscaux : préfixe et objet de l'association
		await page.fill('input#setting_cerfa_prefix', 'E2E-');
		await page.fill('textarea#setting_assoc_object', 'Objet e2e : réparer plutôt que jeter');
		await page.getByRole('button', { name: 'Enregistrer les paramètres' }).click();
		await expect(page.getByText('Paramètres enregistrés.')).toBeVisible();
		const saved = await withDb(
			(sql) => sql`select key, value from settings where key in ('cerfa_prefix', 'assoc_object')`
		);
		const byKey = Object.fromEntries(saved.map((r) => [r.key as string, r.value as string]));
		expect(byKey.cerfa_prefix).toBe('E2E-');
		expect(byKey.assoc_object).toBe('Objet e2e : réparer plutôt que jeter');

		// Création d'un compte pour un membre du bureau
		await page.getByRole('button', { name: /^Utilisateurs/ }).click();
		await page.selectOption('select#new-member', String(boardId));
		await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
		await expect(page.getByText('Utilisateur ajouté.')).toBeVisible();
		const [account] = await withDb(
			(sql) => sql`select id, active, member_id from users where email = ${boardEmail}`
		);
		expect(account.active).toBe(true);
		expect(account.member_id).toBe(boardId);

		// Fiche liée passée hors bureau → compte désactivé automatiquement
		await gotoHydrated(page, `/admin/members/${boardId}/edit`);
		await page.selectOption('select#role', 'member');
		await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/members/${boardId}$`), { timeout: 15_000 });
		const [after] = await withDb((sql) => sql`select active from users where id = ${account.id}`);
		expect(after.active).toBe(false);

		await gotoHydrated(page, '/admin/settings');
		await page.getByRole('button', { name: /^Utilisateurs/ }).click();
		const row = page.locator('li', { hasText: boardEmail });
		await expect(row.getByText('Désactivé')).toBeVisible();
		await expect(row.getByText(/n'est plus membre du bureau actif/)).toBeVisible();
	} finally {
		// Restaure les réglages touchés (ou les supprime s'ils n'existaient pas).
		await withDb(async (sql) => {
			for (const key of ['cerfa_prefix', 'assoc_object']) {
				const original = originals.find((r) => r.key === key);
				if (original) {
					await sql`update settings set value = ${original.value} where key = ${key}`;
				} else {
					await sql`delete from settings where key = ${key}`;
				}
			}
		});
	}
});

test('accueil : demande retrouvée dans /admin/arrivals (sans QR) puis validée', async ({
	page
}) => {
	test.setTimeout(90_000);
	const email = `e2e-liste-${stamp()}@e2e.test`;
	const endsAt = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
	await withDb(
		(sql) => sql`
			insert into members (firstname, lastname, email, status, membership_ends_at)
			values ('Listée', 'E2ELISTE', ${email}, 'active', ${endsAt})
		`
	);

	// Le visiteur dépose sa demande ; le QR code n'est jamais utilisé ensuite.
	await gotoHydrated(page, '/accueil');
	await page.fill('input[name="email"]', email);
	await page.getByRole('button', { name: 'Continuer' }).click();
	await page.fill('input[name="objectDescription"]', 'Radio sans QR e2e');
	await page.getByRole('button', { name: /Terminer et afficher mon QR code/ }).click();
	await expect(page.getByText(/Votre demande n° .* est en attente/)).toBeVisible();

	await loginAsNewAdmin(page, 'liste');
	const [orientation] = await withDb(
		(sql) => sql`
			select s.id as session_id, t.id as table_id
			from sessions s join session_tables t on t.session_id = s.id
			where s.label = ${E2E_SESSION_LABEL} limit 1
		`
	);
	await gotoHydrated(page, '/admin/arrivals');
	await expect(page.getByRole('heading', { name: /Demandes d'accueil/ })).toBeVisible();
	await page.getByRole('link', { name: /E2ELISTE/ }).click();
	await expect(page.getByRole('heading', { name: /Demande d'accueil #/ })).toBeVisible();

	await page.selectOption('select[name="sessionId"]', String(orientation.session_id));
	await page.selectOption('select[name="tableId"]', String(orientation.table_id));
	await page.getByRole('button', { name: /Valider le profil et orienter/ }).click();
	await expect(page.getByText(/Profil validé et visiteur orienté/)).toBeVisible();

	const [request] = await withDb(
		(sql) => sql`select status, repair_id from arrival_requests where email = ${email}`
	);
	expect(request.status).toBe('validated');
	expect(request.repair_id).toBeTruthy();
});

test('journal d’audit : accessible et liste les actions', async ({ page }) => {
	const label = `${E2E_WORKFLOW_PREFIX} — audit ${stamp()}`;
	await loginAsNewAdmin(page, 'audit');

	// Une action tracée (création de séance) pour garantir une entrée.
	await gotoHydrated(page, '/admin/sessions/new');
	await page.fill('input#label', label);
	// Lieu unique : évite le refus « séance identique » entre tests.
	await page.fill('input#location', `Salle ${label}`);
	await page.getByRole('button', { name: 'Créer la séance' }).click();
	await expect(page).toHaveURL(/\/admin\/sessions\/\d+$/);

	await gotoHydrated(page, '/admin/audit');
	await expect(page.getByRole('heading', { name: "Journal d'audit" })).toBeVisible();
	await expect(page.locator('tbody tr').first()).toBeVisible();
	await expect(page.locator('td.font-mono', { hasText: 'session.created' }).first()).toBeVisible();
});
