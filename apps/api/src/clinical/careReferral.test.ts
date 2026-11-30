import { ALARM_SIGNS, classifyCareReferral } from '@sentinela/shared';
import { describe, expect, it } from 'vitest';

describe('classifyCareReferral', () => {
  it('routes common symptoms to primary care', () => {
    expect(classifyCareReferral(['fever', 'headache'])).toEqual({
      level: 'primary_care',
      facilityType: 'primary_care',
    });
  });

  it.each(ALARM_SIGNS)('routes the alarm sign "$label" to emergency care', ({ id }) => {
    expect(classifyCareReferral([id])).toEqual({
      level: 'emergency',
      facilityType: 'hospital',
    });
  });

  it('keeps emergency routing when common symptoms are also selected', () => {
    expect(classifyCareReferral(['fever', 'persistent_vomiting'])).toEqual({
      level: 'emergency',
      facilityType: 'hospital',
    });
  });
});
