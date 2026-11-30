import { COMMON_SYMPTOMS, type CommonSymptomId } from '@sentinela/shared';
import { describe, expect, it } from 'vitest';
import { buildSymptomFrequency, type SymptomFrequencyCase } from './symptomFrequency.ts';

function symptomCase(overrides: Partial<SymptomFrequencyCase> = {}): SymptomFrequencyCase {
  return {
    disease: 'chikungunya',
    epiYear: 2026,
    isConfirmed: true,
    residenceMunicipalityCode: '355030',
    symptoms: Object.fromEntries(COMMON_SYMPTOMS.map(({ id }) => [id, 'absent'])),
    ...overrides,
  };
}

function withSymptoms(...present: CommonSymptomId[]): SymptomFrequencyCase {
  return symptomCase({
    symptoms: Object.fromEntries(
      COMMON_SYMPTOMS.map(({ id }) => [id, present.includes(id) ? 'present' : 'absent']),
    ),
  });
}

describe('buildSymptomFrequency', () => {
  it('counts exact symptom patterns for confirmed current-year city residents only', () => {
    const result = buildSymptomFrequency(
      [
        ...Array.from({ length: 5 }, () => withSymptoms('fever', 'headache')),
        ...Array.from({ length: 5 }, () =>
          symptomCase({
            disease: 'zika',
            symptoms: withSymptoms('headache').symptoms,
          }),
        ),
        symptomCase({ isConfirmed: false }),
        symptomCase({ epiYear: 2025 }),
        symptomCase({ residenceMunicipalityCode: '3550301' }),
      ],
      2026,
    );

    expect(result).toEqual({
      epiYear: 2026,
      denominator: 10,
      patterns: expect.arrayContaining([
        { symptoms: ['fever', 'headache'], count: 5 },
        { symptoms: ['headache'], count: 5 },
      ]),
    });
  });

  it('uses only complete symptom records in the denominator', () => {
    const incomplete = symptomCase({
      symptoms: { ...withSymptoms('fever').symptoms, headache: 'unknown' },
    });
    const result = buildSymptomFrequency(
      [...Array.from({ length: 5 }, () => withSymptoms('fever')), incomplete],
      2026,
    );

    expect(result.denominator).toBe(5);
    expect(result.patterns[0]).toEqual({ symptoms: ['fever'], count: 5 });
  });

  it('suppresses small pattern cells and complementary cells', () => {
    const result = buildSymptomFrequency(
      [
        ...Array.from({ length: 4 }, () => withSymptoms('fever')),
        ...Array.from({ length: 6 }, () => withSymptoms('headache')),
      ],
      2026,
    );

    expect(result.denominator).toBe(10);
    expect(result.patterns.map(({ count }) => count)).toEqual([null, null]);
  });

  it('suppresses the entire denominator when fewer than five complete records exist', () => {
    const result = buildSymptomFrequency(
      Array.from({ length: 4 }, () => withSymptoms('fever')),
      2026,
    );

    expect(result).toEqual({
      epiYear: 2026,
      denominator: null,
      patterns: [{ symptoms: ['fever'], count: null }],
    });
  });

  it('returns an empty public result when no eligible cases exist', () => {
    expect(buildSymptomFrequency([], 2026)).toEqual({
      epiYear: 2026,
      denominator: 0,
      patterns: [],
    });
  });

  it('rejects invalid epidemiological years', () => {
    expect(() => buildSymptomFrequency([], 1800)).toThrow(RangeError);
  });
});
