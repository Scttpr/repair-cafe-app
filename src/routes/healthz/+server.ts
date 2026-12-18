import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import type { RequestHandler } from './$types';

/**
 * Sonde de santé pour les healthchecks Docker et la supervision externe
 * (Uptime Kuma, etc.). Répond 200 si l'application et la base sont joignables,
 * 503 sinon. Aucune donnée sensible exposée.
 */
export const GET: RequestHandler = async () => {
	try {
		await db.execute(sql`select 1`);
		return json({ status: 'ok' });
	} catch {
		return json({ status: 'error' }, { status: 503 });
	}
};
