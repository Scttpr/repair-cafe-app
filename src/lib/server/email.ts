import nodemailer from 'nodemailer';
import { dev } from '$app/environment';
import { renderMagicLinkEmail } from './emails/magic-link';
import { renderCerfaReceiptEmail } from './emails/cerfa-receipt';
import {
	renderSessionConfirmationEmail,
	type SessionConfirmationEmailData
} from './emails/session-confirmation';
import {
	renderMembershipReminderEmail,
	type MembershipReminderEmailData
} from './emails/membership-reminder';
import { getAssocSettings, type CerfaData } from './cerfa';

const SMTP_HOST = process.env.SMTP_HOST || 'localhost';
const SMTP_PORT = parseInt(process.env.SMTP_PORT || '1025', 10);
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_FROM = process.env.SMTP_FROM || 'noreply@repaircafe.local';
const APP_URL = process.env.APP_URL || 'http://localhost:3000';

const transporter = nodemailer.createTransport({
	host: SMTP_HOST,
	port: SMTP_PORT,
	secure: SMTP_PORT === 465,
	auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
	// En dev, on ignore les certificats self-signed
	tls: dev ? { rejectUnauthorized: false } : undefined
});

export async function sendMagicLinkEmail(
	email: string,
	token: string,
	userName?: string,
	redirectTo = '/admin'
) {
	const url = new URL('/auth/verify', APP_URL);
	url.searchParams.set('token', token);
	url.searchParams.set('redirect', redirectTo);
	const settings = await getAssocSettings();
	const { subject, text, html } = renderMagicLinkEmail(url.toString(), settings.name, userName);

	await transporter.sendMail({
		from: { name: settings.name, address: SMTP_FROM },
		to: email,
		subject,
		text,
		html
	});
}

export async function sendSessionConfirmationEmail(
	email: string,
	data: Omit<SessionConfirmationEmailData, 'assocName'>
): Promise<void> {
	const settings = await getAssocSettings();
	const rendered = renderSessionConfirmationEmail({ ...data, assocName: settings.name });
	await transporter.sendMail({
		from: { name: settings.name, address: SMTP_FROM },
		to: email,
		subject: rendered.subject,
		text: rendered.text,
		html: rendered.html
	});
}

export async function sendMembershipReminderEmail(
	email: string,
	data: Omit<MembershipReminderEmailData, 'assocName'>
): Promise<void> {
	const settings = await getAssocSettings();
	const rendered = renderMembershipReminderEmail({ ...data, assocName: settings.name });
	await transporter.sendMail({
		from: { name: settings.name, address: SMTP_FROM },
		to: email,
		subject: rendered.subject,
		text: rendered.text,
		html: rendered.html
	});
}

export async function sendCerfaEmail(email: string, data: CerfaData, pdfBuffer: Buffer) {
	const assocAddress = [data.assocAddress, `${data.assocZip} ${data.assocTown}`.trim()]
		.filter(Boolean)
		.join(', ');
	const { subject, html, filename } = renderCerfaReceiptEmail({
		donorName: `${data.donorFirstname} ${data.donorLastname}`,
		amount: data.amount,
		cerfaNumber: data.cerfaNumber,
		cerfaPrefix: data.cerfaPrefix,
		year: data.year,
		assocName: data.assocName,
		assocAddress
	});

	await transporter.sendMail({
		from: { name: data.assocName, address: SMTP_FROM },
		to: email,
		subject,
		html,
		attachments: [
			{
				filename,
				content: pdfBuffer,
				contentType: 'application/pdf'
			}
		]
	});
}
