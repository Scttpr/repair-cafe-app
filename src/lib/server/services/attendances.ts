import { eq, sql } from 'drizzle-orm';
import { db, type DbOrTx } from '$lib/server/db';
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
	const capacity = await getCapacity(input.sessionId, database);
	if (!capacity.exists) {
		return { ok: false, error: 'Séance introuvable' };
	}
	if (capacity.type === 'training' && capacity.isFull) {
		return { ok: false, error: 'Formation complète — jauge atteinte' };
	}

	await database
		.insert(schema.attendances)
		.values({
			sessionId: input.sessionId,
			memberId: input.memberId,
			role: input.role || null,
			notes: input.notes || null
		})
		.onConflictDoNothing();

	return { ok: true };
}

/** Désinscrit un membre d'une séance (supprime la participation). */
export async function unregisterAttendance(attendanceId: number, database: DbOrTx = db): Promise<void> {
	await database.delete(schema.attendances).where(eq(schema.attendances.id, attendanceId));
}
