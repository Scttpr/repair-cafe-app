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
	membershipEndsAt: z.string().optional().nullable(),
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
	startDate: z.string().min(1, 'Date de début requise'),
	endDate: z.string().min(1, 'Date de fin requise'),
	paymentDate: z.string().optional().nullable(),
	label: z.string().max(200).optional().nullable(),
	paymentMethod: z.string().max(50).optional().nullable(),
	notes: z.string().max(1000).optional().nullable()
});

// ---------------------------------------------------------------------------
// Séances & formations
// ---------------------------------------------------------------------------

const sessionTypeSchema = z.enum(['repair', 'training', 'meeting', 'other']);

export const sessionSchema = z.object({
	type: sessionTypeSchema.default('repair'),
	date: z.string().min(1, 'Date requise'),
	startTime: z.string().optional().nullable(),
	endTime: z.string().optional().nullable(),
	location: z.string().max(200).optional().nullable(),
	label: z.string().max(200).optional().nullable(),
	notes: z.string().max(2000).optional().nullable(),
	trainerName: z.string().max(100).optional().nullable(),
	maxParticipants: z.coerce.number().int().positive().max(500).optional().nullable()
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
	weightKg: z.coerce.number().positive().max(10000).optional().nullable(),
	repairerName: z.string().max(100).optional().nullable(),
	notes: z.string().max(2000).optional().nullable()
});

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
	donationDate: z.string().min(1, 'Date requise'),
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
// Accueil en permanence (formulaire public d'arrivée)
// ---------------------------------------------------------------------------

export const accueilLookupSchema = z.object({
	email: z.string().min(1, 'Email requis').email('Email invalide'),
	lastname: z.string().min(1, 'Nom requis').max(100)
});

export const accueilSchema = z.object({
	// Identification (toujours requis : le serveur en déduit le membre)
	email: z.string().min(1, 'Email requis').email('Email invalide'),
	lastname: z.string().min(1, 'Nom requis').max(100),

	// Nouveaux membres (requis si le membre n'existe pas — vérifié côté serveur)
	firstname: z.string().max(100).optional(),
	phoneMobile: z.string().max(20).optional(),
	address: z.string().max(300).optional(),
	zip: z.string().max(10).optional(),
	town: z.string().max(100).optional(),
	consentEmail: z.boolean().default(false),

	// Cotisation (requise si nouvelle adhésion ou cotisation expirée — serveur)
	cotisationAmount: z.coerce
		.number()
		.positive('Montant de cotisation invalide')
		.max(100000, 'Montant trop élevé')
		.optional(),
	cotisationPaymentMethod: z.string().max(50).optional(),

	// Don optionnel (+ adresse pour le reçu fiscal si absente de la fiche)
	donAmount: z.coerce
		.number()
		.positive('Montant du don invalide')
		.max(1000000, 'Montant trop élevé')
		.optional(),
	donPaymentMethod: z.string().max(50).optional(),
	donAddress: z.string().max(300).optional(),
	donZip: z.string().max(10).optional(),
	donTown: z.string().max(100).optional(),

	// Fiche objet minimale (toujours requise)
	objectDescription: z.string().min(1, "Description de l'objet requise").max(300),
	category: z.string().max(50).optional(),
	breakageDescription: z.string().max(1000).optional(),

	// Vue courante côté client (pour réafficher la bonne étape après erreur)
	view: z.string().max(20).optional()
});

export type AccueilInput = z.input<typeof accueilSchema>;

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
