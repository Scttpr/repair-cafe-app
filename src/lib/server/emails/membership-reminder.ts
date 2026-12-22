import { formatDate } from '$lib/format';
import { emailShell, escapeHtml } from './layout';

export interface MembershipReminderEmailData {
	firstname: string;
	membershipEndsAt: string;
	today: string;
	assocName: string;
}

export function renderMembershipReminderEmail(
	data: MembershipReminderEmailData
): { subject: string; text: string; html: string } {
	const expired = data.membershipEndsAt < data.today;
	const end = formatDate(data.membershipEndsAt, 'long');
	const subject = expired
		? `Adhésion expirée — ${data.assocName}`
		: `Pensez à renouveler votre adhésion — ${data.assocName}`;

const message = expired
		? `Votre adhésion est expirée depuis le ${end}. Vous pouvez la renouveler lors de votre prochaine visite.`
		: data.membershipEndsAt === data.today
			? `Votre adhésion expire aujourd'hui (${end}). Pensez à la renouveler lors de votre prochaine visite.`
			: `Votre adhésion expire le ${end}. Pensez à la renouveler lors de votre prochaine visite.`;
const text = `Bonjour ${data.firstname},\n\n${message}\n\n${data.assocName}`;
const html = emailShell({
		title: subject,
		assocName: data.assocName,
		footerHtml: `${escapeHtml(data.assocName)} — Jeter ? Pas question !`,
		bodyHtml: `
		<p style="font-size:16px;line-height:1.6;color:#333;">Bonjour ${escapeHtml(data.firstname)},</p>
		<p style="font-size:16px;line-height:1.6;color:#333;">${escapeHtml(message)}</p>
		<p style="font-size:14px;line-height:1.6;color:#666;">Merci de soutenir les activités de ${escapeHtml(data.assocName)}.</p>`
	});
	return { subject, text, html };
}
