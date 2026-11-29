import type { RouteId, ShipmentId } from '@/data/shipment';

/**
 * What is under the pointer, written by RoutePicker and read by the arcs every frame.
 * Plain module state, not the store: hover changes at pointer rate and only the 3D layer
 * and the corridor tooltip care.
 */
export const pick = {
  /** A live shipment's route or vehicle. Wins over everything else. */
  hovered: null as ShipmentId | null,
  /** An ambient corridor, only when no live or booked route is under the pointer. */
  ambient: null as RouteId | null,
  /** Pointer position in canvas pixels, for the corridor tooltip. */
  x: 0,
  y: 0,
};

const listeners = new Set<() => void>();

/** Set the hovered ambient corridor; subscribers hear about it only when it changes. */
export function setAmbientHover(id: RouteId | null) {
  if (pick.ambient === id) return;
  pick.ambient = id;
  listeners.forEach((l) => l());
}

export function subscribeAmbientHover(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The tooltip's element, positioned directly by RoutePicker so moving it costs no render. */
export const corridorTip = { el: null as HTMLElement | null };
