import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Batch } from '../batch';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';

import { containerSides } from '@/components/sites/textures';
import type { LiveVessel } from '@/data/liveViews';
import { facade } from '../textures';
import { BOX, QUAY_Y } from './layout';

/**
 * A container ship alongside the quay, bow to -x. The hull is lofted from its plan (a
 * fine entry at the bow, parallel midbody, a transom stern), painted with a boot-top,
 * draft marks and its name; then the forecastle, hatch covers, lashing bridges, the
 * accommodation block with its bridge wings, the funnel, and the deck cargo.
 */

export const DECK_Y = 12.5;
const HATCH_H = 1.4;
export const ROW_PITCH = 2.52;
export const BAY_PITCH = 13.4;

export const CONTAINER_COLORS = ['#2a5d8f', '#1f4e79', '#a8392c', '#8e2f25', '#3c6e47', '#6b7378', '#c56a2b', '#d6d3cb', '#2b7a78', '#7b2c4f', '#c49b22', '#4b3f72', '#9c9a94', '#1e3346', '#9c4f2b', '#5b7f3a'];

export interface ShipPlan {
  loa: number;
  beam: number;
  z: number;
  rows: number;
  /** Bay centre x positions on deck. */
  bays: number[];
  /** Accommodation and funnel x. */
  houseX: number;
  funnelX: number;
  rowZ: (r: number) => number;
  /** Stack height (tiers on deck) per bay index and row. */
  tiers: (bay: number, row: number) => number;
}

export function shipPlan(v: LiveVessel): ShipPlan {
  const L = v.loa;
  const B = v.beam;
  const z = -(B / 2 + 3.2);
  const rows = Math.floor((B - 2) / ROW_PITCH);
  const houseX = L / 2 - L * 0.24;
  const funnelX = L / 2 - L * 0.1;
  const bays: number[] = [];
  for (let x = -L / 2 + L * 0.13; x < L / 2 - L * 0.06; x += BAY_PITCH) {
    if (Math.abs(x - houseX) < 13 || Math.abs(x - funnelX) < 10) continue;
    bays.push(x);
  }
  const rowZ = (r: number) => z + (r - (rows - 1) / 2) * ROW_PITCH;
  let s = Math.round(L * 7 + B);
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const table = bays.map((x) => {
    // Taper at the bow (line of sight from the bridge) and lower stacks forward.
    const fwd = (x + L / 2) / L;
    const cap = fwd < 0.2 ? 3 : fwd < 0.35 ? 5 : 7;
    const base = Math.max(1, Math.round(cap - rnd() * 2.5));
    return Array.from({ length: rows }, (_, r) => {
      const edge = r === 0 || r === rows - 1 ? 1 : 0;
      return Math.max(0, base - edge - (rnd() < 0.12 ? 1 : 0));
    });
  });
  return { loa: L, beam: B, z, rows, bays, houseX, funnelX, rowZ, tiers: (b, r) => table[b]?.[r] ?? 0 };
}

/** Half-breadth at x (bow at -L/2) and height fraction (flare at the bow). */
function halfBreadth(x: number, L: number, B: number, hf: number) {
  const t = (x + L / 2) / L;
  let hb = B / 2;
  if (t < 0.2) {
    const k = t / 0.2;
    hb = (B / 2) * Math.pow(Math.sin((k * Math.PI) / 2), 0.75);
    hb *= 0.7 + 0.3 * hf; // flare: wider at the deck than at the waterline
  } else if (t > 0.94) {
    const k = (t - 0.94) / 0.06;
    hb = (B / 2) * (1 - 0.1 * k * k);
  }
  return Math.max(hb, 0.15);
}

function hullTexture(v: LiveVessel, uName: [number, number][], uStern: [number, number], h: number, yBottom: number, yTop: number) {
  const W = 4096;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const yPx = (y: number) => H - ((y - yBottom) / (yTop - yBottom)) * H;
  ctx.fillStyle = v.hull;
  ctx.fillRect(0, 0, W, H);
  // Antifouling below the boot-top, the boot-top stripe, a thin white sheer line.
  ctx.fillStyle = '#7a2a22';
  ctx.fillRect(0, yPx(-0.6), W, H);
  ctx.fillStyle = '#9b2f25';
  ctx.fillRect(0, yPx(1.2), W, yPx(-0.6) - yPx(1.2));
  ctx.fillStyle = 'rgba(235,235,230,0.9)';
  ctx.fillRect(0, yPx(yTop - 0.4), W, 5);
  // Rust weeping and scuffs.
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    const x = r() * W;
    const y0 = yPx(yTop - r() * 3);
    const len = 20 + r() * 120;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, `rgba(120,64,40,${0.15 + r() * 0.25})`);
    g.addColorStop(1, 'rgba(120,64,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y0, 2 + r() * 3, len);
  }
  // Name on both bows and the stern; draft marks at bow and stern.
  ctx.fillStyle = '#f2f2ee';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${H * 0.16}px Inter, Arial, sans-serif`;
  const name = v.name.toUpperCase();
  for (const [u0, dir] of uName) {
    ctx.save();
    ctx.translate(u0 * W, yPx(yTop - 3.2));
    ctx.textAlign = dir > 0 ? 'left' : 'right';
    ctx.fillText(name, 0, 0);
    ctx.restore();
    for (let d = 2; d <= 12; d += 2) {
      ctx.font = `700 ${H * 0.05}px Inter, Arial, sans-serif`;
      ctx.fillText(`${d}M`, u0 * W + dir * -40, yPx(d - 2.5));
    }
    ctx.font = `800 ${H * 0.16}px Inter, Arial, sans-serif`;
  }
  ctx.textAlign = 'center';
  ctx.font = `800 ${H * 0.11}px Inter, Arial, sans-serif`;
  ctx.fillText(name, ((uStern[0] + uStern[1]) / 2) * W, yPx(yTop - 2.6));
  ctx.font = `700 ${H * 0.06}px Inter, Arial, sans-serif`;
  ctx.fillText('MAJURO', ((uStern[0] + uStern[1]) / 2) * W, yPx(yTop - 5));
  void h;
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** The hull shell, with u running around the plan (starboard → transom → port). */
function hullGeometry(v: LiveVessel, yBottom: number, yTop: number) {
  const L = v.loa;
  const B = v.beam;
  const N = 90;
  const levels = [yBottom, 0, yTop * 0.55, yTop];
  const xs = Array.from({ length: N + 1 }, (_, i) => -L / 2 + (L * (1 - Math.cos((i / N) * Math.PI))) / 2);
  // Plan ring at each level: starboard (z+) bow→stern, port (z−) stern→bow.
  const ring = (hf: number) => {
    const pts: [number, number][] = [];
    for (const x of xs) pts.push([x, halfBreadth(x, L, B, hf)]);
    for (let i = xs.length - 1; i >= 0; i--) pts.push([xs[i], -halfBreadth(xs[i], L, B, hf)]);
    pts.push(pts[0]);
    return pts;
  };
  const rings = levels.map((y) => ring((y - yBottom) / (yTop - yBottom)));
  const len = [0];
  const top = rings[rings.length - 1];
  for (let i = 1; i < top.length; i++) len.push(len[i - 1] + Math.hypot(top[i][0] - top[i - 1][0], top[i][1] - top[i - 1][1]));
  const total = len[len.length - 1];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const cols = top.length;
  levels.forEach((y, li) => {
    rings[li].forEach(([x, z], i) => {
      pos.push(x, y, z);
      uv.push(len[i] / total, (y - yBottom) / (yTop - yBottom));
    });
  });
  for (let li = 0; li < levels.length - 1; li++)
    for (let i = 0; i < cols - 1; i++) {
      const a = li * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Where the names go, in u: just aft of each bow, and the transom.
  const midStar = len[xs.length - 1] / total;
  const midPort = len[xs.length] / total;
  const bowStar = len[Math.round(N * 0.12)] / total;
  const bowPort = 1 - bowStar;
  const deck = new Shape(top.map(([x, z]) => ({ x, y: z }) as never));
  return { hull: g, deck, names: [[bowStar, 1], [bowPort, -1]] as [number, number][], stern: [midStar, midPort] as [number, number] };
}

const tmpO = new Object3D();
/** Keel depth below the waterline, metres. */
const yBottom = -9;

export function Ship({ vessel, plan, lamps, quayX = 0 }: { vessel: LiveVessel; plan: ShipPlan; lamps: number; quayX?: number }) {
  const L = vessel.loa;
  const B = vessel.beam;
  const built = useMemo(() => {
    const h = hullGeometry(vessel, yBottom, DECK_Y);
    const tex = hullTexture(vessel, h.names, h.stern, DECK_Y - yBottom, yBottom, DECK_Y);
    const deckGeo = new ShapeGeometry(h.deck, 1);
    deckGeo.rotateX(Math.PI / 2);
    return { ...h, tex, deckGeo };
  }, [vessel]);

  const mats = useMemo(() => {
    const sides = containerSides();
    const cmap = sides.map.clone();
    cmap.wrapS = cmap.wrapT = RepeatWrapping;
    cmap.repeat.set(5, 1);
    const cnorm = sides.normalMap.clone();
    cnorm.wrapS = cnorm.wrapT = RepeatWrapping;
    cnorm.repeat.set(5, 1);
    return {
      hull: new MeshStandardMaterial({ map: built.tex, roughness: 0.55, metalness: 0.2 }),
      deck: new MeshStandardMaterial({ color: '#5b6b5c', roughness: 0.85, side: DoubleSide }),
      hatch: new MeshStandardMaterial({ color: '#556b62', roughness: 0.7, metalness: 0.3 }),
      steel: new MeshStandardMaterial({ color: '#b8bdbf', roughness: 0.5, metalness: 0.5 }),
      lashing: new MeshStandardMaterial({ color: '#7f878c', roughness: 0.55, metalness: 0.55 }),
      house: new MeshStandardMaterial({ map: facade('office', false), color: '#ffffff', roughness: 0.45, metalness: 0.1, emissiveMap: facade('office', true), emissive: new Color('#ffd7a0'), emissiveIntensity: 0 }),
      white: new MeshStandardMaterial({ color: '#eceeed', roughness: 0.5 }),
      funnel: new MeshStandardMaterial({ color: vessel.funnel, roughness: 0.5 }),
      black: new MeshStandardMaterial({ color: '#1b1d1f', roughness: 0.6 }),
      box: new MeshStandardMaterial({ map: cmap, normalMap: cnorm, roughness: 0.6, metalness: 0.25 }),
      nav: new MeshStandardMaterial({ color: '#ffffff', emissive: new Color('#ffe9b8'), emissiveIntensity: 0 }),
      rope: new MeshStandardMaterial({ color: '#d9cfae', roughness: 0.9 }),
    };
  }, [built, vessel.funnel]);

  useLayoutEffect(() => {
    mats.house.emissiveIntensity = lamps * 2.2;
    mats.nav.emissiveIntensity = lamps * 6;
  }, [lamps, mats]);

  // Deck cargo: every bay's stacks as one instanced mesh.
  const deckBoxes = useRef<InstancedMesh>(null);
  const boxList = useMemo(() => {
    const out: { x: number; y: number; z: number; color: string }[] = [];
    let s = 41;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    plan.bays.forEach((x, b) => {
      for (let r = 0; r < plan.rows; r++) {
        const n = plan.tiers(b, r);
        for (let t = 0; t < n; t++) out.push({ x, y: DECK_Y + HATCH_H + t * BOX.h, z: plan.rowZ(r), color: CONTAINER_COLORS[Math.floor(rnd() * CONTAINER_COLORS.length)] });
      }
    });
    return out;
  }, [plan]);
  useLayoutEffect(() => {
    const m = deckBoxes.current;
    if (!m) return;
    const col = new Color();
    boxList.forEach((b, i) => {
      tmpO.position.set(b.x, b.y + BOX.h / 2, b.z);
      tmpO.scale.set(BOX.l40, BOX.h, BOX.w);
      tmpO.rotation.set(0, 0, 0);
      tmpO.updateMatrix();
      m.setMatrixAt(i, tmpO.matrix);
      m.setColorAt(i, col.set(b.color).multiplyScalar(0.85 + ((i * 37) % 23) / 100));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [boxList]);

  const unit = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const houseW = B * 0.82;
  const houseH = 24;

  return (
    <group position={[quayX, 0, plan.z]}>
      <Batch>
      <mesh geometry={built.hull} material={mats.hull} castShadow receiveShadow />
      <mesh geometry={built.deckGeo} material={mats.deck} position={[0, DECK_Y, 0]} receiveShadow />
      {/* Forecastle and breakwater. */}
      <mesh material={mats.hatch} position={[-L / 2 + L * 0.06, DECK_Y + 1.6, 0]} castShadow>
        <boxGeometry args={[L * 0.07, 3.2, B * 0.55]} />
      </mesh>
      <mesh material={mats.hull} position={[-L / 2 + L * 0.11, DECK_Y + 3.2, 0]} rotation={[0, 0, 0]} castShadow>
        <boxGeometry args={[0.6, 6.4, B * 0.86]} />
      </mesh>
      {/* Hatch covers and lashing bridges. */}
      {plan.bays.map((x) => (
        <group key={x}>
          <mesh material={mats.hatch} position={[x, DECK_Y + HATCH_H / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[BOX.l40 + 0.6, HATCH_H, B - 3]} />
          </mesh>
          <mesh material={mats.lashing} position={[x + BAY_PITCH / 2, DECK_Y + 4.2, 0]} castShadow>
            <boxGeometry args={[0.35, 6.4, B - 2]} />
          </mesh>
        </group>
      ))}
      <instancedMesh ref={deckBoxes} args={[unit, mats.box, boxList.length]} castShadow receiveShadow />
      {/* Accommodation, bridge with wings, mast. */}
      <mesh material={mats.house} position={[plan.houseX, DECK_Y + houseH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[14, houseH, houseW]} />
      </mesh>
      <mesh material={mats.white} position={[plan.houseX - 0.5, DECK_Y + houseH + 1.5, 0]} castShadow>
        <boxGeometry args={[11, 3, B + 1]} />
      </mesh>
      <mesh material={mats.black} position={[plan.houseX - 6.1, DECK_Y + houseH + 1.6, 0]}>
        <boxGeometry args={[0.2, 1.4, B - 1]} />
      </mesh>
      <mesh material={mats.white} position={[plan.houseX, DECK_Y + houseH + 7, 0]} castShadow>
        <boxGeometry args={[0.6, 9, 0.6]} />
      </mesh>
      <mesh material={mats.white} position={[plan.houseX, DECK_Y + houseH + 9.5, 0]}>
        <boxGeometry args={[0.4, 0.4, 7]} />
      </mesh>
      <mesh material={mats.nav} position={[plan.houseX, DECK_Y + houseH + 11.6, 0]}>
        <sphereGeometry args={[0.45, 10, 8]} />
      </mesh>
      {/* Funnel. */}
      <mesh material={mats.white} position={[plan.funnelX, DECK_Y + 8, 0]} castShadow>
        <boxGeometry args={[10, 16, 9]} />
      </mesh>
      <mesh material={mats.funnel} position={[plan.funnelX, DECK_Y + 13.5, 0]}>
        <boxGeometry args={[10.1, 4, 9.1]} />
      </mesh>
      <mesh material={mats.black} position={[plan.funnelX, DECK_Y + 16.4, 0]}>
        <boxGeometry args={[10.1, 0.8, 9.1]} />
      </mesh>
      {/* Bow and stern masts with nav lights. */}
      <mesh material={mats.white} position={[-L / 2 + 6, DECK_Y + 9, 0]}>
        <cylinderGeometry args={[0.25, 0.3, 12, 8]} />
      </mesh>
      <mesh material={mats.nav} position={[-L / 2 + 6, DECK_Y + 15.2, 0]}>
        <sphereGeometry args={[0.4, 10, 8]} />
      </mesh>
      <MooringLines L={L} B={B} z={plan.z} material={mats.rope} />
      </Batch>
    </group>
  );
}

/** Head, breast and stern lines from the ship's bitts to the quay bollards. */
function MooringLines({ L, B, z, material }: { L: number; B: number; z: number; material: MeshStandardMaterial }) {
  const lines = useMemo(() => {
    const out: { p: Vector3; q: Quaternion; len: number }[] = [];
    const side = B / 2 - 0.8;
    const add = (sx: number, qx: number) => {
      const a = new Vector3(sx, DECK_Y + 1, side);
      const b = new Vector3(qx, QUAY_Y + 0.6, -z + 1.2);
      const d = b.clone().sub(a);
      const len = d.length();
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
      out.push({ p: a.clone().lerp(b, 0.5), q, len });
    };
    for (const [sx, qx] of [
      [-L / 2 + 8, -L / 2 - 30],
      [-L / 2 + 10, -L / 2 - 18],
      [-L / 2 + 22, -L / 2 + 30],
      [L / 2 - 10, L / 2 + 30],
      [L / 2 - 8, L / 2 + 18],
      [L / 2 - 24, L / 2 - 34],
    ])
      add(sx, qx);
    return out;
  }, [L, B, z]);
  return (
    <>
      {lines.map((l, i) => (
        <mesh key={i} material={material} position={l.p} quaternion={l.q}>
          <cylinderGeometry args={[0.09, 0.09, l.len, 5]} />
        </mesh>
      ))}
    </>
  );
}

/** A harbour tug: red hull, white house, idling or holding the ship in. */
export function Tug({ position, heading, color = '#a6332a', drift = 0 }: { position: [number, number, number]; heading: number; color?: string; drift?: number }) {
  const ref = useRef<Group>(null);
  const mats = useMemo(
    () => ({
      hull: new MeshStandardMaterial({ color, roughness: 0.55 }),
      white: new MeshStandardMaterial({ color: '#eef0f0', roughness: 0.5 }),
      fender: new MeshStandardMaterial({ color: '#1d1f22', roughness: 0.9 }),
    }),
    [color],
  );
  const hullGeo = useMemo(() => {
    const s = new Shape();
    s.moveTo(-14, -5);
    s.lineTo(9, -5);
    s.quadraticCurveTo(15, -3.5, 16, 0);
    s.quadraticCurveTo(15, 3.5, 9, 5);
    s.lineTo(-14, 5);
    s.lineTo(-14, -5);
    const g = new ShapeGeometry(s);
    void g;
    return s;
  }, []);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime;
    g.position.y = Math.sin(t * 0.9 + position[0]) * 0.18;
    g.rotation.z = Math.sin(t * 0.7 + position[2]) * 0.012;
    g.position.x = position[0] + Math.sin(t * 0.05) * drift;
  });
  return (
    <group ref={ref} position={position} rotation={[0, heading, 0]}>
      <mesh material={mats.hull} position={[0, -1, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
        <extrudeGeometry args={[hullGeo, { depth: 5, bevelEnabled: false }]} />
      </mesh>
      <mesh material={mats.fender} position={[1, 0.2, 0]}>
        <boxGeometry args={[31, 1, 10.6]} />
      </mesh>
      <mesh material={mats.white} position={[1, 3.2, 0]} castShadow>
        <boxGeometry args={[9, 5, 7]} />
      </mesh>
      <mesh material={mats.white} position={[2, 6.4, 0]} castShadow>
        <boxGeometry args={[5, 2.2, 8.5]} />
      </mesh>
      <mesh material={mats.hull} position={[-3.5, 7, 0]}>
        <cylinderGeometry args={[0.7, 0.8, 4, 10]} />
      </mesh>
    </group>
  );
}
