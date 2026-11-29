import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferGeometry, Float32BufferAttribute, ShaderMaterial } from 'three';

import { frame } from './frame';

const COUNT = 1600;

/**
 * A sparse, still starfield: small points at 30–60% opacity, no twinkle. It fades out
 * below altitude 0.5, where the sky would only be a distraction behind a port.
 */
export function Stars() {
  const { geometry, material } = useMemo(() => {
    // A seeded generator, so the sky is the same on every load.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const pos: number[] = [];
    const size: number[] = [];
    const alpha: number[] = [];
    for (let i = 0; i < COUNT; i++) {
      const u = rand() * 2 - 1;
      const t = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      pos.push(r * Math.cos(t) * 30, u * 30, r * Math.sin(t) * 30);
      const bright = rand() ** 3;
      size.push(0.9 + bright * 1.4);
      alpha.push(0.3 + bright * 0.3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aSize', new Float32BufferAttribute(size, 1));
    g.setAttribute('aAlpha', new Float32BufferAttribute(alpha, 1));
    const m = new ShaderMaterial({
      uniforms: { uFade: { value: 1 }, uPixelRatio: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          gl_PointSize = aSize * uPixelRatio;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uFade;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), vAlpha * uFade * smoothstep(0.5, 0.2, d));
        }`,
      transparent: true,
      depthWrite: false,
    });
    return { geometry: g, material: m };
  }, []);

  useFrame(({ gl }) => {
    material.uniforms.uPixelRatio.value = gl.getPixelRatio();
    material.uniforms.uFade.value = Math.min(1, Math.max(0, (frame.altitude - 0.5) / 0.4));
  });

  return <points geometry={geometry} material={material} frustumCulled={false} raycast={() => null} renderOrder={-10} />;
}
