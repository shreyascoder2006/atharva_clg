import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { PMREMGenerator } from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';

/** CC0 Poly Haven HDRIs (via @pmndrs/assets), copied to public/textures/hdri. */
export type Hdri = 'warehouse' | 'workshop' | 'lab' | 'sky' | 'sunset';

/**
 * Image-based lighting from a real HDR capture: the single biggest step from "3D model"
 * to "photograph". Sets scene.environment (reflections and ambient) and leaves the
 * background to the scene.
 */
export function Environment({ name, intensity = 1 }: { name: Hdri; intensity?: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    let disposed = false;
    const pmrem = new PMREMGenerator(gl);
    let target: { texture: import('three').Texture; dispose: () => void } | null = null;
    new EXRLoader().loadAsync(`${import.meta.env.BASE_URL}textures/hdri/${name}.exr`).then((tex) => {
      if (disposed) return;
      target = pmrem.fromEquirectangular(tex);
      tex.dispose();
      scene.environment = target.texture;
      scene.environmentIntensity = intensity;
    });
    return () => {
      disposed = true;
      scene.environment = null;
      target?.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, name, intensity]);
  return null;
}

/**
 * Ambient occlusion (contact shadows in every corner and under every pallet), a gentle
 * bloom on light fixtures and screens, ACES tone mapping and a light vignette.
 */
export function Effects({ ao = 1 }: { ao?: number }) {
  return (
    <EffectComposer multisampling={4}>
      <N8AO aoRadius={1.6} distanceFalloff={0.9} intensity={2.4 * ao} halfRes quality="medium" />
      <Bloom mipmapBlur luminanceThreshold={0.92} luminanceSmoothing={0.1} intensity={0.45} radius={0.55} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.3} darkness={0.38} />
    </EffectComposer>
  );
}
