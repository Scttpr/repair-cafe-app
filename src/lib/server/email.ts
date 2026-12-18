import nodemailer from 'nodemailer';
import { dev } from '$app/environment';
import { renderMagicLinkEmail } from './emails/magic-link';
import { renderCerfaReceiptEmail } from './emails/cerfa-receipt';
import { getAssocSettings } from './cerfa';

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

export async function sendMagicLinkEmail(email: string, token: string, userName?: string) {
	const url = `${APP_URL}/auth/verify?token=${token}`;
	const settings = await getAssocSettings();
	const { subject, text, html } = renderMagicLinkEmail(url, settings.name, userName);

	await transporter.sendMail({
		from: `"${settings.name}" <${SMTP_FROM}>`,
		to: email,
		subject,
		text,
		html
	});
}

export async function sendCerfaEmail(
	email: string,
	donorName: string,
	amount: number,
	cerfaNumber: number,
	year: number,
	pdfBuffer: Buffer
) {
	const settings = await getAssocSettings();
	const assocAddress = [settings.address, `${settings.zip} ${settings.town}`.trim()]
		.filter(Boolean)
		.join(', ');
	const { subject, html, filename } = renderCerfaReceiptEmail({
		donorName,
		amount,
		cerfaNumber,
		year,
		assocName: settings.name,
		assocAddress
	});

	await transporter.sendMail({
		from: `"${settings.name}" <${SMTP_FROM}>`,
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
