/**
 * Lien vers l'entité concernée par une entrée du journal d'audit.
 * Retourne null quand l'entité n'a pas de page dédiée (utilisateur,
 * demande d'accueil identifiée par jeton, cotisation, table…).
 */
export function auditEntityHref(entityType: string, entityId: string): string | null {
	if (!/^\d+$/.test(entityId)) return null;
	switch (entityType) {
		case 'member':
			return `/admin/members/${entityId}`;
		case 'session':
			return `/admin/sessions/${entityId}`;
		case 'donation':
			return `/admin/donations/${entityId}/cerfa`;
		case 'repair':
			return `/admin/repairs/${entityId}`;
		case 'training':
			return `/admin/trainings/${entityId}`;
		default:
			return null;
	}
}

/** Libellés français des types d'entité du journal. */
export const AUDIT_ENTITY_LABELS: Record<string, string> = {
	member: 'Membre',
	membership: 'Cotisation',
	session: 'Séance',
	session_table: 'Table de séance',
	attendance: 'Présence',
	repair: 'Réparation',
	donation: 'Don',
	training: 'Formation',
	user: 'Compte',
	arrival_request: "Demande d'accueil"
};

export function auditEntityLabel(entityType: string): string {
	return AUDIT_ENTITY_LABELS[entityType] ?? entityType;
}
