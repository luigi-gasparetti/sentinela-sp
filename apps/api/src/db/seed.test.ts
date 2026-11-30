import { describe, expect, it } from 'vitest';
import { capacityFromHospital } from './seed.ts';

describe('hospital capacity seed mapping', () => {
  it('maps bed counts from the raw hospital record', () => {
    expect(
      capacityFromHospital(
        {
          quantidade_total_de_leitos_do_hosptial: 80,
          quantidade_total_de_leitos_sus_do_hosptial: 60,
          quantidade_de_leitos_de_uti_do_hosptial: 8,
          quantidade_de_leitos_de_uti_sus_do_hosptial: 5,
        },
        123,
      ),
    ).toEqual({
      facilityId: 123,
      generalBedsTotal: 80,
      generalBedsSus: 60,
      intensiveCareBedsTotal: 8,
      intensiveCareBedsSus: 5,
    });
  });
});
