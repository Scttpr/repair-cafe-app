import type { User, authSessions } from '$lib/server/db/schema';

type AuthSession = typeof authSessions.$inferSelect;

declare global {
	namespace App {
		interface Locals {
			user: User | null;
			session: AuthSession | null;
		}
	}
}

export {};
