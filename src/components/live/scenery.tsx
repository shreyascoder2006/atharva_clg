import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import type { Biome } from '@/data/liveViews';
import { cached } from './cache';
import { detailNoise, facade, waterNormals, type FacadeStyle } from './textures';

/* ------------------------------------------------------------------------------------------
 * Water: two layers of moving normals (swell and ripples) over a physical surface that
 * reflects the sky through the scene's environment map.
 * ---------------------------------------------------------------------------------------- */

export function WaterSurface({ color, size = 12000, rough = 0.06 }: { color: string; size?: number; rough?: number }) {
  const mat = useMemo(() => {
    const n1 = waterNormals().clone();
    n1.wrapS = n1.wrapT = RepeatWrapping;
    n1.repeat.set(size / 90, size / 90);
    const n2 = waterNormals().clone();
    n2.wrapS = n2.wrapT = RepeatWrapping;
    n2.repeat.set(size / 23, size / 23);
    n2.rotation = 0.7;
    return new MeshPhysicalMaterial({
      color,
      roughness: rough,
      metalness: 0,
      ior: 1.333,
      reflectivity: 0.6,
      normalMap: n1,
      normalScale: new Vector2(0.55, 0.55),
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      clearcoatNormalMap: n2,
      clearcoatNormalScale: new Vector2(0.35, 0.35),
      envMapIntensity: 1.25,
    });
  }, [color, size, rough]);
  useFrame((_, dt) => {
    const a = mat.normalMap!;
    a.offset.x += dt * 0.004;
    a.offset.y += dt * 0.0025;
    const b = mat.clearcoatNormalMap!;
    b.offset.x -= dt * 0.011;
    b.offset.y += dt * 0.007;
  });
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
      <planeGeometry args={[size, size, 1, 1]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------------------------------
 * Terrain from a height field, coloured by biome, with a detail map
 * ---------------------------------------------------------------------------------------- */

const BIOME_COLORS: Record<Biome, { low: string; mid: string; high: string; shore: string; dry: string }> = {
  tropical: { low: '#4f6a32', mid: '#3e5a2a', high: '#58703c', shore: '#6b5f4a', dry: '#7a7048' },
  arid: { low: '#c2a77b', mid: '#b39468', high: '#a68a62', shore: '#d2bd94', dry: '#9b8a5e' },
  temperate: { low: '#6a7c45', mid: '#5c703c', high: '#7a8650', shore: '#a59b7c', dry: '#8b8a58' },
};

export function hash2(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/**
 * Integer lattice hash in [0, 1): a few multiplies and shifts, several times faster than the
 * sine hash. Value noise calls it four times per sample and terrain painting samples it
 * millions of times, so this is most of a live view's build time.
 */
function ihash(x: number, z: number) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul((z | 0) + 0x3c6ef372, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x: number, z: number) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = ihash(xi, zi);
  const b = ihash(xi + 1, zi);
  const c = ihash(xi, zi + 1);
  const d = ihash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm2(x: number, z: number, oct = 5) {
  let t = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    t += a * vnoise(x * f, z * f);
    f *= 2.03;
    a *= 0.5;
  }
  return t;
}

/** A stable default: a fresh `[0, 0]` per render would rebuild the terrain on every render. */
const ORIGIN: [number, number] = [0, 0];

export function Terrain({
  heightAt,
  biome,
  size = 9000,
  segs = 260,
  center = ORIGIN,
  paint,
  texRes,
  cacheKey,
}: {
  heightAt: (x: number, z: number) => number;
  biome: Biome;
  size?: number;
  segs?: number;
  center?: [number, number];
  /** Adjust the ground colour at a point: fields, forest floor, dry grass. */
  paint?: (x: number, z: number, h: number, c: Color) => void;
  /**
   * Paint the ground colour into a texture this many pixels square instead of per vertex,
   * so field edges and patches stay crisp between the grid's vertices.
   */
  texRes?: number;
  /** Build once per page under this key: reopening the view or changing graphics reuses it. */
  cacheKey?: string;
}) {
  const built = useMemo(() => {
    const make = () => buildTerrain({ heightAt, biome, size, segs, center, paint, texRes });
    return cacheKey ? cached(`terrain:${cacheKey}:${segs}:${texRes ?? 0}`, make) : make();
  }, [heightAt, biome, size, segs, center, paint, texRes, cacheKey]);
  const mat = useMemo(() => {
    const d = detailNoise().clone();
    d.wrapS = d.wrapT = RepeatWrapping;
    d.repeat.set(size / 60, size / 60);
    if (built.map) return new MeshStandardMaterial({ map: built.map, bumpMap: d, bumpScale: 1.2, roughness: 0.95, metalness: 0 });
    return new MeshStandardMaterial({ vertexColors: true, map: d, roughness: 0.95, metalness: 0 });
  }, [size, built]);
  useEffect(
    () => () => {
      // Frees the GPU copies only; a cached build keeps its data and uploads again on reuse.
      built.geo.dispose();
      built.map?.dispose();
      mat.dispose();
    },
    [built, mat],
  );
  return <mesh geometry={built.geo} material={mat} receiveShadow />;
}

function buildTerrain({
  heightAt,
  biome,
  size,
  segs,
  center,
  paint,
  texRes,
}: {
  heightAt: (x: number, z: number) => number;
  biome: Biome;
  size: number;
  segs: number;
  center: [number, number];
  paint?: (x: number, z: number, h: number, c: Color) => void;
  texRes?: number;
}) {
  const g = new PlaneGeometry(size, size, segs, segs);
  g.rotateX(-Math.PI / 2);
  g.translate(center[0], 0, center[1]);
  const pos = g.attributes.position as BufferAttribute;
  const pal = BIOME_COLORS[biome];
  const cl = { low: new Color(pal.low), mid: new Color(pal.mid), high: new Color(pal.high), shore: new Color(pal.shore), dry: new Color(pal.dry) };
  const tmp = new Color();
  const colorAt = (x: number, z: number, h: number, grain: number) => {
    const n = fbm2(x / 420, z / 420, 4);
    const n2 = vnoise(x / 70, z / 70);
    if (h < 1.2) tmp.copy(cl.shore);
    else tmp.copy(cl.low).lerp(cl.mid, n).lerp(cl.dry, Math.max(0, n2 - 0.55) * 1.2);
    if (h > 40) tmp.lerp(cl.high, Math.min(1, (h - 40) / 120));
    paint?.(x, z, h, tmp);
    return tmp.multiplyScalar((0.85 + n2 * 0.25) * grain);
  };
  const heights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const h = heightAt(pos.getX(i), pos.getZ(i));
    heights[i] = h;
    pos.setY(i, h);
  }
  let map: CanvasTexture | null = null;
  if (texRes) {
    const c = document.createElement('canvas');
    c.width = c.height = texRes;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(texRes, texRes);
    const n = segs + 1;
    const x0 = center[0] - size / 2;
    const z0 = center[1] - size / 2;
    const px = size / texRes;
    for (let j = 0; j < texRes; j++) {
      const z = z0 + (j + 0.5) * px;
      const gz = ((j + 0.5) / texRes) * segs;
      const iz = Math.min(segs - 1, Math.floor(gz));
      const fz = gz - iz;
      for (let i = 0; i < texRes; i++) {
        const x = x0 + (i + 0.5) * px;
        const gx = ((i + 0.5) / texRes) * segs;
        const ix = Math.min(segs - 1, Math.floor(gx));
        const fx = gx - ix;
        const a = heights[iz * n + ix];
        const b = heights[iz * n + ix + 1];
        const d = heights[(iz + 1) * n + ix];
        const e = heights[(iz + 1) * n + ix + 1];
        const h = (a * (1 - fx) + b * fx) * (1 - fz) + (d * (1 - fx) + e * fx) * fz;
        const col = colorAt(x, z, h, 0.92 + hash2(x * 0.37, z * 0.61) * 0.12);
        const k = (j * texRes + i) * 4;
        // Linear to sRGB for the canvas.
        img.data[k] = Math.min(255, Math.pow(col.r, 1 / 2.2) * 255);
        img.data[k + 1] = Math.min(255, Math.pow(col.g, 1 / 2.2) * 255);
        img.data[k + 2] = Math.min(255, Math.pow(col.b, 1 / 2.2) * 255);
        img.data[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
  } else {
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const v = colorAt(pos.getX(i), pos.getZ(i), heights[i], 1);
      col.set([v.r, v.g, v.b], i * 3);
    }
    g.setAttribute('color', new BufferAttribute(col, 3));
  }
  g.computeVertexNormals();
  return { geo: g, map };
}

/* ------------------------------------------------------------------------------------------
 * Trees: broadleaf, palm and conifer, instanced, with per-tree colour and size
 * ---------------------------------------------------------------------------------------- */

function paint(g: BufferGeometry, c: string) {
  const col = new Color(c);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
  g.setAttribute('color', new BufferAttribute(arr, 3));
  return g;
}

function broadleaf() {
  const trunk = paint(new CylinderGeometry(0.22, 0.32, 3.2, 6).translate(0, 1.6, 0), '#5a4632');
  const crowns: BufferGeometry[] = [];
  const blobs: [number, number, number, number][] = [
    [0, 4.6, 0, 2.3],
    [1.1, 4.1, 0.4, 1.6],
    [-0.9, 4.3, -0.6, 1.7],
    [0.2, 5.6, -0.3, 1.5],
  ];
  for (const [x, y, z, r] of blobs) {
    const g = new IcosahedronGeometry(r, 1).toNonIndexed();
    const p = g.attributes.position as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = 0.85 + hash2(p.getX(i) * 3.1 + x, p.getY(i) * 2.7 + z) * 0.3;
      p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k * 0.85 + y, p.getZ(i) * k + z);
    }
    crowns.push(paint(g.translate(0, 0, 0), '#ffffff'));
  }
  const crown = mergeGeometries(crowns)!;
  // Darker underside, lighter top.
  const p = crown.attributes.position as BufferAttribute;
  const c = crown.attributes.color as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - 2.8) / 4));
    const g = new Color('#2f4a22').lerp(new Color('#6f8f45'), t);
    c.setXYZ(i, g.r, g.g, g.b);
  }
  const merged = mergeGeometries([trunk.toNonIndexed(), crown])!;
  merged.computeVertexNormals();
  return merged;
}

function palm() {
  const parts: BufferGeometry[] = [];
  const trunk = new CylinderGeometry(0.16, 0.26, 9, 6, 6).translate(0, 4.5, 0);
  const tp = trunk.attributes.position as BufferAttribute;
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + Math.pow(tp.getY(i) / 9, 2) * 0.9);
  parts.push(paint(trunk.toNonIndexed(), '#7d6a4f'));
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const frond = new PlaneGeometry(4.2, 0.9, 6, 1).toNonIndexed();
    const fp = frond.attributes.position as BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const u = (fp.getX(i) + 2.1) / 4.2;
      const y = -u * u * 1.8 + u * 0.6;
      const w = fp.getY(i) * (1 - u * 0.7);
      const x = u * 4.2;
      fp.setXYZ(i, x * Math.cos(a) - w * Math.sin(a) + 0.9, 9 + y, x * Math.sin(a) + w * Math.cos(a));
    }
    parts.push(paint(frond, k % 2 ? '#4e6e2c' : '#5f7f35'));
  }
  const m = mergeGeometries(parts)!;
  m.computeVertexNormals();
  return m;
}

function conifer() {
  const trunk = paint(new CylinderGeometry(0.18, 0.25, 2, 6).translate(0, 1, 0).toNonIndexed(), '#4d3b2a');
  const cones = [0, 1, 2].map((i) => paint(new ConeGeometry(2.2 - i * 0.55, 3.4, 7).translate(0, 3 + i * 1.7, 0).toNonIndexed(), i === 2 ? '#3c5a2f' : '#2f4b27'));
  const m = mergeGeometries([trunk, ...cones])!;
  m.computeVertexNormals();
  return m;
}

/* Far versions: the same silhouette and colours in a tenth of the triangles. */
function broadleafLo() {
  const trunk = paint(new CylinderGeometry(0.24, 0.32, 3.2, 4, 1, true).translate(0, 1.6, 0).toNonIndexed(), '#5a4632');
  const crown = new IcosahedronGeometry(2.6, 0).toNonIndexed();
  const p = crown.attributes.position as BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 1.05, p.getY(i) * 0.9 + 4.7, p.getZ(i) * 1.05);
  paint(crown, '#ffffff');
  const c = crown.attributes.color as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - 2.8) / 4));
    const g = new Color('#2f4a22').lerp(new Color('#6f8f45'), t);
    c.setXYZ(i, g.r, g.g, g.b);
  }
  const m = mergeGeometries([trunk, crown])!;
  m.computeVertexNormals();
  return m;
}

function palmLo() {
  const parts: BufferGeometry[] = [];
  const trunk = new CylinderGeometry(0.16, 0.26, 9, 4, 2, true).translate(0, 4.5, 0);
  const tp = trunk.attributes.position as BufferAttribute;
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + Math.pow(tp.getY(i) / 9, 2) * 0.9);
  parts.push(paint(trunk.toNonIndexed(), '#7d6a4f'));
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const frond = new PlaneGeometry(4.2, 1.1, 2, 1).toNonIndexed();
    const fp = frond.attributes.position as BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const u = (fp.getX(i) + 2.1) / 4.2;
      const y = -u * u * 1.8 + u * 0.6;
      const w = fp.getY(i) * (1 - u * 0.7);
      const x = u * 4.2;
      fp.setXYZ(i, x * Math.cos(a) - w * Math.sin(a) + 0.9, 9 + y, x * Math.sin(a) + w * Math.cos(a));
    }
    parts.push(paint(frond, k % 2 ? '#4e6e2c' : '#5f7f35'));
  }
  const m = mergeGeometries(parts)!;
  m.computeVertexNormals();
  return m;
}

function coniferLo() {
  const trunk = paint(new CylinderGeometry(0.18, 0.25, 2, 4, 1, true).translate(0, 1, 0).toNonIndexed(), '#4d3b2a');
  const cone = paint(new ConeGeometry(2.1, 7.4, 6, 1, true).translate(0, 5.3, 0).toNonIndexed(), '#2f4b27');
  const m = mergeGeometries([trunk, cone])!;
  m.computeVertexNormals();
  return m;
}

type TreeKind = 'broadleaf' | 'palm' | 'conifer';
const TREE_GEOS: Record<TreeKind, [() => BufferGeometry, () => BufferGeometry]> = {
  broadleaf: [broadleaf, broadleafLo],
  palm: [palm, palmLo],
  conifer: [conifer, coniferLo],
};
const geoCache = new Map<string, BufferGeometry>();
function treeGeo(kind: TreeKind, lo = false) {
  const key = `${kind}:${lo ? 1 : 0}`;
  let g = geoCache.get(key);
  if (!g) {
    g = TREE_GEOS[kind][lo ? 1 : 0]();
    geoCache.set(key, g);
  }
  return g;
}

export interface TreeSpot {
  x: number;
  y: number;
  z: number;
  s: number;
}

/** Side of a tree cell, metres: each cell is one instanced batch the camera can cull. */
const CELL = 700;
/** Cells nearer than this draw the full tree; farther ones the low-poly one. */
const NEAR = 600;
/** Only cells nearer than this cast shadows (the sun's shadow camera covers about this much). */
const SHADOW_NEAR = 520;

interface TreeCellData {
  spots: TreeSpot[];
  cx: number;
  cz: number;
}

/**
 * Trees, instanced in square cells. A cell outside the view is skipped whole (each batch
 * has its own bounding sphere), a far cell draws the low-poly tree, and only cells near the
 * camera cast shadows. Thousands of trees then cost what a few hundred did.
 */
export function Trees({ spots, kind, tint = '#ffffff', autumn = 0, shadow = true, lod = 'auto' }: { spots: TreeSpot[]; kind: TreeKind; tint?: string; autumn?: number; shadow?: boolean; lod?: 'auto' | 'lo' }) {
  const mat = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: kind === 'palm' ? 2 : 0 }), [kind]);
  useEffect(() => () => mat.dispose(), [mat]);
  const cells = useMemo(() => {
    const by = new Map<string, TreeCellData>();
    for (const p of spots) {
      const ix = Math.floor(p.x / CELL);
      const iz = Math.floor(p.z / CELL);
      const k = `${ix},${iz}`;
      let c = by.get(k);
      if (!c) by.set(k, (c = { spots: [], cx: (ix + 0.5) * CELL, cz: (iz + 0.5) * CELL }));
      c.spots.push(p);
    }
    return [...by.values()];
  }, [spots]);
  const refs = useRef<(InstancedMesh | null)[]>([]);
  const hi = treeGeo(kind, false);
  const lo = treeGeo(kind, true);

  useLayoutEffect(() => {
    const o = new Object3D();
    const c = new Color();
    const base = new Color(tint);
    const warm = new Color('#e0a050');
    cells.forEach((cell, ci) => {
      const m = refs.current[ci];
      if (!m) return;
      cell.spots.forEach((p, i) => {
        o.position.set(p.x, p.y - 0.2, p.z);
        o.rotation.set(0, hash2(p.x, p.z) * Math.PI * 2, (hash2(p.z, p.x) - 0.5) * 0.08);
        o.scale.setScalar(p.s);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        const h = hash2(p.x * 0.3, p.z * 0.7);
        c.copy(base).multiplyScalar(0.75 + h * 0.45);
        if (autumn && h > 0.75) c.multiply(warm);
        m.setColorAt(i, c);
      });
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      // Bounds from the instances, for culling. The low-poly tree fits inside the full one.
      m.geometry = hi;
      m.computeBoundingSphere();
      m.geometry = lod === 'lo' ? lo : hi;
    });
  }, [cells, tint, autumn, hi, lo, lod]);

  // Level of detail and shadow casting by distance, re-decided a few times a second.
  const tick = useRef(0);
  useFrame(({ camera }) => {
    if (tick.current++ % 8 !== 0) return;
    const { x, z } = camera.position;
    cells.forEach((cell, ci) => {
      const m = refs.current[ci];
      if (!m) return;
      const d = Math.hypot(cell.cx - x, cell.cz - z) - CELL * 0.7;
      const g = lod === 'lo' || d > NEAR ? lo : hi;
      if (m.geometry !== g) m.geometry = g;
      m.castShadow = shadow && d < SHADOW_NEAR;
    });
  });

  if (!spots.length) return null;
  return (
    <>
      {cells.map((cell, ci) => (
        <instancedMesh
          key={`${cell.cx},${cell.cz}`}
          ref={(m) => {
            refs.current[ci] = m;
          }}
          args={[lod === 'lo' ? lo : hi, mat, cell.spots.length]}
          // Cast from the start so the shadow shader compiles with the rest during warm-up;
          // the frame loop then turns far cells off.
          castShadow={shadow}
          receiveShadow
        />
      ))}
    </>
  );
}

/** Scatter tree spots on a jittered grid where `ok` allows and the ground is dry land. */
export function scatter(opts: { x0: number; x1: number; z0: number; z1: number; step: number; heightAt: (x: number, z: number) => number; ok: (x: number, z: number, h: number) => boolean; seed?: number; size?: [number, number]; cluster?: number; minDensity?: number }): TreeSpot[] {
  const out: TreeSpot[] = [];
  const seed = opts.seed ?? 1;
  const [s0, s1] = opts.size ?? [0.8, 1.5];
  for (let x = opts.x0; x < opts.x1; x += opts.step)
    for (let z = opts.z0; z < opts.z1; z += opts.step) {
      const jx = x + (hash2(x + seed, z) - 0.5) * opts.step;
      const jz = z + (hash2(z, x + seed) - 0.5) * opts.step;
      const density = opts.cluster ? fbm2(jx / opts.cluster, jz / opts.cluster, 3) : 1;
      if (opts.cluster && density < (opts.minDensity ?? 0.48)) continue;
      const h = opts.heightAt(jx, jz);
      if (h < 1.4 || !opts.ok(jx, jz, h)) continue;
      out.push({ x: jx, y: h, z: jz, s: s0 + hash2(jx * 1.3, jz * 0.7) * (s1 - s0) });
    }
  return out;
}

/* ------------------------------------------------------------------------------------------
 * Buildings with world-space facades (windows stay the right size on any box), lit at night
 * ---------------------------------------------------------------------------------------- */

export function facadeMaterial(style: FacadeStyle, tint = '#ffffff') {
  const map = facade(style, false);
  const lit = facade(style, true);
  const m = new MeshStandardMaterial({
    map,
    color: tint,
    emissiveMap: lit,
    emissive: new Color('#ffffff'),
    emissiveIntensity: 0,
    roughness: style === 'glass' ? 0.18 : 0.75,
    metalness: style === 'glass' ? 0.5 : 0.05,
  });
  const tile = style === 'plaster' ? [14, 24] : [24, 48];
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec4 fwp = modelMatrix * instanceMatrix * vec4(position, 1.0);
      #else
        vec4 fwp = modelMatrix * vec4(position, 1.0);
      #endif
      vec2 fuv = vec2((fwp.x + fwp.z) / ${tile[0].toFixed(1)}, fwp.y / ${tile[1].toFixed(1)});
      if (abs(normal.y) > 0.5) fuv = vec2(0.003, 0.003);
      #ifdef USE_MAP
        vMapUv = fuv;
      #endif
      #ifdef USE_EMISSIVEMAP
        vEmissiveMapUv = fuv;
      #endif`,
    );
  };
  m.customProgramCacheKey = () => `facade-${style}`;
  return m;
}

export interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rot?: number;
  /** Base height; defaults to the batch's `y`. */
  y?: number;
}

/** Many buildings of one style as one instanced mesh. */
export function Buildings({ specs, style, lamps, tint = '#ffffff', y = 0 }: { specs: BuildingSpec[]; style: FacadeStyle; lamps: number; tint?: string; y?: number }) {
  const ref = useRef<InstancedMesh>(null);
  const mat = useMemo(() => facadeMaterial(style, tint), [style, tint]);
  const geo = useMemo(() => boxUnit(), []);
  useLayoutEffect(() => {
    mat.emissiveIntensity = lamps * 1.6;
  }, [lamps, mat]);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    specs.forEach((b, i) => {
      o.position.set(b.x, b.y ?? y, b.z);
      o.rotation.set(0, b.rot ?? 0, 0);
      o.scale.set(b.w, b.h, b.d);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [specs, y]);
  if (!specs.length) return null;
  return <instancedMesh ref={ref} args={[geo, mat, specs.length]} castShadow receiveShadow frustumCulled={false} />;
}

let unitBox: BufferGeometry | null = null;
/** A unit box standing on y = 0, shared by every building batch. */
function boxUnit() {
  if (!unitBox) unitBox = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  return unitBox;
}

/* ------------------------------------------------------------------------------------------
 * Light masts with glowing heads and pools of light on the ground at night
 * ---------------------------------------------------------------------------------------- */

let poolTex: CanvasTexture | null = null;
function lightPoolTexture() {
  if (poolTex) return poolTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,214,160,1)');
  g.addColorStop(0.35, 'rgba(255,200,140,0.55)');
  g.addColorStop(1, 'rgba(255,190,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  poolTex = new CanvasTexture(c);
  poolTex.colorSpace = SRGBColorSpace;
  return poolTex;
}

export function LightMasts({ spots, lamps, height = 32, poolRadius = 55, color = '#ffd9a8', headRadius = 2.2 }: { spots: { x: number; y: number; z: number }[]; lamps: number; height?: number; poolRadius?: number; color?: string; headRadius?: number }) {
  const poles = useRef<InstancedMesh>(null);
  const heads = useRef<InstancedMesh>(null);
  const pools = useRef<InstancedMesh>(null);
  const g = useMemo(
    () => ({
      pole: new CylinderGeometry(0.28, 0.45, height, 8).translate(0, height / 2, 0),
      head: new CylinderGeometry(headRadius, headRadius, 0.8, 12).translate(0, height + 0.4, 0),
      pool: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    }),
    [height, headRadius],
  );
  const m = useMemo(
    () => ({
      pole: new MeshStandardMaterial({ color: '#9ea4a8', roughness: 0.5, metalness: 0.6 }),
      head: new MeshStandardMaterial({ color: '#d9dcdc', emissive: new Color(color), emissiveIntensity: 0 }),
      pool: new MeshStandardMaterial({ map: lightPoolTexture(), color: '#000000', emissive: new Color(color), emissiveMap: lightPoolTexture(), transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }),
    }),
    [color],
  );
  useLayoutEffect(() => {
    m.head.emissiveIntensity = lamps * 12;
    m.pool.opacity = lamps * 0.85;
    m.pool.emissiveIntensity = lamps * 0.9;
    if (pools.current) pools.current.visible = lamps > 0.02;
  }, [lamps, m]);
  useLayoutEffect(() => {
    const o = new Object3D();
    spots.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      poles.current?.setMatrixAt(i, o.matrix);
      heads.current?.setMatrixAt(i, o.matrix);
      o.position.set(s.x, s.y + 0.06, s.z);
      o.scale.set(poolRadius * 2, 1, poolRadius * 2);
      o.updateMatrix();
      pools.current?.setMatrixAt(i, o.matrix);
    });
    for (const r of [poles, heads, pools]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
  }, [spots, poolRadius]);
  return (
    <>
      <instancedMesh ref={poles} args={[g.pole, m.pole, spots.length]} castShadow frustumCulled={false} />
      <instancedMesh ref={heads} args={[g.head, m.head, spots.length]} frustumCulled={false} />
      <instancedMesh ref={pools} args={[g.pool, m.pool, spots.length]} frustumCulled={false} renderOrder={2} />
    </>
  );
}

/* ------------------------------------------------------------------------------------------
 * Wind turbines along a dyke (the North Sea coast at Maasvlakte)
 * ---------------------------------------------------------------------------------------- */

export function WindFarm({ spots }: { spots: { x: number; z: number; y: number }[] }) {
  const rotors = useRef<(Group | null)[]>([]);
  const m = useMemo(() => new MeshStandardMaterial({ color: '#eef0f0', roughness: 0.45 }), []);
  useFrame((_, dt) => {
    rotors.current.forEach((r, i) => {
      if (r) r.rotation.z += dt * (0.9 + (i % 3) * 0.12);
    });
  });
  return (
    <>
      {spots.map((s, i) => (
        <group key={i} position={[s.x, s.y, s.z]} rotation={[0, -0.3, 0]}>
          <mesh material={m} position={[0, 50, 0]} castShadow>
            <cylinderGeometry args={[1.2, 2.4, 100, 12]} />
          </mesh>
          <mesh material={m} position={[0, 101, -1.5]} castShadow>
            <boxGeometry args={[3.2, 3.6, 10]} />
          </mesh>
          <group
            ref={(g) => {
              rotors.current[i] = g;
            }}
            position={[0, 101, 3.8]}
          >
            <mesh material={m}>
              <sphereGeometry args={[1.6, 12, 10]} />
            </mesh>
            {[0, 1, 2].map((k) => (
              <group key={k} rotation={[0, 0, (k * Math.PI * 2) / 3]}>
                <mesh material={m} position={[0, 30, 0]} castShadow>
                  <boxGeometry args={[2.4, 58, 0.5]} />
                </mesh>
              </group>
            ))}
          </group>
        </group>
      ))}
    </>
  );
}

/** Dispose a material (or several) when the component goes. */
export function useDispose(...mats: Material[]) {
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
}
