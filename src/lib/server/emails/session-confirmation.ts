import { formatDate } from '$lib/format';
import { emailShell, escapeHtml } from './layout';

export interface SessionConfirmationEmailData {
	firstname: string;
	sessionDate: string;
	sessionLocation: string | null;
	sessionLabel: string | null;
	isTraining: boolean;
	assocName: string;
}

export function renderSessionConfirmationEmail(
	data: SessionConfirmationEmailData
): { subject: string; text: string; html: string } {
	const date = formatDate(data.sessionDate, 'full');
	const kind = data.isTraining ? 'formation' : 'séance';
	const subject = `Confirmation de votre ${kind} — ${data.assocName}`;
	const details = [
		data.sessionLabel,
		date,
		data.sessionLocation
	].filter((value): value is string => Boolean(value));
	const text = `Bonjour ${data.firstname},\n\nVotre inscription à la ${kind} est confirmée.\n${details.join('\n')}\n\n${data.isTraining ? 'Vous recevrez les consignes pratiques avant le début.' : "N'oubliez pas d'apporter l'objet complet et ses accessoires."}\n\n${data.assocName}`;
	const html = emailShell({
		title: subject,
		assocName: data.assocName,
		footerHtml: `${escapeHtml(data.assocName)} — Jeter ? Pas question !`,
		bodyHtml: `
		<p style="font-size:16px;line-height:1.6;color:#333;">Bonjour ${escapeHtml(data.firstname)},</p>
		<p style="font-size:16px;line-height:1.6;color:#333;">Votre inscription à la <strong>${kind}</strong> est confirmée.</p>
		<div style="background:#f4f4ff;border-radius:8px;padding:16px;margin:24px 0;">
			${details.map((line) => `<p style="margin:4px 0;color:#2d2e82;">${escapeHtml(line)}</p>`).join('')}
		</div>
		<p style="font-size:14px;line-height:1.6;color:#666;">${escapeHtml(data.isTraining ? 'Vous recevrez les consignes pratiques avant le début.' : "N'oubliez pas d'apporter l'objet complet et ses accessoires.")}</p>`
	});
	return { subject, text, html };
}
