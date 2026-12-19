/**
 * Génération de reçus fiscaux (CERFA) pour les dons.
 *
 * Le reçu fiscal cerfa 11580*03 est le formulaire officiel pour les dons
 * aux associations ouvrant droit à réduction d'impôt (66%).
 *
 * On génère un PDF pré-rempli avec pdf-lib, avec un numéro de registre
 * séquentiel par année (obligation légale de traçabilité).
 */

import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { db, withTransaction, type DbOrTx } from '$lib/server/db';
import * as schema from '$lib/server/db/schema';
import { formatCurrency, formatDate, formatCerfaRef, cerfaFilename } from '$lib/format';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { recordAuditLog } from '$lib/server/audit';

/**
 * Nettoie une chaîne pour l'encodage WinAnsi utilisé par les polices PDF
 * standard. Intl.NumberFormat fr-FR produit une espace fine insécable
 * (U+202F) avant le symbole €, que WinAnsi ne sait pas encoder.
 */
function sanitizeForPdf(text: string): string {
	return text
		.replace(/[\u202F\u00A0]/g, ' ') // espaces insécables → espace normale
		.replace(/[\u2018\u2019]/g, "'") // apostrophes typographiques → apostrophe droite
		.replace(/[\u201C\u201D]/g, '"'); // guillemets typographiques → guillemets droits
}

export interface CerfaData {
	// Association
	assocName: string;
	assocLegalName: string;
	assocAddress: string;
	assocZip: string;
	assocTown: string;
	assocSiret: string;
	assocRna: string;

	// Donateur
	donorFirstname: string;
	donorLastname: string;
	donorAddress: string;
	donorZip: string;
	donorTown: string;

	// Don
	amount: number;
	donationDate: string; // ISO date
	paymentMethod: string;

	// Registre
	cerfaNumber: number;
	cerfaPrefix?: string;
	year: number;
}

export interface AssocSettings {
	name: string;
	legalName: string;
	address: string;
	zip: string;
	town: string;
	siret: string;
	rna: string;
	email: string;
	cerfaPrefix?: string;
}

/**
 * Récupère les paramètres de l'association depuis la table settings.
 */
export async function getAssocSettings(database: DbOrTx = db): Promise<AssocSettings> {
	const rows = await database.select().from(schema.settings);
	const map = new Map(rows.map((r) => [r.key, r.value || '']));

	return {
		name: map.get('assoc_name') || 'Repair Café',
		legalName: map.get('assoc_legal_name') || '',
		address: map.get('assoc_address') || '',
		zip: map.get('assoc_zip') || '',
		town: map.get('assoc_town') || '',
		siret: map.get('assoc_siret') || '',
		rna: map.get('assoc_rna') || '',
		email: map.get('assoc_email') || '',
		cerfaPrefix: map.get('cerfa_prefix') || ''
	};
}

/**
 * Attribue le prochain numéro de reçu fiscal pour une année donnée.
 * Utilise une séquence en base pour garantir l'unicité (registre légal).
 */
async function assignCerfaNumber(year: number, database: DbOrTx = db): Promise<number> {
	// Tient compte d'un registre existant, y compris s'il a été réimporté après
	// la migration. L'upsert verrouille la ligne et sérialise les générations.
	const [maxRow] = await database
		.select({
			maxNumber: sql<number>`coalesce(max(${schema.donations.cerfaNumber})::int, 0)`
		})
		.from(schema.donations)
		.where(
			sql`coalesce(${schema.donations.cerfaYear}, extract(year from ${schema.donations.donationDate})::int) = ${year}`
		);
	const maxNumber = maxRow?.maxNumber ?? 0;
	const [row] = await database
		.insert(schema.cerfaSequence)
		.values({ year, lastNumber: maxNumber + 1 })
		.onConflictDoUpdate({
			target: schema.cerfaSequence.year,
			set: {
				lastNumber: sql`greatest(${schema.cerfaSequence.lastNumber}, ${maxNumber}) + 1`
			}
		})
		.returning({ lastNumber: schema.cerfaSequence.lastNumber });

	return row.lastNumber;
}

/**
 * Construit les données du reçu fiscal à partir d'un don et des paramètres
 * de l'association. Source unique du mapping donation → CerfaData,
 * partagée par la génération, le téléchargement PDF et l'envoi par email.
 */
export function buildCerfaData(
	donation: typeof schema.donations.$inferSelect,
	settings: AssocSettings,
	cerfaNumber: number
): { data: CerfaData; year: number } {
	const year = parseInt(donation.donationDate.slice(0, 4), 10);
	return {
		year,
		data: {
			assocName: settings.name,
			assocLegalName: settings.legalName,
			assocAddress: settings.address,
			assocZip: settings.zip,
			assocTown: settings.town,
			assocSiret: settings.siret,
			assocRna: settings.rna,
			donorFirstname: donation.donorFirstname,
			donorLastname: donation.donorLastname,
			donorAddress: donation.donorAddress || '',
			donorZip: donation.donorZip || '',
			donorTown: donation.donorTown || '',
			amount: parseFloat(donation.amount),
			donationDate: donation.donationDate,
			paymentMethod: donation.paymentMethod || 'especes',
			cerfaNumber,
			cerfaPrefix: settings.cerfaPrefix ?? '',
			year
		}
	};
}

/**
 * Génère le PDF du reçu fiscal.
 * Mise en page inspirée du cerfa 11580*03 officiel.
 */
export async function generateCerfaPdf(data: CerfaData): Promise<Buffer> {
	const pdfDoc = await PDFDocument.create();
	const page = pdfDoc.addPage([595.28, 841.89]); // A4 en points
	const { width, height } = page.getSize();

	const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
	const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

	const primary = rgb(0.176, 0.18, 0.51); // #2d2e82
	const gray = rgb(0.4, 0.4, 0.4);
	const black = rgb(0, 0, 0);

	// Helper de dessin qui sanitise le texte pour l'encodage WinAnsi
	const drawText = (text: string, options: Parameters<typeof page.drawText>[1]) => {
		page.drawText(sanitizeForPdf(text), options);
	};

	let y = height - 50;
	const leftMargin = 50;
	const rightMargin = width - 50;

	// --- En-tête ---
	drawText('REÇU FISCAL', {
		x: leftMargin,
		y,
		size: 20,
		font: fontBold,
		color: primary
	});
	y -= 20;
	drawText('(Article 200 du CGI — dons aux œuvres d\'intérêt général)', {
		x: leftMargin,
		y,
		size: 9,
		font: fontRegular,
		color: gray
	});
	y -= 30;

	// Numéro de reçu (registre)
	const cerfaRef = formatCerfaRef(data.year, data.cerfaNumber, data.cerfaPrefix);
	drawText(`N° d'ordre : ${cerfaRef}`, {
		x: rightMargin - 150,
		y: height - 50,
		size: 11,
		font: fontBold,
		color: black
	});

	// Ligne de séparation
	page.drawLine({
		start: { x: leftMargin, y },
		end: { x: rightMargin, y },
		thickness: 1,
		color: primary
	});
	y -= 25;

	// --- Association (organisme bénéficiaire) ---
	drawText("L ORGANISME BÉNÉFICIAIRE", { x: leftMargin, y, size: 10, font: fontBold, color: primary });
	y -= 16;

	const assocLines = [
		`Nom : ${data.assocLegalName}`,
		`Adresse : ${data.assocAddress}, ${data.assocZip} ${data.assocTown}`,
		...(data.assocSiret ? [`SIRET : ${data.assocSiret}`] : []),
		...(data.assocRna ? [`N° RNA : ${data.assocRna}`] : []),
		"Objet : association d'intérêt général — réparation, réutilisation, sensibilisation"
	];

	for (const line of assocLines) {
		drawText(line, { x: leftMargin, y, size: 10, font: fontRegular, color: black });
		y -= 14;
	}
	y -= 10;

	drawText(
		"L'organisme certifie être un organisme d'intérêt général au sens des articles 200, 238 bis, 788 bis et 975 du CGI.",
		{ x: leftMargin, y, size: 8, font: fontRegular, color: gray }
	);
	y -= 25;

	// --- Donateur ---
	drawText('LE DONATEUR', { x: leftMargin, y, size: 10, font: fontBold, color: primary });
	y -= 16;

	const donorLines = [
		`Nom et prénom : ${data.donorLastname.toUpperCase()} ${data.donorFirstname}`,
		`Adresse : ${data.donorAddress}`,
		`${data.donorZip} ${data.donorTown}`
	];

	for (const line of donorLines) {
		drawText(line, { x: leftMargin, y, size: 10, font: fontRegular, color: black });
		y -= 14;
	}
	y -= 15;

	// --- Don ---
	drawText('LE DON', { x: leftMargin, y, size: 10, font: fontBold, color: primary });
	y -= 16;

	const donationDateFr = formatDate(data.donationDate, 'long');
	const amountStr = formatCurrency(data.amount);

	const taxReduction = data.amount * 0.66;
	const taxReductionStr = formatCurrency(taxReduction);

	const donLines = [
		`Date du don : ${donationDateFr}`,
		`Forme du don : don manuel (${data.paymentMethod || 'especes'})`,
		`Montant du don : ${amountStr}`,
		``,
		`Nature du don : versement sans contrepartie directe ou indirecte`,
		``,
		`Réduction d'impôt applicable : 66 % du montant du don, soit ${taxReductionStr}`,
		`(dans la limite de 20 % du revenu imposable — article 200 du CGI)`
	];

	for (const line of donLines) {
		if (line) {
			drawText(line, { x: leftMargin, y, size: 10, font: fontRegular, color: black });
		}
		y -= 14;
	}
	y -= 15;

	// --- Cadre réservé à l'administration ---
	page.drawLine({
		start: { x: leftMargin, y },
		end: { x: rightMargin, y },
		thickness: 0.5,
		color: gray
	});
	y -= 20;

	drawText('Fait à ' + data.assocTown + ', le ' + donationDateFr, {
		x: leftMargin,
		y,
		size: 10,
		font: fontRegular,
		color: black
	});
	y -= 30;

	drawText('Signature et cachet de l\'organisme :', {
		x: leftMargin,
		y,
		size: 9,
		font: fontRegular,
		color: gray
	});

	// Cadre signature
	page.drawRectangle({
		x: leftMargin,
		y: y - 80,
		width: 200,
		height: 70,
		borderColor: gray,
		borderWidth: 0.5
	});

	// --- Pied de page ---
	drawText(
		'Ce reçu est à conserver et à joindre à votre déclaration de revenus.',
		{ x: leftMargin, y: 60, size: 8, font: fontRegular, color: gray }
	);
	drawText(
		'En cas de contrôle, l\'administration fiscale peut demander la justification du don.',
		{ x: leftMargin, y: 48, size: 8, font: fontRegular, color: gray }
	);
	drawText(
		`Document généré par l'application de gestion ${data.assocName} — registre n° ${cerfaRef}`,
		{ x: leftMargin, y: 36, size: 7, font: fontRegular, color: gray }
	);

	const pdfBytes = await pdfDoc.save();
	return Buffer.from(pdfBytes);
}

export interface CerfaDocument {
	cerfaNumber: number;
	year: number;
	data: CerfaData;
	pdfBuffer: Buffer;
	filename: string;
}

function assertCerfaReady(data: CerfaData): void {
	const missing: string[] = [];
	if (!data.assocLegalName.trim()) missing.push("raison sociale de l'association");
	if (!data.assocAddress.trim() || !data.assocZip.trim() || !data.assocTown.trim()) {
		missing.push("adresse de l'association");
	}
	if (!data.assocSiret.trim() && !data.assocRna.trim()) missing.push('SIRET ou RNA');
	if (!data.donorFirstname.trim() || !data.donorLastname.trim()) missing.push('nom du donateur');
	if (!data.donorAddress.trim() || !data.donorZip.trim() || !data.donorTown.trim()) {
		missing.push('adresse du donateur');
	}
	if (!Number.isFinite(data.amount) || data.amount <= 0) missing.push('montant du don');
	if (!/^\d{4}-\d{2}-\d{2}$/.test(data.donationDate)) missing.push('date du don');
	if (missing.length > 0) {
		throw new Error(`Informations requises avant génération du reçu : ${missing.join(', ')}`);
	}
}

/** Génère une fois le reçu, avec verrou du don et snapshot dans la même transaction. */
export async function generateCerfaForDonation(
	donationId: number,
	options: { actorUserId?: number | null; database?: DbOrTx } = {}
): Promise<CerfaDocument> {
	const database = options.database ?? db;
	return withTransaction(database, async (tx) => {
		const [donation] = await tx
			.select()
			.from(schema.donations)
			.where(eq(schema.donations.id, donationId))
			.limit(1)
			.for('update');
		if (!donation) throw new Error('Don introuvable');
		if (donation.cerfaNumber !== null) {
			throw new Error('Un reçu fiscal a déjà été généré pour ce don');
		}

		const settings = await getAssocSettings(tx);
		const year = Number.parseInt(donation.donationDate.slice(0, 4), 10);
		const cerfaNumber = await assignCerfaNumber(year, tx);
		const { data } = buildCerfaData(donation, settings, cerfaNumber);
		assertCerfaReady(data);
		const pdfBuffer = await generateCerfaPdf(data);

		const [updated] = await tx
			.update(schema.donations)
			.set({
				cerfaNumber,
				cerfaYear: year,
				cerfaSnapshot: data,
				cerfaGeneratedAt: new Date()
			})
			.where(and(eq(schema.donations.id, donationId), isNull(schema.donations.cerfaNumber)))
			.returning({ id: schema.donations.id });
		if (!updated) throw new Error('Le reçu a été généré concurremment pour ce don');

		await recordAuditLog(
			{
				actorUserId: options.actorUserId,
				action: 'cerfa.generated',
				entityType: 'donation',
				entityId: donationId,
				metadata: { cerfaNumber, year }
			},
			tx
		);

		return {
			cerfaNumber,
			year,
			data,
			pdfBuffer,
			filename: cerfaFilename(year, cerfaNumber, data.cerfaPrefix)
		};
	});
}

/** Recharge le snapshot immuable ; les anciens reçus sans snapshot restent lisibles. */
export async function getCerfaDocument(
	donationId: number,
	database: DbOrTx = db
): Promise<CerfaDocument> {
	const [donation] = await database
		.select()
		.from(schema.donations)
		.where(eq(schema.donations.id, donationId))
		.limit(1);
	if (!donation) throw new Error('Don introuvable');
	if (donation.cerfaNumber === null) throw new Error('Reçu fiscal non généré pour ce don');

	const data = donation.cerfaSnapshot
		? (donation.cerfaSnapshot as CerfaData)
		: buildCerfaData(donation, await getAssocSettings(database), donation.cerfaNumber).data;
	const year = donation.cerfaYear ?? data.year;
	const pdfBuffer = await generateCerfaPdf(data);
	return {
		cerfaNumber: donation.cerfaNumber,
		year,
		data,
		pdfBuffer,
		filename: cerfaFilename(year, donation.cerfaNumber, data.cerfaPrefix)
	};
}
