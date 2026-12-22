import { and, asc, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import type { donationSchema } from '$lib/validation';
import { recordAuditLog } from '$lib/server/audit';
import { BusinessRuleError } from './errors';

export type DonationInput = z.output<typeof donationSchema>;

const RECEIPT_ISSUED_ERROR =
	'Un reçu fiscal a été émis pour ce don : il n’est plus modifiable. Annulez le reçu puis dupliquez le don pour le corriger.';

/** Colonnes du don écrites depuis le formulaire (création et édition). */
function donationValues(input: DonationInput) {
	return {
		memberId: input.memberId || null,
		donorFirstname: input.donorFirstname,
		donorLastname: input.donorLastname.toUpperCase(),
		donorEmail: input.donorEmail || null,
		donorAddress: input.donorAddress || null,
		donorZip: input.donorZip || null,
		donorTown: input.donorTown || null,
		amount: input.amount.toString(),
		donationDate: input.donationDate,
		paymentMethod: input.paymentMethod || null,
		notes: input.notes || null
	};
}

async function assertMemberUsable(tx: DbOrTx, memberId: number | null | undefined): Promise<void> {
	if (!memberId) return;
	const [member] = await tx
		.select({ id: schema.members.id })
		.from(schema.members)
		.where(and(eq(schema.members.id, memberId), isNull(schema.members.deletedAt)))
		.limit(1);
	if (!member) throw new BusinessRuleError('Membre introuvable ou archivé', 404);
}

/** Enregistre un don (audit `donation.created`). */
export async function createDonation(
	input: DonationInput,
	actorUserId: number | null,
	database: DbOrTx = db
): Promise<{ id: number }> {
	return withTransaction(database, async (tx) => {
		await assertMemberUsable(tx, input.memberId);
		const [donation] = await tx
			.insert(schema.donations)
			.values(donationValues(input))
			.returning({ id: schema.donations.id });
		await recordAuditLog(
			{
				actorUserId,
				action: 'donation.created',
				entityType: 'donation',
				entityId: donation.id,
				metadata: { memberId: input.memberId ?? null }
			},
			tx
		);
		return donation;
	});
}

/** Verrouille un don et refuse toute écriture une fois le reçu émis. */
async function lockEditableDonation(tx: DbOrTx, id: number) {
	const [donation] = await tx
		.select()
		.from(schema.donations)
		.where(eq(schema.donations.id, id))
		.limit(1)
		.for('update');
	if (!donation) throw new BusinessRuleError('Don introuvable', 404);
	if (donation.cerfaNumber !== null) throw new BusinessRuleError(RECEIPT_ISSUED_ERROR, 409);
	return donation;
}

/** Modifie un don tant qu'aucun reçu n'est émis (audit `donation.updated`). */
export async function updateDonation(
	id: number,
	input: DonationInput,
	actorUserId: number | null,
	database: DbOrTx = db
): Promise<void> {
	await withTransaction(database, async (tx) => {
		await lockEditableDonation(tx, id);
		await assertMemberUsable(tx, input.memberId);
		await tx.update(schema.donations).set(donationValues(input)).where(eq(schema.donations.id, id));
		await recordAuditLog(
			{ actorUserId, action: 'donation.updated', entityType: 'donation', entityId: id },
			tx
		);
	});
}

/** Supprime un don tant qu'aucun reçu n'est émis (audit `donation.deleted`). */
export async function deleteDonation(
	id: number,
	actorUserId: number | null,
	database: DbOrTx = db
): Promise<void> {
	await withTransaction(database, async (tx) => {
		const donation = await lockEditableDonation(tx, id);
		await tx.delete(schema.donations).where(eq(schema.donations.id, id));
		await recordAuditLog(
			{
				actorUserId,
				action: 'donation.deleted',
				entityType: 'donation',
				entityId: id,
				metadata: { amount: donation.amount, donationDate: donation.donationDate }
			},
			tx
		);
	});
}

export interface DonationYearStat {
	year: number;
	count: number;
	total: number;
	withCerfa: number;
}

/**
 * Statistiques de dons par année (plus récente d'abord). Les dons dont le
 * reçu est annulé sont exclus des comptes et des totaux.
 */
export async function getDonationYearStats(database: DbOrTx = db): Promise<DonationYearStat[]> {
	const rows = await database
		.select({
			year: sql<number>`extract(year from ${schema.donations.donationDate}::date)::int`,
			count: sql<number>`count(*)::int`,
			total: sql<string>`coalesce(sum(${schema.donations.amount}), 0)::text`,
			withCerfa: sql<number>`count(*) filter (where ${schema.donations.cerfaNumber} is not null)::int`
		})
		.from(schema.donations)
		.where(isNull(schema.donations.cancelledAt))
		.groupBy(sql`extract(year from ${schema.donations.donationDate}::date)`)
		.orderBy(sql`extract(year from ${schema.donations.donationDate}::date) desc`);
	return rows.map((r) => ({
		year: r.year,
		count: r.count,
		total: parseFloat(r.total),
		withCerfa: r.withCerfa
	}));
}

/**
 * Membres proposables comme donateurs (non archivés), avec l'adresse de leur
 * dernier don pour pré-remplir le formulaire : la fiche membre ne conserve
 * pas d'adresse postale, seul le don (reçu fiscal) en porte une.
 */
export async function listDonorMembers(database: DbOrTx = db) {
	const lastAddress = database
		.selectDistinctOn([schema.donations.memberId], {
			memberId: schema.donations.memberId,
			address: schema.donations.donorAddress,
			zip: schema.donations.donorZip,
			town: schema.donations.donorTown
		})
		.from(schema.donations)
		.where(and(isNotNull(schema.donations.memberId), isNotNull(schema.donations.donorAddress)))
		.orderBy(
			schema.donations.memberId,
			desc(schema.donations.donationDate),
			desc(schema.donations.id)
		)
		.as('last_address');

	return database
		.select({
			id: schema.members.id,
			firstname: schema.members.firstname,
			lastname: schema.members.lastname,
			email: schema.members.email,
			address: lastAddress.address,
			zip: lastAddress.zip,
			town: sql<string | null>`coalesce(${lastAddress.town}, ${schema.members.town})`,
			status: schema.members.status
		})
		.from(schema.members)
		.leftJoin(lastAddress, eq(lastAddress.memberId, schema.members.id))
		.where(isNull(schema.members.deletedAt))
		.orderBy(asc(schema.members.lastname), asc(schema.members.firstname));
}
