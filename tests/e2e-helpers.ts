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

const connectionString =
	process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/repaircafe';

export const MAILPIT_URL = process.env.E2E_MAILPIT_URL || 'http://localhost:8025';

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

/** Crée l'admin éphémère de ce run (email unique pour éviter le rate limiting). */
export async function createE2eAdmin(email: string): Promise<void> {
	await withDb(
		(sql) =>
			sql`
				insert into users (email, name, role, active)
				values (${email}, 'E2E Admin', 'admin', true)
				on conflict (email) do update set role = 'admin', active = true
			`
	);
}

/**
 * Supprime toutes les données de test : utilisateurs éphémères (les sessions
 * et magic links sont supprimés en cascade) et membres @e2e.test avec leurs
 * cotisations, dons, réparations et présences.
 */
export async function cleanupE2eData(): Promise<void> {
	await withDb(async (sql) => {
		await sql`delete from users where email like 'e2e-admin-%@e2e.test'`;

		const members = await sql`select id from members where email like '%@e2e.test'`;
		const ids = members.map((m) => m.id as number);
		if (ids.length > 0) {
			await sql`delete from attendances where member_id in ${sql(ids)}`;
			await sql`delete from repairs where member_id in ${sql(ids)}`;
			await sql`delete from donations where member_id in ${sql(ids)}`;
			await sql`delete from memberships where member_id in ${sql(ids)}`;
			await sql`delete from members where id in ${sql(ids)}`;
		}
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
