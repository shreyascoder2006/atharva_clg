/**
 * How each partner's own system looks. These portals belong to other (fictional)
 * companies, so on purpose they do not use the platform's navy-and-gold tokens: each
 * kind has its own palette, set as CSS variables on the portal's root and read with
 * `var(--pt-…)`. The palettes are original and avoid real carriers' colours.
 */
import type { CSSProperties } from 'react';

import type { PortalKind } from '@/autopilot/portals';
import type { Provider } from '@/data/providers';

export interface PortalBrand {
  /** The product name in the portal's own header. */
  product: string;
  /** Short wordmark text. */
  wordmark: string;
  /** Shown in the window's address bar. `.example` is reserved, so it can never be a real site. */
  host: string;
  /** The desk the portal is signed in as. */
  desk: string;
  vars: CSSProperties;
}

/** A transporter's dispatch desk: dense, square, a dark green side rail and saffron accents. */
const ROAD_VARS = {
  '--pt-bg': '#f4f2ec',
  '--pt-panel': '#ffffff',
  '--pt-ink': '#1c2420',
  '--pt-muted': '#5a655e',
  '--pt-line': '#e2ddd1',
  '--pt-side': '#16211b',
  '--pt-side-ink': '#cfdcd4',
  '--pt-side-active': '#23362b',
  '--pt-primary': '#1f7a4d',
  '--pt-primary-ink': '#ffffff',
  '--pt-accent': '#d4950f',
  '--pt-accent-soft': '#fbefd0',
  '--pt-ok-soft': '#e0f1e7',
  '--pt-danger': '#b03a2e',
  '--pt-danger-soft': '#f8e1dd',
  '--pt-font': 'ui-sans-serif, system-ui, "Segoe UI", Roboto, Arial, sans-serif',
} as CSSProperties;

/** A carrier's booking portal: airy white, deep sea-teal navigation and coral highlights. */
const OCEAN_VARS = {
  '--pt-bg': '#f3f7f9',
  '--pt-panel': '#ffffff',
  '--pt-ink': '#0f222c',
  '--pt-muted': '#587080',
  '--pt-line': '#dbe6ec',
  '--pt-nav': '#0a3446',
  '--pt-nav-ink': '#e4f1f6',
  '--pt-primary': '#0d6a89',
  '--pt-primary-ink': '#ffffff',
  '--pt-accent': '#ee6447',
  '--pt-accent-soft': '#fde5df',
  '--pt-ok-soft': '#dff0f5',
  '--pt-danger': '#b23a32',
  '--pt-danger-soft': '#f9e0dd',
  '--pt-font': '"Avenir Next", "Segoe UI", ui-sans-serif, system-ui, Helvetica, Arial, sans-serif',
} as CSSProperties;

const KNOWN: Record<string, Omit<PortalBrand, 'vars'>> = {
  'tr-kathiawar': { product: 'Dispatch Desk', wordmark: 'Kathiawar Haul', host: 'dispatch.kathiawar-haul.example', desk: 'Rajkot dispatch (demo)' },
  'sl-orion': { product: 'Booking Portal', wordmark: 'ORION LINE', host: 'book.orion-line.example', desk: 'Sales desk · Mumbai (demo)' },
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function brandFor(provider: Pick<Provider, 'id' | 'name' | 'city'> | undefined, kind: PortalKind, fallbackName: string): PortalBrand {
  const vars = kind === 'road' ? ROAD_VARS : OCEAN_VARS;
  const known = provider && KNOWN[provider.id];
  if (known) return { ...known, vars };
  const name = provider?.name ?? fallbackName;
  return {
    product: kind === 'road' ? 'Dispatch Desk' : 'Booking Portal',
    wordmark: kind === 'road' ? name.replace(/\s+(Co\.|Ltd\.?|Lines?)$/i, '') : name.toUpperCase(),
    host: `${kind === 'road' ? 'dispatch' : 'book'}.${slug(name)}.example`,
    desk: `${provider?.city ?? 'Head office'} desk (demo)`,
    vars,
  };
}
