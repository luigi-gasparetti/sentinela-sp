import {
  COMMON_SYMPTOMS,
  type CommonSymptomId,
  type Doenca,
  type SymptomFrequencyResponse,
} from '@sentinela/shared';
import { suppressGroup } from '../privacy/suppression.ts';

type IndicatorStatus = 'present' | 'absent' | 'unknown';

export interface SymptomFrequencyCase {
  disease: Doenca;
  epiYear: number | null;
  isConfirmed: boolean | null;
  residenceMunicipalityCode: string | null;
  symptoms: Partial<Record<CommonSymptomId, IndicatorStatus>>;
}

function assertEpiYear(epiYear: number): void {
  if (!Number.isInteger(epiYear) || epiYear < 1900 || epiYear > 2100) {
    throw new RangeError(`Ano epidemiológico inválido: ${epiYear}.`);
  }
}

export function buildSymptomFrequency(
  rows: readonly SymptomFrequencyCase[],
  epiYear: number,
): SymptomFrequencyResponse {
  assertEpiYear(epiYear);

  const eligible = rows.filter(
    (row) =>
      (row.disease === 'chikungunya' || row.disease === 'zika') &&
      row.epiYear === epiYear &&
      row.isConfirmed === true &&
      row.residenceMunicipalityCode === '355030',
  );
  const patternCounts = new Map<string, { symptoms: CommonSymptomId[]; count: number }>();

  for (const row of eligible) {
    const statuses = COMMON_SYMPTOMS.map(({ id }) => row.symptoms[id]);
    if (statuses.some((status) => status !== 'present' && status !== 'absent')) continue;

    const symptoms = COMMON_SYMPTOMS.filter(({ id }) => row.symptoms[id] === 'present').map(
      ({ id }) => id,
    );
    const pattern = symptoms.join('|');
    const existing = patternCounts.get(pattern);
    patternCounts.set(pattern, { symptoms, count: (existing?.count ?? 0) + 1 });
  }

  const groupedPatterns = [...patternCounts].sort(([left], [right]) => left.localeCompare(right));
  const suppressed = suppressGroup(groupedPatterns.map(([, pattern]) => pattern.count));

  return {
    epiYear,
    denominator: suppressed.total,
    patterns: groupedPatterns.map(([, pattern], index) => ({
      symptoms: pattern.symptoms,
      count: suppressed.cells[index] ?? null,
    })),
  };
}
