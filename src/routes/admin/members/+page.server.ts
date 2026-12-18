import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { desc, asc, ilike, or, eq, sql, and } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const search = url.searchParams.get('q') || '';
	const status = url.searchParams.get('status') || '';
	const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10));
	const perPage = 25;
	const offset = (page - 1) * perPage;

	// Construction de la requête avec filtres
	const conditions = [];

	if (search) {
		conditions.push(
			or(
				ilike(schema.members.firstname, `%${search}%`),
				ilike(schema.members.lastname, `%${search}%`),
				ilike(schema.members.email, `%${search}%`)
			)
		);
	}

	if (status && ['active', 'draft', 'resigned'].includes(status)) {
		conditions.push(eq(schema.members.status, status as 'active' | 'draft' | 'resigned'));
	}

	const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

	// Compte total pour pagination
	const [countResult] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(schema.members)
		.where(whereClause);
	const total = countResult.count;

	// Membres paginés
	const membersList = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			email: schema.members.email,
			phoneMobile: schema.members.phoneMobile,
			status: schema.members.status,
			role: schema.members.role,
			membershipEndsAt: schema.members.membershipEndsAt,
			town: schema.members.town
		})
		.from(schema.members)
		.where(whereClause)
		.orderBy(asc(schema.members.lastname), asc(schema.members.firstname))
		.limit(perPage)
		.offset(offset);

	// Stats rapides
	const [stats] = await db
		.select({
			active: sql<number>`count(*) filter (where ${schema.members.status} = 'active')::int`,
			draft: sql<number>`count(*) filter (where ${schema.members.status} = 'draft')::int`,
			resigned: sql<number>`count(*) filter (where ${schema.members.status} = 'resigned')::int`
		})
		.from(schema.members);

	return {
		members: membersList,
		total,
		page,
		perPage,
		totalPages: Math.ceil(total / perPage),
		search,
		status,
		stats
	};
};
