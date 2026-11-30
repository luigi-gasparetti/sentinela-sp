import { describe, expect, it } from 'vitest';
import { decodeAgeYears } from './age.ts';

describe('decodeAgeYears', () => {
  it('decodes the SINAN NU_IDADE_N year-unit format', () => {
    expect(decodeAgeYears('4017', null, null, null)).toBe(17);
    expect(decodeAgeYears('3008', null, null, null)).toBe(0);
    expect(decodeAgeYears('2120', null, null, null)).toBe(0);
  });

  it('falls back to legacy age and birth year when needed', () => {
    expect(decodeAgeYears(null, 'A042', null, null)).toBe(42);
    expect(decodeAgeYears(null, null, 2000, '2026-04-15')).toBe(26);
    expect(decodeAgeYears(null, null, 2030, '2026-04-15')).toBeNull();
  });

  it('rejects invalid ages and unknown units', () => {
    expect(decodeAgeYears('4999', null, null, null)).toBeNull();
    expect(decodeAgeYears('9008', null, null, null)).toBeNull();
    expect(decodeAgeYears('invalid', null, null, null)).toBeNull();
  });
});
