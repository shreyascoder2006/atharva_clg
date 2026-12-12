import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Batch } from '../batch';
import { Color, Group, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, Vector2 } from 'three';

import { cladding, concrete } from '@/components/sites/textures';
import type { LiveView } from '@/data/liveViews';
import type { LiveLabel } from '../labels';
import { Buildings, fbm2, LightMasts, scatter, Terrain, Trees, WaterSurface, WindFarm, type BuildingSpec } from '../scenery';
import { paintedGround } from '../textures';
import { craneJobs, StsCrane, type CraneJob } from './Cranes';
import { BLOCK_Z, CROSS_X, GATE, QUAY_Y, SERVICE_ROAD_Z, TERMINAL, terminalPainter, yardLaneZ } from './layout';
import { shipPlan, Ship, Tug, type ShipPlan } from './Ship';
import { Yard } from './Yard';

/* ------------------------------------------------------------------------------------------
 * The place: terrain, coast and what stands behind the terminal
 * ---------------------------------------------------------------------------------------- */

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface PortBuild {
  plan: ShipPlan;
  jobs: CraneJob[];
  heightAt: (x: number, z: number) => number;
  farShore: boolean;
}

export function buildPort(view: LiveView): PortBuild {
  const plan = shipPlan(view.vessel!);
  const jobs = craneJobs(plan, view.craneColor ?? '#2f6db0');
  const hills = view.backdrop === 'hills' || view.biome === 'tropical';
  const farShore = view.backdrop === 'skyline' && view.biome === 'tropical';
  const coast = (x: number) => {
    const ax = Math.abs(x);
    return ax < 620 ? 0 : 60 * smooth(620, 1300, ax) + 35 * Math.sin(x / 310) * smooth(620, 900, ax);
  };
  const heightAt = (x: number, z: number) => {
    if (x > TERMINAL.x0 - 95 && x < TERMINAL.x1 + 95 && z > -2 && z < 410) return QUAY_Y - 0.35;
    const dz = z - coast(x);
    const base = 2.2 + (fbm2(x / 260, z / 260, 3) - 0.5) * 1.6;
    let h = -6 + (base + 6) * smooth(-26, 18, dz);
    if (dz > 0 && hills) h += Math.max(0, fbm2(x / 820 + 3, z / 820, 5) - 0.32) * 520 * smooth(650, 1700, z);
    if (farShore) h = Math.max(h, -6 + 9 * smooth(-1660, -1760, z) + Math.max(0, fbm2(x / 500, z / 500, 4) - 0.4) * 160 * smooth(-2300, -2800, z));
    return h;
  };
  return { plan, jobs, heightAt, farShore };
}

/* ------------------------------------------------------------------------------------------
 * Labels: what a dispatcher would annotate on this view
 * ---------------------------------------------------------------------------------------- */

export interface PortContext {
  boxId?: string;
  boxStatus?: string;
  boxTone?: LiveLabel['tone'];
  customsAlert?: string;
  gateQueue: number;
}

export function portLabels(view: LiveView, b: PortBuild, ctx: PortContext): LiveLabel[] {
  const v = view.vessel!;
  const { plan, jobs } = b;
  const out: LiveLabel[] = [
    { id: 'vessel', at: [plan.houseX, 44, plan.z], title: `${v.name} ${v.voyage}`, detail: `${v.loa} m · loading at ${view.sub.split('·')[0].trim()}`, tone: 'cobalt' },
  ];
  jobs.slice(0, 2).forEach((j, i) => {
    out.push({ id: `sts${i}`, at: [j.x, 82 + Math.max(0, plan.beam - 40) * 0.5, 8], title: `STS ${i + 2} · ${28 + ((i * 5) % 9)} moves/h`, detail: i === 0 ? 'Loading bay ' + (j.bayIndex * 2 + 2) : undefined, tone: 'gold' });
  });
  out.push({
    id: 'gate',
    at: [GATE.x, 12, GATE.z1 + 20],
    title: `Gate-in lanes · ${ctx.gateQueue} trucks`,
    detail: ctx.gateQueue > 12 ? `${Math.round(ctx.gateQueue * 1.6)} min wait · OCR and RFID` : 'Flowing · OCR and RFID',
    tone: ctx.gateQueue > 12 ? 'amber' : 'emerald',
    ring: 22,
  });
  if (ctx.boxId)
    out.push({ id: 'box', at: [CROSS_X[1] + 60, 16, BLOCK_Z[1]], title: `Your box ${ctx.boxId}`, detail: ctx.boxStatus, tone: ctx.boxTone ?? 'emerald', ring: 14 });
  if (ctx.customsAlert) out.push({ id: 'customs', at: [-300, 10, BLOCK_Z[3]], title: 'Customs examination yard', detail: ctx.customsAlert, tone: 'crimson', ring: 26 });
  else out.push({ id: 'reefer', at: [260, 22, BLOCK_Z[2]], title: 'Reefer stack · 2–8 °C', detail: '312 boxes plugged in · no alarms', tone: 'emerald' });
  return out;
}

/* ------------------------------------------------------------------------------------------
 * The scene
 * ---------------------------------------------------------------------------------------- */

export const PortScene = memo(function PortScene({ view, build, lamps, wet }: { view: LiveView; build: PortBuild; lamps: number; wet: number }) {
  const { plan, jobs, heightAt, farShore } = build;
  const v = view.vessel!;

  // The terminal slab: painted ground plus a concrete detail normal map.
  const slab = useMemo(() => {
    const painter = terminalPainter(view.sub.split('·')[0].trim());
    const map = paintedGround(view.id, painter);
    const c = concrete([150, 150, 148], 'live-slab', 128);
    const normalMap = c.normalMap.clone();
    normalMap.wrapS = normalMap.wrapT = RepeatWrapping;
    normalMap.repeat.set((painter.x1 - painter.x0) / 8, (painter.z1 - painter.z0) / 8);
    const mat = new MeshStandardMaterial({ map, normalMap, normalScale: new Vector2(0.6, 0.6), roughness: 0.82, metalness: 0 });
    const geo = new PlaneGeometry(painter.x1 - painter.x0, painter.z1 - painter.z0);
    geo.rotateX(-Math.PI / 2);
    geo.translate((painter.x0 + painter.x1) / 2, QUAY_Y, (painter.z0 + painter.z1) / 2);
    return { mat, geo, painter };
  }, [view]);
  useEffect(() => {
    // Rain: a darker, shinier slab.
    slab.mat.roughness = 0.82 - wet * 0.55;
    slab.mat.color.setScalar(1 - wet * 0.28);
  }, [wet, slab]);

  const quay = useMemo(() => {
    const c = concrete([160, 158, 152], 'live-quay', 96);
    return new MeshStandardMaterial({ map: c.map, normalMap: c.normalMap, roughness: 0.85 });
  }, []);

  // Buildings: admin (glass), workshops, CFS sheds, the gate canopy.
  const shedMat = useMemo(() => {
    const c = cladding([196, 202, 206], 'live-shed');
    const map = c.map.clone();
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(40, 1);
    const normalMap = c.normalMap.clone();
    normalMap.wrapS = normalMap.wrapT = RepeatWrapping;
    normalMap.repeat.set(40, 1);
    return new MeshStandardMaterial({ map, normalMap, roughness: 0.5, metalness: 0.4 });
  }, []);
  const roofMat = useMemo(() => new MeshStandardMaterial({ color: '#8b949a', roughness: 0.6, metalness: 0.5 }), []);
  const sheds = [
    { x: -220, z: 372, w: 170, d: 40, h: 13 },
    { x: 0, z: 372, w: 170, d: 40, h: 13 },
    { x: 220, z: 372, w: 170, d: 40, h: 13 },
    { x: -505, z: 300, w: 60, d: 34, h: 15 },
  ];
  const offices: BuildingSpec[] = [
    { x: -505, z: 170, w: 42, d: 26, h: 26 },
    { x: 470, z: 352, w: 30, d: 18, h: 12 },
  ];

  // Light masts along the roads and through the yard.
  const masts = useMemo(() => {
    const out: { x: number; y: number; z: number }[] = [];
    for (let x = TERMINAL.x0 + 20; x <= TERMINAL.x1; x += 92) {
      out.push({ x, y: QUAY_Y, z: SERVICE_ROAD_Z + 10 });
      for (const bz of BLOCK_Z) out.push({ x: x + 46, y: QUAY_Y, z: yardLaneZ(bz) + 6.5 });
    }
    return out;
  }, []);

  // Trees on land outside the terminal; palms on the Gulf and Indian coasts.
  const trees = useMemo(() => {
    const ok = (x: number, z: number) => !(x > TERMINAL.x0 - 110 && x < TERMINAL.x1 + 110 && z > -5 && z < 430);
    const opts = { x0: -2600, x1: 2600, z0: -40, z1: 2800, heightAt, ok };
    if (view.biome === 'arid')
      return { palm: scatter({ ...opts, step: 38, seed: 3, cluster: 260, size: [0.9, 1.3] }), broad: scatter({ ...opts, step: 70, seed: 9, cluster: 400, size: [0.6, 0.9] }), conifer: [] };
    if (view.biome === 'temperate')
      return { palm: [], broad: scatter({ ...opts, step: 22, seed: 5, cluster: 300, size: [1.1, 1.9] }), conifer: scatter({ ...opts, step: 34, seed: 8, cluster: 380, size: [1.4, 2.4] }) };
    return { palm: scatter({ ...opts, step: 30, seed: 4, cluster: 240, size: [0.9, 1.4] }), broad: scatter({ ...opts, step: 15, seed: 2, cluster: 220, size: [1.2, 2.2] }), conifer: [] };
  }, [heightAt, view.biome]);

  // City across the harbour, or inland on the Gulf.
  const skyline = useMemo(() => {
    if (view.backdrop !== 'skyline') return { towers: [] as BuildingSpec[], blocks: [] as BuildingSpec[], y: 0 };
    const towers: BuildingSpec[] = [];
    const blocks: BuildingSpec[] = [];
    const zc = farShore ? -2050 : 2500;
    for (let i = 0; i < 260; i++) {
      const x = -2800 + ((i * 97) % 5600) + Math.sin(i * 12.9) * 40;
      const z = zc + Math.sin(i * 3.7) * 260;
      const core = 1 - Math.min(1, Math.abs(x - 300) / 2600);
      if (i % 3 === 0) towers.push({ x, z, w: 26 + (i % 5) * 6, d: 26 + (i % 4) * 5, h: 60 + core * 160 * (0.4 + ((i * 7) % 10) / 12) });
      else blocks.push({ x, z: z + 120 * Math.sign(Math.sin(i)), w: 30 + (i % 6) * 6, d: 24 + (i % 5) * 4, h: 12 + ((i * 13) % 6) * 6 });
    }
    return { towers, blocks, y: farShore ? 3 : 2.5 };
  }, [view.backdrop, farShore]);

  const turbines = useMemo(() => (view.backdrop === 'windfarm' ? Array.from({ length: 11 }, (_, i) => ({ x: 760 + i * 230, z: 40 + Math.sin(i) * 10, y: heightAt(760 + i * 230, 40) })) : []), [view.backdrop, heightAt]);

  // Road trucks queueing at the gate.
  const queue = useMemo(() => Array.from({ length: 14 }, (_, i) => ({ x: GATE.x - 27 + (i % 4) * 6, z: GATE.z1 + 50 + Math.floor(i / 4) * 22 + (i % 2) * 4, color: ['#c0392b', '#2c5f8a', '#d7d9d6', '#2f6b4a', '#c56a2b'][i % 5] })), []);

  return (
    <group>
      <WaterSurface color={view.water ?? '#2d4a46'} />
      <Terrain heightAt={heightAt} biome={view.biome} cacheKey={view.id} />
      <mesh geometry={slab.geo} material={slab.mat} receiveShadow />
      {/* Quay wall with fenders. */}
      <mesh material={quay} position={[0, (QUAY_Y - 6) / 2, -0.6]} receiveShadow>
        <boxGeometry args={[slab.painter.x1 - slab.painter.x0, QUAY_Y + 6, 1.2]} />
      </mesh>
      <Batch>
        {Array.from({ length: 36 }, (_, i) => (
          <mesh key={i} position={[-525 + i * 30, 1.2, -1.6]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.9, 0.9, 3.2, 10]} />
            <meshStandardMaterial color="#1c1e20" roughness={0.9} />
          </mesh>
        ))}
      </Batch>

      <Ship vessel={v} plan={plan} lamps={lamps} />
      {jobs.map((j, i) => (
        <StsCrane key={i} job={j} plan={plan} lamps={lamps} />
      ))}
      <Yard seed={view.id.length * 13 + 7} />

      <Batch>
      {sheds.map((s, i) => (
        <group key={i} position={[s.x, QUAY_Y, s.z]}>
          <mesh material={shedMat} position={[0, s.h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[s.w, s.h, s.d]} />
          </mesh>
          <mesh material={roofMat} position={[0, s.h + 0.3, 0]} castShadow>
            <boxGeometry args={[s.w + 1, 0.6, s.d + 1]} />
          </mesh>
          {Array.from({ length: Math.floor(s.w / 16) }, (_, k) => (
            <mesh key={k} position={[-s.w / 2 + 8 + k * 16, 2.6, -s.d / 2 - 0.05]}>
              <boxGeometry args={[5, 5, 0.1]} />
              <meshStandardMaterial color="#5f676d" roughness={0.6} metalness={0.4} />
            </mesh>
          ))}
        </group>
      ))}
      <GateCanopy lamps={lamps} />
      {queue.map((q, i) => (
        <RoadTruck key={i} position={[q.x, QUAY_Y, q.z]} color={q.color} />
      ))}
      </Batch>
      <Buildings specs={offices} style="glass" lamps={lamps} y={QUAY_Y} />
      <LightMasts spots={masts} lamps={lamps} />

      <Trees spots={trees.broad} kind="broadleaf" tint={view.biome === 'arid' ? '#b8b48a' : '#ffffff'} autumn={view.biome === 'temperate' ? 1 : 0} />
      <Trees spots={trees.palm} kind="palm" />
      <Trees spots={trees.conifer} kind="conifer" />
      <Buildings specs={skyline.towers} style="glass" lamps={lamps} y={skyline.y} />
      <Buildings specs={skyline.blocks} style="plaster" lamps={lamps} y={skyline.y} />
      {turbines.length > 0 && <WindFarm spots={turbines} />}

      <Tug position={[plan.loa / 2 + 40, 0, plan.z - 18]} heading={0.4} drift={18} />
      <Tug position={[-plan.loa / 2 - 60, 0, plan.z - 40]} heading={-2.6} color="#2c4f7c" drift={10} />
      <AnchoredShip x={-1300} z={-1050} />
      <AnchoredShip x={900} z={-1350} />
    </group>
  );
});

function GateCanopy({ lamps }: { lamps: number }) {
  const m = useMemo(
    () => ({
      roof: new MeshStandardMaterial({ color: '#e6e8ea', roughness: 0.5, emissive: new Color('#fff0d0'), emissiveIntensity: 0 }),
      col: new MeshStandardMaterial({ color: '#9aa1a6', roughness: 0.5, metalness: 0.5 }),
      booth: new MeshStandardMaterial({ color: '#2c5f8a', roughness: 0.4 }),
    }),
    [],
  );
  useEffect(() => {
    m.roof.emissiveIntensity = lamps * 0.6;
  }, [lamps, m]);
  const z = GATE.z1 + 8;
  return (
    <group position={[GATE.x - 3, QUAY_Y, z]}>
      <mesh material={m.roof} position={[0, 8.5, 0]} castShadow>
        <boxGeometry args={[64, 1.2, 20]} />
      </mesh>
      {Array.from({ length: 11 }, (_, i) => (
        <group key={i} position={[-30 + i * 6, 0, 0]}>
          <mesh material={m.col} position={[0, 4, 0]}>
            <boxGeometry args={[0.5, 8, 0.5]} />
          </mesh>
          {i % 2 === 0 && i < 10 && (
            <mesh material={m.booth} position={[0, 1.4, 4]} castShadow>
              <boxGeometry args={[1.6, 2.8, 2.2]} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

const roadMats = {
  cab: new Map<string, MeshStandardMaterial>(),
  dark: new MeshStandardMaterial({ color: '#202326', roughness: 0.7 }),
  glass: new MeshStandardMaterial({ color: '#1f2a33', roughness: 0.1, metalness: 0.7 }),
};
function cabMat(c: string) {
  let m = roadMats.cab.get(c);
  if (!m) roadMats.cab.set(c, (m = new MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.3 })));
  return m;
}

/** A road haulier: tractor unit and a 40′ on a trailer, facing the gate. */
export function RoadTruck({ position, color, boxColor = '#3a6d9a', heading = Math.PI / 2 }: { position: [number, number, number]; color: string; boxColor?: string; heading?: number }) {
  return (
    <group position={position} rotation={[0, heading, 0]}>
      <Batch>
      <mesh material={roadMats.dark} position={[0, 1.1, 0]}>
        <boxGeometry args={[12.6, 0.4, 2.3]} />
      </mesh>
      <mesh material={cabMat(boxColor)} position={[0, 2.75, 0]} castShadow>
        <boxGeometry args={[12.19, 2.59, 2.44]} />
      </mesh>
      <mesh material={cabMat(color)} position={[7.6, 1.9, 0]} castShadow>
        <boxGeometry args={[2.6, 3, 2.5]} />
      </mesh>
      <mesh material={roadMats.glass} position={[8.92, 2.5, 0]}>
        <boxGeometry args={[0.05, 1.2, 2.2]} />
      </mesh>
      {[-4.8, -3.5, 6.8, 8.2].flatMap((x) =>
        [-1.05, 1.05].map((z) => (
          <mesh key={`${x}${z}`} material={roadMats.dark} position={[x, 0.5, z]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.5, 0.5, 0.4, 10]} />
          </mesh>
        )),
      )}
      </Batch>
    </group>
  );
}

/** A ship at anchor in the roads, waiting for a berth. */
function AnchoredShip({ x, z }: { x: number; z: number }) {
  const ref = useRef<Group>(null);
  const m = useMemo(
    () => ({
      hull: new MeshStandardMaterial({ color: '#2a2f36', roughness: 0.6 }),
      house: new MeshStandardMaterial({ color: '#e9ebea', roughness: 0.5 }),
      box: new MeshStandardMaterial({ color: '#8a5a44', roughness: 0.6 }),
    }),
    [],
  );
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = Math.sin(clock.elapsedTime * 0.3 + x) * 0.006;
  });
  return (
    <group ref={ref} position={[x, 0, z]} rotation={[0, 0.5, 0]}>
      <mesh material={m.hull} position={[0, 4, 0]}>
        <boxGeometry args={[240, 10, 34]} />
      </mesh>
      <mesh material={m.box} position={[-20, 12, 0]}>
        <boxGeometry args={[150, 8, 30]} />
      </mesh>
      <mesh material={m.house} position={[95, 18, 0]}>
        <boxGeometry args={[14, 22, 28]} />
      </mesh>
    </group>
  );
}
