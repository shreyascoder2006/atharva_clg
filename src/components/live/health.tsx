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

/**
 * Reads the probe pixels without stalling: `readPixels` into a pixel-pack buffer, a fence,
 * and the bytes are collected a frame or more later once the GPU has passed the fence. A
 * plain `readPixels` into client memory waits for the GPU to finish the whole frame, which
 * on an integrated GPU froze the page for up to a second at every check.
 */
class PixelProbe {
  private buf: WebGLBuffer | null = null;
  private sync: WebGLSync | null = null;
  private out = new Uint8Array(PROBES.length * 4);
  constructor(private gl: WebGL2RenderingContext) {}

  /** Queue a read of the current draw buffer. Returns false if one is still in flight. */
  start() {
    const g = this.gl;
    if (this.sync) return false;
    if (!this.buf) {
      this.buf = g.createBuffer();
      g.bindBuffer(g.PIXEL_PACK_BUFFER, this.buf);
      g.bufferData(g.PIXEL_PACK_BUFFER, this.out.byteLength, g.STREAM_READ);
    } else g.bindBuffer(g.PIXEL_PACK_BUFFER, this.buf);
    const w = g.drawingBufferWidth;
    const h = g.drawingBufferHeight;
    PROBES.forEach(([fx, fy], i) => g.readPixels(Math.floor(w * fx), Math.floor(h * fy), 1, 1, g.RGBA, g.UNSIGNED_BYTE, i * 4));
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    this.sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    g.flush();
    return true;
  }

  /** Whether the last queued frame had any lit probe; null while the GPU is not there yet. */
  poll(): boolean | null {
    const g = this.gl;
    if (!this.sync) return null;
    const st = g.clientWaitSync(this.sync, 0, 0);
    if (st === g.TIMEOUT_EXPIRED) return null;
    g.deleteSync(this.sync);
    this.sync = null;
    if (st === g.WAIT_FAILED) return true;
    g.bindBuffer(g.PIXEL_PACK_BUFFER, this.buf);
    g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, this.out);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    for (let i = 0; i < PROBES.length; i++) if (this.out[i * 4] + this.out[i * 4 + 1] + this.out[i * 4 + 2] > 0) return true;
    return false;
  }

  dispose() {
    const g = this.gl;
    if (this.sync) g.deleteSync(this.sync);
    if (this.buf) g.deleteBuffer(this.buf);
    this.sync = null;
    this.buf = null;
  }
}

/**
 * Reads five pixels of a finished frame shortly after the view opens, every 600 ms until
 * one frame shows light, and reports after three black readings in a row. Once a frame is
 * lit the check stops for good: a black composer shows at once, and every readback, even
 * an asynchronous one (see PixelProbe), costs Chrome a round trip to the GPU process that
 * showed as a hitch. `post` reads after the composer has drawn (useFrame priority 2);
 * `scene` reads right after R3F's own render.
 */
export function LiveFrameGuard({ stage, onBlack }: { stage: 'post' | 'scene'; onBlack: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const probe = useMemo(() => new PixelProbe(gl.getContext() as WebGL2RenderingContext), [gl]);
  useEffect(() => () => probe.dispose(), [probe]);
  const state = useRef({ start: 0, next: 0, dark: 0 });
  const cb = useLatest(onBlack);

  const check = (afterRender: boolean) => {
    const c = state.current;
    const lit = probe.poll();
    if (lit !== null) {
      if (lit) {
        c.dark = 0;
        c.next = Infinity; // Drawing fine: no more readbacks.
        return;
      } else if (++c.dark === 3) {
        c.dark = -1e9; // Act once.
        cb.current();
      }
    }
    const now = performance.now();
    if (!c.start) c.start = c.next = now + 800;
    if (now < c.next) return;
    if (afterRender && gl.getRenderTarget() !== null) return;
    if (probe.start()) c.next = now + 600;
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
