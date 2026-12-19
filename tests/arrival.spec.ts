import { test, expect } from '@playwright/test';
import { createHash, createHmac } from 'node:crypto';
import { encodeBase32LowerCaseNoPadding } from '@oslojs/encoding';
import {
	createE2eAdmin,
	countMembersByEmail,
	E2E_SESSION_LABEL,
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

test('accueil QR : dépôt public puis validation et orientation par un admin', async ({ page }) => {
	test.setTimeout(90_000);
	const email = `e2e-arrival-${Date.now()}@e2e.test`;

	await page.goto('/accueil');
	const clientRequestId = await page.locator('input[name="clientRequestId"]').inputValue();
	expect(clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
	await page.fill('input[name="firstname"]', 'E2E');
	await page.fill('input[name="lastname"]', 'Arrivant');
	await page.fill('input[name="email"]', email);
	await page.fill('input[name="objectDescription"]', 'Grille-pain QR e2e');
	await page.click('button[type="submit"]');

	await expect(page.getByText(/Votre demande n° .* est en attente/)).toBeVisible();
	await expect(page.getByText(/Aucun paiement n'est enregistré/)).toBeVisible();
	await expect(page.getByAltText(/QR code à présenter/)).toBeVisible();
	expect(await countMembersByEmail(email)).toBe(0);
	const { token, requestId } = await arrivalToken(email);

	// Admin propre à ce test : aucun ancien magic link ne peut être relu.
	const adminEmail = `e2e-admin-arrival-${Date.now()}@e2e.test`;
	await createE2eAdmin(adminEmail);
	await page.goto('/login');
	await page.fill('input[name="email"]', adminEmail);
	await page.click('button[type="submit"]');
	const magicToken = await pollMagicLinkToken(adminEmail);
	await page.goto(`/auth/verify?token=${magicToken}`);
	await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();

	const [orientation] = await withDb(
		(sql) => sql`
			select s.id as session_id, t.id as table_id
			from sessions s join session_tables t on t.session_id = s.id
			where s.label = ${E2E_SESSION_LABEL} limit 1
		`
	);
	if (!orientation) throw new Error('Orientation e2e introuvable');
	await page.goto(`/admin/arrivals/${token}`);
	await expect(page.getByRole('heading', { name: /Demande d'accueil #/ })).toBeVisible();
	await page.selectOption('select[name="sessionId"]', String(orientation.session_id));
	await page.selectOption('select[name="tableId"]', String(orientation.table_id));
	await page.fill('input[name="cotisationAmount"]', '10');
	const submit = page.getByRole('button', { name: /Valider le profil et orienter/ });
	await expect(submit).toBeEnabled();
	await submit.click();

	await expect(page.getByText(/Profil validé et visiteur orienté/)).toBeVisible();
	expect(await countMembersByEmail(email)).toBe(1);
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
	await page.goto(`/admin/arrivals/${token}`);
	await expect(page.getByText(/Cette demande a déjà été traitée/)).toBeVisible();
	expect(await countMembersByEmail(email)).toBe(1);
	const [counts] = await withDb(
		(sql) => sql`
			select
				(select count(*)::int from repairs where member_id = ${validated.member_id}) as repairs,
				(select count(*)::int from memberships where member_id = ${validated.member_id}) as memberships,
				(select count(*)::int from attendances where member_id = ${validated.member_id}) as attendances
		`
	);
	expect(counts).toEqual({ repairs: 1, memberships: 1, attendances: 1 });
});
