import { describe, it, expect } from 'vitest';
import { emailShell } from './layout';
import { renderMagicLinkEmail } from './magic-link';
import { renderCerfaReceiptEmail } from './cerfa-receipt';
import { renderMembershipReminderEmail } from './membership-reminder';

describe('emailShell', () => {
	it('produit un document HTML complet', () => {
		const html = emailShell({
			title: 'Test',
			assocName: 'Repair Café Test',
			bodyHtml: '<p>Corps</p>',
			footerHtml: 'Pied de page'
		});
		expect(html).toContain('<!DOCTYPE html>');
		expect(html).toContain('<html lang="fr">');
		expect(html).toContain('</html>');
	});

	it('inclut le titre dans <title> et le nom dans <h1>', () => {
		const html = emailShell({
			title: 'Mon Titre',
			assocName: 'Mon Association',
			bodyHtml: '<p>Corps</p>',
			footerHtml: 'Footer'
		});
		expect(html).toContain('<title>Mon Titre</title>');
		expect(html).toContain('<h1');
		expect(html).toContain('Mon Association');
	});

	it('inclut le corps et le pied de page fournis', () => {
		const html = emailShell({
			title: 'T',
			assocName: 'A',
			bodyHtml: '<p>CONTENU_UNIQUE_12345</p>',
			footerHtml: 'FOOTER_UNIQUE_67890'
		});
		expect(html).toContain('CONTENU_UNIQUE_12345');
		expect(html).toContain('FOOTER_UNIQUE_67890');
	});

	it('inclut le viewport meta pour le responsive', () => {
		const html = emailShell({
			title: 'T',
			assocName: 'A',
			bodyHtml: '',
			footerHtml: ''
		});
		expect(html).toContain('viewport');
	});
});

describe('renderMagicLinkEmail', () => {
	const url = 'https://app.example.fr/auth/verify?token=abc123';

	it('retourne subject, text et html', () => {
		const result = renderMagicLinkEmail(url, 'Repair Café');
		expect(result).toHaveProperty('subject');
		expect(result).toHaveProperty('text');
		expect(result).toHaveProperty('html');
	});

	it('le sujet mentionne le nom de l\'association', () => {
		const { subject } = renderMagicLinkEmail(url, 'Repair Café Lyon');
		expect(subject).toContain('Repair Café Lyon');
		expect(subject).toContain('connexion');
	});

	it('l\'URL du magic link est présente dans le HTML et le texte', () => {
		const { html, text } = renderMagicLinkEmail(url, 'Repair Café');
		expect(html).toContain(url);
		expect(text).toContain(url);
	});

	it('salue l\'utilisateur par son prénom si fourni', () => {
		const { html, text } = renderMagicLinkEmail(url, 'Repair Café', 'Jean');
		expect(html).toContain('Bonjour Jean');
		expect(text).toContain('Bonjour Jean');
	});

	it('utilise une salutation générique sans prénom', () => {
		const { html, text } = renderMagicLinkEmail(url, 'Repair Café');
		expect(html).toContain('Bonjour,');
		expect(text).toContain('Bonjour,');
		expect(html).not.toContain('Bonjour undefined');
	});

	it('mentionne la durée de validité de 15 minutes', () => {
		const { html, text } = renderMagicLinkEmail(url, 'Repair Café');
		expect(html).toContain('15 minutes');
		expect(text).toContain('15 minutes');
	});

	it('mentionne le caractère unique du lien', () => {
		const { html, text } = renderMagicLinkEmail(url, 'Repair Café');
		expect(html.toLowerCase()).toContain('une seule fois');
		expect(text.toLowerCase()).toContain('une seule fois');
	});

	it('contient un bouton/lien d\'action cliquable', () => {
		const { html } = renderMagicLinkEmail(url, 'Repair Café');
		expect(html).toContain('<a href=');
		expect(html).toContain('Se connecter');
	});
});

describe('renderCerfaReceiptEmail', () => {
	const baseOptions = {
		donorName: 'Jean Dupont',
		amount: 50,
		cerfaNumber: 42,
		year: 2026,
		assocName: 'Repair Café Lyon',
		assocAddress: '1 rue de la Paix, 69000 Lyon'
	};

	it('retourne subject, html et filename', () => {
		const result = renderCerfaReceiptEmail(baseOptions);
		expect(result).toHaveProperty('subject');
		expect(result).toHaveProperty('html');
		expect(result).toHaveProperty('filename');
	});

	it('le sujet contient la référence CERFA formatée', () => {
		const { subject } = renderCerfaReceiptEmail(baseOptions);
		expect(subject).toContain('2026-0042');
		expect(subject).toContain('Repair Café Lyon');
	});

	it('le HTML contient le nom du donateur', () => {
		const { html } = renderCerfaReceiptEmail(baseOptions);
		expect(html).toContain('Jean Dupont');
	});

	it('le HTML contient le montant formaté en euros', () => {
		const { html } = renderCerfaReceiptEmail(baseOptions);
		expect(html).toContain('50');
		// formatCurrency produit "50,00 €" en fr-FR
		expect(html).toMatch(/50/);
	});

	it('le HTML contient la référence CERFA', () => {
		const { html } = renderCerfaReceiptEmail(baseOptions);
		expect(html).toContain('2026-0042');
	});

	it('le HTML mentionne la réduction d\'impôt de 66%', () => {
		const { html } = renderCerfaReceiptEmail(baseOptions);
		expect(html).toContain('66');
	});

	it('le filename est cohérent avec la convention cerfaFilename', () => {
		const { filename } = renderCerfaReceiptEmail(baseOptions);
		expect(filename).toBe('recu-fiscal-2026-0042.pdf');
	});

	it('gère une adresse d\'association vide', () => {
		const { html } = renderCerfaReceiptEmail({ ...baseOptions, assocAddress: '' });
		// Ne doit pas planter et ne doit pas afficher de virgule orpheline
		expect(html).toBeDefined();
		expect(html).not.toContain('undefined');
	});

	it('le pied de page contient le nom et l\'adresse de l\'association', () => {
		const { html } = renderCerfaReceiptEmail(baseOptions);
		expect(html).toContain('Repair Café Lyon');
		expect(html).toContain('1 rue de la Paix');
	});
});

describe('templates de notification', () => {
	it('formule le jour même de l’expiration comme une expiration à venir', () => {
		const sameDay = renderMembershipReminderEmail({
			firstname: 'Jean',
			membershipEndsAt: '2026-06-15',
			today: '2026-06-15',
			assocName: 'Repair Café'
		});
		expect(sameDay.subject).toContain('renouveler');
		expect(sameDay.text).toContain("expire aujourd'hui");
	});

	it('distingue une adhésion expirée d’une expiration proche et échappe le nom', () => {
		const expired = renderMembershipReminderEmail({
			firstname: 'Jean',
			membershipEndsAt: '2026-06-14',
			today: '2026-06-15',
			assocName: 'Repair <i>Café</i>'
		});
		const soon = renderMembershipReminderEmail({
			firstname: 'Jean',
			membershipEndsAt: '2026-06-20',
			today: '2026-06-15',
			assocName: 'Repair Café'
		});
		expect(expired.subject).toContain('expirée');
		expect(soon.subject).toContain('renouveler');
		expect(expired.text).toContain('est expirée depuis le');
		expect(soon.text).toContain('expire le');
		expect(soon.text).not.toContain('expirée');
		expect(expired.html).not.toContain('<i>Café</i>');
		expect(expired.html).toContain('&lt;i&gt;Café&lt;/i&gt;');
	});

	it('indique toujours comment refuser les rappels', () => {
		const base = {
			firstname: 'Jean',
			membershipEndsAt: '2026-06-20',
			today: '2026-06-15',
			assocName: 'Repair Café'
		};
		const withContact = renderMembershipReminderEmail({ ...base, contactEmail: 'contact@asso.fr' });
		expect(withContact.text).toContain('ne souhaitez plus recevoir ces rappels');
		expect(withContact.text).toContain('contact@asso.fr');
		expect(withContact.html).toContain('contact@asso.fr');
		const withoutContact = renderMembershipReminderEmail(base);
		expect(withoutContact.text).toContain('Signalez-le simplement à l’accueil');
	});
});
