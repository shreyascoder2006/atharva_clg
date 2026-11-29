import { useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { CanvasTexture, SRGBColorSpace } from 'three';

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

/**
 * Selective bloom by threshold: only what is pushed past ~0.9 glows (arc cores and comets,
 * sonar rings, city lights), plus a very light vignette. MSAA survives through the
 * composer's own multisampling. Phones and small screens skip it entirely.
 */
export function GlobePost() {
  return (
    <EffectComposer multisampling={4}>
      <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.08} intensity={0.65} radius={0.62} />
      <Vignette offset={0.32} darkness={0.42} />
    </EffectComposer>
  );
}
