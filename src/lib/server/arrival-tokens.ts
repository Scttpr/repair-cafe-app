import { createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { encodeBase32LowerCaseNoPadding } from '@oslojs/encoding';
import { db, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { generateOpaqueToken } from '$lib/server/tokens';

const PEPPER_KEY = 'arrival_token_pepper';

async function getPepper(database: DbOrTx): Promise<string> {
	const [existing] = await database
		.select({ value: schema.settings.value })
		.from(schema.settings)
		.where(eq(schema.settings.key, PEPPER_KEY))
		.limit(1);
	if (existing?.value) return existing.value;

	await database
		.insert(schema.settings)
		.values({ key: PEPPER_KEY, value: generateOpaqueToken() })
		.onConflictDoNothing();
	const [stored] = await database
		.select({ value: schema.settings.value })
		.from(schema.settings)
		.where(eq(schema.settings.key, PEPPER_KEY))
		.limit(1);
	if (!stored?.value) throw new Error('Impossible d’initialiser le secret des QR d’accueil');
	return stored.value;
}

/**
 * Token déterministe pour un clientRequestId : un retry retrouve le même QR,
 * sans conserver le token brut en base. Le pepper ne quitte jamais le serveur.
 */
export async function createArrivalToken(
	clientRequestId: string,
	database: DbOrTx = db
): Promise<string> {
	const pepper = await getPepper(database);
	const digest = createHmac('sha256', pepper)
		.update(`arrival-request:${clientRequestId}`)
		.digest();
	return encodeBase32LowerCaseNoPadding(new Uint8Array(digest));
}
