import { Color } from 'three';

/**
 * The car's colours, read from the stylesheet.
 *
 * The CSS custom properties are the single source of truth: the DOM and the
 * 3D scene are tinted from the same values, so a colour can never drift
 * between the legend in the copy and the part it points at. The literals
 * below are the same values, used before the stylesheet has applied and as
 * the types for the rest of the app.
 */
const DEFAULTS = {
  clay: '#b9bec6',
  glass: '#0c0e10',
  ink: '#0b0c0e',
  accent: '#e10600',
  rubber: '#151617',
  part: '#c9cdd2',
  metal: '#9ba1a8',
  edge: '#7d848c',
  trim: '#dcdfe3',
  dash: '#2b2e32',
} as const;

export type PaletteName = keyof typeof DEFAULTS;
export type Palette = Record<PaletteName, Color>;

/** Resolves `--name` from the document, falling back to the literal above. */
function readCssColor(name: PaletteName): Color {
  const value =
    typeof getComputedStyle === 'function'
      ? getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()
      : '';

  return new Color(value || DEFAULTS[name]);
}

export const palette: Palette = Object.fromEntries(
  (Object.keys(DEFAULTS) as PaletteName[]).map((name) => [name, readCssColor(name)]),
) as Palette;

/** Re-reads every colour from the stylesheet, in place. */
export function refreshPalette(): void {
  for (const name of Object.keys(DEFAULTS) as PaletteName[]) {
    palette[name].copy(readCssColor(name));
  }
}
