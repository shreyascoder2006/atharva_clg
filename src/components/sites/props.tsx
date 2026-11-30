import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ThreeElements } from '@react-three/fiber';
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { PALLET, type LoadSpec, type RackRun } from './layout';
import { carton, containerSides, wood } from './textures';

const dummy = new Object3D();

/* --- Pallet loads (instanced) --------------------------------------------------------- */

/** One merged pallet: bottom boards, nine blocks, seven top boards. */
function palletGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  for (const z of [-0.43, 0, 0.43]) add(1.2, 0.022, 0.14, 0, 0.011, z);
  for (const x of [-0.53, 0, 0.53]) for (const z of [-0.43, 0, 0.43]) add(0.14, 0.078, 0.14, x, 0.061, z);
  for (let i = 0; i < 7; i++) add(0.14, 0.022, 1.0, -0.53 + i * (1.06 / 6), 0.133, 0);
  return mergeGeometries(parts)!;
}

/**
 * Pallets with stacked, labelled cartons and a stretch-wrap skin. Three draw calls for any
 * number of pallets.
 */
export function PalletLoads({ loads, label, tone = 'kraft', wrap = true }: { loads: LoadSpec[]; label: string[]; tone?: 'kraft' | 'white'; wrap?: boolean }) {
  const pallets = useRef<InstancedMesh>(null);
  const cartons = useRef<InstancedMesh>(null);
  const skins = useRef<InstancedMesh>(null);
  const geo = useMemo(() => ({ pallet: palletGeometry(), carton: new RoundedBoxGeometry(0.4, 0.37, 0.33, 2, 0.012), skin: new BoxGeometry(1.0, 1.0, 1.0) }), []);
  const mats = useMemo(
    () => ({
      pallet: new MeshStandardMaterial({ map: wood(), roughness: 0.85 }),
      carton: new MeshStandardMaterial({ map: carton(label, tone), roughness: 0.78 }),
      skin: new MeshStandardMaterial({ color: '#dfe8ee', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }),
    }),
    [label, tone],
  );
  const perLoad = 3 * 3 * 3;
  useLayoutEffect(() => {
    let c = 0;
    loads.forEach((l, i) => {
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, l.rot ?? 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pallets.current!.setMatrixAt(i, dummy.matrix);
      const layers = l.layers ?? 3;
      const base = dummy.matrix.clone();
      for (let ly = 0; ly < layers; ly++)
        for (let ix = 0; ix < 3; ix++)
          for (let iz = 0; iz < 3; iz++) {
            dummy.position.set(-0.4 + ix * 0.4, PALLET.h + 0.185 + ly * 0.37, -0.33 + iz * 0.33);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            dummy.matrix.premultiply(base);
            cartons.current!.setMatrixAt(c++, dummy.matrix);
          }
      if (wrap && skins.current) {
        dummy.position.set(0, PALLET.h + (layers * 0.37) / 2, 0);
        dummy.scale.set(1.22, layers * 0.37 + 0.01, 1.0);
        dummy.updateMatrix();
        dummy.matrix.premultiply(base);
        skins.current.setMatrixAt(i, dummy.matrix);
      }
    });
    pallets.current!.count = loads.length;
    cartons.current!.count = c;
    pallets.current!.instanceMatrix.needsUpdate = true;
    cartons.current!.instanceMatrix.needsUpdate = true;
    if (skins.current) {
      skins.current.count = loads.length;
      skins.current.instanceMatrix.needsUpdate = true;
    }
  }, [loads, wrap]);
  return (
    <group>
      <instancedMesh ref={pallets} args={[geo.pallet, mats.pallet, Math.max(1, loads.length)]} castShadow receiveShadow />
      <instancedMesh ref={cartons} args={[geo.carton, mats.carton, Math.max(1, loads.length * perLoad)]} castShadow receiveShadow />
      {wrap && <instancedMesh ref={skins} args={[geo.skin, mats.skin, Math.max(1, loads.length)]} renderOrder={2} />}
    </group>
  );
}

/* --- Racking (instanced) ------------------------------------------------------------------ */

/** Selective pallet racking: blue upright frames with bracing, orange beams. */
export function Racking({ runs, upright = '#1d4f91', beam = '#e8641b' }: { runs: RackRun[]; upright?: string; beam?: string }) {
  const posts = useRef<InstancedMesh>(null);
  const braces = useRef<InstancedMesh>(null);
  const beams = useRef<InstancedMesh>(null);
  const counts = useMemo(() => {
    let p = 0;
    let br = 0;
    let b = 0;
    for (const r of runs) {
      p += (r.bays + 1) * 2;
      br += (r.bays + 1) * r.levels;
      b += r.bays * r.levels * 2;
    }
    return { p, br, b };
  }, [runs]);
  const geo = useMemo(() => ({ post: new BoxGeometry(0.09, 1, 0.07), brace: new BoxGeometry(0.03, 1, 0.03), beam: new BoxGeometry(1, 0.12, 0.05) }), []);
  const mats = useMemo(
    () => ({
      upright: new MeshStandardMaterial({ color: upright, roughness: 0.45, metalness: 0.35 }),
      beam: new MeshStandardMaterial({ color: beam, roughness: 0.42, metalness: 0.3 }),
    }),
    [upright, beam],
  );
  useLayoutEffect(() => {
    let p = 0;
    let br = 0;
    let b = 0;
    for (const r of runs) {
      const bayW = r.bayW ?? 2.75;
      const depth = r.depth ?? 1.1;
      const levelH = r.levelH ?? 1.75;
      const height = r.levels * levelH + 0.6;
      for (let i = 0; i <= r.bays; i++) {
        const x = r.x + i * bayW;
        for (const dz of [-depth / 2, depth / 2]) {
          dummy.position.set(x, height / 2, r.z + dz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, height, 1);
          dummy.updateMatrix();
          posts.current!.setMatrixAt(p++, dummy.matrix);
        }
        for (let l = 0; l < r.levels; l++) {
          // Diagonal bracing in the frame, zig-zagging up.
          dummy.position.set(x, l * levelH + levelH / 2 + 0.2, r.z);
          dummy.rotation.set((l % 2 ? 1 : -1) * Math.atan2(depth, levelH), 0, 0);
          dummy.scale.set(1, Math.hypot(depth, levelH), 1);
          dummy.updateMatrix();
          braces.current!.setMatrixAt(br++, dummy.matrix);
        }
      }
      for (let i = 0; i < r.bays; i++)
        for (let l = 0; l < r.levels; l++)
          for (const dz of [-depth / 2, depth / 2]) {
            dummy.position.set(r.x + i * bayW + bayW / 2, (l + 1) * levelH - 0.15 + (l === 0 ? -levelH + 0.25 : 0), r.z + dz);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(bayW - 0.09, 1, 1);
            dummy.updateMatrix();
            beams.current!.setMatrixAt(b++, dummy.matrix);
          }
    }
    for (const m of [posts, braces, beams]) m.current!.instanceMatrix.needsUpdate = true;
  }, [runs]);
  return (
    <group>
      <instancedMesh ref={posts} args={[geo.post, mats.upright, counts.p]} castShadow receiveShadow />
      <instancedMesh ref={braces} args={[geo.brace, mats.upright, counts.br]} castShadow />
      <instancedMesh ref={beams} args={[geo.beam, mats.beam, counts.b]} castShadow receiveShadow />
    </group>
  );
}

/* --- Forklift ------------------------------------------------------------------------------- */

/** A counterbalance forklift: body, counterweight, overhead guard, mast, carriage and forks. */
export function Forklift({ color = '#f2a20c', load = false, ...rest }: { color?: string; load?: boolean } & ThreeElements['group']) {
  const mats = useMemo(
    () => ({
      body: new MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.15 }),
      dark: new MeshStandardMaterial({ color: '#1d1f22', roughness: 0.6, metalness: 0.4 }),
      tyre: new MeshStandardMaterial({ color: '#101112', roughness: 0.9 }),
      steel: new MeshStandardMaterial({ color: '#5d6166', roughness: 0.35, metalness: 0.85 }),
      beacon: new MeshStandardMaterial({ color: '#ff9a1a', emissive: '#ff8a00', emissiveIntensity: 4 }),
    }),
    [color],
  );
  const body = useMemo(() => new RoundedBoxGeometry(1.15, 0.9, 2.2, 3, 0.08), []);
  return (
    <group {...rest}>
      <mesh geometry={body} material={mats.body} position={[0, 0.75, 0]} castShadow receiveShadow />
      <mesh material={mats.dark} position={[0, 0.85, 1.0]} castShadow>
        <boxGeometry args={[1.12, 0.75, 0.42]} />
      </mesh>
      {/* Overhead guard. */}
      {[-0.5, 0.5].map((x) =>
        [-0.45, 0.55].map((z) => (
          <mesh key={`${x}${z}`} material={mats.dark} position={[x, 1.65, z]} castShadow>
            <boxGeometry args={[0.06, 1.0, 0.06]} />
          </mesh>
        )),
      )}
      <mesh material={mats.dark} position={[0, 2.16, 0.05]} castShadow>
        <boxGeometry args={[1.1, 0.06, 1.15]} />
      </mesh>
      <mesh material={mats.beacon} position={[0, 2.24, 0.45]}>
        <cylinderGeometry args={[0.07, 0.07, 0.1, 12]} />
      </mesh>
      {/* Seat and steering. */}
      <mesh material={mats.dark} position={[0, 1.3, 0.25]} castShadow>
        <boxGeometry args={[0.5, 0.12, 0.5]} />
      </mesh>
      <mesh material={mats.dark} position={[0, 1.42, -0.32]} rotation={[0.9, 0, 0]}>
        <torusGeometry args={[0.17, 0.025, 8, 20]} />
      </mesh>
      {/* Mast, carriage and forks at the front (−z). */}
      {[-0.32, 0.32].map((x) => (
        <mesh key={x} material={mats.steel} position={[x, 1.25, -1.2]} castShadow>
          <boxGeometry args={[0.1, 2.4, 0.12]} />
        </mesh>
      ))}
      <mesh material={mats.dark} position={[0, load ? 0.6 : 0.35, -1.3]} castShadow>
        <boxGeometry args={[0.9, 0.42, 0.06]} />
      </mesh>
      {[-0.28, 0.28].map((x) => (
        <mesh key={x} material={mats.steel} position={[x, load ? 0.42 : 0.17, -1.85]} castShadow>
          <boxGeometry args={[0.12, 0.05, 1.1]} />
        </mesh>
      ))}
      {/* Wheels. */}
      {[
        [-0.55, -0.7, 0.32],
        [0.55, -0.7, 0.32],
        [-0.55, 0.75, 0.26],
        [0.55, 0.75, 0.26],
      ].map(([x, z, r]) => (
        <mesh key={`${x}${z}`} material={mats.tyre} position={[x, r, z]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[r, r, 0.26, 20]} />
        </mesh>
      ))}
      {load && <PalletLoads loads={[{ x: 0, y: 0.47, z: -1.85, layers: 3 }]} label={['STAGED']} />}
    </group>
  );
}

/* --- Shipping container ----------------------------------------------------------------- */

/** Side markings for a container: owner code, serial, check digit and type code. */
function markingsTexture(id: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '700 46px "JetBrains Mono", monospace';
  ctx.fillText(id, 760 - ctx.measureText(id).width / 2, 70);
  ctx.font = '600 30px "JetBrains Mono", monospace';
  ctx.fillText('45G1', 900, 112);
  ctx.font = '500 20px Inter, Arial';
  ['MAX GROSS 32,500 KG', 'TARE 3,900 KG', 'NET 28,600 KG', 'CU.CAP. 76.4 CU.M'].forEach((l, i) => ctx.fillText(l, 40, 150 + i * 24));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A 40′ high-cube: corrugated sides, door end with locking bars, corner castings. */
export function Container40({ color = '#2b5b9c', id, doorsOpen = false, ...rest }: { color?: string; id?: string; doorsOpen?: boolean } & ThreeElements['group']) {
  const L = 12.19;
  const H = 2.9;
  const W = 2.44;
  const mats = useMemo(() => {
    const sides = containerSides();
    const base = { roughness: 0.62, metalness: 0.25, normalMap: sides.normalMap, map: sides.map };
    return {
      side: new MeshStandardMaterial({ ...base, color }),
      marked: id ? new MeshStandardMaterial({ map: markingsTexture(id, color), roughness: 0.6, metalness: 0.2, normalMap: sides.normalMap }) : null,
      frame: new MeshStandardMaterial({ color: new Color(color).multiplyScalar(0.6), roughness: 0.55, metalness: 0.4 }),
      bar: new MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.35, metalness: 0.9 }),
      inside: new MeshStandardMaterial({ color: '#8b8f93', roughness: 0.7, metalness: 0.3, side: DoubleSide }),
      floor: new MeshStandardMaterial({ map: wood(), roughness: 0.85 }),
    };
  }, [color, id]);
  return (
    <group {...rest}>
      {/* Walls and roof as separate panels, so an open door shows the inside. */}
      <mesh material={mats.marked ?? mats.side} position={[0, H / 2, W / 2]} castShadow receiveShadow>
        <boxGeometry args={[L, H, 0.04]} />
      </mesh>
      <mesh material={mats.side} position={[0, H / 2, -W / 2]} castShadow receiveShadow>
        <boxGeometry args={[L, H, 0.04]} />
      </mesh>
      <mesh material={mats.side} position={[0, H, 0]} castShadow receiveShadow>
        <boxGeometry args={[L, 0.04, W]} />
      </mesh>
      <mesh material={mats.inside} position={[0, H / 2, 0]}>
        <boxGeometry args={[L - 0.1, H - 0.08, W - 0.08]} />
      </mesh>
      <mesh material={mats.floor} position={[0, 0.16, 0]} receiveShadow>
        <boxGeometry args={[L - 0.1, 0.03, W - 0.1]} />
      </mesh>
      <mesh material={mats.side} position={[-L / 2, H / 2, 0]} castShadow>
        <boxGeometry args={[0.04, H, W]} />
      </mesh>
      {/* Door end (+x). */}
      {doorsOpen
        ? [-1, 1].map((s) => (
            <mesh key={s} material={mats.side} position={[L / 2 + 0.62, H / 2, s * (W / 2 + 0.02)]} rotation={[0, s * 0.08, 0]} castShadow>
              <boxGeometry args={[1.22, H - 0.1, 0.04]} />
            </mesh>
          ))
        : (
            <mesh material={mats.side} position={[L / 2, H / 2, 0]} castShadow>
              <boxGeometry args={[0.04, H, W]} />
            </mesh>
          )}
      {!doorsOpen &&
        [-0.85, -0.3, 0.3, 0.85].map((z) => (
          <mesh key={z} material={mats.bar} position={[L / 2 + 0.05, H / 2, z]}>
            <cylinderGeometry args={[0.022, 0.022, H - 0.2, 8]} />
          </mesh>
        ))}
      {/* Frame rails and corner posts. */}
      {[0.08, H - 0.06].map((y) =>
        [-W / 2, W / 2].map((z) => (
          <mesh key={`${y}${z}`} material={mats.frame} position={[0, y, z]} castShadow>
            <boxGeometry args={[L, 0.14, 0.1]} />
          </mesh>
        )),
      )}
      {[-L / 2, L / 2].map((x) =>
        [-W / 2, W / 2].map((z) => (
          <mesh key={`${x}${z}`} material={mats.frame} position={[x, H / 2, z]} castShadow>
            <boxGeometry args={[0.16, H, 0.16]} />
          </mesh>
        )),
      )}
    </group>
  );
}

/* --- Lighting fixtures -------------------------------------------------------------------- */

/** High-bay LED fixtures: emissive discs that bloom, in a grid under the roof. */
export function HighBays({ positions, warm = false }: { positions: [number, number, number][]; warm?: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  const housing = useRef<InstancedMesh>(null);
  const geo = useMemo(() => ({ lens: new CylinderGeometry(0.3, 0.3, 0.04, 24), body: new CylinderGeometry(0.22, 0.34, 0.22, 24) }), []);
  const mats = useMemo(
    () => ({
      lens: new MeshStandardMaterial({ color: '#ffffff', emissive: warm ? '#ffe2b8' : '#f2f6ff', emissiveIntensity: 9 }),
      body: new MeshStandardMaterial({ color: '#3a3d42', roughness: 0.4, metalness: 0.7 }),
    }),
    [warm],
  );
  useLayoutEffect(() => {
    positions.forEach((p, i) => {
      dummy.position.set(p[0], p[1], p[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.y += 0.13;
      dummy.updateMatrix();
      housing.current!.setMatrixAt(i, dummy.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    housing.current!.instanceMatrix.needsUpdate = true;
  }, [positions]);
  return (
    <group>
      <instancedMesh ref={ref} args={[geo.lens, mats.lens, positions.length]} />
      <instancedMesh ref={housing} args={[geo.body, mats.body, positions.length]} />
    </group>
  );
}
