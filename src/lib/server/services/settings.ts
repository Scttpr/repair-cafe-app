import { eq } from 'drizzle-orm';
import { db, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';

/** Lit un paramètre de la table settings, avec valeur de repli. */
export async function getSetting(
	key: string,
	fallback: string,
	database: DbOrTx = db
): Promise<string> {
	const [row] = await database
		.select({ value: schema.settings.value })
		.from(schema.settings)
		.where(eq(schema.settings.key, key))
		.limit(1);
	return row?.value ?? fallback;
}
