/** Real-world dimensions and layout maths shared by the site scenes, in metres. */

/** A EUR-size pallet. */
export const PALLET = { w: 1.2, d: 1.0, h: 0.144 };
export const LOAD_H = 1.15;

export interface LoadSpec {
  x: number;
  y: number;
  z: number;
  /** Radians about Y. */
  rot?: number;
  /** Carton layers (0 for an empty pallet). */
  layers?: number;
}

export interface RackRun {
  /** Start of the run (x, z) and its direction along +x. */
  x: number;
  z: number;
  bays: number;
  levels: number;
  bayW?: number;
  depth?: number;
  levelH?: number;
}

/** Pallet positions in a rack run (front-to-back loads on each beam level). */
export function rackSlots(r: RackRun, fill: number, seed: number): LoadSpec[] {
  const out: LoadSpec[] = [];
  const bayW = r.bayW ?? 2.75;
  const levelH = r.levelH ?? 1.75;
  let s = seed;
  for (let i = 0; i < r.bays; i++)
    for (let l = 0; l < r.levels; l++)
      for (const k of [-0.65, 0.65]) {
        s = (s * 16807) % 2147483647;
        if ((s % 1000) / 1000 > fill) continue;
        const y = l === 0 ? 0.25 : l * levelH - 0.09;
        out.push({ x: r.x + i * bayW + bayW / 2 + k, y, z: r.z, rot: Math.PI / 2, layers: 2 + (s % 2) });
      }
  return out;
}
