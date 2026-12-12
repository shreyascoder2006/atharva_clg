/**
 * How each partner's own system looks. These portals belong to other (fictional)
 * companies, so on purpose they do not use the platform's navy-and-gold tokens: each
 * kind has its own palette, set as CSS variables on the portal's root and read with
 * `var(--pt-…)`. The palettes are original and avoid real carriers' colours.
 */
import type { CSSProperties } from 'react';

import { partnerIdentity, type PartnerIdentity, type PortalKind } from '@/autopilot/portals';
import type { Provider } from '@/data/providers';

export interface PortalBrand extends PartnerIdentity {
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

/** A broker's clearance desk: paper-white, slate ink, a plum header and teal "filed" marks. */
const CUSTOMS_VARS = {
  '--pt-bg': '#f6f5f8',
  '--pt-panel': '#ffffff',
  '--pt-ink': '#221d2b',
  '--pt-muted': '#625a6e',
  '--pt-line': '#e4e0ea',
  '--pt-nav': '#3b2350',
  '--pt-nav-ink': '#efe7f6',
  '--pt-primary': '#6b3f8f',
  '--pt-primary-ink': '#ffffff',
  '--pt-accent': '#1f8a7a',
  '--pt-accent-soft': '#dcf1ed',
  '--pt-ok-soft': '#dcf1ed',
  '--pt-danger': '#a8402f',
  '--pt-danger-soft': '#f7e2dd',
  '--pt-font': '"IBM Plex Sans", "Segoe UI", ui-sans-serif, system-ui, Arial, sans-serif',
} as CSSProperties;

const VARS: Record<PortalKind, CSSProperties> = { road: ROAD_VARS, ocean: OCEAN_VARS, customs: CUSTOMS_VARS };

export function brandFor(provider: Pick<Provider, 'id' | 'name' | 'city'> | undefined, kind: PortalKind, fallbackName: string): PortalBrand {
  return { ...partnerIdentity(provider, kind, fallbackName), vars: VARS[kind] };
}
