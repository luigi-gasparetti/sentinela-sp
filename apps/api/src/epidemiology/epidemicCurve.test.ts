import { describe, expect, it } from 'vitest';
import { buildAgeDistribution, buildEpidemicCurve } from './epidemicCurve.ts';

describe('buildEpidemicCurve', () => {
  it('pivots diseases and fills missing epidemiological weeks with zero', () => {
    const result = buildEpidemicCurve([
      { disease: 'dengue', epiYear: 2026, epiWeek: 18, total: 20 },
      { disease: 'chikungunya', epiYear: 2026, epiWeek: 18, total: 8 },
      { disease: 'zika', epiYear: 2026, epiWeek: 20, total: 12 },
    ]);

    expect(result).toEqual({
      availableYears: [2026],
      weeks: [
        { epiYear: 2026, epiWeek: 18, all: 28, dengue: 20, chikungunya: 8, zika: 0 },
        { epiYear: 2026, epiWeek: 19, all: 0, dengue: 0, chikungunya: 0, zika: 0 },
        { epiYear: 2026, epiWeek: 20, all: 12, dengue: 0, chikungunya: 0, zika: 12 },
      ],
    });
  });

  it('applies primary and complementary privacy suppression within each week', () => {
    const result = buildEpidemicCurve([
      { disease: 'dengue', epiYear: 2026, epiWeek: 18, total: 2 },
      { disease: 'chikungunya', epiYear: 2026, epiWeek: 18, total: 1 },
      { disease: 'dengue', epiYear: 2026, epiWeek: 19, total: 2 },
      { disease: 'zika', epiYear: 2026, epiWeek: 19, total: 10 },
    ]);

    expect(result.weeks).toEqual([
      { epiYear: 2026, epiWeek: 18, all: null, dengue: null, chikungunya: null, zika: null },
      { epiYear: 2026, epiWeek: 19, all: 12, dengue: null, chikungunya: 0, zika: null },
    ]);
  });

  it('returns an empty curve when no eligible notifications exist', () => {
    expect(buildEpidemicCurve([])).toEqual({ weeks: [], availableYears: [] });
  });
});

describe('buildAgeDistribution', () => {
  it('uses the documented age bands, including their boundary ages', () => {
    const result = buildAgeDistribution([
      { disease: 'dengue', ageYears: 0, total: 10 },
      { disease: 'dengue', ageYears: 14, total: 1 },
      { disease: 'dengue', ageYears: 15, total: 10 },
      { disease: 'dengue', ageYears: 29, total: 2 },
      { disease: 'dengue', ageYears: 30, total: 10 },
      { disease: 'dengue', ageYears: 59, total: 3 },
      { disease: 'dengue', ageYears: 60, total: 10 },
      { disease: 'dengue', ageYears: 120, total: 5 },
    ]);

    expect(result.map(({ ageGroup, dengue }) => [ageGroup, dengue])).toEqual([
      ['0-14', 11],
      ['15-29', 12],
      ['30-59', 13],
      ['60+', 15],
    ]);
  });

  it('applies primary and complementary suppression across age-band cells', () => {
    const result = buildAgeDistribution([
      { disease: 'dengue', ageYears: 8, total: 1 },
      { disease: 'dengue', ageYears: 20, total: 10 },
      { disease: 'dengue', ageYears: 40, total: 20 },
      { disease: 'dengue', ageYears: 70, total: 30 },
    ]);

    expect(result.map(({ dengue }) => dengue)).toEqual([null, null, 20, 30]);
    expect(result.map(({ all }) => all)).toEqual([null, null, 20, 30]);
  });

  it('suppresses an additional disease cell when an age subtotal could reveal it', () => {
    const result = buildAgeDistribution([
      { disease: 'dengue', ageYears: 8, total: 2 },
      { disease: 'chikungunya', ageYears: 8, total: 20 },
      { disease: 'zika', ageYears: 8, total: 10 },
      { disease: 'chikungunya', ageYears: 20, total: 10 },
      { disease: 'zika', ageYears: 20, total: 10 },
      { disease: 'chikungunya', ageYears: 40, total: 10 },
      { disease: 'zika', ageYears: 40, total: 10 },
      { disease: 'chikungunya', ageYears: 70, total: 10 },
      { disease: 'zika', ageYears: 70, total: 10 },
    ]);

    expect(result[0]).toEqual({
      ageGroup: '0-14',
      all: 32,
      dengue: null,
      chikungunya: 20,
      zika: null,
    });
  });

  it('rejects invalid ages and counts', () => {
    expect(() => buildAgeDistribution([{ disease: 'dengue', ageYears: 121, total: 1 }])).toThrow(
      RangeError,
    );
    expect(() => buildAgeDistribution([{ disease: 'dengue', ageYears: 20, total: -1 }])).toThrow(
      RangeError,
    );
  });
});
