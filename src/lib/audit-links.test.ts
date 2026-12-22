import { describe, it, expect } from 'vitest';
import { auditEntityHref, auditEntityLabel } from './audit-links';

describe('auditEntityHref', () => {
	it('lie les entités consultables', () => {
		expect(auditEntityHref('member', '12')).toBe('/admin/members/12');
		expect(auditEntityHref('session', '3')).toBe('/admin/sessions/3');
		expect(auditEntityHref('donation', '7')).toBe('/admin/donations/7/cerfa');
		expect(auditEntityHref('repair', '9')).toBe('/admin/repairs/9');
	});
	it('retourne null sans page dédiée ou identifiant non numérique', () => {
		expect(auditEntityHref('user', '1')).toBeNull();
		expect(auditEntityHref('arrival_request', '5')).toBeNull();
		expect(auditEntityHref('member', 'abc')).toBeNull();
	});
});

describe('auditEntityLabel', () => {
	it('traduit ou renvoie la valeur brute', () => {
		expect(auditEntityLabel('member')).toBe('Membre');
		expect(auditEntityLabel('inconnu')).toBe('inconnu');
	});
});
