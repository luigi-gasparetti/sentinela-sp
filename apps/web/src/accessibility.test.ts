import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STORAGE_KEY,
  applyPreferences,
  clampFontScale,
  defaultPreferences,
  loadPreferences,
  savePreferences,
} from './accessibility.ts';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

function fakeRoot() {
  const attributes = new Map<string, string>();
  const properties = new Map<string, string>();
  return {
    attributes,
    properties,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
    style: { setProperty: (name: string, value: string) => void properties.set(name, value) },
  };
}

describe('clampFontScale', () => {
  it('limits the scale to 100–150% in steps of 10', () => {
    expect(clampFontScale(80)).toBe(100);
    expect(clampFontScale(200)).toBe(150);
    expect(clampFontScale(124)).toBe(120);
    expect(clampFontScale(125)).toBe(130);
  });

  it('falls back to 100% for values that are not finite', () => {
    expect(clampFontScale(Number.NaN)).toBe(100);
    expect(clampFontScale(Number.POSITIVE_INFINITY)).toBe(100);
  });
});

describe('preferences storage', () => {
  beforeEach(() => vi.stubGlobal('window', { localStorage: fakeStorage() }));
  afterEach(() => vi.unstubAllGlobals());

  it('returns defaults when nothing is saved', () => {
    expect(loadPreferences()).toEqual(defaultPreferences);
  });

  it('restores saved preferences', () => {
    savePreferences({ highContrast: true, fontScale: 130 });
    expect(loadPreferences()).toEqual({ highContrast: true, fontScale: 130 });
  });

  it('sanitizes tampered or corrupt data', () => {
    vi.stubGlobal('window', {
      localStorage: fakeStorage({ [STORAGE_KEY]: '{"highContrast":"yes","fontScale":900}' }),
    });
    expect(loadPreferences()).toEqual({ highContrast: false, fontScale: 150 });

    vi.stubGlobal('window', { localStorage: fakeStorage({ [STORAGE_KEY]: '{not json' }) });
    expect(loadPreferences()).toEqual(defaultPreferences);
  });

  it('does not throw when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    vi.stubGlobal('window', { localStorage: blocked });
    expect(() => savePreferences(defaultPreferences)).not.toThrow();
    expect(loadPreferences()).toEqual(defaultPreferences);
  });
});

describe('applyPreferences', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sets and clears the high contrast attribute and the font scale', () => {
    const root = fakeRoot();
    vi.stubGlobal('document', { documentElement: root });

    applyPreferences({ highContrast: true, fontScale: 140 });
    expect(root.attributes.get('data-contrast')).toBe('high');
    expect(root.properties.get('--font-scale')).toBe('1.4');
    expect(root.attributes.get('data-text-scale')).toBe('140');

    applyPreferences({ highContrast: false, fontScale: 100 });
    expect(root.attributes.has('data-contrast')).toBe(false);
    expect(root.properties.get('--font-scale')).toBe('1');
  });
});
