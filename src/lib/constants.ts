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

// ---------------------------------------------------------------------------
// Libellés de rôles
// ---------------------------------------------------------------------------

/** Rôles des fiches membres (member_role). */
export const MEMBER_ROLE_LABELS: Record<string, string> = {
	member: 'Membre',
	volunteer: 'Bénévole',
	board: 'Bureau',
	admin: 'Admin'
};

/** Rôles des utilisateurs de l'application (user_role). */
export const USER_ROLE_LABELS: Record<string, string> = {
	admin: 'Administrateur',
	treasurer: 'Trésorier',
	volunteer: 'Bénévole',
	viewer: 'Lecteur'
};
