import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js';
import * as schema from './schema';

const connectionString =
	process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/repaircafe';

// Disable prefetch as it is not supported for "Transaction" pool mode
const client = postgres(connectionString, { prepare: false });

export const db = drizzle(client, { schema });

/**
 * Type commun accepté par les helpers qui doivent fonctionner aussi bien
 * avec la connexion globale qu'avec une transaction (db.transaction).
 */
export type DbOrTx = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

/**
 * Exécute fn dans une transaction si `database` est la connexion globale,
 * ou directement si c'est déjà une transaction (évite les imbrications).
 * Permet aux services d'être atomiques seuls tout en participant à une
 * transaction plus large portée par l'appelant.
 */
export async function withTransaction<T>(
	database: DbOrTx,
	fn: (tx: DbOrTx) => Promise<T>
): Promise<T> {
	if (database === db) {
		return db.transaction((tx) => fn(tx));
	}
	return fn(database);
}
