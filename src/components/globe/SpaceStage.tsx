import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { CanvasTexture, SRGBColorSpace, type WebGLRenderer } from 'three';

import { globeHealth } from './healthState';

/**
 * The dark orbital stage's backdrop: a deep-space radial gradient drawn as the scene
 * background, so the frame is opaque and post-processing never has to reason about a
 * transparent canvas.
 */
export function SpaceBackdrop() {
  const scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(256, 210, 0, 256, 256, 380);
    grad.addColorStop(0, '#0B1526');
    grad.addColorStop(0.55, '#070E1B');
    grad.addColorStop(1, '#03060D');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    const before = scene.background;
    scene.background = tex;
    return () => {
      scene.background = before;
      tex.dispose();
    };
  }, [scene]);
  return null;
}

/** Once post-processing has drawn a black frame on this GPU it stays off for the page. */
let postFailed = false;

/**
 * Selective bloom by threshold: only what is pushed past ~0.9 glows (arc cores and comets,
 * sonar rings, city lights), plus a very light vignette. MSAA survives through the
 * composer's own multisampling. Phones and small screens skip it entirely.
 *
 * Bloom needs half-float render targets, and its blur spreads any NaN a driver produces
 * across the whole frame, so a GPU that cannot render to float buffers never gets it, and
 * a composer that hands back a solid black frame is switched off for the session.
 */
export function GlobePost({ small }: { small: boolean }) {
  const gl = useThree((s) => s.gl);
  const [on, setOn] = useState(() => !small && !postFailed && canRenderFloat(gl));
  if (!on) return <FrameGuard stage="scene" />;
  return (
    <>
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.08} intensity={0.65} radius={0.62} />
        <Vignette offset={0.32} darkness={0.42} />
      </EffectComposer>
      <FrameGuard
        stage="post"
        onBlack={() => {
          postFailed = true;
          console.warn('Globe post-processing drew a black frame on this GPU; continuing without bloom.');
          setOn(false);
        }}
      />
    </>
  );
}

function canRenderFloat(gl: WebGLRenderer) {
  return gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float');
}

/** Points near the middle of the stage: the planet or the backdrop, never exactly black. */
const PROBES: [number, number][] = [
  [0.5, 0.5],
  [0.38, 0.45],
  [0.5, 0.32],
  [0.42, 0.64],
  [0.62, 0.52],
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
 * Reads five pixels of the finished frame now and then (every half second for the first
 * twenty seconds, then every four) and acts on three black readings in a row: `post` sits after
 * the composer and switches it off; `scene` watches the plain render and puts up the
 * notice, because by then there is nothing left to switch off.
 */
function FrameGuard({ stage, onBlack }: { stage: 'post' | 'scene'; onBlack?: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const px = useMemo(() => new Uint8Array(4), []);
  const count = useRef({ start: 0, next: 0, dark: 0 });

  const check = (afterRender: boolean) => {
    const c = count.current;
    const now = performance.now();
    if (!c.start) c.start = c.next = now + 1000; // Give the first textures a second.
    if (now < c.next) return;
    if (afterRender && gl.getRenderTarget() !== null) return;
    c.next = now + (now - c.start < 20000 ? 500 : 4000);
    if (frameIsLit(gl, px)) {
      c.dark = 0;
      return;
    }
    if (++c.dark < 3) return;
    c.dark = -1e9; // Act once.
    if (onBlack) onBlack();
    else globeHealth.report({ kind: 'black', detail: 'Five sample points read solid black for three checks in a row.' });
  };

  // After the composer (priority 1) has drawn the frame to the screen.
  useFrame(() => {
    if (stage === 'post') check(false);
  }, stage === 'post' ? 2 : 0);

  // Without a composer, R3F renders the scene itself; read the frame right after it.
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
