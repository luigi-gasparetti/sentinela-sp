import { useEffect, useState } from 'react';
import {
  FONT_SCALE_STEP,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  applyPreferences,
  clampFontScale,
  loadPreferences,
  savePreferences,
} from './accessibility.ts';
import { InstallButton } from './InstallButton.tsx';

export function AccessibilityToolbar() {
  const [preferences, setPreferences] = useState(loadPreferences);

  useEffect(() => {
    applyPreferences(preferences);
    savePreferences(preferences);
  }, [preferences]);

  const { highContrast, fontScale } = preferences;
  const changeScale = (scale: number) =>
    setPreferences((current) => ({ ...current, fontScale: clampFontScale(scale) }));

  return (
    <div className="a11y-toolbar" role="group" aria-label="Opções de acessibilidade">
      <button
        className="a11y-toolbar__button"
        type="button"
        aria-pressed={highContrast}
        onClick={() => setPreferences((current) => ({ ...current, highContrast: !highContrast }))}
      >
        Alto contraste: {highContrast ? 'ligado' : 'desligado'}
      </button>
      <span className="a11y-toolbar__group">
        <span id="font-scale-label">Tamanho do texto</span>
        <button
          className="a11y-toolbar__button"
          type="button"
          aria-label="Diminuir texto"
          aria-describedby="font-scale-label"
          disabled={fontScale <= MIN_FONT_SCALE}
          onClick={() => changeScale(fontScale - FONT_SCALE_STEP)}
        >
          A−
        </button>
        <output className="a11y-toolbar__value" aria-live="polite">
          {fontScale}%
        </output>
        <button
          className="a11y-toolbar__button"
          type="button"
          aria-label="Aumentar texto"
          aria-describedby="font-scale-label"
          disabled={fontScale >= MAX_FONT_SCALE}
          onClick={() => changeScale(fontScale + FONT_SCALE_STEP)}
        >
          A+
        </button>
        <button
          className="a11y-toolbar__button"
          type="button"
          disabled={fontScale === MIN_FONT_SCALE}
          onClick={() => changeScale(MIN_FONT_SCALE)}
        >
          Normal
        </button>
      </span>
      <InstallButton />
    </div>
  );
}
