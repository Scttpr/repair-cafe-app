import { emailShell, escapeHtml } from './layout';
import { formatCurrency, formatCerfaRef, cerfaFilename } from '$lib/format';

/** Template de l'email accompagnant un reçu fiscal (PDF en pièce jointe). */
export function renderCerfaReceiptEmail(options: {
	donorName: string;
	amount: number;
	cerfaNumber: number;
	cerfaPrefix?: string;
	year: number;
	assocName: string;
	assocAddress: string;
}): { subject: string; html: string; filename: string } {
	const { donorName, amount, cerfaNumber, cerfaPrefix, year, assocName, assocAddress } = options;
	const ref = formatCerfaRef(year, cerfaNumber, cerfaPrefix);

	const html = emailShell({
		title: `Reçu fiscal — ${assocName}`,
		assocName,
		footerHtml: `${escapeHtml(assocName)} — Association loi 1901${assocAddress ? `<br>${escapeHtml(assocAddress)}` : ''}`,
		bodyHtml: `		<p style="font-size: 16px; line-height: 1.6; color: #333;">Bonjour ${escapeHtml(donorName)},</p>
		<p style="font-size: 16px; line-height: 1.6; color: #333;">
			Merci pour votre don de <strong>${escapeHtml(formatCurrency(amount))}</strong> à l'association ${escapeHtml(assocName)}.
		</p>
		<p style="font-size: 16px; line-height: 1.6; color: #333;">
			Vous trouverez ci-joint votre <strong>reçu fiscal ${escapeHtml(ref)}</strong>,
			à conserver pour votre déclaration de revenus. Ce don ouvre droit à une réduction d'impôt de 66% du montant versé.
		</p>`
	});

	return {
		subject: `Votre reçu fiscal ${ref} — ${assocName}`,
		html,
		filename: cerfaFilename(year, cerfaNumber, cerfaPrefix)
	};
}
