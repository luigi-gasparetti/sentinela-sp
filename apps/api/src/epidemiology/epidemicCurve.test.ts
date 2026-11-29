import { describe, expect, it } from 'vitest';
import { buildEpidemicCurve } from './epidemicCurve.ts';

describe('buildEpidemicCurve', () => {
  it('pivots diseases and fills missing epidemiological weeks with zero', () => {
    const result = buildEpidemicCurve([
      { disease: 'dengue', epiYear: 2026, epiWeek: 18, total: 20 },
      { disease: 'chikungunya', epiYear: 2026, epiWeek: 18, total: 8 },
      { disease: 'zika', epiYear: 2026, epiWeek: 20, total: 12 },
    ]);

    expect(result.weeks).toEqual([
      { epiYear: 2026, epiWeek: 18, dengue: 20, chikungunya: 8, zika: 0 },
      { epiYear: 2026, epiWeek: 19, dengue: 0, chikungunya: 0, zika: 0 },
      { epiYear: 2026, epiWeek: 20, dengue: 0, chikungunya: 0, zika: 12 },
    ]);
  });

  it('applies primary and complementary privacy suppression within each week', () => {
    const result = buildEpidemicCurve([
      { disease: 'dengue', epiYear: 2026, epiWeek: 18, total: 2 },
      { disease: 'chikungunya', epiYear: 2026, epiWeek: 18, total: 1 },
      { disease: 'dengue', epiYear: 2026, epiWeek: 19, total: 2 },
      { disease: 'zika', epiYear: 2026, epiWeek: 19, total: 10 },
    ]);

    expect(result.weeks).toEqual([
      { epiYear: 2026, epiWeek: 18, dengue: null, chikungunya: null, zika: null },
      { epiYear: 2026, epiWeek: 19, dengue: null, chikungunya: 0, zika: null },
    ]);
  });

  it('returns an empty curve when no eligible notifications exist', () => {
    expect(buildEpidemicCurve([])).toEqual({ weeks: [] });
  });
});
