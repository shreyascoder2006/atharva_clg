import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';

import { LIVE_VIEWS } from '@/data/liveViews';
import { latLonToVector3 } from '@/lib/geo';
import { useShipment } from '@/store/shipment';
import { anchor } from './anchors';
import { facing, frame } from './frame';

const POS = new Map(LIVE_VIEWS.map((v) => [v.id, latLonToVector3(v.at[0], v.at[1], 1.0015)]));

/** Live-view tags fade in at regional scale (about 900 km up) and are fully there by 400 km. */
const SHOW_FROM = 0.14;
const SHOW_FULL = 0.065;
/** Below this altitude (about 45 km) a zoom-in over a port or road walks you into its live view. */
const ENTER_ALT = 0.007;
const ENTER_PX = 170;

const ndc = new Vector3();

/**
 * Positions the "Live view" tags over ports and road legs, and turns a sustained zoom-in
 * over one at the closest approach into the street-level live view.
 */
export function LiveAnchors() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);

  useFrame(({ camera: cam }) => {
    const near = Math.min(1, Math.max(0, (SHOW_FROM - frame.altitude) / (SHOW_FROM - SHOW_FULL)));
    for (const v of LIVE_VIEWS) {
      const p = POS.get(v.id)!;
      const a = anchor(`live:${v.id}`);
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
      for (const [id, p] of POS) {
        if (facing(camera, p) < 0.1) continue;
        ndc.copy(p).project(camera);
        if (ndc.z > 1) continue;
        const d = Math.hypot(((ndc.x + 1) / 2) * r.width - mx, ((1 - ndc.y) / 2) * r.height - my);
        if (d < bestD) {
          bestD = d;
          best = id;
        }
      }
      if (best) {
        streak = 0;
        useShipment.getState().enterLive(best);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => el.removeEventListener('wheel', onWheel);
  }, [gl, camera]);

  return null;
}
