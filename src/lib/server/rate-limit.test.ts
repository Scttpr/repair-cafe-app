import { describe, it, expect } from 'vitest';
import { RateLimiter } from './rate-limit';

describe('RateLimiter', () => {
	it('autorise les requêtes jusqu\'à la limite puis bloque', () => {
		const limiter = new RateLimiter(() => 1000);
		expect(limiter.allow('k', 3, 60000)).toBe(true);
		expect(limiter.allow('k', 3, 60000)).toBe(true);
		expect(limiter.allow('k', 3, 60000)).toBe(true);
		expect(limiter.allow('k', 3, 60000)).toBe(false);
		expect(limiter.allow('k', 3, 60000)).toBe(false);
	});

	it('réinitialise le compteur après la fenêtre', () => {
		let now = 1000;
		const limiter = new RateLimiter(() => now);
		expect(limiter.allow('k', 1, 60000)).toBe(true);
		expect(limiter.allow('k', 1, 60000)).toBe(false);
		now += 60001;
		expect(limiter.allow('k', 1, 60000)).toBe(true);
	});

	it('trace des compteurs indépendants par clé', () => {
		const limiter = new RateLimiter(() => 1000);
		expect(limiter.allow('a', 1, 60000)).toBe(true);
		expect(limiter.allow('a', 1, 60000)).toBe(false);
		expect(limiter.allow('b', 1, 60000)).toBe(true);
	});
});
