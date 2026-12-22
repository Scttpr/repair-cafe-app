import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized } from '$lib/server/guards';
import { parsePositiveInt } from '$lib/params';
import { addDays, appTimezone } from '$lib/dates';
import type { PageServerLoad } from './$types';

const PER_PAGE = 50;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Date ISO valide lue dans l'URL, sinon chaîne vide. */
function dateParam(value: string | null): string {
	if (!value || !ISO_DATE.test(value)) return '';
	return Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) ? '' : value;
}

export const load: PageServerLoad = async ({ url, locals }) => {
	assertAuthorized(locals.user);

	const action = url.searchParams.get('action') || '';
	const entityType = url.searchParams.get('entity') || '';
	const from = dateParam(url.searchParams.get('from'));
	const to = dateParam(url.searchParams.get('to'));
	const page = parsePositiveInt(url.searchParams.get('page'), 1);

	// Bornes de période : minuit local (fuseau applicatif) de `from` inclus
	// à minuit local du lendemain de `to` exclu.
	const startOfDay = (d: string) => sql`(${d}::date)::timestamp AT TIME ZONE ${appTimezone()}`;
	const conditions = [];
	if (action) conditions.push(eq(schema.auditLogs.action, action));
	if (entityType) conditions.push(eq(schema.auditLogs.entityType, entityType));
	if (from) conditions.push(gte(schema.auditLogs.createdAt, startOfDay(from)));
	if (to) conditions.push(lt(schema.auditLogs.createdAt, startOfDay(addDays(to, 1))));
	const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

	const [{ count: total }] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(schema.auditLogs)
		.where(whereClause);

	const logs = await db
		.select({
			id: schema.auditLogs.id,
			action: schema.auditLogs.action,
			entityType: schema.auditLogs.entityType,
			entityId: schema.auditLogs.entityId,
			metadata: schema.auditLogs.metadata,
			createdAt: schema.auditLogs.createdAt,
			actorName: schema.users.name,
			actorEmail: schema.users.email
		})
		.from(schema.auditLogs)
		.leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
		.where(whereClause)
		.orderBy(desc(schema.auditLogs.createdAt), desc(schema.auditLogs.id))
		.limit(PER_PAGE)
		.offset((page - 1) * PER_PAGE);

	// Valeurs distinctes pour alimenter les filtres
	const actions = await db
		.selectDistinct({ value: schema.auditLogs.action })
		.from(schema.auditLogs)
		.orderBy(schema.auditLogs.action);
	const entityTypes = await db
		.selectDistinct({ value: schema.auditLogs.entityType })
		.from(schema.auditLogs)
		.orderBy(schema.auditLogs.entityType);

	return {
		logs: logs.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })),
		total,
		page,
		perPage: PER_PAGE,
		totalPages: Math.max(1, Math.ceil(total / PER_PAGE)),
		filters: { action, entity: entityType, from, to },
		actions: actions.map((a) => a.value),
		entityTypes: entityTypes.map((e) => e.value)
	};
};
