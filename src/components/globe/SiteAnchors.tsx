import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';

import { SITES } from '@/data/sites';
import { latLonToVector3 } from '@/lib/geo';
import { useShipment } from '@/store/shipment';
import { anchor } from './anchors';
import { facing, frame } from './frame';

/** Where each site is this frame: fixed for buildings, the live vessel for ships at sea. */
const sitePositions = new Map<string, Vector3>(SITES.map((s) => [s.id, new Vector3()]));

const FIXED = new Map(SITES.filter((s) => s.at).map((s) => [s.id, latLonToVector3(s.at![0], s.at![1], 1.0015)]));
const BERTH = new Map(SITES.filter((s) => s.berth).map((s) => [s.id, latLonToVector3(s.berth![0], s.berth![1], 1.0015)]));

/** Below this altitude (about 29 km) a zoom-in over a site walks you into it. */
const ENTER_ALT = 0.0045;
const ENTER_PX = 150;

const ndc = new Vector3();

/**
 * Positions the site labels (priority 2 in the label collision pass) and turns a zoom-in at
 * the closest approach into a walk-in: keep scrolling in over a factory, godown or ship and
 * it opens as its site twin.
 */
export function SiteAnchors() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);

  useFrame(({ camera: cam }) => {
    const alt = frame.altitude;
    // Labels come in at regional scale and are fully there by port scale.
    const near = Math.min(1, Math.max(0, (0.09 - alt) / 0.04));
    for (const s of SITES) {
      const p = sitePositions.get(s.id)!;
      if (s.kind === 'ship') {
        const t = frame.tracks[s.shipment];
        if (t && t.mode === 'sea' && t.phase !== 'origin' && t.phase !== 'delivered') p.copy(t.position);
        else p.copy(BERTH.get(s.id)!);
      } else p.copy(FIXED.get(s.id)!);
      const a = anchor(`site:${s.id}`);
      a.position.copy(p);
      a.opacity = near * Math.max(0, Math.min(1, (facing(cam, p) - 0.08) / 0.2));
    }
  });

  useEffect(() => {
    const el = gl.domElement;
    let streak = 0;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY >= 0 || frame.altitude > ENTER_ALT) {
        streak = 0;
        return;
      }
      // A few deliberate notches at the closest approach, not one stray scroll.
      const now = performance.now();
      streak = now - last < 700 ? streak + 1 : 1;
      last = now;
      if (streak < 3) return;
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      let best: string | null = null;
      let bestD = ENTER_PX;
      for (const [id, p] of sitePositions) {
        if (facing(camera, p) < 0.1) continue;
        ndc.copy(p).project(camera);
        if (ndc.z > 1) continue;
        const x = ((ndc.x + 1) / 2) * r.width;
        const y = ((1 - ndc.y) / 2) * r.height;
        const d = Math.hypot(x - mx, y - my);
        if (d < bestD) {
          bestD = d;
          best = id;
        }
      }
      if (best) {
        streak = 0;
        useShipment.getState().enterSite(best);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => el.removeEventListener('wheel', onWheel);
  }, [gl, camera]);

  return null;
}
