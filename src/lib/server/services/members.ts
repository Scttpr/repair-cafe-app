import { and, eq, isNull, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { normName, levenshtein } from '$lib/text';
import type { memberSchema } from '$lib/validation';
import { recordAuditLog } from '$lib/server/audit';
import { syncAccountForMember } from './accounts';
import { BusinessRuleError, isUniqueViolation } from './errors';

export type Member = typeof schema.members.$inferSelect;
export type MemberInput = z.output<typeof memberSchema>;

const DUPLICATE_EMAIL_ERROR = 'Un membre avec cet email existe déjà';

/** Normalise un email de fiche : minuscules, sans espaces, null si vide. */
function normalizeEmail(email: string | null | undefined): string | null {
	const normalized = (email ?? '').trim().toLowerCase();
	return normalized === '' ? null : normalized;
}

/** Colonnes de la fiche écrites depuis le formulaire membre (création et édition). */
function memberValues(input: MemberInput) {
	return {
		civility: input.civility || null,
		firstname: input.firstname,
		lastname: input.lastname.toUpperCase(),
		email: normalizeEmail(input.email),
		phoneMobile: input.phoneMobile ?? null,
		phonePerso: input.phonePerso ?? null,
		address: input.address ?? null,
		zip: input.zip ?? null,
		town: input.town ?? null,
		status: input.status,
		role: input.role,
		consentEmail: input.consentEmail,
		consentSms: input.consentSms,
		notes: input.notes ?? null,
		validatedAt: input.status === 'active' ? new Date() : null
	};
}

/**
 * Exécute une écriture de fiche et traduit la violation d'unicité de l'email
 * (index sur lower(email)) en erreur métier.
 */
async function withMemberWrite<T>(database: DbOrTx, fn: (tx: DbOrTx) => Promise<T>): Promise<T> {
	try {
		return await withTransaction(database, fn);
	} catch (err) {
		if (isUniqueViolation(err)) throw new BusinessRuleError(DUPLICATE_EMAIL_ERROR, 409);
		throw err;
	}
}

/** Crée une fiche membre (audit `member.created`). */
export async function createMember(
	input: MemberInput,
	actorUserId: number | null,
	database: DbOrTx = db
): Promise<{ id: number }> {
	return withMemberWrite(database, async (tx) => {
		const [member] = await tx
			.insert(schema.members)
			.values(memberValues(input))
			.returning({ id: schema.members.id });
		await recordAuditLog(
			{ actorUserId, action: 'member.created', entityType: 'member', entityId: member.id },
			tx
		);
		return member;
	});
}

/**
 * Modifie une fiche non archivée (audit `member.updated`). Si la fiche ne
 * donne plus droit à un compte (bureau actif), le compte lié est désactivé
 * dans la même transaction ; refusé s'il s'agit du dernier compte actif.
 */
export async function updateMember(
	memberId: number,
	input: MemberInput,
	actorUserId: number | null,
	database: DbOrTx = db
): Promise<void> {
	await withMemberWrite(database, async (tx) => {
		const [current] = await tx
			.select({ deletedAt: schema.members.deletedAt })
			.from(schema.members)
			.where(eq(schema.members.id, memberId))
			.limit(1)
			.for('update');
		if (!current) throw new BusinessRuleError('Membre introuvable', 404);
		if (current.deletedAt) {
			throw new BusinessRuleError(
				'Cette fiche est archivée. Réactivez-la avant de la modifier.',
				409
			);
		}
		await tx
			.update(schema.members)
			.set({ ...memberValues(input), updatedAt: new Date() })
			.where(and(eq(schema.members.id, memberId), isNull(schema.members.deletedAt)));
		await recordAuditLog(
			{ actorUserId, action: 'member.updated', entityType: 'member', entityId: memberId },
			tx
		);
		await syncAccountForMember(memberId, tx, actorUserId);
	});
}

/**
 * Archive une fiche (soft delete, audit `member.archived`) et désactive le
 * compte lié ; refusé s'il s'agit du dernier compte actif.
 */
export async function archiveMember(
	memberId: number,
	actorUserId: number | null,
	database: DbOrTx = db
): Promise<void> {
	await withTransaction(database, async (tx) => {
		const archived = await tx
			.update(schema.members)
			.set({ deletedAt: new Date(), updatedAt: new Date() })
			.where(and(eq(schema.members.id, memberId), isNull(schema.members.deletedAt)))
			.returning({ id: schema.members.id });
		if (archived.length === 0) {
			throw new BusinessRuleError('Membre introuvable ou déjà archivé', 404);
		}
		await recordAuditLog(
			{
				actorUserId,
				action: 'member.archived',
				entityType: 'member',
				entityId: memberId,
				metadata: { softDelete: true }
			},
			tx
		);
		await syncAccountForMember(memberId, tx, actorUserId);
	});
}

/**
 * Réactive une fiche archivée (audit `member.reactivated`). Le compte
 * éventuellement lié n'est jamais réactivé automatiquement.
 */
export async function reactivateMember(
	memberId: number,
	actorUserId: number | null,
	database: DbOrTx = db
): Promise<void> {
	await withMemberWrite(database, async (tx) => {
		const reactivated = await tx
			.update(schema.members)
			.set({ deletedAt: null, validatedAt: new Date(), updatedAt: new Date() })
			.where(and(eq(schema.members.id, memberId), isNotNull(schema.members.deletedAt)))
			.returning({ id: schema.members.id });
		if (reactivated.length === 0) {
			throw new BusinessRuleError('Membre introuvable ou non archivé', 404);
		}
		await recordAuditLog(
			{ actorUserId, action: 'member.reactivated', entityType: 'member', entityId: memberId },
			tx
		);
	});
}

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
 * Fragment SQL de la fin d'adhésion effective d'un membre :
 * greatest(members.membership_ends_at, max(memberships.end_date)). À utiliser
 * dans un select sur members (sous-requête corrélée, une seule requête).
 */
export function effectiveMembershipEndSql() {
	// Noms qualifiés écrits en dur : drizzle retire le préfixe de table des
	// colonnes dans un select mono-table, ce qui casserait la corrélation.
	return sql<string | null>`greatest("members"."membership_ends_at", (select max(ms."end_date") from "memberships" ms where ms."member_id" = "members"."id"))::text`;
}

interface PossibleDuplicate {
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
 * Un préfiltre SQL (même partie locale, longueur d'email à ±2, ou même nom
 * complet normalisé) évite de charger toute la table ; le scoring reste en JS.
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

	const rowEmailSql = sql`lower(btrim(${schema.members.email}))`;
	const prefilter: SQL[] = [
		// Distance d'édition ≤ 2 ⇒ écart de longueur ≤ 2 (et même identifiant ⇒ cas 1).
		sql`(${schema.members.email} is not null and abs(length(${rowEmailSql}) - ${normalizedEmail.length}) <= 2)`
	];
	if (localPart) {
		prefilter.push(sql`split_part(${rowEmailSql}, '@', 1) = ${localPart}`);
	}
	if (fullName) {
		prefilter.push(
			sql`btrim(lower(btrim(${schema.members.firstname})) || ' ' || lower(btrim(${schema.members.lastname}))) = ${fullName}`
		);
	}

	const rows = await database
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			email: schema.members.email,
			deletedAt: schema.members.deletedAt
		})
		.from(schema.members)
		.where(or(...prefilter));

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
