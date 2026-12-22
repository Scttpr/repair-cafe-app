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

/**
 * Montant de cotisation par défaut (en euros, chaîne décimale), unique source
 * pour accueil, validation d'arrivée et saisie manuelle. Repli à 10.00 si le
 * paramètre `default_membership_amount` n'existe pas ; s'il existe mais a été
 * explicitement vidé par l'association, la valeur vide est conservée (aucun
 * montant pré-rempli).
 */
export const FALLBACK_MEMBERSHIP_AMOUNT = '10.00';

export async function getDefaultMembershipAmount(database: DbOrTx = db): Promise<string> {
	return getSetting('default_membership_amount', FALLBACK_MEMBERSHIP_AMOUNT, database);
}

/**
 * Valide la valeur d'un paramètre éditable (déjà trimée). Retourne un message
 * d'erreur, ou null si la valeur est acceptée. Le montant de cotisation par
 * défaut peut être vide (aucun pré-remplissage) ; sinon il doit être > 0.
 */
export function validateSettingValue(key: string, value: string): string | null {
	if (key === 'default_membership_amount') {
		if (value === '') return null;
		if (!Number.isFinite(Number(value)) || Number(value) <= 0) {
			return `Valeur numérique invalide pour ${key}`;
		}
	}
	if (key === 'co2_factor_kg_per_kg') {
		if (!Number.isFinite(Number(value)) || Number(value) < 0) {
			return `Valeur numérique invalide pour ${key}`;
		}
	}
	if (key === 'default_membership_duration_months') {
		if (!Number.isInteger(Number(value)) || Number(value) <= 0) return 'Durée d’adhésion invalide';
	}
	if (key === 'default_session_start' || key === 'default_session_end') {
		if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return `Heure invalide pour ${key}`;
	}
	return null;
}
