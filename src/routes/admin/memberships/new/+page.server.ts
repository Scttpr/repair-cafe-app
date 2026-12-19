import { fail, redirect } from '@sveltejs/kit';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { assertAuthorized, authorize } from '$lib/server/guards';
import { canManageFinances } from '$lib/server/roles';
import { recordMembership } from '$lib/server/services/memberships';
import { getSetting } from '$lib/server/services/settings';
import { BusinessRuleError } from '$lib/server/services/errors';
import { recordAuditLog } from '$lib/server/audit';
import { membershipSchema } from '$lib/validation';
import { todayStr, addMonths } from '$lib/dates';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	assertAuthorized(locals.user, canManageFinances);
	const preselectedMember = url.searchParams.get('member');

	// Liste des membres actifs pour le select
	const activeMembers = await db
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			membershipEndsAt: schema.members.membershipEndsAt
		})
		.from(schema.members)
		.where(and(eq(schema.members.status, 'active'), isNull(schema.members.deletedAt)))
		.orderBy(schema.members.lastname, schema.members.firstname);

	const currentYear = new Date().getFullYear();
	const [defaultAmount, configuredDuration] = await Promise.all([
		getSetting('default_membership_amount', '10.00'),
		getSetting('default_membership_duration_months', '12')
	]);
	const parsedDuration = Number.parseInt(configuredDuration, 10);
	const defaultDurationMonths = Number.isInteger(parsedDuration) && parsedDuration > 0 ? parsedDuration : 12;
	const defaultStartDate = todayStr();

	return {
		activeMembers,
		preselectedMember: preselectedMember ? parseInt(preselectedMember, 10) : null,
		currentYear,
		defaultAmount,
		defaultDurationMonths,
		defaultStartDate,
		defaultEndDate: addMonths(defaultStartDate, defaultDurationMonths)
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const denied = authorize(locals.user, canManageFinances);
		if (denied) return denied;

		const formData = await request.formData();
		const raw = {
			memberId: formData.get('memberId')?.toString() || '',
			amount: formData.get('amount')?.toString() || '',
			startDate: formData.get('startDate')?.toString() || '',
			endDate: formData.get('endDate')?.toString() || '',
			paymentDate: formData.get('paymentDate')?.toString() || null,
			label: formData.get('label')?.toString().trim() || null,
			paymentMethod: formData.get('paymentMethod')?.toString() || null,
			notes: formData.get('notes')?.toString().trim() || null
		};

		const parsed = membershipSchema.safeParse(raw);
		if (!parsed.success) {
			return fail(400, { error: parsed.error.issues[0].message, values: raw });
		}

		const data = parsed.data;

		// Cotisation + mise à jour du membre : transaction portée par le service.
		try {
			await recordMembership({
				memberId: data.memberId,
				amount: data.amount,
				startDate: data.startDate,
				endDate: data.endDate,
				paymentDate: data.paymentDate || null,
				label: data.label || null,
				paymentMethod: data.paymentMethod,
				notes: data.notes
			});
			await recordAuditLog({
				actorUserId: locals.user!.id,
				action: 'membership.created',
				entityType: 'member',
				entityId: data.memberId
			});
		} catch (cause) {
			if (cause instanceof BusinessRuleError) {
				return fail(cause.status, { error: cause.message, values: raw });
			}
			throw cause;
		}

		redirect(303, `/admin/members/${data.memberId}`);
	}
};
