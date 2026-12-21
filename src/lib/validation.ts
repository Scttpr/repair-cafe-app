/**
 * Schémas de validation Zod partagés entre les actions serveur
 * et (à terme) la validation côté client. Module pur, testable unitairement.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Membres
// ---------------------------------------------------------------------------

const civilitySchema = z.enum(['mr', 'mme', 'mlle']);
const memberStatusSchema = z.enum(['active', 'draft', 'resigned']);
const memberRoleSchema = z.enum(['member', 'volunteer', 'board', 'admin']);

const isoDateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, 'Date ISO attendue')
	.refine((value) => {
		const date = new Date(`${value}T00:00:00Z`);
		return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
	}, 'Date invalide');

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide');

export const memberSchema = z.object({
	civility: civilitySchema.optional().nullable(),
	firstname: z.string().min(1, 'Prénom requis').max(100),
	lastname: z.string().min(1, 'Nom requis').max(100),
	email: z.string().email('Email invalide').optional().nullable().or(z.literal('')),
	phoneMobile: z.string().max(20).optional().nullable(),
	phonePerso: z.string().max(20).optional().nullable(),
	address: z.string().max(500).optional().nullable(),
	zip: z.string().max(10).optional().nullable(),
	town: z.string().max(100).optional().nullable(),
	status: memberStatusSchema.default('draft'),
	role: memberRoleSchema.default('member'),
	membershipEndsAt: isoDateSchema.optional().nullable(),
	consentEmail: z.boolean().default(false),
	consentSms: z.boolean().default(false),
	notes: z.string().max(2000).optional().nullable()
});

// ---------------------------------------------------------------------------
// Cotisations
// ---------------------------------------------------------------------------

export const membershipSchema = z.object({
	memberId: z.coerce.number().int().positive('Membre requis'),
	amount: z.coerce.number().positive('Montant invalide').max(100000, 'Montant trop élevé'),
	startDate: isoDateSchema,
	endDate: isoDateSchema,
	paymentDate: isoDateSchema.optional().nullable(),
	label: z.string().max(200).optional().nullable(),
	paymentMethod: z.string().max(50).optional().nullable(),
	notes: z.string().max(1000).optional().nullable()
}).refine((data) => data.endDate > data.startDate, {
	message: 'La fin de cotisation doit être postérieure à son début',
	path: ['endDate']
});

// ---------------------------------------------------------------------------
// Séances & formations
// ---------------------------------------------------------------------------

const sessionTypeSchema = z.enum(['repair', 'training', 'meeting', 'other']);

export const sessionSchema = z.object({
	type: sessionTypeSchema.default('repair'),
	date: isoDateSchema,
	startTime: timeSchema.optional().nullable(),
	endTime: timeSchema.optional().nullable(),
	location: z.string().max(200).optional().nullable(),
	label: z.string().max(200).optional().nullable(),
	notes: z.string().max(2000).optional().nullable(),
	trainerName: z.string().max(100).optional().nullable(),
	maxParticipants: z.coerce.number().int().positive().max(500).optional().nullable()
}).refine((data) => !data.startTime || !data.endTime || data.endTime > data.startTime, {
	message: "L'heure de fin doit être postérieure à l'heure de début",
	path: ['endTime']
});

// ---------------------------------------------------------------------------
// Réparations (saisie rapide en séance)
// ---------------------------------------------------------------------------

const repairResultSchema = z.enum([
	'repaired',
	'unrepairable',
	'in_progress',
	'abandoned',
	'pending_parts'
]);

export const quickRepairSchema = z.object({
	objectDescription: z.string().min(1, "Description de l'objet requise").max(200),
	category: z.string().max(50).optional().nullable(),
	memberId: z.coerce.number().int().positive().optional().nullable(),
	sessionId: z.coerce.number().int().positive().optional().nullable(),
	tableId: z.coerce.number().int().positive().optional().nullable(),
	breakageDescription: z.string().max(1000).optional().nullable(),
	result: repairResultSchema.optional().nullable(),
	resolutionNotes: z.string().max(2000).optional().nullable(),
	weightKg: z.coerce.number().positive().max(10000).optional().nullable(),
	co2SavedKg: z.coerce.number().nonnegative().max(100000).optional().nullable(),
	repairerName: z.string().max(100).optional().nullable(),
	notes: z.string().max(2000).optional().nullable()
});

export const repairDetailsSchema = quickRepairSchema.refine(
	(data) => !data.tableId || Boolean(data.sessionId),
	{ message: 'Séance requise avec une table', path: ['sessionId'] }
);

export type RepairDetailsInput = z.input<typeof repairDetailsSchema>;

/** Attribution d'un réparateur à une fiche réparation. */
export const repairAssignSchema = z.object({
	repairerMemberId: z.coerce.number().int().positive().optional().nullable(),
	repairerName: z.string().max(100).optional().nullable()
});

// ---------------------------------------------------------------------------
// Tables de séance (logistique atelier)
// ---------------------------------------------------------------------------

export const tableRoleSchema = z.enum(['responsable', 'secondaire', 'formation']);

export const sessionTableSchema = z.object({
	name: z.string().min(1, 'Nom de la table requis').max(100),
	notes: z.string().max(500).optional().nullable()
});

export const tableAssignmentSchema = z.object({
	attendanceId: z.coerce.number().int().positive("Participation requise"),
	tableId: z.coerce.number().int().positive('Table requise').optional().nullable(),
	tableRole: tableRoleSchema.optional().nullable()
});

// ---------------------------------------------------------------------------
// Participations (présence à une séance / inscription à une formation)
// ---------------------------------------------------------------------------

export const attendanceSchema = z.object({
	memberId: z.coerce.number().int().positive('Membre requis'),
	role: z.string().max(50).optional().nullable()
});

// ---------------------------------------------------------------------------
// Dons
// ---------------------------------------------------------------------------

export const donationSchema = z.object({
	memberId: z.coerce.number().int().positive().optional().nullable(),
	donorFirstname: z.string().min(1, 'Prénom requis').max(100),
	donorLastname: z.string().min(1, 'Nom requis').max(100),
	donorEmail: z.string().email('Email invalide').optional().nullable().or(z.literal('')),
	donorAddress: z.string().max(300).optional().nullable(),
	donorZip: z.string().max(10).optional().nullable(),
	donorTown: z.string().max(100).optional().nullable(),
	amount: z.coerce.number().positive('Montant invalide').max(1000000, 'Montant trop élevé'),
	donationDate: isoDateSchema,
	paymentMethod: z.string().max(50).optional().nullable(),
	notes: z.string().max(1000).optional().nullable()
});

// ---------------------------------------------------------------------------
// Inscription publique (QR code / formulaire)
// ---------------------------------------------------------------------------

export const inscriptionSchema = z.object({
	firstname: z.string().min(1, 'Prénom requis').max(100),
	lastname: z.string().min(1, 'Nom requis').max(100),
	email: z.string().email('Email invalide').min(1, 'Email requis'),
	sessionId: z.coerce.number().int().positive('Séance requise'),
	objectDescription: z.string().max(300).optional(),
	category: z.string().max(50).optional(),
	consentEmail: z.boolean().default(false),
	notes: z.string().max(1000).optional()
});

export type InscriptionInput = z.input<typeof inscriptionSchema>;

// ---------------------------------------------------------------------------
// Accueil en permanence (parcours public d'arrivée en étapes)
// ---------------------------------------------------------------------------

const optionalAmount = (max: number) =>
	z.coerce.number().positive('Montant invalide').max(max, 'Montant trop élevé').optional();

/**
 * Étape 1 du parcours : l'email seul détermine le scénario suivi
 * (nouveau visiteur / cotisation due / à jour). Réponse volontairement
 * minimale côté serveur pour limiter l'énumération de membres.
 */
export const accueilLookupSchema = z.object({
	email: z.string().min(1, 'Email requis').email('Email invalide')
});

/**
 * Dépôt public final : aucune écriture métier n'est effectuée à cette étape.
 * Prénom et nom ne sont exigés que si l'email est inconnu du fichier des
 * membres — le service recopie l'identité depuis la fiche membre sinon
 * (anti-usurpation : le formulaire ne peut jamais écraser une fiche connue).
 */
export const accueilSchema = z.object({
	clientRequestId: z.string().uuid('Identifiant de demande invalide'),
	email: z.string().min(1, 'Email requis').email('Email invalide'),
	firstname: z.string().min(1, 'Prénom requis').max(100).optional(),
	lastname: z.string().min(1, 'Nom requis').max(100).optional(),
	phoneMobile: z.string().max(20).optional(),
	address: z.string().max(300).optional(),
	zip: z.string().max(10).optional(),
	town: z.string().max(100).optional(),
	consentEmail: z.boolean().default(false),
	cotisationAmount: optionalAmount(100000),
	cotisationPaymentMethod: z.string().max(50).optional(),
	donAmount: optionalAmount(1000000),
	donPaymentMethod: z.string().max(50).optional(),
	donAddress: z.string().max(300).optional(),
	donZip: z.string().max(10).optional(),
	donTown: z.string().max(100).optional(),
	objectDescription: z.string().min(1, "Description de l'objet requise").max(300),
	category: z.string().max(50).optional(),
	breakageDescription: z.string().max(1000).optional()
});

export type AccueilInput = z.input<typeof accueilSchema>;

/** Données relues, corrigées et validées par un membre de l'équipe authentifié. */
export const arrivalValidationSchema = z.object({
	sessionId: z.coerce.number().int().positive('Séance requise'),
	tableId: z.coerce.number().int().positive('Table requise pour orienter le visiteur'),
	firstname: z.string().min(1, 'Prénom requis').max(100),
	lastname: z.string().min(1, 'Nom requis').max(100),
	email: z.string().email('Email invalide'),
	phoneMobile: z.string().max(20).optional(),
	address: z.string().max(300).optional(),
	zip: z.string().max(10).optional(),
	town: z.string().max(100).optional(),
	consentEmail: z.boolean().default(false),
	cotisationAmount: optionalAmount(100000),
	cotisationPaymentMethod: z.string().max(50).optional(),
	cotisationStartDate: isoDateSchema,
	cotisationEndDate: isoDateSchema,
	cotisationPaymentDate: isoDateSchema.optional(),
	donAmount: optionalAmount(1000000),
	donPaymentMethod: z.string().max(50).optional(),
	donAddress: z.string().max(300).optional(),
	donZip: z.string().max(10).optional(),
	donTown: z.string().max(100).optional(),
	objectDescription: z.string().min(1, "Description de l'objet requise").max(300),
	category: z.string().max(50).optional(),
	breakageDescription: z.string().max(1000).optional(),
	notes: z.string().max(2000).optional()
}).refine((data) => data.cotisationEndDate > data.cotisationStartDate, {
	message: 'La fin de cotisation doit être postérieure à son début',
	path: ['cotisationEndDate']
});

export const arrivalRejectSchema = z.object({
	reason: z.string().min(3, 'Motif requis').max(500)
});

export type ArrivalValidationInput = z.input<typeof arrivalValidationSchema>;

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

/** Première erreur d'un safeParse Zod, prête à afficher. */
export function firstError(parsed: { success: false; error: z.ZodError }): string {
	return parsed.error.issues[0]?.message ?? 'Données invalides';
}

/**
 * Construit l'entrée brute de memberSchema depuis un FormData.
 * Partagé par la création et l'édition d'un membre pour éviter que
 * les deux formulaires divergent.
 */
export function memberFormInput(formData: FormData) {
	return {
		civility: formData.get('civility')?.toString() || null,
		firstname: formData.get('firstname')?.toString().trim() || '',
		lastname: formData.get('lastname')?.toString().trim() || '',
		email: formData.get('email')?.toString().trim().toLowerCase() || null,
		phoneMobile: formData.get('phoneMobile')?.toString().trim() || null,
		phonePerso: formData.get('phonePerso')?.toString().trim() || null,
		address: formData.get('address')?.toString().trim() || null,
		zip: formData.get('zip')?.toString().trim() || null,
		town: formData.get('town')?.toString().trim() || null,
		status: formData.get('status')?.toString() || 'draft',
		role: formData.get('role')?.toString() || 'member',
		membershipEndsAt: formData.get('membershipEndsAt')?.toString() || null,
		consentEmail: formData.get('consentEmail') === 'on',
		consentSms: formData.get('consentSms') === 'on',
		notes: formData.get('notes')?.toString().trim() || null
	};
}
