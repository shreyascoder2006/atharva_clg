import { useSyncExternalStore } from 'react';

import { useShipment } from '@/store/shipment';
import { railOffset, NAV_BAR_MOBILE } from './layout';

/**
 * One source of truth for the Control Tower's HUD geometry.
 *
 * The command bar, context panel, lens control, timeline, toasts and the globe's
 * screen-space framing (Studio → ViewOffset) all read these numbers, so opening the
 * panel or the escrow strip re-centres the globe in exactly the space that is left.
 */
export const GAP = 12;
export const BAR_H = 56;
export const TIMELINE_H = 56;
/** Extra height when the timeline expands to show the escrow pipeline. */
export const ESCROW_H = 92;
export const LENS_H = 36;
export const PANEL_W_WIDE = 360;
export const PANEL_W_MID = 340;
/** Bottom-sheet peek: the Next step card's first line and its button. */
export const SHEET_PEEK = 76;

/** Below this width the context panel becomes a bottom sheet. */
export const SHEET_BELOW = 1100;
/** Below this width the panel narrows to PANEL_W_MID. */
export const WIDE_FROM = 1440;
/** Below this width (phones) the command bar shrinks and the lens control moves into Layers. */
export const PHONE_BELOW = 768;

export interface HudInput {
  width: number;
  height: number;
  navCollapsed: boolean;
  panelOpen: boolean;
  timelineOpen: boolean;
  focusMode: boolean;
}

export interface HudLayout {
  phone: boolean;
  /** The context panel is a bottom sheet rather than a right-hand column. */
  sheet: boolean;
  rail: number;
  /** Bottom tab bar height on phones (the rail's mobile form). */
  navBottom: number;
  panelW: number;
  /** The panel (or sheet) takes screen space: open, and not hidden by focus mode. */
  panelShown: boolean;
  timelineH: number;
  /** Lens control row above the timeline, 0 when it lives in Layers. */
  lensH: number;
  /** Space the HUD covers on each side of the viewport, px. The globe centres in the rest. */
  insets: { top: number; right: number; bottom: number; left: number };
  /** The free rectangle's left and right edges, for centring toasts over the globe. */
  free: { left: number; right: number };
}

export function hudLayout(s: HudInput): HudLayout {
  const phone = s.width < PHONE_BELOW;
  const sheet = s.width < SHEET_BELOW;
  const rail = railOffset(s.navCollapsed, phone);
  const navBottom = phone ? NAV_BAR_MOBILE : 0;
  const panelW = sheet ? 0 : s.width < WIDE_FROM ? PANEL_W_MID : PANEL_W_WIDE;
  const panelShown = s.panelOpen && !s.focusMode;
  const timelineH = TIMELINE_H + (s.timelineOpen && !s.focusMode && !phone ? ESCROW_H : 0);
  const lensH = phone || s.focusMode ? 0 : LENS_H;

  const top = BAR_H + GAP;
  const right = !sheet && panelShown ? panelW + GAP * 2 : 0;
  // A bottom sheet's peek sits under the timeline; a side panel leaves the bottom alone.
  const sheetPeek = sheet && !s.focusMode ? SHEET_PEEK + GAP : 0;
  const bottom = navBottom + GAP + sheetPeek + timelineH + (lensH ? GAP / 2 + lensH : 0) + GAP;
  const left = rail;
  return {
    phone,
    sheet,
    rail,
    navBottom,
    panelW,
    panelShown,
    timelineH,
    lensH,
    insets: { top, right, bottom, left },
    free: { left: left + GAP, right: s.width - right - GAP },
  };
}

function subscribeResize(cb: () => void) {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
}
const widthNow = () => window.innerWidth;
const heightNow = () => window.innerHeight;

/** The live HUD layout for the current window and store state. */
export function useHudLayout(): HudLayout {
  const width = useSyncExternalStore(subscribeResize, widthNow, () => 1440);
  const height = useSyncExternalStore(subscribeResize, heightNow, () => 900);
  const navCollapsed = useShipment((s) => s.navCollapsed);
  const panelOpen = useShipment((s) => s.panelOpen);
  const timelineOpen = useShipment((s) => s.timelineOpen);
  const focusMode = useShipment((s) => s.focusMode);
  return hudLayout({ width, height, navCollapsed, panelOpen, timelineOpen, focusMode });
}
