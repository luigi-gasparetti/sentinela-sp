import {
  AGE_GROUPS,
  DOENCAS,
  type AgeGroupKey,
  type ContagemPublica,
  type Doenca,
  type EpidemicAgeGroup,
  type EpidemicCurveWeek,
  type EpidemicHospitalizationByAge,
} from '@sentinela/shared';
import { suppressGroup, suppressProportion } from '../privacy/suppression.ts';

export interface GroupedEpidemicCount {
  disease: Doenca;
  epiYear: number;
  epiWeek: number;
  total: number;
}

export interface GroupedAgeCount {
  disease: Doenca;
  ageYears: number;
  total: number;
}

export interface GroupedHospitalizationCount {
  ageYears: number;
  wasHospitalized: boolean;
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

function ageGroupFor(ageYears: number): AgeGroupKey {
  const group = AGE_GROUPS.find(
    ({ min, max }) => ageYears >= min && (max === null || ageYears <= max),
  );
  if (!group) throw new RangeError(`Idade fora das faixas etárias suportadas: ${ageYears}.`);
  return group.key;
}

function assertCount(total: number): void {
  if (!Number.isInteger(total) || total < 0) {
    throw new RangeError(`Contagem inválida: ${total}.`);
  }
}

export function buildEpidemicCurve(rows: readonly GroupedEpidemicCount[]): {
  weeks: EpidemicCurveWeek[];
  availableYears: number[];
} {
  const countsByWeek = new Map<string, WeekCounts>();
  const firstWeekByYear = new Map<number, number>();
  const observedWeek53 = new Set<number>();
  const availableYears = new Set<number>();
  let latestYear = 0;
  let latestWeek = 0;

  for (const row of rows) {
    assertCount(row.total);
    if (
      !Number.isInteger(row.epiYear) ||
      row.epiYear < 1900 ||
      row.epiYear > 2100 ||
      !Number.isInteger(row.epiWeek) ||
      row.epiWeek < 1 ||
      row.epiWeek > 53
    ) {
      throw new RangeError('Registro agregado contém ano, semana ou contagem inválidos.');
    }
    availableYears.add(row.epiYear);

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

  if (countsByWeek.size === 0) return { weeks: [], availableYears: [] };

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
    availableYears: [...availableYears].sort((left, right) => left - right),
    weeks: weeks.map(({ epiYear, epiWeek, counts }) => {
      const { cells, total } = suppressGroup(DOENCAS.map((disease) => counts[disease]));
      const [dengue, chikungunya, zika] = cells;

      return {
        epiYear,
        epiWeek,
        all: total,
        dengue: dengue ?? null,
        chikungunya: chikungunya ?? null,
        zika: zika ?? null,
      };
    }),
  };
}

export function buildAgeDistribution(rows: readonly GroupedAgeCount[]): EpidemicAgeGroup[] {
  const countsByGroup = new Map<AgeGroupKey, Record<Doenca, number>>(
    AGE_GROUPS.map(({ key }) => [key, emptyCounts()]),
  );
  const countsForGroup = (group: AgeGroupKey): Record<Doenca, number> => {
    const counts = countsByGroup.get(group);
    if (!counts) throw new Error(`Faixa etária não inicializada: ${group}.`);
    return counts;
  };

  for (const row of rows) {
    if (!Number.isInteger(row.ageYears) || row.ageYears < 0 || row.ageYears > 120) {
      throw new RangeError(`Idade inválida para distribuição: ${row.ageYears}.`);
    }
    assertCount(row.total);
    const group = ageGroupFor(row.ageYears);
    countsForGroup(group)[row.disease] += row.total;
  }

  const totals = AGE_GROUPS.map(({ key }) =>
    DOENCAS.reduce((sum, disease) => sum + countsForGroup(key)[disease], 0),
  );
  const allCounts = suppressGroup(totals).cells;
  const diseaseCounts = new Map<Doenca, ContagemPublica[]>();
  for (const disease of DOENCAS) {
    diseaseCounts.set(
      disease,
      suppressGroup(AGE_GROUPS.map(({ key }) => countsForGroup(key)[disease])).cells,
    );
  }

  return AGE_GROUPS.map(({ key }, index) => {
    const publicCounts = DOENCAS.map((disease) => diseaseCounts.get(disease)?.[index] ?? null);
    const hiddenIndexes = publicCounts.flatMap((count, diseaseIndex) =>
      count === null ? [diseaseIndex] : [],
    );
    const hasHiddenPositiveCell = hiddenIndexes.some((diseaseIndex) => {
      const disease = DOENCAS[diseaseIndex];
      return disease !== undefined && countsForGroup(key)[disease] > 0;
    });

    if (allCounts[index] !== null && hiddenIndexes.length === 1 && hasHiddenPositiveCell) {
      let complement = -1;
      let smallestComplement = Number.POSITIVE_INFINITY;
      publicCounts.forEach((count, diseaseIndex) => {
        const disease = DOENCAS[diseaseIndex];
        if (count === null || disease === undefined) return;
        const rawCount = countsForGroup(key)[disease];
        if (rawCount === 0 || rawCount >= smallestComplement) return;
        complement = diseaseIndex;
        smallestComplement = rawCount;
      });
      if (complement !== -1) publicCounts[complement] = null;
    }

    return {
      ageGroup: key,
      all: allCounts[index] ?? null,
      dengue: publicCounts[0] ?? null,
      chikungunya: publicCounts[1] ?? null,
      zika: publicCounts[2] ?? null,
    };
  });
}

export function buildHospitalizationByAge(
  rows: readonly GroupedHospitalizationCount[],
): EpidemicHospitalizationByAge {
  const countsByGroup = new Map<AgeGroupKey, { known: number; hospitalized: number }>(
    AGE_GROUPS.map(({ key }) => [key, { known: 0, hospitalized: 0 }]),
  );
  const countsForGroup = (group: AgeGroupKey): { known: number; hospitalized: number } => {
    const counts = countsByGroup.get(group);
    if (!counts) throw new Error(`Faixa etária não inicializada: ${group}.`);
    return counts;
  };

  for (const row of rows) {
    if (!Number.isInteger(row.ageYears) || row.ageYears < 0 || row.ageYears > 120) {
      throw new RangeError(`Idade inválida para proporção de internações: ${row.ageYears}.`);
    }
    assertCount(row.total);
    const counts = countsForGroup(ageGroupFor(row.ageYears));
    counts.known += row.total;
    if (row.wasHospitalized) counts.hospitalized += row.total;
  }

  const ageCounts = AGE_GROUPS.map(({ key }) => countsForGroup(key));
  const publicHospitalizedCounts = suppressGroup(
    ageCounts.map(({ hospitalized }) => hospitalized),
  ).cells;
  const ageGroups = AGE_GROUPS.map(({ key }, index) => {
    const counts = countsForGroup(key);
    const proportion = suppressProportion(counts.hospitalized, counts.known).proportion;
    return {
      ageGroup: key,
      proportion: publicHospitalizedCounts[index] == null ? null : proportion,
    };
  });
  const totalHospitalized = ageCounts.reduce((sum, { hospitalized }) => sum + hospitalized, 0);
  const totalKnown = ageCounts.reduce((sum, { known }) => sum + known, 0);

  return {
    ageGroups,
    overallProportion: ageGroups.every(({ proportion }) => proportion !== null)
      ? suppressProportion(totalHospitalized, totalKnown).proportion
      : null,
  };
}
