import { describe, it, expect } from 'vitest';
import { parsePositiveInt, parseYear } from './params';

describe('parsePositiveInt', () => {
	it('lit un entier positif', () => {
		expect(parsePositiveInt('3', 1)).toBe(3);
		expect(parsePositiveInt(' 12 ', 1)).toBe(12);
	});
	it('retourne le repli si invalide', () => {
		for (const v of ['abc', '', '0', '-2', '1.5', '1e3', 'NaN', null, undefined, '99999999999999999999']) {
			expect(parsePositiveInt(v, 7)).toBe(7);
		}
	});
	it('respecte la borne max', () => {
		expect(parsePositiveInt('50', 1, 10)).toBe(1);
		expect(parsePositiveInt('10', 1, 10)).toBe(10);
	});
});

describe('parseYear', () => {
	it('accepte une année plausible', () => {
		expect(parseYear('2025', 2026)).toBe(2025);
	});
	it('retourne le repli sinon', () => {
		expect(parseYear('abc', 2026)).toBe(2026);
		expect(parseYear('12', 2026)).toBe(2026);
		expect(parseYear('99999', 2026)).toBe(2026);
	});
});
