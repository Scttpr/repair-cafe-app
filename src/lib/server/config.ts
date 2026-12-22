/**
 * Configuration serveur centralisée (APP_URL, SMTP_*). Toute lecture de ces
 * variables d'environnement passe par ce module : ne pas relire
 * `process.env.APP_URL` / `SMTP_*` ailleurs.
 */
import { building } from '$app/environment';

/** Défaut d'APP_URL, aligné sur README, .env.example et docker-compose.yml. */
export const DEFAULT_APP_URL = 'http://localhost';

export interface AppConfig {
	appUrl: string;
	smtp: {
		host: string;
		port: number;
		user: string;
		pass: string;
		from: string;
	};
}

type Env = Record<string, string | undefined>;

/**
 * Construit la configuration depuis un environnement donné (testable).
 * En production (hors build), SMTP_HOST est obligatoire : sans lui, les liens
 * de connexion ne partiraient jamais et personne ne pourrait se connecter.
 */
export function loadConfig(env: Env, options: { building?: boolean } = {}): AppConfig {
	const smtpHost = env.SMTP_HOST?.trim();
	if (env.NODE_ENV === 'production' && !options.building && !smtpHost) {
		throw new Error(
			'Configuration invalide : SMTP_HOST doit être défini en production ' +
				'(serveur SMTP sortant pour les liens de connexion et les reçus).'
		);
	}

	const port = parseInt(env.SMTP_PORT || '', 10);
	return {
		appUrl: env.APP_URL?.trim() || DEFAULT_APP_URL,
		smtp: {
			host: smtpHost || 'localhost',
			port: Number.isInteger(port) && port > 0 ? port : 1025,
			user: env.SMTP_USER || '',
			pass: env.SMTP_PASS || '',
			from: env.SMTP_FROM || 'noreply@repaircafe.local'
		}
	};
}

export const config: AppConfig = loadConfig(process.env, { building });

/** URL publique de l'application (liens des emails, QR codes). */
export const APP_URL = config.appUrl;
