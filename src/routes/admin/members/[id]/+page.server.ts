import { error } from '@sveltejs/kit';
import { eq, desc } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const memberId = parseInt(params.id, 10);
	if (isNaN(memberId)) {
		error(404, 'Membre introuvable');
	}

	const [member] = await db
		.select()
		.from(schema.members)
		.where(eq(schema.members.id, memberId))
		.limit(1);

	if (!member) {
		error(404, 'Membre introuvable');
	}

	// Cotisations du membre
	const memberships = await db
		.select()
		.from(schema.memberships)
		.where(eq(schema.memberships.memberId, memberId))
		.orderBy(desc(schema.memberships.startDate));

	// Réparations du membre
	const repairs = await db
		.select({
			id: schema.repairs.id,
			objectDescription: schema.repairs.objectDescription,
			category: schema.repairs.category,
			result: schema.repairs.result,
			weightKg: schema.repairs.weightKg,
			co2SavedKg: schema.repairs.co2SavedKg,
			createdAt: schema.repairs.createdAt,
			sessionDate: schema.sessions.date
		})
		.from(schema.repairs)
		.leftJoin(schema.sessions, eq(schema.repairs.sessionId, schema.sessions.id))
		.where(eq(schema.repairs.memberId, memberId))
		.orderBy(desc(schema.repairs.createdAt));

	// Participations aux séances
	const attendances = await db
		.select({
			id: schema.attendances.id,
			role: schema.attendances.role,
			sessionDate: schema.sessions.date,
			sessionLocation: schema.sessions.location
		})
		.from(schema.attendances)
		.innerJoin(schema.sessions, eq(schema.attendances.sessionId, schema.sessions.id))
		.where(eq(schema.attendances.memberId, memberId))
		.orderBy(desc(schema.sessions.date));

	// Dons du membre
	const donations = await db
		.select()
		.from(schema.donations)
		.where(eq(schema.donations.memberId, memberId))
		.orderBy(desc(schema.donations.donationDate));

	// Totaux
	const totalMemberships = memberships.reduce((s, m) => s + parseFloat(m.amount), 0);
	const totalDonations = donations.reduce((s, d) => s + parseFloat(d.amount), 0);
	const totalWeight = repairs.reduce((s, r) => s + parseFloat(r.weightKg || '0'), 0);
	const totalCo2 = repairs.reduce((s, r) => s + parseFloat(r.co2SavedKg || '0'), 0);

	return {
		member,
		memberships,
		repairs,
		attendances,
		donations,
		totals: {
			memberships: totalMemberships,
			donations: totalDonations,
			weight: totalWeight,
			co2: totalCo2
		}
	};
};
