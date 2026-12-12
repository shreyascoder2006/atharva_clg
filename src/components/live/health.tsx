/**
 * Inside a live view's Canvas: the pieces that keep a heavy scene from failing silently.
 *
 * - `Warmup` compiles every shader before the first frame, in parallel where the browser
 *   allows it (KHR_parallel_shader_compile), so opening a view no longer freezes the tab
 *   while Direct3D drivers on Windows compile one shader after another.
 * - `FirstFrames` says when the first frames are on screen, so the loading card can go.
 * - `LiveHealthProbe` reports a driver reset (context lost) or a shader that will not compile.
 * - `LiveFrameGuard` reads a few pixels of the finished frame and reports a solid black
 *   one, the way a composer fails on some drivers.
 * - `FpsWatch` measures the frame rate once the view has settled and reports a slow GPU.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { WebGLRenderer } from 'three';

export interface GfxFailure {
  kind: 'lost' | 'shader' | 'black';
  detail: string;
}

/** Keeps the latest callback without re-running effects when the parent re-renders. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Compiles the scene's shaders, then reports; never holds the loading card past `timeout`. */
export function Warmup({ onStart, onCompiled, timeout = 12000 }: { onStart: () => void; onCompiled: () => void; timeout?: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const start = useLatest(onStart);
  const done = useLatest(onCompiled);
  useEffect(() => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      done.current();
    };
    const guard = window.setTimeout(finish, timeout);
    // One frame first, so the loading card can paint its step and the scene's own effects
    // (instance matrices, textures) have run.
    const raf = requestAnimationFrame(() => {
      if (finished) return;
      start.current();
      gl.compileAsync(scene, camera).then(finish, (e: unknown) => {
        console.warn('Live view: shader warm-up failed; drawing anyway.', e);
        finish();
      });
    });
    return () => {
      finished = true;
      window.clearTimeout(guard);
      cancelAnimationFrame(raf);
    };
  }, [gl, scene, camera, timeout, start, done]);
  return null;
}

/** Calls `onDone` once `n` frames have been drawn. */
export function FirstFrames({ n = 3, onDone }: { n?: number; onDone: () => void }) {
  const count = useRef(0);
  const cb = useLatest(onDone);
  useFrame(() => {
    if (++count.current === n) cb.current();
  });
  return null;
}

/** Driver resets and shader compile errors. */
export function LiveHealthProbe({ onFailure }: { onFailure: (f: GfxFailure) => void }) {
  const gl = useThree((s) => s.gl);
  const cb = useLatest(onFailure);
  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      cb.current({ kind: 'lost', detail: 'The graphics driver reset the 3D context.' });
    };
    canvas.addEventListener('webglcontextlost', onLost);
    gl.debug.onShaderError = (g, program, vs, fs) => {
      const log = [g.getProgramInfoLog(program), g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)].filter(Boolean).join('\n').trim();
      console.error('Live view: a shader failed to compile on this GPU:', log);
      cb.current({ kind: 'shader', detail: log.split('\n')[0]?.slice(0, 160) || 'A shader failed to compile.' });
    };
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.debug.onShaderError = null;
    };
  }, [gl, cb]);
  return null;
}

/** Points spread over the view: sky, ground and the middle, never all exactly black. */
const PROBES: [number, number][] = [
  [0.5, 0.5],
  [0.3, 0.7],
  [0.7, 0.3],
  [0.5, 0.88],
  [0.5, 0.12],
];

function frameIsLit(gl: WebGLRenderer, px: Uint8Array) {
  const ctx = gl.getContext();
  const w = ctx.drawingBufferWidth;
  const h = ctx.drawingBufferHeight;
  for (const [fx, fy] of PROBES) {
    ctx.readPixels(Math.floor(w * fx), Math.floor(h * fy), 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px);
    if (px[0] + px[1] + px[2] > 0) return true;
  }
  return false;
}

/**
 * Reads five pixels of the finished frame every 600 ms for the first 15 s, then every 5 s,
 * and reports after three black readings in a row. `post` reads after the composer has
 * drawn (useFrame priority 2); `scene` reads right after R3F's own render.
 */
export function LiveFrameGuard({ stage, onBlack }: { stage: 'post' | 'scene'; onBlack: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const px = useMemo(() => new Uint8Array(4), []);
  const state = useRef({ start: 0, next: 0, dark: 0 });
  const cb = useLatest(onBlack);

  const check = (afterRender: boolean) => {
    const c = state.current;
    const now = performance.now();
    if (!c.start) c.start = c.next = now + 800;
    if (now < c.next) return;
    if (afterRender && gl.getRenderTarget() !== null) return;
    c.next = now + (now - c.start < 15000 ? 600 : 5000);
    if (frameIsLit(gl, px)) {
      c.dark = 0;
      return;
    }
    if (++c.dark < 3) return;
    c.dark = -1e9; // Act once.
    cb.current();
  };

  useFrame(() => {
    if (stage === 'post') check(false);
  }, stage === 'post' ? 2 : 0);

  useEffect(() => {
    if (stage !== 'scene') return;
    const before = scene.onAfterRender;
    scene.onAfterRender = () => check(true);
    return () => {
      scene.onAfterRender = before;
    };
  });
  return null;
}

/** Averages the frame rate from 2 s to 6 s after it mounts, and reports it if below `min`. */
export function FpsWatch({ min = 20, onSlow }: { min?: number; onSlow: (fps: number) => void }) {
  const s = useRef({ t: 0, frames: 0, done: false });
  const cb = useLatest(onSlow);
  useFrame((_, dt) => {
    const c = s.current;
    if (c.done) return;
    c.t += Math.min(dt, 1);
    if (c.t < 2) return;
    c.frames++;
    if (c.t < 6) return;
    c.done = true;
    const fps = c.frames / (c.t - 2);
    if (fps < min) cb.current(Math.round(fps));
  });
  return null;
}
