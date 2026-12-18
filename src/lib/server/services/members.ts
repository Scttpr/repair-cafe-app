import { eq, sql } from 'drizzle-orm';
import { db, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { normName } from '$lib/text';
import { todayStr } from '$lib/dates';

export type Member = typeof schema.members.$inferSelect;

export type LookupResult =
	| { status: 'not_found' }
	| { status: 'mismatch' }
	| {
			status: 'found';
			firstname: string;
			lastname: string;
			membershipEndsAt: string | null;
			cotisationAjour: boolean;
			hasAddress: boolean;
			address: string | null;
			zip: string | null;
			town: string | null;
	  };

/** Recherche un membre par email (insensible à la casse). */
export async function findMemberByEmail(
	email: string,
	database: DbOrTx = db
): Promise<Member | null> {
	const [member] = await database
		.select()
		.from(schema.members)
		.where(sql`lower(${schema.members.email}) = ${email.trim().toLowerCase()}`)
		.limit(1);
	return member ?? null;
}

/** Date de fin de cotisation effective : max(fiche membre, cotisations en base). */
export async function getMembershipEnd(
	memberId: number,
	membershipEndsAt: string | null,
	database: DbOrTx = db
): Promise<string | null> {
	const [row] = await database
		.select({ maxEnd: sql<string | null>`max(${schema.memberships.endDate})::text` })
		.from(schema.memberships)
		.where(eq(schema.memberships.memberId, memberId));

	const candidates = [membershipEndsAt, row?.maxEnd ?? null].filter(
		(c): c is string => typeof c === 'string' && c.length > 0
	);
	if (candidates.length === 0) return null;
	return candidates.sort().at(-1) ?? null;
}

/**
 * Identification d'un visiteur sur les formulaires publics (email + nom) :
 * not_found / mismatch (email connu mais nom différent) / found avec
 * l'état de cotisation. Règle anti-usurpation partagée par /accueil et
 * /inscription.
 */
export async function buildLookup(
	email: string,
	lastname: string,
	database: DbOrTx = db
): Promise<LookupResult> {
	const member = await findMemberByEmail(email, database);
	if (!member) return { status: 'not_found' };
	if (normName(member.lastname) !== normName(lastname)) return { status: 'mismatch' };

	const end = await getMembershipEnd(member.id, member.membershipEndsAt, database);
	const today = todayStr();

	return {
		status: 'found',
		firstname: member.firstname,
		lastname: member.lastname,
		membershipEndsAt: end,
		cotisationAjour: end !== null && end >= today,
		hasAddress: Boolean(member.address && member.zip && member.town),
		address: member.address,
		zip: member.zip,
		town: member.town
	};
}
