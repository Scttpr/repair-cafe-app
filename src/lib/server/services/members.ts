import { eq, sql } from 'drizzle-orm';
import { db, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { normName, levenshtein } from '$lib/text';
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

export interface PossibleDuplicate {
	id: number;
	firstname: string;
	lastname: string;
	email: string | null;
	deletedAt: Date | null;
	reason: string;
}

/**
 * Repère les fiches membres proches d'une identité déclarée, pour alerter
 * l'accueil avant de créer un doublon (email saisi avec une coquille,
 * réinscription avec un autre email). Règles :
 * - même identifiant email (partie avant @) avec un autre domaine ;
 * - email à distance d'édition ≤ 2 (coquille probable) ;
 * - même nom complet (prénom + nom normalisés) avec un autre email.
 *
 * La correspondance exacte d'email est gérée par findMemberByEmail en amont :
 * une fiche à l'email identique est exclue ici (même personne, pas un doublon).
 * Le seul nom de famille ne déclenche rien (trop de homonymes).
 * Recherche exhaustive sur les fiches : adaptée à la taille d'une association,
 * à revoir si la base grandit fortement.
 */
export async function findPossibleDuplicates(
	email: string,
	firstname: string,
	lastname: string,
	database: DbOrTx = db
): Promise<PossibleDuplicate[]> {
	const normalizedEmail = email.trim().toLowerCase();
	const atIndex = normalizedEmail.indexOf('@');
	const localPart = atIndex >= 0 ? normalizedEmail.slice(0, atIndex) : normalizedEmail;
	const domain = atIndex >= 0 ? normalizedEmail.slice(atIndex + 1) : '';
	const fullName = `${normName(firstname)} ${normName(lastname)}`.trim();

	const rows = await database
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			email: schema.members.email,
			deletedAt: schema.members.deletedAt
		})
		.from(schema.members);

	const scored: { duplicate: PossibleDuplicate; score: number }[] = [];
	for (const row of rows) {
		const rowEmail = (row.email ?? '').trim().toLowerCase();
		if (rowEmail === normalizedEmail) continue;

		const reasons: string[] = [];
		let score = 0;
		if (rowEmail) {
			const rowAt = rowEmail.indexOf('@');
			const rowLocal = rowAt >= 0 ? rowEmail.slice(0, rowAt) : rowEmail;
			const rowDomain = rowAt >= 0 ? rowEmail.slice(rowAt + 1) : '';
			if (localPart && rowLocal === localPart && rowDomain !== domain) {
				reasons.push('même identifiant email, domaine différent');
				score = Math.max(score, 3);
			} else if (levenshtein(rowEmail, normalizedEmail) <= 2) {
				reasons.push('email proche (coquille probable)');
				score = Math.max(score, 2);
			}
		}
		const rowFullName = `${normName(row.firstname)} ${normName(row.lastname)}`.trim();
		if (fullName && rowFullName === fullName) {
			reasons.push('même nom complet');
			score = Math.max(score, 1);
		}
		if (reasons.length === 0) continue;
		scored.push({
			duplicate: {
				id: row.id,
				firstname: row.firstname,
				lastname: row.lastname,
				email: row.email,
				deletedAt: row.deletedAt,
				reason: reasons.join(' · ')
			},
			score
		});
	}

	return scored
		.sort((a, b) => b.score - a.score || a.duplicate.id - b.duplicate.id)
		.slice(0, 3)
		.map((s) => s.duplicate);
}
