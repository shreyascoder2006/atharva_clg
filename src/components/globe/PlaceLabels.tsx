import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';

import { AMBIENT_BY_ROUTE } from '@/data/fleet';
import { PORTS } from '@/data/shipment';
import { latLonToVector3 } from '@/lib/geo';
import { useShipment } from '@/store/shipment';
import { anchor } from './anchors';
import { facing } from './frame';
import { pick } from './pickState';
import { usePlaceSpecs } from './placeSpecs';

const cam = new Vector3();
const PORT_IDS = new Set(PORTS.map((p) => p.id));

/** Ports and chokepoints that are part of a live exception. */
function isAlerting(id: string, st: ReturnType<typeof useShipment.getState>): boolean {
  if (id === 'mundra') return st.hold0494 === 'active';
  if (id === 'babElMandeb') return st.redSea === 'active';
  if (id === 'jnpt') return st.customs === 'active';
  return false;
}

export function PlaceLabels() {
  const specs = usePlaceSpecs();
  const points = useMemo(
    () => specs.map((s) => ({ spec: s, position: latLonToVector3(s.place.at[0], s.place.at[1], 1.002) })),
    [specs],
  );

  useFrame(({ camera }) => {
    const d = camera.getWorldPosition(cam).length();
    // In the Risk lens the port congestion tags already name these hubs.
    const st = useShipment.getState();
    const riskLens = st.lens === 'risk';
    for (const { spec, position } of points) {
      const a = anchor(`place:${spec.id}`);
      a.position.copy(position);
      const [lo, hi] = spec.range;
      // Fade across the range boundary rather than popping.
      let edge = Math.min(1, Math.max(0, Math.min((d - lo) / 0.06, (hi - d) / 0.06)));
      let networkOff = false;
      if (spec.corridors) {
        const on = spec.corridors.filter((r) => st.showNetwork && st.networkModes[AMBIENT_BY_ROUTE[r]?.mode ?? 'sea']);
        networkOff = on.length === 0;
        if (on.some((r) => r === pick.ambient || r === st.focus?.routeId)) edge = 1;
      }
      // Another shipment's nodes show only while its route is hovered, unless they are alerting.
      const alerting = isAlerting(spec.place.id, st);
      const offRoute = !!spec.shipment && spec.shipment !== st.selected && spec.shipment !== pick.hovered && !alerting;
      const yield_ = (riskLens && spec.range[0] > 0 && PORT_IDS.has(spec.place.id)) || (spec.ambient && (!st.showNetwork || networkOff)) || offRoute ? 0 : 1;
      a.opacity = yield_ * edge * Math.max(0, Math.min(1, (facing(camera, position) - 0.08) / 0.2));
      a.priority = spec.ambient ? 6 : spec.shipment === st.selected ? 1 : alerting ? 2 : 3;
    }
  });

  return null;
}
