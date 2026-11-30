import { describe, expect, it } from 'vitest';
import { buildRegisteredBedCapacity } from './bedCapacity.ts';

describe('buildRegisteredBedCapacity', () => {
  it('sums only each hospital’s latest registered bed counts', () => {
    const result = buildRegisteredBedCapacity([
      {
        facilityId: 1,
        observedAt: new Date('2026-01-01T00:00:00Z'),
        generalBedsTotal: 100,
        intensiveCareBedsTotal: 10,
      },
      {
        facilityId: 1,
        observedAt: new Date('2026-02-01T00:00:00Z'),
        generalBedsTotal: 120,
        intensiveCareBedsTotal: 12,
      },
      {
        facilityId: 2,
        observedAt: new Date('2026-01-15T00:00:00Z'),
        generalBedsTotal: 80,
        intensiveCareBedsTotal: null,
      },
    ]);

    expect(result).toEqual({ generalBeds: 200, complementaryBeds: 12 });
  });

  it('returns null when no hospital has a registered value for a bed category', () => {
    expect(
      buildRegisteredBedCapacity([
        {
          facilityId: 1,
          observedAt: new Date('2026-01-01T00:00:00Z'),
          generalBedsTotal: null,
          intensiveCareBedsTotal: null,
        },
      ]),
    ).toEqual({ generalBeds: null, complementaryBeds: null });
  });

  it('rejects invalid registered bed counts', () => {
    expect(() =>
      buildRegisteredBedCapacity([
        {
          facilityId: 1,
          observedAt: new Date('2026-01-01T00:00:00Z'),
          generalBedsTotal: -1,
          intensiveCareBedsTotal: 0,
        },
      ]),
    ).toThrow(RangeError);
  });
});
