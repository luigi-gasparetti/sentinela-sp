import { DOENCAS, type Doenca, type EpidemicCurveResponse } from '@sentinela/shared';
import { suppressGroup } from '../privacy/suppression.ts';

export interface GroupedEpidemicCount {
  disease: Doenca;
  epiYear: number;
  epiWeek: number;
  total: number;
}

interface WeekCounts {
  epiYear: number;
  epiWeek: number;
  counts: Record<Doenca, number>;
}

function emptyCounts(): Record<Doenca, number> {
  return { dengue: 0, chikungunya: 0, zika: 0 };
}

function weekKey(epiYear: number, epiWeek: number): string {
  return `${epiYear}-${epiWeek}`;
}

export function buildEpidemicCurve(rows: readonly GroupedEpidemicCount[]): EpidemicCurveResponse {
  const countsByWeek = new Map<string, WeekCounts>();
  const firstWeekByYear = new Map<number, number>();
  const observedWeek53 = new Set<number>();
  let latestYear = 0;
  let latestWeek = 0;

  for (const row of rows) {
    if (
      !Number.isInteger(row.epiYear) ||
      row.epiYear < 1900 ||
      row.epiYear > 2100 ||
      !Number.isInteger(row.epiWeek) ||
      row.epiWeek < 1 ||
      row.epiWeek > 53 ||
      !Number.isInteger(row.total) ||
      row.total < 0
    ) {
      throw new RangeError('Registro agregado contém ano, semana ou contagem inválidos.');
    }

    const key = weekKey(row.epiYear, row.epiWeek);
    const week = countsByWeek.get(key) ?? {
      epiYear: row.epiYear,
      epiWeek: row.epiWeek,
      counts: emptyCounts(),
    };
    week.counts[row.disease] += row.total;
    countsByWeek.set(key, week);

    firstWeekByYear.set(
      row.epiYear,
      Math.min(firstWeekByYear.get(row.epiYear) ?? row.epiWeek, row.epiWeek),
    );
    if (row.epiWeek === 53) observedWeek53.add(row.epiYear);
    if (row.epiYear > latestYear || (row.epiYear === latestYear && row.epiWeek > latestWeek)) {
      latestYear = row.epiYear;
      latestWeek = row.epiWeek;
    }
  }

  if (countsByWeek.size === 0) return { weeks: [] };

  const firstYear = Math.min(...firstWeekByYear.keys());
  const weeks: WeekCounts[] = [];
  for (let epiYear = firstYear; epiYear <= latestYear; epiYear++) {
    const firstWeek = epiYear === firstYear ? (firstWeekByYear.get(epiYear) ?? 1) : 1;
    const lastWeek = epiYear === latestYear ? latestWeek : observedWeek53.has(epiYear) ? 53 : 52;

    for (let epiWeek = firstWeek; epiWeek <= lastWeek; epiWeek++) {
      weeks.push(
        countsByWeek.get(weekKey(epiYear, epiWeek)) ?? {
          epiYear,
          epiWeek,
          counts: emptyCounts(),
        },
      );
    }
  }

  return {
    weeks: weeks.map(({ epiYear, epiWeek, counts }) => {
      const [dengue, chikungunya, zika] = suppressGroup(
        DOENCAS.map((disease) => counts[disease]),
      ).cells;

      return {
        epiYear,
        epiWeek,
        dengue: dengue ?? null,
        chikungunya: chikungunya ?? null,
        zika: zika ?? null,
      };
    }),
  };
}
