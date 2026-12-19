import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';

export interface CapacityInfo {
	exists: boolean;
	type: 'repair' | 'training' | 'meeting' | 'other' | null;
	maxParticipants: number | null;
	registeredCount: number;
	isFull: boolean;
}

/**
 * État de capacité d'une séance : existence, type, jauge et nombre
 * d'inscrits. Utilisé avant toute inscription (formation ou permanence).
 */
export async function getCapacity(sessionId: number, database: DbOrTx = db): Promise<CapacityInfo> {
	const [session] = await database
		.select({
			type: schema.sessions.type,
			maxParticipants: schema.sessions.maxParticipants
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1);

	if (!session) {
		return { exists: false, type: null, maxParticipants: null, registeredCount: 0, isFull: false };
	}

	const [count] = await database
		.select({ count: sql<number>`count(*)::int` })
		.from(schema.attendances)
		.where(eq(schema.attendances.sessionId, sessionId));

	const registeredCount = count.count;
	return {
		exists: true,
		type: session.type,
		maxParticipants: session.maxParticipants,
		registeredCount,
		isFull: session.maxParticipants !== null && registeredCount >= session.maxParticipants
	};
}

export interface RegisterAttendanceInput {
	sessionId: number;
	memberId: number;
	role?: string | null;
	notes?: string | null;
	expectedType?: 'repair' | 'training';
}

/**
 * Inscrit un membre à une séance (presence / participation), avec contrôle
 * de jauge pour les formations. En cas de jauge atteinte, retourne une
 * erreur métier sans rien écrire.
 *
 * Partagé par la gestion admin des formations et l'inscription publique.
 */
export async function registerAttendance(
	input: RegisterAttendanceInput,
	database: DbOrTx = db
): Promise<{ ok: true } | { ok: false; error: string }> {
	return withTransaction(database, async (tx) => {
		// Le verrou sur la séance sérialise les inscriptions concurrentes : le
		// comptage et l'insertion ne peuvent plus franchir la jauge ensemble.
		const [session] = await tx
			.select({
				type: schema.sessions.type,
				maxParticipants: schema.sessions.maxParticipants
			})
			.from(schema.sessions)
			.where(eq(schema.sessions.id, input.sessionId))
			.limit(1)
			.for('update');
		if (!session) return { ok: false as const, error: 'Séance introuvable' };
		if (input.expectedType && session.type !== input.expectedType) {
			return { ok: false as const, error: 'Type de séance invalide' };
		}

		const [member] = await tx
			.select({ id: schema.members.id })
			.from(schema.members)
			.where(and(eq(schema.members.id, input.memberId), isNull(schema.members.deletedAt)))
			.limit(1);
		if (!member) return { ok: false as const, error: 'Membre introuvable ou archivé' };

		const [existingAttendance] = await tx
			.select({ id: schema.attendances.id })
			.from(schema.attendances)
			.where(
				and(
					eq(schema.attendances.sessionId, input.sessionId),
					eq(schema.attendances.memberId, input.memberId)
				)
			)
			.limit(1);
		if (existingAttendance) return { ok: true as const };

		if (session.type === 'training' && session.maxParticipants !== null) {
			const [count] = await tx
				.select({ count: sql<number>`count(*)::int` })
				.from(schema.attendances)
				.where(eq(schema.attendances.sessionId, input.sessionId));
			if (count.count >= session.maxParticipants) {
				return { ok: false as const, error: 'Formation complète — jauge atteinte' };
			}
		}

		await tx
			.insert(schema.attendances)
			.values({
				sessionId: input.sessionId,
				memberId: input.memberId,
				role: input.role || null,
				notes: input.notes || null
			})
			.onConflictDoNothing();

		return { ok: true as const };
	});
}

/** Désinscrit une participation, éventuellement scopée à une séance. */
export async function unregisterAttendance(
	attendanceId: number,
	database: DbOrTx = db,
	sessionId?: number
): Promise<boolean> {
	const rows = await database
		.delete(schema.attendances)
		.where(
			and(
				eq(schema.attendances.id, attendanceId),
				sessionId === undefined ? undefined : eq(schema.attendances.sessionId, sessionId)
			)
		)
		.returning({ id: schema.attendances.id });
	return rows.length > 0;
}
