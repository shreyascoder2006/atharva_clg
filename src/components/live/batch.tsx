import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Static batching for the live scenes.
 *
 * The cranes, sheds, gate, toll plaza and trucks are written as many small meshes, which
 * reads well but costs one draw call each (two with shadows): a port came to over two
 * thousand draws a frame, and an integrated GPU spent the frame on the CPU side of the
 * driver, not on pixels. `<Batch>` keeps the JSX as it is and, once its children have
 * mounted, merges every mesh under it into one mesh per material (and shadow setting),
 * in the batch's own space, and hides the originals.
 *
 * Only for parts that never move relative to the batch: put a Batch inside a moving group
 * (a truck, a trolley) to merge that group's parts and let the group carry them. A mesh
 * with `userData.live = true` (or under a group marked so) is left alone, for parts whose
 * visibility or material changes on their own.
 *
 * Materials that are plain colours (no maps, no glow) and equal in every setting are
 * treated as one, so the many inline `<meshStandardMaterial color=…>` merge too. Materials
 * with maps or emissive light keep their identity, so lamps that brighten at night still
 * do after merging.
 */
export function Batch({ children }: { children: ReactNode }) {
  const root = useRef<Group>(null);
  useLayoutEffect(() => {
    const g = root.current;
    if (!g) return;
    const merged = mergeUnder(g);
    return () => {
      for (const m of merged.added) {
        g.remove(m);
        m.geometry.dispose();
      }
      for (const m of merged.hidden) m.visible = true;
    };
  }, []);
  return <group ref={root}>{children}</group>;
}

const inv = new Matrix4();
const rel = new Matrix4();

function signature(m: Material): string | null {
  if (!(m instanceof MeshStandardMaterial) || m.type !== 'MeshStandardMaterial') return null;
  if (m.map || m.normalMap || m.emissiveMap || m.roughnessMap || m.metalnessMap || m.bumpMap || m.alphaMap || m.envMap) return null;
  if (m.emissive.getHex() !== 0 || m.transparent || m.vertexColors || m.wireframe || m.flatShading) return null;
  if (m.onBeforeCompile.toString() !== MeshStandardMaterial.prototype.onBeforeCompile.toString()) return null;
  return [m.color.getHexString(), m.roughness.toFixed(3), m.metalness.toFixed(3), m.side, m.envMapIntensity, m.toneMapped ? 1 : 0, m.fog ? 1 : 0].join('|');
}

function isLive(o: { userData: Record<string, unknown>; parent: unknown }, stop: Group): boolean {
  let p = o as unknown as { userData: Record<string, unknown>; parent: unknown } | null;
  while (p && p !== (stop as unknown)) {
    if (p.userData.live) return true;
    p = p.parent as typeof p;
  }
  return false;
}

/** Position, normal and uv only, non-indexed: the common shape every part can be merged in. */
function normalise(geo: BufferGeometry, m: Matrix4) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()) as BufferGeometry;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.morphAttributes = {};
  g.clearGroups();
  g.applyMatrix4(m);
  return g;
}

function mergeUnder(root: Group) {
  root.updateWorldMatrix(true, true);
  inv.copy(root.matrixWorld).invert();
  const groups = new Map<string, { material: Material; cast: boolean; receive: boolean; parts: BufferGeometry[]; meshes: Mesh[] }>();
  const canon = new Map<string, Material>();
  const ids = new Map<Material, number>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || (mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh || !mesh.visible || Array.isArray(mesh.material)) return;
    if (isLive(mesh, root)) return;
    const geo = mesh.geometry as BufferGeometry;
    if (!geo?.attributes.position || geo.morphAttributes.position) return;
    let mat = mesh.material as Material;
    const sig = signature(mat);
    if (sig) {
      const c = canon.get(sig);
      if (c) mat = c;
      else canon.set(sig, mat);
    }
    if (!ids.has(mat)) ids.set(mat, ids.size);
    const key = `${ids.get(mat)}:${mesh.castShadow ? 1 : 0}:${mesh.receiveShadow ? 1 : 0}`;
    let e = groups.get(key);
    if (!e) groups.set(key, (e = { material: mat, cast: mesh.castShadow, receive: mesh.receiveShadow, parts: [], meshes: [] }));
    rel.multiplyMatrices(inv, mesh.matrixWorld);
    e.parts.push(normalise(geo, rel));
    e.meshes.push(mesh);
  });
  const added: Mesh[] = [];
  const hidden: Mesh[] = [];
  for (const e of groups.values()) {
    // A lone part gains nothing from merging.
    if (e.meshes.length < 2) {
      e.parts.forEach((p) => p.dispose());
      continue;
    }
    const geo = mergeGeometries(e.parts, false);
    e.parts.forEach((p) => p.dispose());
    if (!geo) continue;
    geo.computeBoundingSphere();
    const m = new Mesh(geo, e.material);
    m.castShadow = e.cast;
    m.receiveShadow = e.receive;
    m.matrixAutoUpdate = false;
    m.name = 'batch';
    root.add(m);
    added.push(m);
    for (const src of e.meshes) {
      src.visible = false;
      hidden.push(src);
    }
  }
  return { added, hidden };
}
