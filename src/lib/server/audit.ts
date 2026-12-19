import { db, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';

export interface AuditLogInput {
	actorUserId?: number | null;
	action: string;
	entityType: string;
	entityId: number | string;
	metadata?: Record<string, unknown>;
}

/** Ajoute une entrée append-only. Ne jamais y mettre de données personnelles inutiles. */
export async function recordAuditLog(
	input: AuditLogInput,
	database: DbOrTx = db
): Promise<void> {
	await database.insert(schema.auditLogs).values({
		actorUserId: input.actorUserId ?? null,
		action: input.action,
		entityType: input.entityType,
		entityId: String(input.entityId),
		metadata: input.metadata ?? null
	});
}
