import { emailShell, escapeHtml } from './layout';

/** Template de l'email de connexion (magic link). */
export function renderMagicLinkEmail(
	url: string,
	assocName: string,
	userName?: string
): { subject: string; text: string; html: string } {
	const greeting = userName ? `Bonjour ${userName},` : 'Bonjour,';

	const html = emailShell({
		title: `Connexion — ${assocName}`,
		assocName,
		footerHtml: `${escapeHtml(assocName)} — Jeter ? Pas question !`,
		bodyHtml: `		<p style="font-size: 16px; line-height: 1.6; color: #333;">
			${escapeHtml(greeting)}
		</p>
		<p style="font-size: 16px; line-height: 1.6; color: #333;">
			Cliquez sur le bouton ci-dessous pour vous connecter à l'application de gestion.
		</p>

		<div style="text-align: center; margin: 32px 0;">
			<a href="${escapeHtml(url)}" style="display: inline-block; background: #2d2e82; color: white; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px;">
				Se connecter
			</a>
		</div>

		<p style="font-size: 14px; line-height: 1.6; color: #666;">
			Ce lien est valable <strong>15 minutes</strong> et ne peut être utilisé qu'une seule fois.
		</p>
		<p style="font-size: 14px; line-height: 1.6; color: #666;">
			Si vous n'avez pas demandé ce lien, vous pouvez ignorer cet email.
		</p>`
	});

	const text = `
${assocName} — Connexion

${greeting}

Cliquez sur ce lien pour vous connecter à l'application :
${url}

Ce lien est valable 15 minutes et ne peut être utilisé qu'une seule fois.

Si vous n'avez pas demandé ce lien, ignorez cet email.
	`;

	return { subject: `Votre lien de connexion — ${assocName}`, text, html };
}
