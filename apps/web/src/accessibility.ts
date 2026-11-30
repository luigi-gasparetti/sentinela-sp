export const STORAGE_KEY = 'sentinela-sp:accessibility';
export const MIN_FONT_SCALE = 100;
export const MAX_FONT_SCALE = 150;
export const FONT_SCALE_STEP = 10;

export interface AccessibilityPreferences {
  highContrast: boolean;
  fontScale: number;
}

export const defaultPreferences: AccessibilityPreferences = {
  highContrast: false,
  fontScale: MIN_FONT_SCALE,
};

export function clampFontScale(value: number): number {
  if (!Number.isFinite(value)) return MIN_FONT_SCALE;
  const stepped = Math.round(value / FONT_SCALE_STEP) * FONT_SCALE_STEP;
  return Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, stepped));
}

export function loadPreferences(): AccessibilityPreferences {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) return defaultPreferences;
    const { highContrast, fontScale } = parsed as Record<string, unknown>;
    return {
      highContrast: highContrast === true,
      fontScale: typeof fontScale === 'number' ? clampFontScale(fontScale) : MIN_FONT_SCALE,
    };
  } catch {
    return defaultPreferences;
  }
}

export function savePreferences(preferences: AccessibilityPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Storage can be blocked; the preferences still apply for this visit.
  }
}

export function applyPreferences({ highContrast, fontScale }: AccessibilityPreferences): void {
  const root = document.documentElement;
  if (highContrast) root.setAttribute('data-contrast', 'high');
  else root.removeAttribute('data-contrast');
  root.style.setProperty('--font-scale', String(fontScale / 100));
  root.setAttribute('data-text-scale', String(fontScale));
}
