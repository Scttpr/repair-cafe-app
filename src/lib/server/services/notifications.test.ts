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
	it('sélectionne les expirations à 30 jours et passées de moins de 60 jours, avec le consentement et sans archive', async () => {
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
		await createMember('ancient@example.fr', { membershipEndsAt: '2024-01-01' });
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

	it('applique les bornes des fenêtres (J+30, J-60 inclus ; J+31, J-61 exclus)', async () => {
		const edges = {
			before: await createMember('b@example.fr', { membershipEndsAt: '2026-07-15' }),
			today: await createMember('t@example.fr', { membershipEndsAt: '2026-06-15' }),
			after: await createMember('a@example.fr', { membershipEndsAt: '2026-04-16' })
		};
		await createMember('too-far@example.fr', { membershipEndsAt: '2026-07-16' });
		await createMember('too-old@example.fr', { membershipEndsAt: '2026-04-15' });
		const recipients = await findMembershipReminderRecipients('2026-06-15', testDb);
		expect(new Map(recipients.map((r) => [r.memberId, r.type]))).toEqual(
			new Map([
				[edges.before.id, 'membership_reminder_before'],
				[edges.today.id, 'membership_reminder_before'],
				[edges.after.id, 'membership_reminder_after']
			])
		);
	});

	it('utilise la fin effective la plus tardive (fiche ou cotisations)', async () => {
		const member = await createMember('renewed@example.fr', { membershipEndsAt: '2026-05-01' });
		await testDb.insert(schema.memberships).values([
			{ memberId: member.id, amount: '10.00', startDate: '2025-01-01', endDate: '2026-01-01' },
			{ memberId: member.id, amount: '10.00', startDate: '2026-01-01', endDate: '2027-01-01' }
		]);
		expect(await findMembershipReminderRecipients('2026-06-15', testDb)).toEqual([]);
	});

	it('déduplique séparément avant et après expiration pour une même période', async () => {
		await createMember('m@example.fr', { membershipEndsAt: '2026-06-20' });
		const sender = async () => {};
		const before = await sendMembershipReminders(sender, { today: '2026-06-15', database: testDb });
		expect(before.sent).toBe(1);
		// Même période, mais désormais expirée : seconde relance distincte.
		const after = await sendMembershipReminders(sender, { today: '2026-06-25', database: testDb });
		expect(after).toEqual({ candidates: 1, sent: 1, duplicates: 0, failed: 0 });
		const again = await sendMembershipReminders(sender, { today: '2026-06-26', database: testDb });
		expect(again).toEqual({ candidates: 1, sent: 0, duplicates: 1, failed: 0 });
		const types = (await testDb.select().from(schema.notificationLogs)).map((l) => l.type).sort();
		expect(types).toEqual(['membership_reminder_after', 'membership_reminder_before']);
	});

	it('ne renvoie pas la relance « before » si un ancien log membership_reminder existe', async () => {
		const member = await createMember('old@example.fr', { membershipEndsAt: '2026-06-20' });
		await testDb.insert(schema.notificationLogs).values({
			type: 'membership_reminder',
			entityType: 'member',
			entityId: String(member.id),
			period: '2026-06-20'
		});
		let calls = 0;
		const sender = async () => {
			calls++;
		};
		const before = await sendMembershipReminders(sender, { today: '2026-06-15', database: testDb });
		expect(before).toEqual({ candidates: 1, sent: 0, duplicates: 1, failed: 0 });
		// Après expiration, la relance « after » reste envoyée.
		const after = await sendMembershipReminders(sender, { today: '2026-06-25', database: testDb });
		expect(after.sent).toBe(1);
		expect(calls).toBe(1);
	});

	it('ne relance plus au-delà de 60 jours d’expiration', async () => {
		await createMember('lapsed@example.fr', { membershipEndsAt: '2026-04-01' });
		const result = await sendMembershipReminders(async () => {}, {
			today: '2026-06-15',
			database: testDb
		});
		expect(result).toEqual({ candidates: 0, sent: 0, duplicates: 0, failed: 0 });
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
