import { dev } from '$app/environment';
// Valide la configuration (SMTP_HOST obligatoire en production) dès le démarrage.
import '$lib/server/config';
import {
	encodeBase32LowerCaseNoPadding,
	encodeHexLowerCase
} from '@oslojs/encoding';
import { sha256 } from '@oslojs/crypto/sha2';
import { eq, and, gt, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import type { RequestEvent } from '@sveltejs/kit';

const DAY_IN_MS = 1000 * 60 * 60 * 24;
/** Durée de vie d'une session (et du cookie associé). */
export const SESSION_DURATION = DAY_IN_MS * 30; // 30 jours
const MAGIC_LINK_DURATION = 1000 * 60 * 15; // 15 minutes

// ---------------------------------------------------------------------------
// Session management
// ---------------------------------------------------------------------------

export function generateSessionToken(): string {
	const bytes = new Uint8Array(20);
	crypto.getRandomValues(bytes);
	return encodeBase32LowerCaseNoPadding(bytes);
}

export async function createSession(token: string, userId: number): Promise<void> {
	const sessionId = encodeHexLowerCase(sha256(new TextEncoder().encode(token)));
	const expiresAt = new Date(Date.now() + SESSION_DURATION);

	await db.insert(schema.authSessions).values({
		id: sessionId,
		userId,
		expiresAt
	});
}

export async function validateSessionToken(token: string) {
	const sessionId = encodeHexLowerCase(sha256(new TextEncoder().encode(token)));

	const result = await db
		.select({
			user: schema.users,
			session: schema.authSessions
		})
		.from(schema.authSessions)
		.innerJoin(schema.users, eq(schema.authSessions.userId, schema.users.id))
		.where(
			and(
				eq(schema.authSessions.id, sessionId),
				gt(schema.authSessions.expiresAt, new Date()),
				eq(schema.users.active, true)
			)
		)
		.limit(1);

	if (result.length < 1) {
		return { session: null, user: null };
	}

	const { user, session } = result[0];

	// Extend session if less than halfway through
	const timeUntilExpiry = session.expiresAt.getTime() - Date.now();
	if (timeUntilExpiry < SESSION_DURATION / 2) {
		session.expiresAt = new Date(Date.now() + SESSION_DURATION);
		await db
			.update(schema.authSessions)
			.set({ expiresAt: session.expiresAt })
			.where(eq(schema.authSessions.id, session.id));
	}

	return { session, user };
}

export async function invalidateSession(sessionId: string): Promise<void> {
	await db.delete(schema.authSessions).where(eq(schema.authSessions.id, sessionId));
}

export function setSessionTokenCookie(
	cookies: RequestEvent['cookies'],
	token: string,
	expiresAt: Date
): void {
	cookies.set('session', token, {
		expires: expiresAt,
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev
	});
}

export function deleteSessionTokenCookie(cookies: RequestEvent['cookies']): void {
	cookies.set('session', '', {
		maxAge: 0,
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev
	});
}

// ---------------------------------------------------------------------------
// Magic links
// ---------------------------------------------------------------------------

function generateMagicLinkToken(): string {
	const bytes = new Uint8Array(32);
	crypto.getRandomValues(bytes);
	return encodeBase32LowerCaseNoPadding(bytes);
}

export async function createMagicLink(email: string, userId: number | null): Promise<string> {
	const token = generateMagicLinkToken();
	const tokenHash = encodeHexLowerCase(sha256(new TextEncoder().encode(token)));
	const expiresAt = new Date(Date.now() + MAGIC_LINK_DURATION);
	const normalizedEmail = email.trim().toLowerCase();

	// Invalider les anciens tokens non utilisés pour cet email
	await db
		.update(schema.magicLinks)
		.set({ usedAt: new Date() })
		.where(
			and(eq(schema.magicLinks.email, normalizedEmail), isNull(schema.magicLinks.usedAt))
		);

	await db.insert(schema.magicLinks).values({
		email: normalizedEmail,
		tokenHash,
		userId,
		expiresAt
	});

	return token;
}

/**
 * Vérifie qu'un lien magique est valide (existant, non expiré, non utilisé)
 * SANS le consommer : sert à la page de confirmation, que les scanners de
 * liens des messageries peuvent ouvrir sans invalider la connexion.
 */
export async function peekMagicLink(token: string) {
	const tokenHash = encodeHexLowerCase(sha256(new TextEncoder().encode(token)));
	const [magicLink] = await db
		.select()
		.from(schema.magicLinks)
		.where(
			and(
				eq(schema.magicLinks.tokenHash, tokenHash),
				gt(schema.magicLinks.expiresAt, new Date()),
				isNull(schema.magicLinks.usedAt)
			)
		)
		.limit(1);
	return magicLink ?? null;
}

/** Valide ET consomme un lien magique (usage unique). */
export async function validateMagicLink(token: string) {
	const tokenHash = encodeHexLowerCase(sha256(new TextEncoder().encode(token)));

	// Consommation atomique : deux soumissions simultanées ne peuvent pas
	// toutes deux obtenir le lien (le second UPDATE ne trouve plus usedAt null).
	const [magicLink] = await db
		.update(schema.magicLinks)
		.set({ usedAt: new Date() })
		.where(
			and(
				eq(schema.magicLinks.tokenHash, tokenHash),
				gt(schema.magicLinks.expiresAt, new Date()),
				isNull(schema.magicLinks.usedAt)
			)
		)
		.returning();

	return magicLink ?? null;
}
