export function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, (character) => {
		const entities: Record<string, string> = {
			'&': '&amp;',
			'<': '&lt;',
			'>': '&gt;',
			'"': '&quot;',
			"'": '&#39;'
		};
		return entities[character];
	});
}

/**
 * Gabarit HTML commun des emails de l'association.
 * Les templates métier (magic link, reçu fiscal) ne fournissent que
 * le corps et le pied de page.
 */

export function emailShell(options: {
	title: string;
	assocName: string;
	bodyHtml: string;
	footerHtml: string;
}): string {
	return `<!DOCTYPE html>
<html lang="fr">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>${escapeHtml(options.title)}</title>
</head>
<body style="font-family: system-ui, sans-serif; background: #f4f4ff; padding: 40px 20px;">
	<div style="max-width: 480px; margin: 0 auto; background: white; border-radius: 12px; padding: 40px; box-shadow: 0 2px 8px rgba(0,0,0,0.08);">
		<h1 style="color: #2d2e82; font-size: 24px; margin: 0 0 32px;">${escapeHtml(options.assocName)}</h1>

${options.bodyHtml}

		<hr style="border: none; border-top: 1px solid #eee; margin: 32px 0;">
		<p style="font-size: 12px; color: #999; margin: 0;">
			${options.footerHtml}
		</p>
	</div>
</body>
</html>`;
}
