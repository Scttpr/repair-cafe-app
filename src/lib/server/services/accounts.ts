import { and, eq, ne } from 'drizzle-orm';
import type { DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { recordAuditLog } from '$lib/server/audit';
import { BusinessRuleError } from './errors';

/**
 * Modèle d'accès « admin unique » : un compte applicatif n'existe que pour
 * un membre du bureau (role 'board') actif et non archivé, et tout compte
 * actif a tous les droits. Le compte suit la fiche membre : dès qu'elle
 * n'est plus éligible, le compte lié est désactivé dans la même transaction.
 * Il n'est jamais réactivé automatiquement (action explicite dans Paramètres).
 */

type EligibilityFields = Pick<schema.Member, 'role' | 'status' | 'deletedAt'>;

export type IneligibilityReason = 'member_archived' | 'member_not_board' | 'member_not_active';

/** Raison pour laquelle une fiche ne donne pas droit à un compte, null si éligible. */
export function accountIneligibilityReason(member: EligibilityFields): IneligibilityReason | null {
	if (member.deletedAt) return 'member_archived';
	if (member.role !== 'board') return 'member_not_board';
	if (member.status !== 'active') return 'member_not_active';
	return null;
}

/** Une fiche donne droit à un compte : bureau, active et non archivée. */
export function isAccountEligible(member: EligibilityFields): boolean {
	return accountIneligibilityReason(member) === null;
}

export const LAST_ACCOUNT_ERROR =
	'Impossible : cette opération désactiverait le dernier compte actif de l’application. ' +
	'Donnez d’abord un compte à un autre membre du bureau.';

/**
 * Refuse de désactiver le compte `userId` s'il est le dernier compte actif.
 * Verrouille les comptes actifs pour sérialiser les désactivations concurrentes.
 */
export async function assertNotLastActiveAccount(userId: number, tx: DbOrTx): Promise<void> {
	const others = await tx
		.select({ id: schema.users.id })
		.from(schema.users)
		.where(and(eq(schema.users.active, true), ne(schema.users.id, userId)))
		.for('update');
	if (others.length === 0) {
		throw new BusinessRuleError(LAST_ACCOUNT_ERROR, 409);
	}
}

/**
 * Aligne le compte lié à une fiche membre sur son éligibilité : désactive le
 * compte (avec audit `user.deactivated`) si la fiche n'est plus éligible.
 * À appeler dans la transaction qui modifie la fiche, après l'écriture.
 * Lève une BusinessRuleError (rollback) si cela désactiverait le dernier compte actif.
 */
export async function syncAccountForMember(
	memberId: number,
	tx: DbOrTx,
	actorUserId: number | null = null
): Promise<{ deactivatedUserId: number | null }> {
	const [member] = await tx
		.select({
			role: schema.members.role,
			status: schema.members.status,
			deletedAt: schema.members.deletedAt
		})
		.from(schema.members)
		.where(eq(schema.members.id, memberId))
		.limit(1);
	if (!member) return { deactivatedUserId: null };

	const reason = accountIneligibilityReason(member);
	if (!reason) return { deactivatedUserId: null };

	const [account] = await tx
		.select({ id: schema.users.id })
		.from(schema.users)
		.where(and(eq(schema.users.memberId, memberId), eq(schema.users.active, true)))
		.limit(1)
		.for('update');
	if (!account) return { deactivatedUserId: null };

	await assertNotLastActiveAccount(account.id, tx);

	await tx
		.update(schema.users)
		.set({ active: false, updatedAt: new Date() })
		.where(eq(schema.users.id, account.id));
	await recordAuditLog(
		{
			actorUserId,
			action: 'user.deactivated',
			entityType: 'user',
			entityId: account.id,
			metadata: { memberId, reason }
		},
		tx
	);
	return { deactivatedUserId: account.id };
}
