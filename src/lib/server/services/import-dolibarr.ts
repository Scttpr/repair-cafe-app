import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { getSetting } from './settings';

export interface MigratedMember {
	old_dolibarr_id: number;
	civility: 'mr' | 'mme' | 'mlle' | null;
	firstname: string | null;
	lastname: string | null;
	email: string | null;
	phone_mobile: string | null;
	phone_perso: string | null;
	address: string | null;
	zip: string | null;
	town: string | null;
	country_code: string;
	status: 'active' | 'draft' | 'resigned';
	/** Présent dans les exports Dolibarr, ignoré à l'import (colonne supprimée). */
	member_type?: string;
	provenance: string | null;
	secteur_geo: string | null;
	consent_sms: boolean;
	consent_email: boolean;
	membership_ends_at: string | null;
	created_at: string | null;
	validated_at: string | null;
	updated_at: string | null;
}

export interface MigratedMembership {
	old_dolibarr_id: number;
	old_member_id: number | null;
	amount: number | null;
	start_date: string | null;
	end_date: string | null;
	payment_date: string | null;
	label: string | null;
	year: number | null;
	created_at: string | null;
}

export interface MigratedRepair {
	old_dolibarr_id: number;
	old_member_id: number | null;
	session_date: string | null;
	session_time: string | null;
	object_description: string | null;
	category: string | null;
	breakage_description: string | null;
	result: string | null;
	resolution_notes: string | null;
	weight_kg: number | null;
	co2_saved_kg: number | null;
	repairer_ref: string | null;
	label: string | null;
	notes: string | null;
	location: string | null;
	created_at: string | null;
}

export interface DolibarrImportData {
	members: MigratedMember[];
	memberships: MigratedMembership[];
	repairs: MigratedRepair[];
}

export interface ImportCounter {
	inserted: number;
	existing: number;
	skipped: number;
}

interface DolibarrImportResult {
	members: ImportCounter;
	memberships: ImportCounter;
	sessions: ImportCounter;
	repairs: ImportCounter;
}

const counter = (): ImportCounter => ({ inserted: 0, existing: 0, skipped: 0 });
const validId = (value: number | null): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value > 0;
const validDate = (value: string | null): value is string => {
	if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const validTime = (value: string | null): boolean =>
	value === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

function timestamp(value: string | null): Date | undefined {
	if (!value) return undefined;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) throw new Error(`Horodatage invalide : ${value}`);
	return date;
}

function optionalDecimal(value: number | null, positive = false): string | null {
	if (value === null) return null;
	if (!Number.isFinite(value) || (positive ? value <= 0 : value < 0)) {
		throw new Error(`Montant invalide : ${value}`);
	}
	return value.toString();
}

interface SessionGroup {
	key: string;
	date: string;
	startTime: string | null;
	location: string | null;
}

function sessionGroup(
	repair: MigratedRepair,
	defaultLocation: string
): SessionGroup | null {
	if (!repair.session_date) return null;
	const startTime = repair.session_time || null;
	const location = repair.location?.trim() || defaultLocation || null;
	return {
		key: JSON.stringify([repair.session_date, startTime, location]),
		date: repair.session_date,
		startTime,
		location
	};
}

/**
 * Importe un instantané Dolibarr dans une transaction. Les identifiants
 * old_dolibarr_id servent de clés idempotentes et sont récupérés même lorsque
 * les lignes existent déjà en base.
 */
export async function importDolibarrData(
	data: DolibarrImportData,
	database: DbOrTx = db
): Promise<DolibarrImportResult> {
	return withTransaction(database, async (tx) => {
		const result: DolibarrImportResult = {
			members: counter(),
			memberships: counter(),
			sessions: counter(),
			repairs: counter()
		};
		const memberIdMap = new Map<number, number>();
		const existingMembers = await tx
			.select({ id: schema.members.id, oldId: schema.members.oldDolibarrId })
			.from(schema.members)
			.where(isNotNull(schema.members.oldDolibarrId));
		for (const member of existingMembers) {
			if (member.oldId !== null) memberIdMap.set(member.oldId, member.id);
		}

		// 1. Membres
		for (const member of data.members) {
			if (
				!validId(member.old_dolibarr_id) ||
				!member.firstname?.trim() ||
				!member.lastname?.trim() ||
				!['active', 'draft', 'resigned'].includes(member.status) ||
				(membershipDateInvalid(member.membership_ends_at))
			) {
				result.members.skipped++;
				continue;
			}
			const knownId = memberIdMap.get(member.old_dolibarr_id);
			if (knownId) {
				result.members.existing++;
				continue;
			}
			const [inserted] = await tx
				.insert(schema.members)
				.values({
					oldDolibarrId: member.old_dolibarr_id,
					civility: member.civility,
					firstname: member.firstname.trim(),
					lastname: member.lastname.trim(),
					email: member.email?.trim().toLowerCase() || null,
					phoneMobile: member.phone_mobile,
					phonePerso: member.phone_perso,
					address: member.address,
					zip: member.zip,
					town: member.town,
					countryCode: member.country_code || 'FR',
					status: member.status,
					provenance: member.provenance,
					secteurGeo: member.secteur_geo,
					consentSms: member.consent_sms ?? false,
					consentEmail: member.consent_email ?? false,
					membershipEndsAt: member.membership_ends_at,
					createdAt: timestamp(member.created_at),
					validatedAt: timestamp(member.validated_at),
					updatedAt: timestamp(member.updated_at)
				})
				.onConflictDoNothing()
				.returning({ id: schema.members.id });
			if (inserted) {
				memberIdMap.set(member.old_dolibarr_id, inserted.id);
				result.members.inserted++;
				continue;
			}
			const [concurrent] = await tx
				.select({ id: schema.members.id })
				.from(schema.members)
				.where(eq(schema.members.oldDolibarrId, member.old_dolibarr_id))
				.limit(1);
			if (!concurrent) {
				throw new Error(
					`Conflit d'email ou d'identifiant pour le membre Dolibarr ${member.old_dolibarr_id}`
				);
			}
			memberIdMap.set(member.old_dolibarr_id, concurrent.id);
			result.members.existing++;
		}

		async function resolveMember(oldId: number | null): Promise<number | null> {
			if (oldId === null) return null;
			const known = memberIdMap.get(oldId);
			if (known) return known;
			const [member] = await tx
				.select({ id: schema.members.id })
				.from(schema.members)
				.where(eq(schema.members.oldDolibarrId, oldId))
				.limit(1);
			if (member) memberIdMap.set(oldId, member.id);
			return member?.id ?? null;
		}

		// 2. Cotisations
		for (const membership of data.memberships) {
			if (
				!validId(membership.old_dolibarr_id) ||
				!validId(membership.old_member_id) ||
				!validDate(membership.start_date) ||
				!validDate(membership.end_date) ||
				membership.end_date <= membership.start_date ||
				membership.amount === null ||
				!Number.isFinite(membership.amount) ||
				membership.amount <= 0 ||
				(membership.payment_date !== null && !validDate(membership.payment_date))
			) {
				result.memberships.skipped++;
				continue;
			}
			const memberId = await resolveMember(membership.old_member_id);
			if (!memberId) {
				result.memberships.skipped++;
				continue;
			}
			const [inserted] = await tx
				.insert(schema.memberships)
				.values({
					oldDolibarrId: membership.old_dolibarr_id,
					memberId,
					amount: optionalDecimal(membership.amount, true)!,
					startDate: membership.start_date,
					endDate: membership.end_date,
					paymentDate: membership.payment_date,
					label: membership.label,
					year: membership.year,
					createdAt: timestamp(membership.created_at)
				})
				.onConflictDoNothing()
				.returning({ id: schema.memberships.id });
			if (inserted) result.memberships.inserted++;
			else result.memberships.existing++;
		}

		// 3. Réparations valides et séances reconstituées
		const validRepairs = data.repairs.filter((repair) => {
			const valid =
				validId(repair.old_dolibarr_id) &&
				Boolean(repair.object_description?.trim()) &&
				(repair.session_date === null || validDate(repair.session_date)) &&
				validTime(repair.session_time) &&
				(repair.weight_kg === null || (Number.isFinite(repair.weight_kg) && repair.weight_kg >= 0)) &&
				(repair.co2_saved_kg === null ||
					(Number.isFinite(repair.co2_saved_kg) && repair.co2_saved_kg >= 0));
			if (!valid) result.repairs.skipped++;
			return valid;
		});
		const defaultLocation = await getSetting('default_session_location', '', tx);
		const groups = new Map<string, SessionGroup>();
		for (const repair of validRepairs) {
			const group = sessionGroup(repair, defaultLocation);
			if (group && !groups.has(group.key)) groups.set(group.key, group);
		}
		const sessionIdMap = new Map<string, number>();
		for (const group of groups.values()) {
			// Sérialise deux imports qui reconstitueraient la même séance.
			await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${group.key}))`);
			const [existing] = await tx
				.select({ id: schema.sessions.id })
				.from(schema.sessions)
				.where(
					and(
						eq(schema.sessions.type, 'repair'),
						eq(schema.sessions.date, group.date),
						sql`${schema.sessions.startTime} IS NOT DISTINCT FROM ${group.startTime}`,
						sql`${schema.sessions.location} IS NOT DISTINCT FROM ${group.location}`
					)
				)
				.limit(1);
			if (existing) {
				sessionIdMap.set(group.key, existing.id);
				result.sessions.existing++;
				continue;
			}
			const [inserted] = await tx
				.insert(schema.sessions)
				.values({
					type: 'repair',
					date: group.date,
					startTime: group.startTime,
					location: group.location,
					label: `Import Dolibarr — ${group.date}`
				})
				.returning({ id: schema.sessions.id });
			sessionIdMap.set(group.key, inserted.id);
			result.sessions.inserted++;
		}

		// 4. Réparations
		const resultMap: Record<string, 'repaired' | 'unrepairable' | 'in_progress' | 'abandoned' | 'pending_parts'> = {
			repaired: 'repaired',
			unrepairable: 'unrepairable',
			in_progress: 'in_progress',
			abandoned: 'abandoned',
			pending_parts: 'pending_parts'
		};
		for (const repair of validRepairs) {
			const memberId = await resolveMember(repair.old_member_id);
			if (repair.old_member_id !== null && !memberId) {
				result.repairs.skipped++;
				continue;
			}
			const group = sessionGroup(repair, defaultLocation);
			const [inserted] = await tx
				.insert(schema.repairs)
				.values({
					oldDolibarrId: repair.old_dolibarr_id,
					memberId,
					sessionId: group ? sessionIdMap.get(group.key) : null,
					objectDescription: repair.object_description!.trim(),
					category: repair.category,
					breakageDescription: repair.breakage_description,
					result: repair.result ? resultMap[repair.result] ?? null : null,
					resolutionNotes: repair.resolution_notes,
					weightKg: optionalDecimal(repair.weight_kg),
					co2SavedKg: optionalDecimal(repair.co2_saved_kg),
					repairerName: repair.repairer_ref,
					notes: repair.notes,
					createdAt: timestamp(repair.created_at),
					updatedAt: timestamp(repair.created_at)
				})
				.onConflictDoNothing()
				.returning({ id: schema.repairs.id });
			if (inserted) result.repairs.inserted++;
			else result.repairs.existing++;
		}

		return result;
	});
}

function membershipDateInvalid(value: string | null): boolean {
	return value !== null && !validDate(value);
}
