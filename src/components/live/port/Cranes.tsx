import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Batch } from '../batch';
import {
  BoxGeometry,
  Color,
  CurvePath,
  CylinderGeometry,
  Group,
  InstancedMesh,
  LineCurve3,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  QuadraticBezierCurve3,
  Quaternion,
  RepeatWrapping,
  Vector3,
} from 'three';

import { containerSides } from '@/components/sites/textures';
import { APRON_LANES, BOX, CROSS_X, LAND_RAIL_Z, QUAY_Y, SEA_RAIL_Z, TERMINAL, yardLaneZ, BLOCK_Z } from './layout';
import { CONTAINER_COLORS, DECK_Y, type ShipPlan } from './Ship';

/**
 * Ship-to-shore cranes working the vessel, and the terminal trucks that feed them.
 *
 * Each crane runs a loading cycle synchronised with a loop of three trucks: a truck stops
 * under the portal with a box, the spreader comes down and locks on, hoists, the trolley
 * runs out along the boom, lowers the box into the next open slot of the bay it is
 * working, releases, and runs back for the next truck, which is just arriving. The trucks
 * leave empty, loop through the yard (where an RTG has loaded them, out of sight behind
 * the stacks) and come back with the next box. The bay fills row by row, tier by tier.
 */

const CHASSIS_TOP = QUAY_Y + 1.45;
const HATCH_H = 1.4;

/** Seconds per crane cycle at the trucks' pace. */
const TRUCK_SPEED = 8.5;
const TRUCKS_PER_CRANE = 3;
const PHASE = { lowerEnd: 0.1, latch: 0.1, hoistEnd: 0.22, outEnd: 0.46, downEnd: 0.58, release: 0.58, upEnd: 0.68, backEnd: 0.92, truckLeaves: 0.17 };

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const seg = (f: number, a: number, b: number) => ease((f - a) / (b - a));
/** Smooth start and stop over a whole loop: position fraction for time fraction x. */
const loopEase = (x: number) => x - Math.sin(2 * Math.PI * x) / (2 * Math.PI);

export interface CraneJob {
  x: number;
  lane: number;
  bayIndex: number;
  /** Tiers already on the bay before this shift, per row. */
  base: number[];
  /** Tiers the crane adds before the plan resets. */
  add: number;
  phase: number;
  color: string;
}

export function craneJobs(plan: ShipPlan, color: string): CraneJob[] {
  const n = plan.loa > 330 ? 5 : plan.loa > 240 ? 4 : 3;
  // Spread the cranes over the cargo bays, at least 3 bays apart (cranes cannot pass).
  const usable = plan.bays.map((x, i) => ({ x, i })).filter(({ x }) => x < plan.houseX - 12);
  const step = Math.max(3, Math.floor(usable.length / n));
  const picks = Array.from({ length: n }, (_, k) => usable[Math.min(usable.length - 1, 1 + k * step)]);
  return picks.map(({ x, i }, k) => ({
    x,
    lane: APRON_LANES[k % APRON_LANES.length],
    bayIndex: i,
    base: Array.from({ length: plan.rows }, () => 1 + (k % 2)),
    add: 3,
    phase: k * 7.3,
    color,
  }));
}

/* ------------------------------------------------------------------------------------------
 * Geometry helpers
 * ---------------------------------------------------------------------------------------- */

const UP = new Vector3(0, 1, 0);
function strut(a: [number, number, number], b: [number, number, number]) {
  const va = new Vector3(...a);
  const vb = new Vector3(...b);
  const d = vb.clone().sub(va);
  return { position: va.clone().lerp(vb, 0.5), quaternion: new Quaternion().setFromUnitVectors(UP, d.clone().normalize()), length: d.length() };
}

function useMats(color: string) {
  return useMemo(() => {
    const sides = containerSides();
    const map = sides.map.clone();
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(5, 1);
    const normalMap = sides.normalMap.clone();
    normalMap.wrapS = normalMap.wrapT = RepeatWrapping;
    normalMap.repeat.set(5, 1);
    return {
      frame: new MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35 }),
      white: new MeshStandardMaterial({ color: '#c9cdd0', roughness: 0.5, metalness: 0.25 }),
      dark: new MeshStandardMaterial({ color: '#2a2d31', roughness: 0.6, metalness: 0.4 }),
      yellow: new MeshStandardMaterial({ color: '#e2b41f', roughness: 0.5, metalness: 0.3 }),
      red: new MeshStandardMaterial({ color: '#c23a2b', roughness: 0.5 }),
      glass: new MeshStandardMaterial({ color: '#2b3a46', roughness: 0.08, metalness: 0.6, emissive: new Color('#ffe2b0'), emissiveIntensity: 0 }),
      rope: new MeshStandardMaterial({ color: '#3b3e42', roughness: 0.4, metalness: 0.8 }),
      lamp: new MeshStandardMaterial({ color: '#f5f5f0', emissive: new Color('#fff1d6'), emissiveIntensity: 0 }),
      beacon: new MeshStandardMaterial({ color: '#ff3b2f', emissive: new Color('#ff2a1a'), emissiveIntensity: 3 }),
      box: new MeshStandardMaterial({ map, normalMap, roughness: 0.6, metalness: 0.25 }),
      tractor: new MeshStandardMaterial({ color: '#e7a321', roughness: 0.5, metalness: 0.2 }),
      tyre: new MeshStandardMaterial({ color: '#16181a', roughness: 0.9 }),
    };
  }, [color]);
}

/* ------------------------------------------------------------------------------------------
 * One STS crane, its trucks, and the boxes it places
 * ---------------------------------------------------------------------------------------- */

export function StsCrane({ job, plan, lamps, slow = 1 }: { job: CraneJob; plan: ShipPlan; lamps: number; slow?: number }) {
  const m = useMats(job.color);
  const B = plan.beam;
  const portal = 46 + Math.max(0, B - 40) * 0.5;
  const girderY = portal + 3;
  const boomTip = plan.z - B / 2 - 14;
  const back = LAND_RAIL_Z + 24;
  const apexY = portal + 30;
  const apexZ = SEA_RAIL_Z + 2;

  const trolley = useRef<Group>(null);
  const spreader = useRef<Group>(null);
  const carried = useRef<Mesh>(null);
  const ropes = useRef<Group>(null);
  const placed = useRef<InstancedMesh>(null);
  const lastCount = useRef(-1);
  const trucks = useRef<(Group | null)[]>([]);
  const truckBoxes = useRef<(Mesh | null)[]>([]);

  useLayoutEffect(() => {
    m.glass.emissiveIntensity = lamps * 1.8;
    m.lamp.emissiveIntensity = lamps * 9;
  }, [lamps, m]);

  // The slots this crane fills: every row of its bay, tier by tier.
  const slots = useMemo(() => {
    const out: { y: number; z: number }[] = [];
    for (let t = 0; t < job.add; t++)
      for (let r = 0; r < plan.rows; r++) out.push({ y: DECK_Y + HATCH_H + (job.base[r] + t) * BOX.h, z: plan.rowZ(r) });
    return out;
  }, [job, plan]);
  const colors = useMemo(() => slots.map((_, i) => new Color(CONTAINER_COLORS[(i * 7 + job.bayIndex * 3) % CONTAINER_COLORS.length])), [slots, job.bayIndex]);
  // Boxes already in the bay below the working tier.
  const baseBoxes = useMemo(() => {
    const out: { y: number; z: number; c: Color }[] = [];
    for (let r = 0; r < plan.rows; r++)
      for (let t = 0; t < job.base[r]; t++) out.push({ y: DECK_Y + HATCH_H + t * BOX.h, z: plan.rowZ(r), c: new Color(CONTAINER_COLORS[(r * 5 + t * 3 + job.bayIndex) % CONTAINER_COLORS.length]) });
    return out;
  }, [plan, job]);
  const baseRef = useRef<InstancedMesh>(null);
  const unit = useMemo(() => new BoxGeometry(1, 1, 1), []);
  useLayoutEffect(() => {
    const b = baseRef.current;
    if (!b) return;
    const o = new Object3D();
    baseBoxes.forEach((s, i) => {
      o.position.set(job.x, s.y + BOX.h / 2, s.z);
      o.scale.set(BOX.l40, BOX.h, BOX.w);
      o.updateMatrix();
      b.setMatrixAt(i, o.matrix);
      b.setColorAt(i, s.c);
    });
    b.instanceMatrix.needsUpdate = true;
    if (b.instanceColor) b.instanceColor.needsUpdate = true;
  }, [baseBoxes, job.x]);

  // Truck loop: along the apron lane through the crane, up a cross road, back along a yard lane.
  const loop = useMemo(() => {
    const xs = [TERMINAL.x0 + 30, ...CROSS_X, TERMINAL.x1 - 30];
    let a = xs[0];
    let b = xs[xs.length - 1];
    for (let i = 0; i < xs.length - 1; i++)
      if (job.x > xs[i] && job.x < xs[i + 1]) {
        a = xs[i];
        b = xs[i + 1];
      }
    const yardZ = yardLaneZ(BLOCK_Z[(Math.abs(Math.round(job.x)) >> 4) % 2]);
    const y = QUAY_Y + 0.02;
    const r = 10;
    const P = (x: number, z: number) => new Vector3(x, y, z);
    const path = new CurvePath<Vector3>();
    const L = job.lane;
    path.add(new LineCurve3(P(a + r, L), P(b - r, L)));
    path.add(new QuadraticBezierCurve3(P(b - r, L), P(b, L), P(b, L + r)));
    path.add(new LineCurve3(P(b, L + r), P(b, yardZ - r)));
    path.add(new QuadraticBezierCurve3(P(b, yardZ - r), P(b, yardZ), P(b - r, yardZ)));
    path.add(new LineCurve3(P(b - r, yardZ), P(a + r, yardZ)));
    path.add(new QuadraticBezierCurve3(P(a + r, yardZ), P(a, yardZ), P(a, yardZ - r)));
    path.add(new LineCurve3(P(a, yardZ - r), P(a, L + r)));
    path.add(new QuadraticBezierCurve3(P(a, L + r), P(a, L), P(a + r, L)));
    const length = path.getLength();
    // Where the truck stops: its box centred under the crane.
    const s0 = (job.x - (a + r)) / length;
    const moveTime = length / TRUCK_SPEED;
    const T = (moveTime / (1 - PHASE.truckLeaves)) / TRUCKS_PER_CRANE;
    const P_ = T * TRUCKS_PER_CRANE;
    return { path, length, s0, T, P: P_ };
  }, [job]);

  const geo = useMemo(
    () => ({
      unit,
      rope: new CylinderGeometry(0.06, 0.06, 1, 4),
    }),
    [unit],
  );

  const tmp = useMemo(() => ({ p: new Vector3(), t: new Vector3(), o: new Object3D() }), []);
  const carriedMat = useMemo(() => m.box.clone(), [m.box]);

  useFrame(({ clock }) => {
    const time = clock.elapsedTime * slow + job.phase;
    const T = loop.T;
    const cycle = Math.floor(time / T);
    const f = (time - cycle * T) / T;
    const slotIndex = (k: number) => ((k % slots.length) + slots.length) % slots.length;
    const target = slots[slotIndex(cycle)];

    // Trolley along z, spreader height.
    const laneZ = job.lane;
    let z = laneZ;
    if (f < PHASE.hoistEnd) z = laneZ;
    else if (f < PHASE.outEnd) z = laneZ + (target.z - laneZ) * seg(f, PHASE.hoistEnd, PHASE.outEnd);
    else if (f < PHASE.upEnd) z = target.z;
    else if (f < PHASE.backEnd) z = target.z + (laneZ - target.z) * seg(f, PHASE.upEnd, PHASE.backEnd);
    // World heights of the spreader's underside (= the top of the box it holds).
    const high = QUAY_Y + girderY - 7;
    const atTruck = CHASSIS_TOP + BOX.h;
    const atSlot = target.y + BOX.h + 0.02;
    let y = high;
    if (f < PHASE.lowerEnd) y = high + (atTruck - high) * seg(f, 0, PHASE.lowerEnd);
    else if (f < PHASE.hoistEnd) y = atTruck + (high - atTruck) * seg(f, PHASE.latch + 0.01, PHASE.hoistEnd);
    else if (f < PHASE.outEnd) y = high;
    else if (f < PHASE.downEnd) y = high + (atSlot - high) * seg(f, PHASE.outEnd, PHASE.downEnd);
    else if (f < PHASE.upEnd) y = atSlot + (high - atSlot) * seg(f, PHASE.release + 0.01, PHASE.upEnd);
    if (trolley.current) trolley.current.position.z = z;
    if (spreader.current) spreader.current.position.set(0, y - QUAY_Y, 0);
    if (ropes.current) {
      const top = girderY - 1.2;
      const bottom = y - QUAY_Y + 1.7;
      const len = Math.max(0.1, top - bottom);
      ropes.current.scale.y = len;
      ropes.current.position.y = bottom + len / 2;
    }
    const carrying = f >= PHASE.latch && f < PHASE.release;
    if (carried.current) {
      carried.current.visible = carrying;
      (carried.current.material as MeshStandardMaterial).color.copy(colors[slotIndex(cycle)]);
    }

    // Boxes placed so far this shift.
    const placedCount = slotIndex(cycle) + (f >= PHASE.release ? 1 : 0);
    const pm = placed.current;
    if (pm && placedCount !== lastCount.current) {
      lastCount.current = placedCount;
      const o = tmp.o;
      for (let i = 0; i < placedCount; i++) {
        o.position.set(job.x, slots[i].y + BOX.h / 2, slots[i].z);
        o.scale.set(BOX.l40, BOX.h, BOX.w);
        o.updateMatrix();
        pm.setMatrixAt(i, o.matrix);
        pm.setColorAt(i, colors[i]);
      }
      pm.count = placedCount;
      pm.instanceMatrix.needsUpdate = true;
      if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    }

    // Trucks: truck k reaches the crane at the start of cycles k, k+3, …
    for (let k = 0; k < TRUCKS_PER_CRANE; k++) {
      const g = trucks.current[k];
      if (!g) continue;
      const tau = (((time - k * T) % loop.P) + loop.P) % loop.P;
      const stop = PHASE.truckLeaves * T;
      let s: number;
      if (tau < stop) s = loop.s0;
      else s = loop.s0 + loopEase((tau - stop) / (loop.P - stop));
      s = ((s % 1) + 1) % 1;
      loop.path.getPointAt(s, tmp.p);
      loop.path.getTangentAt(s, tmp.t);
      g.position.copy(tmp.p);
      g.rotation.y = Math.atan2(-tmp.t.z, tmp.t.x);
      const box = truckBoxes.current[k];
      if (box) {
        const loopFrac = tau < stop ? 0 : (tau - stop) / (loop.P - stop);
        // Loaded from the yard (half way round) until the spreader locks on. The box is
        // the one for this truck's next (or current) cycle under the crane.
        box.visible = loopFrac > 0.5 || tau < PHASE.latch * T;
        const last = k + TRUCKS_PER_CRANE * Math.floor((time - k * T) / loop.P);
        (box.material as MeshStandardMaterial).color.copy(colors[slotIndex(loopFrac > 0.5 ? last + TRUCKS_PER_CRANE : last)]);
      }
    }
  });

  const legX = 8.5;
  const legs: [number, number][] = [
    [-legX, SEA_RAIL_Z],
    [legX, SEA_RAIL_Z],
    [-legX, LAND_RAIL_Z],
    [legX, LAND_RAIL_Z],
  ];
  const stays = [
    strut([-3, apexY, apexZ], [-3, girderY + 1.5, plan.z]),
    strut([3, apexY, apexZ], [3, girderY + 1.5, plan.z]),
    strut([-3, apexY, apexZ], [-3, girderY + 1.5, boomTip + 6]),
    strut([3, apexY, apexZ], [3, girderY + 1.5, boomTip + 6]),
    strut([-3, apexY, apexZ], [-3, girderY + 1.5, back - 2]),
    strut([3, apexY, apexZ], [3, girderY + 1.5, back - 2]),
    strut([-legX, portal, SEA_RAIL_Z], [-3, apexY, apexZ]),
    strut([legX, portal, SEA_RAIL_Z], [3, apexY, apexZ]),
    strut([-legX, portal, LAND_RAIL_Z], [-3, apexY, apexZ]),
    strut([legX, portal, LAND_RAIL_Z], [3, apexY, apexZ]),
    strut([-legX, 14, SEA_RAIL_Z], [-legX, portal - 6, LAND_RAIL_Z]),
    strut([legX, 14, SEA_RAIL_Z], [legX, portal - 6, LAND_RAIL_Z]),
  ];
  const girderLen = back - boomTip;
  const girderMid = (back + boomTip) / 2;

  return (
    <group position={[job.x, QUAY_Y, 0]}>
      <Batch>
      {/* Legs, bogies, portal and sill beams. */}
      {legs.map(([x, z]) => (
        <group key={`${x}${z}`}>
          <mesh material={m.frame} position={[x, portal / 2, z]} castShadow>
            <boxGeometry args={[1.7, portal, 1.7]} />
          </mesh>
          <mesh material={m.yellow} position={[x, 2.2, z]}>
            <boxGeometry args={[1.9, 1.2, 1.9]} />
          </mesh>
        </group>
      ))}
      {[SEA_RAIL_Z, LAND_RAIL_Z].map((z) => (
        <group key={z}>
          <mesh material={m.dark} position={[0, 1.2, z]} castShadow>
            <boxGeometry args={[legX * 2 + 6, 2.4, 2.6]} />
          </mesh>
          <mesh material={m.frame} position={[0, portal, z]} castShadow>
            <boxGeometry args={[legX * 2 + 1.7, 2.4, 1.9]} />
          </mesh>
        </group>
      ))}
      {[-legX, legX].map((x) => (
        <group key={x}>
          <mesh material={m.frame} position={[x, portal - 1, (SEA_RAIL_Z + LAND_RAIL_Z) / 2]} castShadow>
            <boxGeometry args={[1.4, 2.2, LAND_RAIL_Z - SEA_RAIL_Z]} />
          </mesh>
          <mesh material={m.frame} position={[x, 14, (SEA_RAIL_Z + LAND_RAIL_Z) / 2]} castShadow>
            <boxGeometry args={[1.2, 1.6, LAND_RAIL_Z - SEA_RAIL_Z]} />
          </mesh>
        </group>
      ))}
      {/* Boom and girder: two box girders from the boom tip over the water to the backreach. */}
      {[-3.2, 3.2].map((x) => (
        <mesh key={x} material={m.frame} position={[x, girderY, girderMid]} castShadow>
          <boxGeometry args={[1.3, 3, girderLen]} />
        </mesh>
      ))}
      {Array.from({ length: Math.floor(girderLen / 12) }, (_, i) => (
        <mesh key={i} material={m.frame} position={[0, girderY + 1.2, boomTip + 6 + i * 12]}>
          <boxGeometry args={[7.6, 0.6, 0.6]} />
        </mesh>
      ))}
      <mesh material={m.red} position={[0, girderY, boomTip + 1.5]}>
        <boxGeometry args={[7.8, 3.2, 3]} />
      </mesh>
      {/* A-frame and stays. */}
      {stays.map((s, i) => (
        <mesh key={i} material={i < 6 ? m.dark : m.frame} position={s.position} quaternion={s.quaternion} castShadow>
          <cylinderGeometry args={i < 6 ? [0.22, 0.22, s.length, 6] : [0.75, 0.75, s.length, 8]} />
        </mesh>
      ))}
      <mesh material={m.frame} position={[0, apexY, apexZ]}>
        <boxGeometry args={[8, 1.6, 1.6]} />
      </mesh>
      <mesh material={m.beacon} position={[0, apexY + 1.3, apexZ]}>
        <sphereGeometry args={[0.45, 10, 8]} />
      </mesh>
      {/* Machinery house and electrical room on the backreach. */}
      <mesh material={m.white} position={[0, girderY + 5, LAND_RAIL_Z + 12]} castShadow>
        <boxGeometry args={[10, 7, 15]} />
      </mesh>
      <mesh material={m.frame} position={[0, girderY + 8.7, LAND_RAIL_Z + 12]}>
        <boxGeometry args={[10.2, 0.5, 15.2]} />
      </mesh>
      {/* Floodlights under the girders. */}
      {[SEA_RAIL_Z - 6, (SEA_RAIL_Z + LAND_RAIL_Z) / 2, boomTip + 12, plan.z].map((z) => (
        <mesh key={z} material={m.lamp} position={[0, girderY - 1.8, z]}>
          <boxGeometry args={[5, 0.4, 1.2]} />
        </mesh>
      ))}
      </Batch>

      {/* Trolley, operator cab, ropes and spreader (in crane-local coordinates). */}
      <group ref={trolley}>
        <mesh material={m.white} position={[0, girderY + 2.2, 0]} castShadow>
          <boxGeometry args={[7.4, 1.8, 6]} />
        </mesh>
        <mesh material={m.glass} position={[2.6, girderY - 3.2, -1]} castShadow>
          <boxGeometry args={[2.6, 3, 3]} />
        </mesh>
        <group ref={ropes}>
          <Batch>{[-1.6, 1.6].flatMap((x) => [-0.6, 0.6].map((z) => <mesh key={`${x}${z}`} geometry={geo.rope} material={m.rope} position={[x, 0, z]} />))}</Batch>
        </group>
        <group ref={spreader}>
          <mesh material={m.yellow} position={[0, 0.45, 0]} castShadow>
            <boxGeometry args={[BOX.l40, 0.7, BOX.w + 0.1]} />
          </mesh>
          <mesh material={m.dark} position={[0, 1.2, 0]}>
            <boxGeometry args={[3, 1, 2]} />
          </mesh>
          <mesh ref={carried} material={carriedMat} position={[0, -BOX.h / 2, 0]} castShadow>
            <boxGeometry args={[BOX.l40, BOX.h, BOX.w]} />
          </mesh>
        </group>
      </group>

      {/* Boxes in the working bay, in world coordinates (undo the crane's offset). */}
      <group position={[-job.x, -QUAY_Y, 0]}>
        <instancedMesh ref={baseRef} args={[unit, m.box, Math.max(1, baseBoxes.length)]} castShadow receiveShadow />
        <instancedMesh ref={placed} args={[unit, m.box, slots.length]} castShadow receiveShadow count={0} />
        {Array.from({ length: TRUCKS_PER_CRANE }, (_, k) => (
          <group
            key={k}
            ref={(g) => {
              trucks.current[k] = g;
            }}
          >
            <TerminalTruck m={m} boxRef={(b) => (truckBoxes.current[k] = b)} />
          </group>
        ))}
      </group>
    </group>
  );
}

/** A terminal tractor and skeletal chassis, reference point under the box's centre. */
function TerminalTruck({ m, boxRef }: { m: ReturnType<typeof useMats>; boxRef: (b: Mesh | null) => void }) {
  const boxMat = useMemo(() => m.box.clone(), [m.box]);
  return (
    <group>
      <Batch>
      {/* Chassis rails and bolsters. */}
      <mesh material={m.dark} position={[0, 1.05, 0]} castShadow>
        <boxGeometry args={[12.4, 0.35, 1.1]} />
      </mesh>
      {[-5.8, 5.8].map((x) => (
        <mesh key={x} material={m.dark} position={[x, 1.3, 0]}>
          <boxGeometry args={[0.3, 0.2, 2.5]} />
        </mesh>
      ))}
      {[-5.2, -3.9].flatMap((x) =>
        [-1.05, 1.05].map((z) => (
          <mesh key={`${x}${z}`} material={m.tyre} position={[x, 0.5, z]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.5, 0.5, 0.5, 12]} />
          </mesh>
        )),
      )}
      {/* Tractor: cab offset to one side, as on real terminal tractors. */}
      <group position={[8.2, 0, 0]}>
        <mesh material={m.tractor} position={[0, 1.15, 0]} castShadow>
          <boxGeometry args={[4.6, 1.1, 2.5]} />
        </mesh>
        <mesh material={m.tractor} position={[0.6, 2.6, -0.45]} castShadow>
          <boxGeometry args={[2.2, 2, 1.6]} />
        </mesh>
        <mesh material={m.glass} position={[1.72, 2.85, -0.45]}>
          <boxGeometry args={[0.05, 1.1, 1.4]} />
        </mesh>
        {[-1.4, 1.5].flatMap((x) =>
          [-1.1, 1.1].map((z) => (
            <mesh key={`${x}${z}`} material={m.tyre} position={[x, 0.55, z]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.55, 0.55, 0.5, 12]} />
            </mesh>
          )),
        )}
      </group>
      </Batch>
      <mesh ref={boxRef} material={boxMat} position={[0, 1.45 + BOX.h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[BOX.l40, BOX.h, BOX.w]} />
      </mesh>
    </group>
  );
}
