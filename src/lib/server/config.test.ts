import { describe, it, expect } from 'vitest';
import { loadConfig, DEFAULT_APP_URL } from './config';

describe('loadConfig', () => {
	it('applique les valeurs par défaut hors production', () => {
		const c = loadConfig({});
		expect(c.appUrl).toBe(DEFAULT_APP_URL);
		expect(c.smtp).toEqual({
			host: 'localhost',
			port: 1025,
			user: '',
			pass: '',
			from: 'noreply@repaircafe.local'
		});
	});

	it('lit APP_URL et SMTP_*', () => {
		const c = loadConfig({
			APP_URL: 'https://asso.example',
			SMTP_HOST: 'smtp.example',
			SMTP_PORT: '587',
			SMTP_USER: 'u',
			SMTP_PASS: 'p',
			SMTP_FROM: 'a@asso.example'
		});
		expect(c.appUrl).toBe('https://asso.example');
		expect(c.smtp).toEqual({ host: 'smtp.example', port: 587, user: 'u', pass: 'p', from: 'a@asso.example' });
	});

	it('ignore un SMTP_PORT invalide', () => {
		expect(loadConfig({ SMTP_PORT: 'abc' }).smtp.port).toBe(1025);
	});

	it('refuse de démarrer en production sans SMTP_HOST', () => {
		expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/SMTP_HOST/);
		expect(() => loadConfig({ NODE_ENV: 'production', SMTP_HOST: '  ' })).toThrow(/SMTP_HOST/);
	});

	it('accepte la production avec SMTP_HOST, et ne bloque pas le build', () => {
		expect(loadConfig({ NODE_ENV: 'production', SMTP_HOST: 'smtp.example' }).smtp.host).toBe('smtp.example');
		expect(() => loadConfig({ NODE_ENV: 'production' }, { building: true })).not.toThrow();
	});
});
