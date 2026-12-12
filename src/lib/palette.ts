/**
 * JS-side mirror of the CSS tokens in index.css.
 *
 * WebGL materials cannot read CSS custom properties, so these values are duplicated.
 * If a token changes there, change it here too.
 */
import { DARK_STAGE } from './stage';

export const PALETTE = {
  studio: '#F4F7FB',
  studio2: '#E6EEF8',
  ink: '#0F172A',
  muted: '#475569',
  subtle: '#5B6B80',

  ocean: '#D3E2F3',
  oceanDeep: '#C4D6EC',
  land: '#FAFBFD',
  coast: '#9DB0C8',
  rim: '#F2F7FE',
  halo: '#8FB8F2',

  cobalt: '#2563EB',
  emerald: '#059669',
  amber: '#D97706',
  crimson: '#DC2626',
  violet: '#7C3AED',
  sky: '#0284C7',
  indigo: '#4F46E5',
} as const;

export type Tone = 'cobalt' | 'emerald' | 'amber' | 'crimson' | 'violet' | 'sky' | 'indigo' | 'slate';

/** Status hues for DOM surfaces. On the dark stage they step lighter so text stays readable on navy. */
export const TONE_HEX: Record<Tone, string> = DARK_STAGE
  ? {
      cobalt: '#60A5FA',
      emerald: '#34D399',
      amber: '#FBBF24',
      crimson: '#F87171',
      violet: '#A78BFA',
      sky: '#38BDF8',
      indigo: '#818CF8',
      slate: '#94A3B8',
    }
  : {
      cobalt: PALETTE.cobalt,
      emerald: PALETTE.emerald,
      amber: PALETTE.amber,
      crimson: PALETTE.crimson,
      violet: PALETTE.violet,
      sky: PALETTE.sky,
      indigo: PALETTE.indigo,
      slate: PALETTE.muted,
    };

/** Transport modes are told apart by hue; status is layered on top of them. */
export const MODE_HEX = {
  road: PALETTE.violet,
  rail: PALETTE.violet,
  sea: PALETTE.cobalt,
  air: PALETTE.sky,
} as const;

/**
 * Arc colours on the dark orbital stage, mirrored in index.css (`--color-arc-*`).
 * Brighter, slightly cooler steps of the same hues, so they read on a night-side Earth.
 */
export const DARK_ARC = {
  sea: '#60A5FA',
  air: '#38BDF8',
  road: '#A78BFA',
  rail: '#A78BFA',
  done: '#34D399',
  alert: '#F87171',
  risk: '#FBBF24',
} as const;

export type AmbientMode = 'sea' | 'air' | 'rail';

/**
 * Ambient corridors are tinted by mode but desaturated, so the hero shipment stays the
 * loudest line on screen. Hovered or focused lanes lerp to the full mode colour.
 */
export const AMBIENT_TINT: Record<'dark' | 'light', Record<AmbientMode, string>> = {
  dark: { sea: '#60A5FA', air: '#7DD3FC', rail: '#C4B5FD' },
  light: { sea: '#4F6FA8', air: '#4E8DB8', rail: '#7E6FB8' },
};

export const AMBIENT_FULL: Record<'dark' | 'light', Record<AmbientMode, string>> = {
  dark: { sea: DARK_ARC.sea, air: DARK_ARC.air, rail: DARK_ARC.rail },
  light: { sea: MODE_HEX.sea, air: MODE_HEX.air, rail: MODE_HEX.rail },
};
