import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Batch } from '../batch';
import { BoxGeometry, Color, Group, InstancedMesh, MeshStandardMaterial, Object3D, RepeatWrapping } from 'three';

import { containerSides } from '@/components/sites/textures';
import { BLOCK_X, BLOCK_Z, BOX, QUAY_Y, SLOT, YARD_ROWS, yardLaneZ } from './layout';
import { CONTAINER_COLORS } from './Ship';

/**
 * The stacking yard: every block's ground slots filled 1–5 high (lower near the quay
 * side, gaps where boxes have just left), one instanced mesh for all of it, and the
 * rubber-tyred gantries working the blocks.
 */
export function Yard({ seed = 7 }: { seed?: number }) {
  const ref = useRef<InstancedMesh>(null);
  const boxes = useMemo(() => {
    const out: { x: number; y: number; z: number; len: number; c: Color }[] = [];
    let s = seed;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    BLOCK_Z.forEach((bz, bi) => {
      const z0 = bz - (YARD_ROWS * SLOT.row) / 2;
      BLOCK_X.forEach(([x0, x1]) => {
        // Reefer and empties blocks read differently: whiter, taller.
        const kind = r();
        for (let x = x0; x + SLOT.bay40 <= x1 + 0.1; x += SLOT.bay40) {
          const fill = r();
          for (let row = 0; row < YARD_ROWS; row++) {
            const maxT = bi === 0 ? 3 : kind > 0.85 ? 6 : 5;
            let tiers = fill < 0.08 ? 0 : Math.max(0, Math.round(maxT * (0.35 + r() * 0.7)) - (row === YARD_ROWS - 1 ? 1 : 0));
            if (r() < 0.06) tiers = 0;
            const twenties = r() < 0.22;
            for (let t = 0; t < tiers; t++) {
              const color = kind > 0.85 ? (r() < 0.8 ? '#d9dad5' : '#bfc3c4') : CONTAINER_COLORS[Math.floor(r() * CONTAINER_COLORS.length)];
              const c = new Color(color).multiplyScalar(0.82 + r() * 0.26);
              const y = QUAY_Y + t * BOX.h;
              const z = z0 + row * SLOT.row + SLOT.row / 2;
              if (twenties) {
                out.push({ x: x + SLOT.bay40 / 4, y, z, len: BOX.l20, c });
                out.push({ x: x + (SLOT.bay40 * 3) / 4, y, z, len: BOX.l20, c: new Color(CONTAINER_COLORS[Math.floor(r() * CONTAINER_COLORS.length)]).multiplyScalar(0.85 + r() * 0.2) });
              } else out.push({ x: x + SLOT.bay40 / 2, y, z, len: BOX.l40, c });
            }
          }
        }
      });
    });
    return out;
  }, [seed]);

  const geo = useMemo(() => new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), []);
  const mat = useMemo(() => {
    const sides = containerSides();
    const map = sides.map.clone();
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(5, 1);
    const normalMap = sides.normalMap.clone();
    normalMap.wrapS = normalMap.wrapT = RepeatWrapping;
    normalMap.repeat.set(5, 1);
    return new MeshStandardMaterial({ map, normalMap, roughness: 0.62, metalness: 0.25 });
  }, []);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    boxes.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z);
      o.scale.set(b.len, BOX.h, BOX.w);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, b.c);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [boxes]);

  const rtgs = useMemo(() => {
    const out: { z: number; x0: number; x1: number; phase: number; period: number }[] = [];
    BLOCK_Z.forEach((bz, bi) =>
      BLOCK_X.forEach(([x0, x1], ci) => {
        if ((bi + ci) % 2 === 0) out.push({ z: bz, x0: x0 + 8, x1: x1 - 8, phase: bi * 13 + ci * 29, period: 150 + ((bi * 7 + ci * 11) % 60) });
      }),
    );
    return out;
  }, []);

  return (
    <group>
      <instancedMesh ref={ref} args={[geo, mat, boxes.length]} castShadow receiveShadow />
      {rtgs.map((r, i) => (
        <Rtg key={i} {...r} />
      ))}
    </group>
  );
}

const rtgMats = {
  frame: new MeshStandardMaterial({ color: '#e7b52a', roughness: 0.5, metalness: 0.3 }),
  white: new MeshStandardMaterial({ color: '#eceeee', roughness: 0.5 }),
  dark: new MeshStandardMaterial({ color: '#25282b', roughness: 0.7 }),
  glass: new MeshStandardMaterial({ color: '#28343d', roughness: 0.1, metalness: 0.6 }),
};

/** A rubber-tyred gantry straddling six rows and the truck lane, shuttling along its block. */
function Rtg({ z, x0, x1, phase, period }: { z: number; x0: number; x1: number; phase: number; period: number }) {
  const ref = useRef<Group>(null);
  const trolley = useRef<Group>(null);
  const zs = z - (YARD_ROWS * SLOT.row) / 2 - 2.2;
  const zl = yardLaneZ(z) + 3.2;
  const span = zl - zs;
  const H = 21;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const u = (Math.sin((t / period) * Math.PI * 2) + 1) / 2;
    if (ref.current) ref.current.position.x = x0 + (x1 - x0) * (u * u * (3 - 2 * u));
    if (trolley.current) trolley.current.position.z = zs + 3 + ((Math.sin(t * 0.21) + 1) / 2) * (span - 6);
  });
  return (
    <group ref={ref} position={[x0, QUAY_Y, 0]}>
      <Batch>
      {[zs, zl].map((zz) => (
        <group key={zz}>
          {[-3.6, 3.6].map((x) => (
            <mesh key={x} material={rtgMats.frame} position={[x, H / 2, zz]} castShadow>
              <boxGeometry args={[0.9, H, 0.9]} />
            </mesh>
          ))}
          <mesh material={rtgMats.frame} position={[0, 1.8, zz]} castShadow>
            <boxGeometry args={[9, 1.1, 1.3]} />
          </mesh>
          <mesh material={rtgMats.frame} position={[0, H, zz]} castShadow>
            <boxGeometry args={[8.2, 1.3, 1.3]} />
          </mesh>
          {[-3.6, 3.6].map((x) => (
            <mesh key={x} material={rtgMats.dark} position={[x, 0.75, zz]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.75, 0.75, 0.8, 14]} />
            </mesh>
          ))}
        </group>
      ))}
      {[-3.6, 3.6].map((x) => (
        <mesh key={x} material={rtgMats.frame} position={[x, H + 0.4, (zs + zl) / 2]} castShadow>
          <boxGeometry args={[1, 1.6, span + 1]} />
        </mesh>
      ))}
      <mesh material={rtgMats.white} position={[0, 4.2, zl + 1.4]} castShadow>
        <boxGeometry args={[4.5, 2.4, 1.6]} />
      </mesh>
      </Batch>
      <group ref={trolley}>
        <mesh material={rtgMats.white} position={[0, H + 1.8, 0]} castShadow>
          <boxGeometry args={[6.8, 1.4, 3.6]} />
        </mesh>
        <mesh material={rtgMats.glass} position={[2.6, H - 1.4, 0]}>
          <boxGeometry args={[1.8, 2.2, 2]} />
        </mesh>
      </group>
    </group>
  );
}
