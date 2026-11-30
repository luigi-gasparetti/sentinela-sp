function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const result = String(value).trim();
  return result.length > 0 ? result : null;
}

export function decodeAgeYears(
  encodedAge: unknown,
  legacyAge: unknown,
  birthYear: number | null,
  referenceDate: string | null,
): number | null {
  const ageValue = text(encodedAge);
  if (ageValue && /^\d{4}$/.test(ageValue)) {
    const value = Number(ageValue.slice(1));
    const unit = ageValue[0];
    if (unit === '4' && value <= 120) return value;
    if (['1', '2', '3'].includes(unit ?? '')) return 0;
  }

  const legacyValue = text(legacyAge);
  const legacyMatch = legacyValue?.match(/^([A-Za-z])(\d{3})$/);
  if (legacyMatch) {
    const unit = legacyMatch[1]?.toUpperCase();
    const value = Number(legacyMatch[2]);
    if (unit === 'A' && value <= 120) return value;
    if (['D', 'M', 'H'].includes(unit ?? '')) return 0;
  }

  const eventYear = referenceDate ? Number(referenceDate.slice(0, 4)) : null;
  if (birthYear && eventYear && eventYear >= birthYear) {
    const age = eventYear - birthYear;
    return age <= 120 ? age : null;
  }
  return null;
}
