/**
 * Constantes métier partagées par les formulaires et les listes.
 * Source unique de vérité pour les catégories d'objets, les moyens de
 * paiement et les libellés de rôles — ne pas redéfinir ces listes dans
 * les composants.
 */

// ---------------------------------------------------------------------------
// Catégories d'objets réparés
// ---------------------------------------------------------------------------

export const REPAIR_CATEGORIES = [
	{ value: 'electromenager', label: 'Électroménager' },
	{ value: 'informatique', label: 'Informatique / Téléphone' },
	{ value: 'textile', label: 'Textile / Couture' },
	{ value: 'velo', label: 'Vélo' },
	{ value: 'mobilier', label: 'Mobilier / Bricolage' },
	{ value: 'jouets', label: 'Jouets' },
	{ value: 'autre', label: 'Autre' }
] as const;

/** Libellé français d'une catégorie (retourne la valeur brute si inconnue). */
export function categoryLabel(value: string | null | undefined): string {
	if (!value) return '';
	return REPAIR_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

// ---------------------------------------------------------------------------
// Moyens de paiement
// ---------------------------------------------------------------------------

export const PAYMENT_METHODS = [
	{ value: 'especes', label: 'Espèces' },
	{ value: 'cheque', label: 'Chèque' },
	{ value: 'carte', label: 'Carte bancaire' },
	{ value: 'virement', label: 'Virement' },
	{ value: 'helloasso', label: 'HelloAsso' }
] as const;

/** Libellé d'un moyen de paiement ; repli sur la valeur brute si inconnue. */
export function paymentMethodLabel(value: string | null | undefined): string {
	if (!value) return '';
	return PAYMENT_METHODS.find((m) => m.value === value)?.label ?? value;
}

// ---------------------------------------------------------------------------
// Libellés de rôles
// ---------------------------------------------------------------------------

/** Statuts des fiches membres (member_status). */
export const MEMBER_STATUS_LABELS: Record<string, string> = {
	active: 'Actif',
	draft: 'Brouillon',
	resigned: 'Résilié'
};

/** Rôles des fiches membres (member_role). */
export const MEMBER_ROLE_LABELS: Record<string, string> = {
	member: 'Membre',
	volunteer: 'Bénévole',
	board: 'Bureau'
};

// ---------------------------------------------------------------------------
// Rôles de présence (attendances.role)
// ---------------------------------------------------------------------------

/**
 * Rôles possibles d'une présence à une séance. `group` distingue les
 * bénévoles d'une permanence, les visiteurs validés à l'accueil et les
 * participants d'une formation.
 */
export const ATTENDANCE_ROLES = [
	{ value: 'reparateur', label: 'Réparateur', group: 'benevole' },
	{ value: 'accueil', label: 'Accueil', group: 'benevole' },
	{ value: 'cafe', label: 'Café / logistique', group: 'benevole' },
	{ value: 'autre', label: 'Autre', group: 'benevole' },
	{ value: 'visiteur', label: 'Visiteur', group: 'visiteur' },
	{ value: 'participant', label: 'Participant', group: 'formation' },
	{ value: 'formateur', label: 'Formateur / assistant', group: 'formation' }
] as const;

export type AttendanceRole = (typeof ATTENDANCE_ROLES)[number]['value'];

/** Valeurs acceptées pour attendances.role (validation des formulaires). */
export const ATTENDANCE_ROLE_VALUES = ATTENDANCE_ROLES.map((r) => r.value) as [
	AttendanceRole,
	...AttendanceRole[]
];

/** Libellé d'un rôle de présence ; repli sur la valeur brute si inconnue. */
export function attendanceRoleLabel(value: string | null | undefined): string {
	if (!value) return '';
	return ATTENDANCE_ROLES.find((r) => r.value === value)?.label ?? value;
}

// ---------------------------------------------------------------------------
// Demandes d'accueil
// ---------------------------------------------------------------------------

/** Libellés des statuts d'une demande d'accueil (arrival_request_status). */
export const ARRIVAL_STATUS_LABELS: Record<string, string> = {
	pending: 'En attente',
	validated: 'Validée',
	rejected: 'Refusée',
	expired: 'Expirée'
};
