import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testDb, truncateAllTables, closeTestDb } from '$lib/server/db/test-db';
import * as schema from '$lib/server/db/schema';
import {
	findMembershipReminderRecipients,
	sendMembershipReminders,
	sendNotificationOnce,
	type NotificationKey
} from './notifications';

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await closeTestDb();
});

const key: NotificationKey = {
	type: 'test_notification',
	entityType: 'member',
	entityId: 1,
	period: '2026-06-30'
};

async function createMember(
	email: string,
	overrides: Partial<typeof schema.members.$inferInsert> = {}
) {
	const [member] = await testDb
		.insert(schema.members)
		.values({
			firstname: 'Jean',
			lastname: 'DUPONT',
			email,
			status: 'active',
			consentEmail: true,
			...overrides
		})
		.returning();
	return member;
}

describe('sendNotificationOnce', () => {
	it('journalise le succès et ne renvoie pas deux fois la même clé', async () => {
		let calls = 0;
		const send = async () => {
			calls++;
		};
		const first = await testDb.transaction((tx) => sendNotificationOnce(key, send, tx));
		const second = await testDb.transaction((tx) => sendNotificationOnce(key, send, tx));
		expect(first).toBe('sent');
		expect(second).toBe('duplicate');
		expect(calls).toBe(1);
		expect(await testDb.select().from(schema.notificationLogs)).toHaveLength(1);
	});

	it('ne journalise pas un échec et permet de retenter', async () => {
		let calls = 0;
		await expect(
			testDb.transaction((tx) =>
				sendNotificationOnce(
					key,
					async () => {
						calls++;
						throw new Error('SMTP indisponible');
					},
					tx
				)
			)
		).rejects.toThrow('SMTP');
		const retry = await testDb.transaction((tx) =>
			sendNotificationOnce(
				key,
				async () => {
					calls++;
				},
				tx
			)
		);
		expect(retry).toBe('sent');
		expect(calls).toBe(2);
		expect(await testDb.select().from(schema.notificationLogs)).toHaveLength(1);
	});

	it('déduplique deux envois concurrents', async () => {
		let calls = 0;
		const send = async () => {
			calls++;
			await new Promise((resolve) => setTimeout(resolve, 20));
		};
		const results = await Promise.all([
			testDb.transaction((tx) => sendNotificationOnce(key, send, tx)),
			testDb.transaction((tx) => sendNotificationOnce(key, send, tx))
		]);
		expect(results.sort()).toEqual(['duplicate', 'sent']);
		expect(calls).toBe(1);
		expect(await testDb.select().from(schema.notificationLogs)).toHaveLength(1);
	});
});

describe('relances de cotisation', () => {
	it('sélectionne les expirations à 30 jours et passées, avec le consentement et sans archive', async () => {
		const soon = await createMember('soon@example.fr', { membershipEndsAt: '2026-06-25' });
		await createMember('later@example.fr', { membershipEndsAt: '2026-07-25' });
		await createMember('no-consent@example.fr', {
			membershipEndsAt: '2026-06-25',
			consentEmail: false
		});
		await createMember('archived@example.fr', {
			membershipEndsAt: '2026-06-25',
			deletedAt: new Date()
		});
		await createMember('draft@example.fr', {
			membershipEndsAt: '2026-06-25',
			status: 'draft'
		});
		const expired = await createMember('expired@example.fr', { membershipEndsAt: '2026-06-14' });
		const fromMembership = await createMember('membership@example.fr', { membershipEndsAt: null });
		await testDb.insert(schema.memberships).values({
			memberId: fromMembership.id,
			amount: '10.00',
			startDate: '2025-06-20',
			endDate: '2026-06-20'
		});

		const recipients = await findMembershipReminderRecipients('2026-06-15', testDb);
		expect(new Set(recipients.map((recipient) => recipient.memberId))).toEqual(
			new Set([soon.id, expired.id, fromMembership.id])
		);
	});

	it('continue après un échec et déduplique les succès au run suivant', async () => {
		await createMember('good@example.fr', { membershipEndsAt: '2026-06-20' });
		await createMember('bad@example.fr', { membershipEndsAt: '2026-06-20' });
		const sender = async (email: string) => {
			if (email === 'bad@example.fr') throw new Error('SMTP refusé');
		};
		const first = await sendMembershipReminders(sender, {
			today: '2026-06-15',
			database: testDb
		});
		expect(first).toEqual({ candidates: 2, sent: 1, duplicates: 0, failed: 1 });
		const second = await sendMembershipReminders(sender, {
			today: '2026-06-15',
			database: testDb
		});
		expect(second).toEqual({ candidates: 2, sent: 0, duplicates: 1, failed: 1 });
		expect(await testDb.select().from(schema.notificationLogs)).toHaveLength(1);
	});
});
