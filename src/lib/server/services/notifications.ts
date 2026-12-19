import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { isoDate, todayStr } from '$lib/dates';
import type { SessionConfirmationEmailData } from '$lib/server/emails/session-confirmation';
import type { MembershipReminderEmailData } from '$lib/server/emails/membership-reminder';
import { getMembershipEnd } from './members';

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

export type SessionConfirmationSender = (
	email: string,
	data: Omit<SessionConfirmationEmailData, 'assocName'>
) => Promise<void>;

export async function notifySessionConfirmation(
	input: {
		attendanceId: number;
		email: string;
		firstname: string;
		sessionDate: string;
		sessionLocation: string | null;
		sessionLabel: string | null;
		isTraining: boolean;
	},
	sendEmail: SessionConfirmationSender,
	database: DbOrTx = db
): Promise<'sent' | 'duplicate'> {
	return sendNotificationOnce(
		{
			type: 'session_confirmation',
			entityType: 'attendance',
			entityId: input.attendanceId,
			period: input.sessionDate
		},
		() =>
			sendEmail(input.email, {
				firstname: input.firstname,
				sessionDate: input.sessionDate,
				sessionLocation: input.sessionLocation,
				sessionLabel: input.sessionLabel,
				isTraining: input.isTraining
			}),
		database
	);
}

export interface MembershipReminderRecipient {
	memberId: number;
	email: string;
	firstname: string;
	membershipEndsAt: string;
}

export async function findMembershipReminderRecipients(
	today = todayStr(),
	database: DbOrTx = db
): Promise<MembershipReminderRecipient[]> {
	const members = await database
		.select()
		.from(schema.members)
		.where(
			and(
				eq(schema.members.status, 'active'),
				isNull(schema.members.deletedAt),
				eq(schema.members.consentEmail, true),
				isNotNull(schema.members.email)
			)
		);
	const limit = isoDate(
		new Date(new Date(`${today}T00:00:00Z`).getTime() + 30 * 24 * 60 * 60 * 1000)
	);
	const recipients: MembershipReminderRecipient[] = [];
	for (const member of members) {
		if (!member.email) continue;
		const end = await getMembershipEnd(member.id, member.membershipEndsAt, database);
		// Inclut les expirations passées : la clé de déduplication évite de relancer
		// plusieurs fois pour la même période d'adhésion.
		if (end && end <= limit) {
			recipients.push({
				memberId: member.id,
				email: member.email,
				firstname: member.firstname,
				membershipEndsAt: end
			});
		}
	}
	return recipients;
}

export type MembershipReminderSender = (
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
	let sent = 0;
	let duplicates = 0;
	let failed = 0;
	for (const recipient of recipients) {
		try {
			const status = await sendNotificationOnce(
				{
					type: 'membership_reminder',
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
