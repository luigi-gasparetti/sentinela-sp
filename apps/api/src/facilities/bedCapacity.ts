import type { HospitalBedCapacityResponse } from '@sentinela/shared';

export interface HospitalBedSnapshot {
  facilityId: number;
  observedAt: Date;
  generalBedsTotal: number | null;
  intensiveCareBedsTotal: number | null;
}

function assertCapacity(value: number | null): void {
  if (value !== null && (!Number.isInteger(value) || value < 0)) {
    throw new RangeError(`Quantidade de leitos inválida: ${value}.`);
  }
}

export function buildRegisteredBedCapacity(
  rows: readonly HospitalBedSnapshot[],
): HospitalBedCapacityResponse {
  const latestByFacility = new Map<number, HospitalBedSnapshot>();

  for (const row of rows) {
    if (!Number.isInteger(row.facilityId) || row.facilityId < 1) {
      throw new RangeError(`Identificador de hospital inválido: ${row.facilityId}.`);
    }
    if (!(row.observedAt instanceof Date) || !Number.isFinite(row.observedAt.getTime())) {
      throw new RangeError('Data de observação inválida para capacidade de leitos.');
    }
    assertCapacity(row.generalBedsTotal);
    assertCapacity(row.intensiveCareBedsTotal);

    const current = latestByFacility.get(row.facilityId);
    if (!current || row.observedAt > current.observedAt) {
      latestByFacility.set(row.facilityId, row);
    }
  }

  let generalBeds = 0;
  let reportedGeneralBeds = false;
  let complementaryBeds = 0;
  let reportedComplementaryBeds = false;

  for (const row of latestByFacility.values()) {
    if (row.generalBedsTotal !== null) {
      generalBeds += row.generalBedsTotal;
      reportedGeneralBeds = true;
    }
    if (row.intensiveCareBedsTotal !== null) {
      complementaryBeds += row.intensiveCareBedsTotal;
      reportedComplementaryBeds = true;
    }
  }

  return {
    generalBeds: reportedGeneralBeds ? generalBeds : null,
    complementaryBeds: reportedComplementaryBeds ? complementaryBeds : null,
  };
}
