import { sha256 } from '@oslojs/crypto/sha2';
import { encodeBase32LowerCaseNoPadding, encodeHexLowerCase } from '@oslojs/encoding';

/** Génère un secret opaque de 256 bits, affiché une seule fois dans un QR ou un email. */
export function generateOpaqueToken(): string {
	const bytes = new Uint8Array(32);
	crypto.getRandomValues(bytes);
	return encodeBase32LowerCaseNoPadding(bytes);
}

export function hashOpaqueToken(token: string): string {
	return encodeHexLowerCase(sha256(new TextEncoder().encode(token)));
}

/** N'accepte que des chemins internes, y compris leurs query strings. */
export function safeInternalPath(value: string | null, fallback = '/admin'): string {
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
		return fallback;
	}
	if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;

	try {
		const base = 'https://internal.invalid';
		const url = new URL(value, base);
		if (url.origin !== base) return fallback;
		return `${url.pathname}${url.search}${url.hash}`;
	} catch {
		return fallback;
	}
}
