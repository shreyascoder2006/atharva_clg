import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';

const stats = { fps: 0, ms: 0, calls: 0, triangles: 0, textures: 0, geometries: 0, programs: 0 };

/** Inside the Canvas: samples the renderer every frame. */
export function PerfProbe() {
  const frames = useRef<number[]>([]);
  useFrame(({ gl }, dt) => {
    const f = frames.current;
    f.push(dt);
    if (f.length > 60) f.shift();
    const avg = f.reduce((a, b) => a + b, 0) / f.length;
    stats.ms = avg * 1000;
    stats.fps = avg > 0 ? 1 / avg : 0;
    stats.calls = gl.info.render.calls;
    stats.triangles = gl.info.render.triangles;
    stats.textures = gl.info.memory.textures;
    stats.geometries = gl.info.memory.geometries;
    stats.programs = gl.info.programs?.length ?? 0;
  });
  return null;
}

/** Outside the Canvas: a small readout, refreshed twice a second. */
export function PerfReadout() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 500);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="num pointer-events-none absolute bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-black/70 px-2.5 py-1 text-[11px] text-white">
      {stats.fps.toFixed(0)} fps · {stats.ms.toFixed(1)} ms · {stats.calls} draws · {(stats.triangles / 1000).toFixed(0)}k tris · {stats.textures} tex · {stats.geometries} geo · {stats.programs} prog
    </div>
  );
}
