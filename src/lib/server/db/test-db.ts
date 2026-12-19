import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

/**
 * Connexion à la base de test dédiée (repaircafe_test).
 * Nécessite que les migrations aient été appliquées :
 *   DATABASE_URL=postgres://postgres:postgres@localhost:5432/repaircafe_test npx drizzle-kit migrate
 */

const TEST_DATABASE_URL =
	process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/repaircafe_test';

const client = postgres(TEST_DATABASE_URL, { prepare: false });

export const testDb = drizzle(client, { schema });

/**
 * Vide toutes les tables dans l'ordre inverse des dépendances FK.
 * arrival_requests et audit_logs sont listées en premier : elles référencent
 * sessions, users, members, repairs, donations et session_tables.
 * Nécessite une base de test migrée à jour (arrival_requests / audit_logs).
 */
export async function truncateAllTables(): Promise<void> {
	await client`
		TRUNCATE TABLE
			notification_logs,
			audit_logs,
			arrival_requests,
			attendances,
			repairs,
			donations,
			memberships,
			session_tables,
			sessions,
			magic_links,
			auth_sessions,
			users,
			members,
			cerfa_sequence,
			settings
		RESTART IDENTITY CASCADE
	`;
}

/** Ferme la connexion (à appeler dans un afterAll global). */
export async function closeTestDb(): Promise<void> {
	await client.end();
}
