import { useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3, type Box3, type Group, type Material, type Object3D } from 'three';

const cam = new Vector3();
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The walk-in: an exterior shell (walls, roof, superstructure) that is solid from outside,
 * dissolves as the camera zooms through it, and is solid again once the camera is inside
 * the room, so the interior keeps its ceiling, walls and windows.
 */
export function useCutaway(bounds: Box3, fadeNear = 2, fadeFar = 18) {
  const materials = useRef<Material[]>([]);
  const register = useMemo(
    () => (m: Material | Material[] | null | undefined) => {
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) if (!materials.current.includes(mat)) materials.current.push(mat);
    },
    [],
  );
  useFrame(({ camera }) => {
    camera.getWorldPosition(cam);
    const inside = bounds.containsPoint(cam);
    const fade = inside ? 1 : smooth(fadeNear, fadeFar, bounds.distanceToPoint(cam));
    for (const m of materials.current) {
      m.transparent = fade < 0.999;
      m.opacity = fade;
      m.depthWrite = fade > 0.98;
      m.visible = fade > 0.02;
    }
  });
  return register;
}

/** Collect every mesh material under an object into the cutaway. */
export function shellOf(register: (m: Material | Material[]) => void) {
  return (o: Object3D | null) => {
    o?.traverse((c) => {
      const mesh = c as Object3D & { material?: Material | Material[] };
      if (mesh.material) register(mesh.material);
    });
  };
}

/** Clamp a value into a box, for keeping the camera target inside a building. */
export function clampTo(box: Box3, v: Vector3) {
  return v.clamp(box.min, box.max);
}

/** A slow back-and-forth along x for anything that should look busy. */
export function useShuttle(ref: RefObject<Group | null>, from: number, to: number, period: number, phase = 0) {
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = (Math.sin(((clock.elapsedTime + phase) / period) * Math.PI * 2) + 1) / 2;
    ref.current.position.x = from + (to - from) * t;
  });
}
