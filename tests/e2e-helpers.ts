/**
 * Helpers partagés des tests e2e : accès direct à la base pour le setup,
 * le teardown et les assertions, et lecture des emails via l'API Mailpit.
 *
 * Toutes les données de test utilisent le domaine jetable @e2e.test et sont
 * supprimées au teardown.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import postgres from 'postgres';
import { expect, type Page } from '@playwright/test';

const connectionString =
	process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/repaircafe';

export const MAILPIT_URL = process.env.E2E_MAILPIT_URL || 'http://localhost:8025';

/**
 * Navigation suivie de l'attente de la fin de l'hydratation Svelte.
 *
 * En dev, le bootstrap client de SvelteKit passe par un import() dynamique
 * résolu après l'événement « load » : un fill joué immédiatement après
 * page.goto() peut donc être écrasé par l'hydratation (l'effet de template
 * `value={...}` réécrit la valeur initiale dans le champ). Attendre
 * networkidle garantit que les modules sont chargés et l'hydratation terminée
 * avant toute interaction. Sans effet sur une app déjà hydratée.
 */
export async function gotoHydrated(page: Page, url: string): Promise<void> {
	await page.goto(url);
	await page.waitForLoadState('networkidle');
}

/** Fichier temporaire partageant l'email admin éphémère entre setup et workers. */
const ADMIN_EMAIL_FILE = join(process.cwd(), 'test-results', '.e2e-admin-email');

export async function withDb<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
	const sql = postgres(connectionString, { prepare: false });
	try {
		return await fn(sql);
	} finally {
		await sql.end();
	}
}

/** Email de l'admin éphémère créé par le globalSetup pour ce run. */
export function e2eAdminEmail(): string {
	return readFileSync(ADMIN_EMAIL_FILE, 'utf-8').trim();
}

export function writeE2eAdminEmail(email: string): void {
	mkdirSync(join(process.cwd(), 'test-results'), { recursive: true });
	writeFileSync(ADMIN_EMAIL_FILE, email);
}

/** Préfixe des labels des séances créées par les tests e2e (nettoyées au teardown). */
export const E2E_WORKFLOW_PREFIX = 'E2E workflow';

/** Label marqueur de la séance jetable créée par le setup e2e. */
export const E2E_SESSION_LABEL = 'E2E — séance jetable (setup auto)';

/**
 * Supprime la séance marqueur sans jamais cascader sur une donnée inconnue.
 * Après le nettoyage @e2e.test, toute référence restante bloque la suppression :
 * une base partagée ne doit pas perdre l'historique d'un vrai visiteur.
 */
async function deleteE2eSessionIfSafe(sql: postgres.Sql): Promise<void> {
	const arrivalRequestsTable = await sql`select to_regclass('public.arrival_requests') as t`;
	if (arrivalRequestsTable[0]?.t) {
		await sql`
			delete from sessions as s
			where s.label = ${E2E_SESSION_LABEL}
				and not exists (select 1 from attendances a where a.session_id = s.id)
				and not exists (select 1 from repairs r where r.session_id = s.id)
				and not exists (select 1 from arrival_requests ar where ar.session_id = s.id)
		`;
	} else {
		await sql`
			delete from sessions as s
			where s.label = ${E2E_SESSION_LABEL}
				and not exists (select 1 from attendances a where a.session_id = s.id)
				and not exists (select 1 from repairs r where r.session_id = s.id)
		`;
	}
	const remaining = await sql`select id from sessions where label = ${E2E_SESSION_LABEL} limit 1`;
	if (remaining.length > 0) {
		throw new Error(
			'Nettoyage e2e refusé : la séance marqueur est encore référencée. Utiliser DATABASE_URL sur une base jetable.'
		);
	}
}

/**
 * Crée une séance repair future jetable (J+7) pour que les tests d'accueil
 * soient autonomes : la page de validation admin ne liste que les séances à
 * venir (date >= todayStr()). Le label marqueur permet au teardown de ne
 * supprimer que cette séance, sans toucher aux autres données.
 */
export async function createE2eSession(): Promise<void> {
	await withDb(async (sql) => {
		// Le setup global a déjà nettoyé les lignes e2e. Un reste référencé
		// bloque ici plutôt que de laisser deux séances avec le même marqueur.
		await deleteE2eSessionIfSafe(sql);
		const [session] = await sql`
			insert into sessions (type, date, start_time, end_time, location, label, notes)
			values (
				'repair',
				current_date + 7,
				'14:00',
				'17:00',
				'Salle e2e',
				${E2E_SESSION_LABEL},
				'Séance créée par le setup e2e — supprimée au teardown'
			)
			returning id
		`;
		await sql`insert into session_tables (session_id, name, notes) values (${session.id}, 'Table e2e', 'Table jetable du setup')`;
	});
}

/**
 * Crée l'admin éphémère de ce run (email unique pour éviter le rate limiting) :
 * un compte n'existe que lié à une fiche membre du bureau active.
 */
export async function createE2eAdmin(email: string): Promise<void> {
	await withDb(
		(sql) =>
			sql`
				with fiche as (
					insert into members (firstname, lastname, email, role, status)
					values ('E2E', 'ADMIN', ${email}, 'board', 'active')
					on conflict (lower(email)) do update
						set role = 'board', status = 'active', deleted_at = null
					returning id
				)
				insert into users (email, name, member_id, active)
				select ${email}, 'E2E Admin', fiche.id, true from fiche
				on conflict (lower(email)) do update
					set active = true, member_id = excluded.member_id
			`
	);
}

/**
 * Supprime toutes les données de test : utilisateurs éphémères (les sessions
 * et magic links sont supprimés en cascade), demandes d'accueil @e2e.test
 * (si la table existe), membres @e2e.test avec leurs cotisations, dons,
 * réparations et présences, et la séance jetable du setup (label marqueur).
 */
export async function cleanupE2eData(): Promise<void> {
	await withDb(async (sql) => {
		const auditTable = await sql`select to_regclass('public.audit_logs') as t`;
		if (auditTable[0]?.t) {
			await sql`delete from audit_logs where actor_user_id in (select id from users where email like '%@e2e.test')`;
		}
		// Comptes éphémères (admins de run + comptes créés par les tests e2e).
		await sql`delete from users where email like '%@e2e.test'`;

		// Demandes d'accueil e2e (workflow d'accueil par jeton) : leur FK vers
		// members est en RESTRICT, il faut les purger avant de supprimer les
		// membres. to_regclass garde le nettoyage compatible avec les bases
		// antérieures à cette table.
		const arrivalRequestsTable = await sql`select to_regclass('public.arrival_requests') as t`;
		if (arrivalRequestsTable[0]?.t) {
			await sql`delete from arrival_requests where email like '%@e2e.test'`;
		}

		const notificationTable = await sql`select to_regclass('public.notification_logs') as t`;
		if (notificationTable[0]?.t) {
			await sql`delete from notification_logs where
				(entity_type = 'member' and entity_id in (select id::text from members where email like '%@e2e.test'))
				or (entity_type = 'attendance' and entity_id in (
					select a.id::text from attendances a join members m on m.id = a.member_id where m.email like '%@e2e.test'
				))`;
		}

		// Dons saisis sans fiche membre (donateur identifié par son seul email).
		await sql`delete from donations where donor_email like '%@e2e.test'`;
		const members = await sql`select id from members where email like '%@e2e.test'`;
		const ids = members.map((m) => m.id as number);
		if (ids.length > 0) {
			await sql`delete from attendances where member_id in ${sql(ids)}`;
			await sql`delete from repairs where member_id in ${sql(ids)}`;
			await sql`delete from donations where member_id in ${sql(ids)}`;
			await sql`delete from memberships where member_id in ${sql(ids)}`;
			await sql`delete from members where id in ${sql(ids)}`;
		}

		// Séances créées par les tests e2e (label « E2E workflow … »), avec leurs
		// tables et présences (cascade) ; réparations rattachées déjà supprimées.
		if (notificationTable[0]?.t) {
			await sql`delete from notification_logs where entity_type = 'session' and entity_id in (select id::text from sessions where label like ${E2E_WORKFLOW_PREFIX + '%'})`;
		}
		await sql`delete from sessions where label like ${E2E_WORKFLOW_PREFIX + '%'}`;

		// Séance jetable du setup (label marqueur), supprimée en dernier une
		// fois les réparations/présences e2e qui y sont rattachées parties.
		// Ne touche aucune autre séance.
		if (notificationTable[0]?.t) {
			await sql`delete from notification_logs where entity_type = 'session' and entity_id in (select id::text from sessions where label = ${E2E_SESSION_LABEL})`;
		}
		await deleteE2eSessionIfSafe(sql);
	});
}

/** Nombre de membres avec un email donné (assertions e2e). */
export async function countMembersByEmail(email: string): Promise<number> {
	return withDb(async (sql) => {
		const rows = await sql`select count(*)::int as n from members where email = ${email}`;
		return rows[0].n as number;
	});
}

/**
 * Attend qu'un email arrive dans Mailpit pour un destinataire et extrait
 * le token du magic link. Réessaie pendant ~10 s (envoi asynchrone).
 */
export async function pollMagicLinkToken(recipient: string): Promise<string> {
	const deadline = Date.now() + 10_000;
	while (Date.now() < deadline) {
		const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
		const data = (await res.json()) as {
			messages: { ID: string; To: { Address: string }[]; Created: string }[];
		};
		const message = data.messages
			.filter((m) => m.To.some((t) => t.Address === recipient))
			.sort((a, b) => b.Created.localeCompare(a.Created))[0];

		if (message) {
			const detail = await fetch(`${MAILPIT_URL}/api/v1/message/${message.ID}`);
			const body = (await detail.json()) as { Text: string };
			const match = body.Text.match(/token=([a-z0-9]+)/);
			if (match) return match[1];
		}
		await new Promise((r) => setTimeout(r, 500));
	}
	throw new Error(`Aucun magic link reçu pour ${recipient} dans Mailpit`);
}

/** Attend un email dont le sujet contient le fragment demandé. */
export async function pollEmail(
	recipient: string,
	subjectPart: string
): Promise<{ Subject: string; Text: string; HTML: string }> {
	const deadline = Date.now() + 10_000;
	while (Date.now() < deadline) {
		const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
		const data = (await res.json()) as {
			messages: { ID: string; To: { Address: string }[]; Created: string }[];
		};
		const messages = data.messages
			.filter((message) => message.To.some((to) => to.Address === recipient))
			.sort((a, b) => b.Created.localeCompare(a.Created));
		for (const message of messages) {
			const detail = await fetch(`${MAILPIT_URL}/api/v1/message/${message.ID}`);
			const body = (await detail.json()) as { Subject: string; Text: string; HTML: string };
			if (body.Subject.includes(subjectPart)) return body;
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new Error(`Aucun email « ${subjectPart} » reçu pour ${recipient} dans Mailpit`);
}

/**
 * Crée un admin éphémère propre au test (email unique : pas de rate limiting
 * partagé) et le connecte par magic link, bouton de confirmation compris.
 */
export async function loginAsNewAdmin(page: Page, label: string): Promise<string> {
	const email = `e2e-admin-${label}-${Date.now()}@e2e.test`;
	await createE2eAdmin(email);
	await gotoHydrated(page, '/login');
	await page.fill('input[name="email"]', email);
	await page.click('button[type="submit"]');
	await expect(page.getByRole('heading', { name: 'Vérifiez votre boîte mail' })).toBeVisible();
	const token = await pollMagicLinkToken(email);
	await gotoHydrated(page, `/auth/verify?token=${token}`);
	await page.getByRole('button', { name: 'Me connecter' }).click();
	await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
	return email;
}

/**
 * Garantit que les informations d'association exigées pour émettre un reçu
 * fiscal sont renseignées (raison sociale, adresse, SIRET) ; ne complète que
 * les valeurs vides. Retourne la fonction qui restaure l'état initial.
 */
export async function ensureCerfaAssocSettings(): Promise<() => Promise<void>> {
	const defaults: Record<string, string> = {
		assoc_legal_name: 'Association E2E',
		assoc_address: '1 rue de la Réparation',
		assoc_zip: '75001',
		assoc_town: 'Paris',
		assoc_siret: '12345678901234'
	};
	const keys = Object.keys(defaults);
	const before = await withDb((sql) => sql`select key, value from settings where key in ${sql(keys)}`);
	const initial = new Map(before.map((r) => [r.key as string, r.value as string | null]));
	await withDb(async (sql) => {
		for (const key of keys) {
			if ((initial.get(key) ?? '').trim()) continue;
			await sql`
				insert into settings (key, value) values (${key}, ${defaults[key]})
				on conflict (key) do update set value = excluded.value
			`;
		}
	});
	return async () => {
		await withDb(async (sql) => {
			for (const key of keys) {
				if (!initial.has(key)) await sql`delete from settings where key = ${key}`;
				else await sql`update settings set value = ${initial.get(key) ?? null} where key = ${key}`;
			}
		});
	};
}
