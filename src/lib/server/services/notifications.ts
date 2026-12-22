import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { isoDate, todayStr } from '$lib/dates';
import type { MembershipReminderEmailData } from '$lib/server/emails/membership-reminder';

export interface NotificationKey {
	type: string;
	entityType: string;
	entityId: number | string;
	period: string;
}

/** Envoie une fois une notification et journalise uniquement le succès. */
export async function sendNotificationOnce(
	key: NotificationKey,
	send: () => Promise<void>,
	database: DbOrTx = db
): Promise<'sent' | 'duplicate'> {
	return withTransaction(database, async (tx) => {
		const entityId = String(key.entityId);
		const lockKey = [key.type, key.entityType, entityId, key.period].join(':');
		await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey}))`);
		const [existing] = await tx
			.select({ id: schema.notificationLogs.id })
			.from(schema.notificationLogs)
			.where(
				and(
					eq(schema.notificationLogs.type, key.type),
					eq(schema.notificationLogs.entityType, key.entityType),
					eq(schema.notificationLogs.entityId, entityId),
					eq(schema.notificationLogs.period, key.period)
				)
			)
			.limit(1);
		if (existing) return 'duplicate' as const;

		await send();
		await tx.insert(schema.notificationLogs).values({
			type: key.type,
			entityType: key.entityType,
			entityId,
			period: key.period
		});
		return 'sent' as const;
	});
}

/** Fenêtre de relance avant expiration : fin d'adhésion dans [aujourd'hui, aujourd'hui + N jours]. */
export const MEMBERSHIP_REMINDER_BEFORE_DAYS = 30;
/** Fenêtre de relance après expiration : fin dans [aujourd'hui - N jours, aujourd'hui[. Au-delà, plus de relance. */
export const MEMBERSHIP_REMINDER_AFTER_DAYS = 60;

export const MEMBERSHIP_REMINDER_BEFORE = 'membership_reminder_before';
export const MEMBERSHIP_REMINDER_AFTER = 'membership_reminder_after';
/** Ancien type unique (avant séparation) : compte comme « before » déjà envoyé pour la même période. */
const LEGACY_MEMBERSHIP_REMINDER = 'membership_reminder';

type MembershipReminderType = typeof MEMBERSHIP_REMINDER_BEFORE | typeof MEMBERSHIP_REMINDER_AFTER;

interface MembershipReminderRecipient {
	memberId: number;
	email: string;
	firstname: string;
	membershipEndsAt: string;
	type: MembershipReminderType;
}

function addDays(date: string, days: number): string {
	return isoDate(new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 24 * 60 * 60 * 1000));
}

export async function findMembershipReminderRecipients(
	today = todayStr(),
	database: DbOrTx = db
): Promise<MembershipReminderRecipient[]> {
	const upper = addDays(today, MEMBERSHIP_REMINDER_BEFORE_DAYS);
	const lower = addDays(today, -MEMBERSHIP_REMINDER_AFTER_DAYS);
	// Fin effective = max(fiche membre, cotisations), calculée en une requête agrégée.
	const effectiveEnd = sql<string>`greatest(${schema.members.membershipEndsAt}, max(${schema.memberships.endDate}))`;
	const rows = await database
		.select({
			memberId: schema.members.id,
			email: schema.members.email,
			firstname: schema.members.firstname,
			end: sql<string>`${effectiveEnd}::text`
		})
		.from(schema.members)
		.leftJoin(schema.memberships, eq(schema.memberships.memberId, schema.members.id))
		.where(
			and(
				eq(schema.members.status, 'active'),
				isNull(schema.members.deletedAt),
				eq(schema.members.consentEmail, true),
				isNotNull(schema.members.email)
			)
		)
		.groupBy(schema.members.id)
		.having(sql`${effectiveEnd} between ${lower}::date and ${upper}::date`);

	const recipients: MembershipReminderRecipient[] = [];
	for (const row of rows) {
		if (!row.email) continue;
		recipients.push({
			memberId: row.memberId,
			email: row.email,
			firstname: row.firstname,
			membershipEndsAt: row.end,
			type: row.end < today ? MEMBERSHIP_REMINDER_AFTER : MEMBERSHIP_REMINDER_BEFORE
		});
	}
	return recipients;
}

type MembershipReminderSender = (
	email: string,
	data: Omit<MembershipReminderEmailData, 'assocName'>
) => Promise<void>;

export async function sendMembershipReminders(
	sendEmail: MembershipReminderSender,
	options: { today?: string; database?: DbOrTx } = {}
): Promise<{ candidates: number; sent: number; duplicates: number; failed: number }> {
	const database = options.database ?? db;
	const today = options.today ?? todayStr();
	const recipients = await findMembershipReminderRecipients(today, database);

	// Anciens logs (type unique) : une relance déjà envoyée pour une période
	// compte comme « before » faite, pour éviter un doublon après déploiement.
	const legacyRows = await database
		.select({ entityId: schema.notificationLogs.entityId, period: schema.notificationLogs.period })
		.from(schema.notificationLogs)
		.where(
			and(
				eq(schema.notificationLogs.type, LEGACY_MEMBERSHIP_REMINDER),
				eq(schema.notificationLogs.entityType, 'member')
			)
		);
	const legacy = new Set(legacyRows.map((r) => `${r.entityId}:${r.period}`));

	let sent = 0;
	let duplicates = 0;
	let failed = 0;
	for (const recipient of recipients) {
		if (
			recipient.type === MEMBERSHIP_REMINDER_BEFORE &&
			legacy.has(`${recipient.memberId}:${recipient.membershipEndsAt}`)
		) {
			duplicates++;
			continue;
		}
		try {
			const status = await sendNotificationOnce(
				{
					type: recipient.type,
					entityType: 'member',
					entityId: recipient.memberId,
					period: recipient.membershipEndsAt
				},
				() =>
					sendEmail(recipient.email, {
						firstname: recipient.firstname,
						membershipEndsAt: recipient.membershipEndsAt,
						today
					}),
				database
			);
			if (status === 'sent') sent++;
			else duplicates++;
		} catch {
			failed++;
		}
	}
	return { candidates: recipients.length, sent, duplicates, failed };
}
