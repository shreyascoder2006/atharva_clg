import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Batch } from '../batch';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  Vector3,
} from 'three';

import type { LiveView } from '@/data/liveViews';
import type { LiveLabel } from '../labels';
import { CONTAINER_COLORS } from '../port/Ship';
import { RoadTruck } from '../port/PortScene';
import { Buildings, fbm2, hash2, LightMasts, scatter, Terrain, Trees, WaterSurface, WindFarm, type BuildingSpec, type TreeSpot } from '../scenery';
import { highwayTexture, highwayWidth, lettering } from '../textures';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mod = (a: number, n: number) => ((a % n) + n) % n;

const LANES = 3;
const LANE = 3.6;
const SHOULDER = 2.5;
const W = highwayWidth(LANES);
const X0 = -4400;
const X1 = 4400;
const DS = 2;

/* ------------------------------------------------------------------------------------------
 * The road: a dual carriageway z = f(x) at height g(x), sampled by arc length
 * ---------------------------------------------------------------------------------------- */

/** The carriageway centreline sampled every DS metres of arc length. */
class Path {
  readonly L: number;
  private px: Float32Array;
  private py: Float32Array;
  private pz: Float32Array;
  private tx: Float32Array;
  private tz: Float32Array;
  constructor(f: (x: number) => number, g: (x: number) => number) {
    // Walk x finely, then resample at even arc length.
    const xs: number[] = [];
    const ss: number[] = [];
    let s = 0;
    let px = X0;
    let pz = f(X0);
    for (let x = X0; x <= X1; x += 0.5) {
      const z = f(x);
      s += Math.hypot(x - px, z - pz);
      xs.push(x);
      ss.push(s);
      px = x;
      pz = z;
    }
    this.L = s;
    const n = Math.floor(s / DS) + 1;
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const target = i * DS;
      while (j < ss.length - 2 && ss[j + 1] < target) j++;
      const k = (target - ss[j]) / Math.max(1e-6, ss[j + 1] - ss[j]);
      const x = xs[j] + (xs[j + 1] - xs[j]) * k;
      this.px[i] = x;
      this.py[i] = g(x);
      this.pz[i] = f(x);
      const dz = (f(x + 0.5) - f(x - 0.5)) / 1;
      const len = Math.hypot(1, dz);
      this.tx[i] = 1 / len;
      this.tz[i] = dz / len;
    }
  }
  get count() {
    return this.px.length;
  }
  /** Position at arc length s, offset sideways by o (positive: +z side when heading +x). */
  at(s: number, o: number, out: Vector3) {
    const f = Math.min(this.count - 1.001, Math.max(0, s / DS));
    const i = Math.floor(f);
    const k = f - i;
    const tx = this.tx[i] + (this.tx[i + 1] - this.tx[i]) * k;
    const tz = this.tz[i] + (this.tz[i + 1] - this.tz[i]) * k;
    out.set(this.px[i] + (this.px[i + 1] - this.px[i]) * k - tz * o, this.py[i] + (this.py[i + 1] - this.py[i]) * k, this.pz[i] + (this.pz[i + 1] - this.pz[i]) * k + tx * o);
    return out;
  }
  /** Heading (rotation about y) of the +s direction at s. */
  heading(s: number) {
    const i = Math.min(this.count - 1, Math.max(0, Math.round(s / DS)));
    return Math.atan2(-this.tz[i], this.tx[i]);
  }
  /** Arc length at the sample nearest to x. */
  sAtX(x: number) {
    let lo = 0;
    let hi = this.count - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.px[m] < x) lo = m;
      else hi = m;
    }
    return lo * DS;
  }
}

export interface RoadBuild {
  path: Path;
  f: (x: number) => number;
  g: (x: number) => number;
  heightAt: (x: number, z: number) => number;
  lake: boolean;
  /** Arc length of the toll plaza and of the police hold (expressway only). */
  sToll: number;
  sHold: number;
  /** Where the driver-app reports sit. */
  reports: { barricade: number; crossing: number; branch: number };
  /** Which carriageway the shipment's truck is on: 0 heads +x, 1 heads -x. */
  heroSide: 0 | 1;
  /** Written every frame by the traffic: the shipment's truck. */
  hero: Vector3;
  camPos: [number, number, number];
  camTarget: [number, number, number];
  holdPos: [number, number, number];
}

/** Lateral offset of a lane's centre: lane 0 is the slow lane by the shoulder (traffic keeps left). */
function laneOffset(side: 0 | 1, lane: number) {
  const o = -W / 2 + SHOULDER + (lane + 0.5) * LANE;
  return side === 0 ? o : -o;
}

export function buildRoad(view: LiveView): RoadBuild {
  const ghat = view.biome === 'tropical';
  const f = ghat ? (x: number) => 140 * Math.sin(x / 900) + 50 * Math.sin(x / 2300 + 1.3) : (x: number) => 60 * Math.sin(x / 1800) + 18 * Math.sin(x / 700);
  const g = ghat ? (x: number) => 26 + 0.004 * x + 3 * Math.sin(x / 650) : (x: number) => 9 + 0.6 * Math.sin(x / 1300);
  const fd = (x: number) => (f(x + 1) - f(x - 1)) / 2;
  const lake = !!view.lake;
  const lakeC = { x: -520, z: f(-520) + 430, rx: 820, rz: 250 };

  const natural = (x: number, z: number, d: number) => {
    if (!ghat) {
      // Flat Gujarat plain: fields, a few mounds, a canal bank.
      return 7 + (fbm2(x / 700, z / 700, 4) - 0.5) * 5 + Math.max(0, fbm2(x / 1500 + 7, z / 1500, 3) - 0.6) * 40 * smooth(600, 1800, d);
    }
    let n = 14 + (fbm2(x / 600, z / 600, 4) - 0.5) * 18;
    let hills = Math.max(0, fbm2(x / 900 + 5, z / 900, 5) - 0.33) * 720 * smooth(260, 1150, d);
    // The Sahyadri escarpment rises east towards Khandala.
    hills += 380 * smooth(1200, 3600, x) * smooth(150, 800, d) * (0.6 + 0.4 * fbm2(x / 400, z / 400, 3));
    if (lake) {
      const e = ((x - lakeC.x) / lakeC.rx) ** 2 + ((z - lakeC.z) / lakeC.rz) ** 2;
      n -= 34 * (1 - smooth(0.55, 1.0, e));
      hills *= smooth(0.95, 1.6, e);
    }
    return n + hills;
  };
  const heightAt = (x: number, z: number) => {
    const d = Math.abs(z - f(x)) / Math.hypot(1, fd(x));
    const formation = g(x) - 0.6;
    return formation + (natural(x, z, d) - formation) * smooth(30, 105, d);
  };
  const path = new Path(f, g);
  const sx = (x: number) => path.sAtX(x);

  const tx = ghat ? -150 : 60;
  const ty = g(tx);
  const tz = f(tx);
  const holdX = 1400;
  return {
    path,
    f,
    g,
    heightAt,
    lake,
    sToll: sx(ghat ? -1250 : 900),
    sHold: sx(holdX),
    reports: { barricade: sx(tx - 250), crossing: sx(tx - 90), branch: sx(tx - 470) },
    heroSide: ghat ? 1 : 0,
    hero: new Vector3(tx, ty, tz),
    camTarget: [tx, ty + 2, tz],
    camPos: [tx + 250, ty + 118, tz - 215],
    holdPos: [holdX, g(holdX), f(holdX)],
  };
}

/* ------------------------------------------------------------------------------------------
 * Labels: driver-app reports, the toll plaza, the shipment's truck, the incident
 * ---------------------------------------------------------------------------------------- */

export interface RoadContext {
  incident: boolean;
  hero: boolean;
  boxId?: string;
  heroStatus?: string;
}

export function roadLabels(view: LiveView, b: RoadBuild, ctx: RoadContext): LiveLabel[] {
  const p = new Vector3();
  const pt = (s: number, o: number, up = 4): [number, number, number] => {
    b.path.at(s, o, p);
    return [p.x, p.y + up, p.z];
  };
  const out: LiveLabel[] = [
    { id: 'barricade', at: pt(b.reports.barricade, -W / 2 - 1.5), title: 'Unmarked barricade', detail: 'Driver app · 12 min ago', tone: 'amber', ring: 9 },
    { id: 'crossing', at: pt(b.reports.crossing, W / 2 + 2), title: 'Pedestrian crossing from the left', detail: 'Village footpath · 3 reports today', tone: 'amber', ring: 9 },
    { id: 'branch', at: pt(b.reports.branch, W / 2 - 3), title: 'Debris on the road, fallen branch', detail: view.biome === 'tropical' ? 'Cleared by MSRDC patrol · 10:40' : 'Cleared by NHAI patrol · 09:15', tone: 'emerald', ring: 8 },
    { id: 'toll', at: pt(b.sToll, 0, 12), title: view.toll ?? 'Toll plaza', detail: 'FASTag · 12 lanes · avg wait 2 min', tone: 'cobalt' },
  ];
  if (ctx.hero && ctx.boxId) {
    out.push({
      id: 'hero',
      at: [b.hero.x, b.hero.y + 6, b.hero.z],
      title: ctx.boxId,
      detail: ctx.incident ? 'Held in the queue · Highway Police at km 41' : ctx.heroStatus,
      tone: 'gold',
      track: (o) => o.set(b.hero.x, b.hero.y + 7, b.hero.z),
    });
  }
  if (ctx.incident) {
    out.push({
      id: 'hold',
      at: [b.holdPos[0], b.holdPos[1] + 6, b.holdPos[2]],
      title: 'Traffic held · pile-up in Khandala ghat',
      detail: 'Pune → Mumbai carriageway · Highway Police estimate 6 h',
      tone: 'crimson',
      ring: 34,
    });
  }
  return out;
}

/* ------------------------------------------------------------------------------------------
 * Ribbons: the carriageway, verges, barriers, the congestion overlay
 * ---------------------------------------------------------------------------------------- */

/** A strip between lateral offsets o0..o1 along the whole path, lifted by dy, with u across and v = s / vLen. */
function ribbon(path: Path, o0: number, o1: number, dy: number, vLen: number, y1?: number) {
  const n = path.count;
  const pos = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  const idx: number[] = [];
  const p = new Vector3();
  for (let i = 0; i < n; i++) {
    const s = i * DS;
    path.at(s, o0, p);
    pos.set([p.x, p.y + dy, p.z], i * 6);
    path.at(s, o1, p);
    pos.set([p.x, p.y + (y1 ?? dy), p.z], i * 6 + 3);
    uv.set([0, s / vLen, 1, s / vLen], i * 4);
    if (i < n - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A vertical strip along the path at offset o between heights y0..y1 above the road. */
function fence(path: Path, o: number, y0: number, y1: number) {
  const n = path.count;
  const pos = new Float32Array(n * 2 * 3);
  const idx: number[] = [];
  const p = new Vector3();
  for (let i = 0; i < n; i++) {
    path.at(i * DS, o, p);
    pos.set([p.x, p.y + y0, p.z, p.x, p.y + y1, p.z], i * 6);
    if (i < n - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** How fast traffic flows at s, relative to free flow: slower through the toll plaza. */
function flow(b: RoadBuild, s: number) {
  return 0.24 + 0.76 * smooth(25, 260, Math.abs(s - b.sToll));
}

/* ------------------------------------------------------------------------------------------
 * Traffic: every lane of both carriageways, instanced, keeping its order
 * ---------------------------------------------------------------------------------------- */

type Kind = 0 | 1 | 2; // car, truck, bus
interface Vehicle {
  side: 0 | 1;
  lane: number;
  /** Distance travelled in the direction of travel. */
  d: number;
  v: number;
  len: number;
  kind: Kind;
  slot: number;
  hero: boolean;
}

const CAR_COLORS = ['#f2f2f0', '#d9dadb', '#9ea3a8', '#2b2d31', '#7d1f1f', '#1f3b63', '#c8c2b0', '#5b5f63', '#e9e7e1', '#3d4a3a'];
const BUS_COLORS = ['#b3261e', '#e8e6df', '#2c5f8a', '#d8a32a'];
const LEN: Record<Kind, number> = { 0: 4.5, 1: 16.5, 2: 12 };

function makeTraffic(b: RoadBuild, truckHeavy: boolean, incident: boolean) {
  const L = b.path.L;
  const lanes: Vehicle[][] = [];
  const counts = [0, 0, 0];
  for (const side of [0, 1] as const)
    for (let lane = 0; lane < LANES; lane++) {
      const spacing = [62, 78, 100][lane];
      const v = [15.5, 21.5, 26.5][lane];
      const n = Math.floor(L / spacing);
      const list: Vehicle[] = [];
      for (let k = 0; k < n; k++) {
        const h = hash2(k * 1.7 + lane * 31, side * 53 + k * 0.37);
        const truckP = lane === 0 ? (truckHeavy ? 0.82 : 0.68) : lane === 1 ? (truckHeavy ? 0.45 : 0.22) : 0;
        const busP = lane === 2 ? 0 : 0.08;
        const kind: Kind = h < truckP ? 1 : h < truckP + busP ? 2 : 0;
        const d = k * spacing + (hash2(k * 3.1, lane + side * 7) - 0.5) * spacing * 0.3;
        list.push({ side, lane, d, v, len: LEN[kind], kind, slot: counts[kind]++, hero: false });
      }
      lanes.push(list);
    }
  const sim = { lanes, counts, L, incident, holdD: L - b.sHold };
  // Let the queue form before the first frame.
  if (incident) for (let i = 0; i < 900; i++) step(b, sim, 0.5, 1);
  // The shipment's truck: a truck in the slow lane of its carriageway, in view.
  const heroLane = lanes[b.heroSide * LANES];
  const sTarget = incident && b.heroSide === 1 ? b.sHold + 150 : b.path.sAtX(b.camTarget[0]) + (b.heroSide === 1 ? 160 : -160);
  let best: Vehicle | null = null;
  let bestD = Infinity;
  for (const veh of heroLane) {
    if (veh.kind !== 1) continue;
    const dd = Math.abs(sOf(veh, L) - sTarget);
    if (dd < bestD) {
      bestD = dd;
      best = veh;
    }
  }
  if (best) best.hero = true;
  return sim;
}
type Sim = ReturnType<typeof makeTraffic>;

const sOf = (v: Vehicle, L: number) => (v.side === 0 ? mod(v.d, L) : L - mod(v.d, L));

function step(b: RoadBuild, sim: Sim, dt: number, speed: number) {
  const { L } = sim;
  for (const list of sim.lanes) {
    const held = sim.incident && list[0]?.side === 1;
    if (!held) {
      for (const v of list) v.d += v.v * speed * flow(b, sOf(v, L)) * dt;
      continue;
    }
    // Queue behind the police hold: walk the lane from the vehicle nearest the hold backwards.
    const n = list.length;
    let start = 0;
    let minR = Infinity;
    for (let i = 0; i < n; i++) {
      const r = mod(sim.holdD - list[i].d, L);
      if (r < minR) {
        minR = r;
        start = i;
      }
    }
    let limit = 3;
    let prevLen = 0;
    for (let k = 0; k < n; k++) {
      const v = list[mod(start - k, n)];
      const r = mod(sim.holdD - v.d, L);
      const need = k === 0 ? 3 + v.len / 2 : limit + prevLen / 2 + 2.6 + v.len / 2;
      const move = Math.max(0, Math.min(v.v * speed * flow(b, sOf(v, L)) * dt, r - need));
      v.d += move;
      limit = r - move;
      prevLen = v.len;
    }
  }
}

function Traffic({ b, lamps, wet, incident, truckHeavy, hero }: { b: RoadBuild; lamps: number; wet: number; incident: boolean; truckHeavy: boolean; hero: boolean }) {
  const sim = useMemo(() => makeTraffic(b, truckHeavy, incident), [b, truckHeavy, incident]);
  // The instanced batches, written by callback refs and read only inside frame callbacks.
  // One ref per instanced batch; read only inside effects and frame callbacks.
  const carBodyRef = useRef<InstancedMesh>(null);
  const carCabinRef = useRef<InstancedMesh>(null);
  const trailerRef = useRef<InstancedMesh>(null);
  const cabRef = useRef<InstancedMesh>(null);
  const chassisRef = useRef<InstancedMesh>(null);
  const busRef = useRef<InstancedMesh>(null);
  const busGlassRef = useRef<InstancedMesh>(null);
  const headRef = useRef<InstancedMesh>(null);
  const tailRef = useRef<InstancedMesh>(null);
  const heroRef = useRef<Group>(null);
  const total = sim.lanes.reduce((a, l) => a + l.length, 0);

  const geo = useMemo(
    () => ({
      carBody: new BoxGeometry(4.4, 0.85, 1.8).translate(0, 0.72, 0),
      carCabin: new BoxGeometry(2.3, 0.62, 1.6).translate(-0.25, 1.45, 0),
      trailer: new BoxGeometry(12.19, 2.59, 2.44).translate(-2, 2.75, 0),
      cab: new BoxGeometry(2.5, 2.9, 2.5).translate(5.9, 1.95, 0),
      chassis: new BoxGeometry(14.6, 0.5, 2.3).translate(-0.3, 1.05, 0),
      bus: new BoxGeometry(12, 2.6, 2.55).translate(0, 1.95, 0),
      busGlass: new BoxGeometry(11.4, 0.9, 2.6).translate(0.1, 2.45, 0),
      lamp: new BoxGeometry(0.12, 0.22, 1.5),
    }),
    [],
  );
  const mat = useMemo(
    () => ({
      paint: new MeshStandardMaterial({ roughness: 0.32, metalness: 0.55 }),
      glass: new MeshStandardMaterial({ color: '#141a20', roughness: 0.08, metalness: 0.85 }),
      box: new MeshStandardMaterial({ roughness: 0.6, metalness: 0.25 }),
      dark: new MeshStandardMaterial({ color: '#1d2023', roughness: 0.75 }),
      head: new MeshStandardMaterial({ color: '#fffbe8', emissive: new Color('#fff4d6'), emissiveIntensity: 0.4 }),
      tail: new MeshStandardMaterial({ color: '#5a0d0d', emissive: new Color('#ff2a1a'), emissiveIntensity: 0.3 }),
    }),
    [],
  );
  useEffect(() => {
    mat.head.emissiveIntensity = 0.4 + lamps * 9;
    mat.tail.emissiveIntensity = 0.3 + lamps * 6;
    mat.paint.roughness = 0.32 - wet * 0.18;
  }, [lamps, wet, mat]);

  // Colours once.
  useLayoutEffect(() => {
    const c = new Color();
    for (const list of sim.lanes)
      for (const v of list) {
        const h = hash2(v.slot * 1.31, v.kind * 7.7);
        if (v.kind === 0) carBodyRef.current?.setColorAt(v.slot, c.set(CAR_COLORS[Math.floor(h * CAR_COLORS.length)]));
        if (v.kind === 1) {
          trailerRef.current?.setColorAt(v.slot, c.set(CONTAINER_COLORS[Math.floor(h * CONTAINER_COLORS.length)]));
          cabRef.current?.setColorAt(v.slot, c.set(['#d8d6cf', '#b3261e', '#2c5f8a', '#e0a526', '#e9e9e6'][Math.floor(hash2(h, 3) * 5)]));
        }
        if (v.kind === 2) busRef.current?.setColorAt(v.slot, c.set(BUS_COLORS[Math.floor(h * BUS_COLORS.length)]));
      }
    for (const m of [carBodyRef.current, trailerRef.current, cabRef.current, busRef.current]) if (m?.instanceColor) m.instanceColor.needsUpdate = true;
  }, [sim]);

  const o = useMemo(() => new Object3D(), []);
  const p = useMemo(() => new Vector3(), []);
  const hidden = useMemo(() => {
    const h = new Object3D();
    h.scale.setScalar(0);
    h.updateMatrix();
    return h.matrix;
  }, []);
  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    step(b, sim, dt, 1 - wet * 0.3);
    const L = sim.L;
    let li = 0;
    for (const list of sim.lanes)
      for (const v of list) {
        const s = sOf(v, L);
        b.path.at(s, laneOffset(v.side, v.lane), p);
        const yaw = b.path.heading(s) + (v.side === 1 ? Math.PI : 0);
        o.position.copy(p);
        o.rotation.set(0, yaw, 0);
        o.updateMatrix();
        if (v.hero) {
          b.hero.copy(p);
          const g = heroRef.current;
          if (g) {
            g.position.copy(p);
            g.rotation.y = yaw;
            g.visible = hero;
          }
        }
        const mtx = v.hero && hero ? hidden : o.matrix;
        if (v.kind === 0) {
          carBodyRef.current?.setMatrixAt(v.slot, mtx);
          carCabinRef.current?.setMatrixAt(v.slot, mtx);
        } else if (v.kind === 1) {
          trailerRef.current?.setMatrixAt(v.slot, mtx);
          cabRef.current?.setMatrixAt(v.slot, mtx);
          chassisRef.current?.setMatrixAt(v.slot, mtx);
        } else {
          busRef.current?.setMatrixAt(v.slot, mtx);
          busGlassRef.current?.setMatrixAt(v.slot, mtx);
        }
        // Head- and tail-lamps at the ends of every vehicle.
        const front = v.kind === 1 ? 7.2 : v.len / 2;
        const back = v.kind === 1 ? -8.1 : -v.len / 2;
        const lh = v.kind === 0 ? 0.75 : 1.2;
        const cx = Math.cos(yaw);
        const sz = -Math.sin(yaw);
        o.position.set(p.x + cx * front, p.y + lh, p.z + sz * front);
        o.updateMatrix();
        headRef.current?.setMatrixAt(li, o.matrix);
        o.position.set(p.x + cx * back, p.y + lh, p.z + sz * back);
        o.updateMatrix();
        tailRef.current?.setMatrixAt(li, o.matrix);
        li++;
      }
    for (const r of [carBodyRef, carCabinRef, trailerRef, cabRef, chassisRef, busRef, busGlassRef, headRef, tailRef]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
  });

  const c = sim.counts;
  return (
    <group>
      <instancedMesh ref={carBodyRef} args={[geo.carBody, mat.paint, c[0]]} castShadow frustumCulled={false} />
      <instancedMesh ref={carCabinRef} args={[geo.carCabin, mat.glass, c[0]]} frustumCulled={false} />
      <instancedMesh ref={trailerRef} args={[geo.trailer, mat.box, c[1]]} castShadow frustumCulled={false} />
      <instancedMesh ref={cabRef} args={[geo.cab, mat.paint, c[1]]} castShadow frustumCulled={false} />
      <instancedMesh ref={chassisRef} args={[geo.chassis, mat.dark, c[1]]} frustumCulled={false} />
      <instancedMesh ref={busRef} args={[geo.bus, mat.paint, c[2]]} castShadow frustumCulled={false} />
      <instancedMesh ref={busGlassRef} args={[geo.busGlass, mat.glass, c[2]]} frustumCulled={false} />
      <instancedMesh ref={headRef} args={[geo.lamp, mat.head, total]} frustumCulled={false} />
      <instancedMesh ref={tailRef} args={[geo.lamp, mat.tail, total]} frustumCulled={false} />
      <group ref={heroRef}>
        <group position={[-0.6, 0, 0]}>
          <RoadTruck position={[0, 0, 0]} color="#e8b54a" boxColor="#2c5f8a" heading={0} />
        </group>
        {/* A beacon over the truck so it reads from a distance. */}
        <mesh position={[0, 4.6, 0]}>
          <sphereGeometry args={[0.35, 12, 8]} />
          <meshStandardMaterial color="#e8b54a" emissive="#e8b54a" emissiveIntensity={3} />
        </mesh>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------------------------------
 * Roadside: the toll plaza, gantry signs, pylons, the police hold, report props
 * ---------------------------------------------------------------------------------------- */

function TollPlaza({ b, lamps, name }: { b: RoadBuild; lamps: number; name: string }) {
  const p = b.path.at(b.sToll, 0, new Vector3());
  const yaw = b.path.heading(b.sToll);
  const m = useMemo(
    () => ({
      roof: new MeshStandardMaterial({ color: '#f1f1ee', roughness: 0.45, emissive: new Color('#fff1d6'), emissiveIntensity: 0 }),
      fascia: new MeshStandardMaterial({ color: '#1f4f8f', roughness: 0.5 }),
      col: new MeshStandardMaterial({ color: '#b9bec2', roughness: 0.4, metalness: 0.6 }),
      island: new MeshStandardMaterial({ color: '#d9d3c3', roughness: 0.8 }),
      booth: new MeshStandardMaterial({ color: '#e7e4dc', roughness: 0.5 }),
      stripe: new MeshStandardMaterial({ color: '#e3b23c', roughness: 0.6 }),
    }),
    [],
  );
  useEffect(() => {
    m.roof.emissiveIntensity = lamps * 0.9;
  }, [lamps, m]);
  // The plaza's real name: Khalapur on the expressway, Karjan on NH-48.
  const sign = useMemo(() => lettering(`${name.toUpperCase()} · FASTag`, '#ffffff', 2048, 160), [name]);
  const islands: number[] = [];
  for (const side of [0, 1] as const) for (let l = 0; l <= LANES; l++) islands.push(side === 0 ? -W / 2 + SHOULDER + l * LANE : W / 2 - SHOULDER - l * LANE);
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <Batch>
      <mesh material={m.roof} position={[0, 7.6, 0]} castShadow receiveShadow>
        <boxGeometry args={[22, 0.9, W + 12]} />
      </mesh>
      <mesh material={m.fascia} position={[11.05, 7.6, 0]}>
        <boxGeometry args={[0.2, 1.6, W + 12]} />
      </mesh>
      <mesh position={[11.2, 7.6, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[W, 1.2]} />
        <meshBasicMaterial map={sign} transparent toneMapped={false} />
      </mesh>
      {islands.map((z, i) => (
        <group key={i} position={[0, 0, z]}>
          <mesh material={m.island} position={[0, 0.15, 0]} receiveShadow>
            <boxGeometry args={[26, 0.3, 1.4]} />
          </mesh>
          <mesh material={m.stripe} position={[13.1, 0.5, 0]}>
            <boxGeometry args={[0.5, 0.7, 1.4]} />
          </mesh>
          <mesh material={m.booth} position={[0, 1.6, 0]} castShadow>
            <boxGeometry args={[2.4, 2.6, 1.2]} />
          </mesh>
          <mesh material={m.col} position={[5, 3.8, 0]}>
            <boxGeometry args={[0.45, 7.6, 0.45]} />
          </mesh>
          <mesh material={m.col} position={[-5, 3.8, 0]}>
            <boxGeometry args={[0.45, 7.6, 0.45]} />
          </mesh>
        </group>
      ))}
      </Batch>
    </group>
  );
}

function Gantry({ b, s, side, text }: { b: RoadBuild; s: number; side: 0 | 1; text: string }) {
  const p = b.path.at(s, 0, new Vector3());
  const yaw = b.path.heading(s);
  const tex = useMemo(() => lettering(text, '#ffffff', 2048, 200, 700), [text]);
  const z0 = side === 0 ? -W / 2 : W / 2;
  const mid = side === 0 ? -W / 4 - 1 : W / 4 + 1;
  const face = side === 0 ? -Math.PI / 2 : Math.PI / 2;
  const dx = side === 0 ? -0.32 : 0.32;
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <Batch>
      <mesh position={[0, 4, z0 + (side === 0 ? -1.2 : 1.2)]}>
        <cylinderGeometry args={[0.32, 0.38, 8, 10]} />
        <meshStandardMaterial color="#aab0b4" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0, 4, side === 0 ? -1 : 1]}>
        <cylinderGeometry args={[0.32, 0.38, 8, 10]} />
        <meshStandardMaterial color="#aab0b4" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0, 7.8, mid]}>
        <boxGeometry args={[0.5, 0.5, W / 2 + 2.4]} />
        <meshStandardMaterial color="#aab0b4" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0, 9.4, mid]} castShadow>
        <boxGeometry args={[0.4, 3.2, 13]} />
        <meshStandardMaterial color="#1f6b3a" roughness={0.5} />
      </mesh>
      <mesh position={[dx, 9.4, mid]} rotation={[0, face, 0]}>
        <planeGeometry args={[12.4, 1.2]} />
        <meshBasicMaterial map={tex} transparent toneMapped={false} />
      </mesh>
      </Batch>
    </group>
  );
}

/** Across the line of towers, along their cross-arms. */
const PERP = [340 / Math.hypot(340, 70), -70 / Math.hypot(340, 70)] as const;

/** A transmission line crossing the valley: lattice towers and sagging conductors. */
function Pylons({ b }: { b: RoadBuild }) {
  const towers = useMemo(() => {
    const out: Vector3[] = [];
    for (let i = -6; i <= 6; i++) {
      const x = 700 + (i + 0.5) * 70;
      const z = b.f(700) + (i + 0.5) * 340;
      out.push(new Vector3(x, b.heightAt(x, z), z));
    }
    return out;
  }, [b]);
  const geo = useMemo(
    () => ({
      body: new CylinderGeometry(0.9, 4.2, 42, 4, 7, true).translate(0, 21, 0),
      arm: new BoxGeometry(0.5, 0.5, 18),
    }),
    [],
  );
  const mat = useMemo(() => ({ wire: new MeshBasicMaterial({ color: '#7d8489', wireframe: true }), arm: new MeshStandardMaterial({ color: '#8d9499', metalness: 0.6, roughness: 0.4 }) }), []);
  const lines = useMemo(() => {
    const out: Line[] = [];
    const lm = new LineBasicMaterial({ color: '#2b2f33', transparent: true, opacity: 0.8 });
    for (const [dy, dz] of [
      [34, -8],
      [34, 8],
      [40, -6],
      [40, 6],
    ]) {
      for (let i = 0; i < towers.length - 1; i++) {
        const a = towers[i];
        const c = towers[i + 1];
        const pts: Vector3[] = [];
        for (let k = 0; k <= 16; k++) {
          const t = k / 16;
          const sag = 4 * t * (1 - t) * 9;
          pts.push(new Vector3(a.x + (c.x - a.x) * t + PERP[0] * dz, a.y + (c.y - a.y) * t + dy - sag, a.z + (c.z - a.z) * t + PERP[1] * dz));
        }
        const g = new BufferGeometry().setFromPoints(pts);
        out.push(new Line(g, lm));
      }
    }
    return out;
  }, [towers]);
  return (
    <Batch>
      {towers.map((t, i) => (
        <group key={i} position={t} rotation={[0, Math.atan2(PERP[0], PERP[1]), 0]}>
          <mesh geometry={geo.body} material={mat.wire} />
          <mesh geometry={geo.arm} material={mat.arm} position={[0, 34, 0]} />
          <mesh geometry={geo.arm} material={mat.arm} position={[0, 40, 0]} scale={[1, 1, 0.7]} />
        </group>
      ))}
      {lines.map((l, i) => (
        <primitive key={i} object={l} />
      ))}
    </Batch>
  );
}

/** Highway Police holding the Pune-bound traffic: barricades and a patrol car with a light bar. */
function PoliceHold({ b }: { b: RoadBuild }) {
  const p = b.path.at(b.sHold, 0, new Vector3());
  const yaw = b.path.heading(b.sHold);
  const red = useRef<Mesh>(null);
  const blue = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const on = Math.floor(clock.elapsedTime * 4) % 2 === 0;
    if (red.current) (red.current.material as MeshStandardMaterial).emissiveIntensity = on ? 8 : 0.2;
    if (blue.current) (blue.current.material as MeshStandardMaterial).emissiveIntensity = on ? 0.2 : 8;
  });
  const barricades = [];
  for (let l = 0; l < LANES; l++) barricades.push(laneOffset(1, l));
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      {barricades.map((z, i) => (
        <group key={i} position={[-1.5, 0, z]}>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[0.25, 0.5, 3]} />
            <meshStandardMaterial color="#f2c21b" roughness={0.6} />
          </mesh>
          {[-1.2, 1.2].map((dz) => (
            <mesh key={dz} position={[0, 0.45, dz]}>
              <boxGeometry args={[0.2, 0.9, 0.2]} />
              <meshStandardMaterial color="#202020" />
            </mesh>
          ))}
        </group>
      ))}
      <group position={[-9, 0, W / 2 - SHOULDER - LANE * 0.5]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, 0.85, 0]} castShadow>
          <boxGeometry args={[4.4, 1.1, 1.9]} />
          <meshStandardMaterial color="#f4f4f2" roughness={0.35} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0.9, 0]}>
          <boxGeometry args={[4.42, 0.25, 1.92]} />
          <meshStandardMaterial color="#1d4f9c" />
        </mesh>
        <mesh position={[-0.3, 1.75, 0]}>
          <boxGeometry args={[2.6, 0.7, 1.7]} />
          <meshStandardMaterial color="#151a20" roughness={0.1} metalness={0.8} />
        </mesh>
        <mesh ref={red} position={[-0.3, 2.2, -0.45]}>
          <boxGeometry args={[0.35, 0.18, 0.7]} />
          <meshStandardMaterial color="#7a0b0b" emissive="#ff2020" emissiveIntensity={4} />
        </mesh>
        <mesh ref={blue} position={[-0.3, 2.2, 0.45]}>
          <boxGeometry args={[0.35, 0.18, 0.7]} />
          <meshStandardMaterial color="#0b1f7a" emissive="#2a5bff" emissiveIntensity={4} />
        </mesh>
      </group>
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[-4 + i * 1.2, 0.4, W / 2 - SHOULDER - LANE * 3 + 0.6 + (i % 3) * 0.2]}>
          <coneGeometry args={[0.25, 0.8, 10]} />
          <meshStandardMaterial color="#ff6a13" emissive="#ff6a13" emissiveIntensity={0.2} />
        </mesh>
      ))}
    </group>
  );
}

/** The things the driver-app reports point at. */
function ReportProps({ b }: { b: RoadBuild }) {
  const at = (s: number, o: number) => {
    const p = b.path.at(s, o, new Vector3());
    return { p, yaw: b.path.heading(s) };
  };
  const bar = at(b.reports.barricade, -W / 2 + 1.2);
  const cross = at(b.reports.crossing, W / 2 + 3.5);
  const br = at(b.reports.branch, W / 2 + 1.5);
  return (
    <Batch>
      <group position={bar.p} rotation={[0, bar.yaw, 0]}>
        {[-3, 0, 3].map((x) => (
          <mesh key={x} position={[x, 0.55, 0]} castShadow>
            <cylinderGeometry args={[0.32, 0.36, 1.1, 12]} />
            <meshStandardMaterial color={x === 0 ? '#f3f3f0' : '#ff6a13'} roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 0.9, 0.6]}>
          <boxGeometry args={[6, 0.35, 0.15]} />
          <meshStandardMaterial color="#e9e7e1" />
        </mesh>
      </group>
      <group position={cross.p} rotation={[0, cross.yaw, 0]}>
        {[0, 1.6, 2.6].map((x, i) => (
          <group key={x} position={[x, 0, i * 0.8]}>
            <mesh position={[0, 0.85, 0]}>
              <capsuleGeometry args={[0.22, 0.9, 4, 8]} />
              <meshStandardMaterial color={['#b23a48', '#3b6ea5', '#e0b84a'][i]} roughness={0.8} />
            </mesh>
            <mesh position={[0, 1.6, 0]}>
              <sphereGeometry args={[0.16, 10, 8]} />
              <meshStandardMaterial color="#6b4a35" roughness={0.8} />
            </mesh>
          </group>
        ))}
      </group>
      <group position={br.p} rotation={[0, br.yaw + 0.5, 0]}>
        <mesh position={[0, 0.25, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.18, 0.28, 7, 8]} />
          <meshStandardMaterial color="#5a4330" roughness={0.9} />
        </mesh>
        {[-2.5, -0.8, 1.2, 2.8].map((x, i) => (
          <mesh key={x} position={[x, 0.7, (i % 2) * 0.6 - 0.3]} castShadow>
            <icosahedronGeometry args={[0.9 + (i % 2) * 0.3, 0]} />
            <meshStandardMaterial color="#4c6b2a" roughness={0.9} flatShading />
          </mesh>
        ))}
      </group>
    </Batch>
  );
}

/* ------------------------------------------------------------------------------------------
 * The scene
 * ---------------------------------------------------------------------------------------- */

export const RoadScene = memo(function RoadScene({ view, build, lamps, wet, heat, incident, hero }: { view: LiveView; build: RoadBuild; lamps: number; wet: number; heat: boolean; incident: boolean; hero: boolean }) {
  const b = build;
  const ghat = view.biome === 'tropical';

  const road = useMemo(() => {
    const map = highwayTexture(LANES).clone();
    map.wrapS = RepeatWrapping;
    map.wrapT = RepeatWrapping;
    map.needsUpdate = true;
    const mat = new MeshStandardMaterial({ map, roughness: 0.86, metalness: 0 });
    return { geo: ribbon(b.path, -W / 2, W / 2, 0.02, 48), mat };
  }, [b]);
  useEffect(() => {
    road.mat.roughness = 0.86 - wet * 0.62;
    road.mat.color.setScalar(1 - wet * 0.35);
    road.mat.envMapIntensity = 0.6 + wet * 1.6;
  }, [wet, road]);

  const verge = useMemo(() => {
    const mat = new MeshStandardMaterial({ color: ghat ? '#7a7058' : '#a3906c', roughness: 0.95 });
    return { l: ribbon(b.path, -W / 2 - 6, -W / 2, -0.55, 10, -0.02), r: ribbon(b.path, W / 2, W / 2 + 6, -0.02, 10, -0.55), mat };
  }, [b, ghat]);

  const barriers = useMemo(() => {
    const steel = new MeshStandardMaterial({ color: '#b8bdc1', roughness: 0.35, metalness: 0.8, side: DoubleSide });
    const jersey = new MeshStandardMaterial({ color: '#cfcac0', roughness: 0.85, side: DoubleSide });
    return {
      l: fence(b.path, -W / 2 - 0.4, 0.45, 0.85),
      r: fence(b.path, W / 2 + 0.4, 0.45, 0.85),
      ml: fence(b.path, -0.35, 0, 0.9),
      mr: fence(b.path, 0.35, 0, 0.9),
      steel,
      jersey,
    };
  }, [b]);

  // Congestion overlay: green where traffic flows, amber at the plaza, red in the queue.
  const heatGeo = useMemo(() => {
    const geo = ribbon(b.path, -W / 2 + SHOULDER, W / 2 - SHOULDER, 0.08, 10);
    const n = b.path.count;
    const col = new Float32Array(n * 2 * 3);
    const c = new Color();
    const green = new Color('#22c55e');
    const amber = new Color('#f59e0b');
    const red = new Color('#ef4444');
    for (let i = 0; i < n; i++) {
      const s = i * DS;
      const fl = flow(b, s);
      for (const side of [0, 1] as const) {
        let r = fl;
        if (incident && side === 1 && s > b.sHold && s < b.sHold + 3200) r = 0.05;
        if (incident && side === 1 && s < b.sHold) r = 1;
        if (r > 0.6) c.copy(amber).lerp(green, (r - 0.6) / 0.4);
        else c.copy(red).lerp(amber, r / 0.6);
        col.set([c.r, c.g, c.b], (i * 2 + side) * 3);
      }
    }
    geo.setAttribute('color', new BufferAttribute(col, 3));
    return geo;
  }, [b, incident]);
  const heatMat = useMemo(() => new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, toneMapped: false }), []);

  // Streetlights on the median.
  const lights = useMemo(() => {
    const out: { x: number; y: number; z: number }[] = [];
    const p = new Vector3();
    for (let s = 20; s < b.path.L; s += 46) {
      b.path.at(s, 0, p);
      out.push({ x: p.x, y: p.y, z: p.z });
    }
    return out;
  }, [b]);

  // Median hedge (oleander) and the countryside.
  const hedge = useMemo(() => {
    const out: TreeSpot[] = [];
    const p = new Vector3();
    for (let s = 0; s < b.path.L; s += 7) {
      b.path.at(s, (hash2(s, 1) - 0.5) * 1.6, p);
      out.push({ x: p.x, y: p.y + 0.3, z: p.z, s: 0.16 + hash2(s, 3) * 0.06 });
    }
    return out;
  }, [b]);
  const trees = useMemo(() => {
    const clear = (x: number, z: number, h: number) => Math.abs(z - b.f(x)) > 34 && h > 1.6;
    const opts = { x0: -3400, x1: 3400, z0: -3000, z1: 3000, heightAt: b.heightAt, ok: clear };
    const all = ghat ? scatter({ ...opts, x0: -3000, x1: 3000, z0: -2600, z1: 2600, step: 18, seed: 11, cluster: 230, minDensity: 0.5, size: [1.0, 1.9] }) : scatter({ ...opts, step: 40, seed: 12, cluster: 520, size: [0.9, 1.6] });
    const palm = ghat ? scatter({ ...opts, step: 70, seed: 4, cluster: 300, size: [0.9, 1.3] }) : [];
    // Trees decide their own detail and shadows by distance to the camera (see Trees).
    return { all, palm };
  }, [b, ghat]);

  // A town by the road: Khalapur on the expressway, an industrial estate on NH-48.
  const town = useMemo(() => {
    const homes: BuildingSpec[] = [];
    const sheds: BuildingSpec[] = [];
    for (let i = 0; i < 170; i++) {
      const x = (ghat ? -1150 : -900) + hash2(i, 1) * (ghat ? 900 : 1300);
      const side = ghat ? -1 : 1;
      const z = b.f(x) + side * (70 + hash2(i, 2) * (ghat ? 480 : 700));
      const y = b.heightAt(x, z);
      if (y < 2) continue;
      const rot = Math.atan(-(b.f(x + 1) - b.f(x - 1)) / 2) + (hash2(i, 5) > 0.7 ? Math.PI / 2 : 0);
      if (!ghat && i % 3 === 0) sheds.push({ x, z, w: 40 + hash2(i, 3) * 40, d: 24 + hash2(i, 4) * 20, h: 9 + hash2(i, 6) * 5, rot, y: y - 0.5 });
      else homes.push({ x, z, w: 9 + hash2(i, 3) * 12, d: 8 + hash2(i, 4) * 10, h: 6 + Math.floor(hash2(i, 6) * 5) * 3.2, rot, y: y - 0.5 });
    }
    // Villages by the road: the footpath crossing comes from one of them.
    const [tx] = b.camTarget;
    const villages = ghat
      ? [
          { x: tx - 160, side: 1, n: 26 },
          { x: tx + 120, side: -1, n: 18 },
          { x: tx - 900, side: 1, n: 22 },
          { x: tx + 900, side: -1, n: 24 },
        ]
      : [
          { x: tx - 300, side: 1, n: 24 },
          { x: tx + 500, side: -1, n: 30 },
        ];
    villages.forEach((v, vi) => {
      for (let k = 0; k < v.n; k++) {
        const x = v.x + (hash2(k + vi * 50, 7) - 0.5) * 260;
        const off = 48 + hash2(k + vi * 50, 8) * 130;
        const z = b.f(x) + v.side * off;
        const y = b.heightAt(x, z);
        if (y < 2) continue;
        const rot = Math.atan(-(b.f(x + 1) - b.f(x - 1)) / 2) + (hash2(k, vi) - 0.5) * 0.5;
        homes.push({ x, z, w: 7 + hash2(k, 11) * 7, d: 6 + hash2(k, 12) * 6, h: 3.4 + Math.floor(hash2(k, 13) * 3) * 3.1, rot, y: y - 0.4 });
      }
    });
    return { homes, sheds };
  }, [b, ghat]);

  // Ground cover: a patchwork of fields on the flat land by the road, forest floor under the
  // tree clusters, and the dry-season grass of December on open slopes.
  const paint = useMemo(() => {
    const forest = new Color(ghat ? '#2f4424' : '#6d6a44');
    const dry = new Color(ghat ? '#8f8350' : '#b59b6a');
    const crops = (ghat ? ['#5f7d33', '#7b6446', '#a69663', '#6c8a3c', '#8a7a4c'] : ['#7d8a46', '#8a6d4a', '#b8a173', '#9aa058', '#a88f62', '#6f7d3e']).map((h) => new Color(h));
    return (x: number, z: number, h: number, c: Color) => {
      const d = Math.abs(z - b.f(x));
      const cl = fbm2(x / 230, z / 230, 3);
      if (cl > 0.5) c.lerp(forest, Math.min(1, (cl - 0.5) * 5) * (ghat ? 0.75 : 0.35));
      const n = fbm2(x / 320 + 11, z / 320, 3);
      if (n > 0.52) c.lerp(dry, Math.min(1, (n - 0.52) * 3) * 0.8);
      // Fields: flat land near the road, in plots of a few hectares.
      const flat = h < b.g(x) + (ghat ? 9 : 20) && d > 40 && d < (ghat ? 900 : 2600);
      if (flat && cl < (ghat ? 0.52 : 0.62)) {
        const cx = Math.floor((x + z * 0.18) / 52);
        const cz = Math.floor((z - x * 0.18) / 38);
        const k = hash2(cx * 1.7, cz * 3.1);
        if (k < (ghat ? 0.55 : 0.85)) c.lerp(crops[Math.floor(hash2(cz, cx) * crops.length)], ghat ? 0.7 : 0.8);
      }
    };
  }, [b, ghat]);

  const turbines = useMemo(() => (ghat ? [] : Array.from({ length: 9 }, (_, i) => ({ x: -2600 + i * 420, z: b.f(-2600 + i * 420) - 1700 - (i % 2) * 140, y: b.heightAt(-2600 + i * 420, b.f(-2600 + i * 420) - 1700 - (i % 2) * 140) }))), [b, ghat]);

  return (
    <group>
      {b.lake && <WaterSurface color="#3f5f63" size={9000} />}
      <Terrain heightAt={b.heightAt} biome={view.biome} size={9000} segs={360} paint={paint} texRes={1536} cacheKey={view.id} />
      <mesh geometry={road.geo} material={road.mat} receiveShadow />
      <mesh geometry={verge.l} material={verge.mat} receiveShadow />
      <mesh geometry={verge.r} material={verge.mat} receiveShadow />
      <mesh geometry={barriers.l} material={barriers.steel} />
      <mesh geometry={barriers.r} material={barriers.steel} />
      <mesh geometry={barriers.ml} material={barriers.jersey} castShadow />
      <mesh geometry={barriers.mr} material={barriers.jersey} castShadow />
      <mesh geometry={heatGeo} material={heatMat} visible={heat} renderOrder={3} />
      <Trees spots={hedge} kind="broadleaf" tint="#9dc06a" shadow={false} lod="lo" />
      <LightMasts spots={lights} lamps={lamps} height={11} poolRadius={17} headRadius={0.7} color="#ffcf8a" />

      <Traffic b={b} lamps={lamps} wet={wet} incident={incident} truckHeavy={!ghat} hero={hero} />
      <TollPlaza b={b} lamps={lamps} name={view.toll ?? 'Toll plaza'} />
      <Gantry b={b} s={b.path.sAtX(b.camTarget[0] + 600)} side={1} text={ghat ? 'MUMBAI · JNPT  ←  62 km' : 'VADODARA · AHMEDABAD  →'} />
      <Gantry b={b} s={b.path.sAtX(b.camTarget[0] - 700)} side={0} text={ghat ? 'PUNE · LONAVALA  →  24 km' : 'BHARUCH · SURAT  ←'} />
      <Pylons b={b} />
      {incident && <PoliceHold b={b} />}
      <ReportProps b={b} />

      <Trees spots={trees.all} kind="broadleaf" tint={ghat ? '#ffffff' : '#c2bd8e'} />
      <Trees spots={trees.palm} kind="palm" shadow={false} />
      <Buildings specs={town.homes} style="plaster" lamps={lamps} tint={ghat ? '#f2efe8' : '#efe6d6'} />
      <Buildings specs={town.sheds} style="office" lamps={lamps} tint="#dfe3e6" />
      {turbines.length > 0 && <WindFarm spots={turbines} />}
    </group>
  );
});
