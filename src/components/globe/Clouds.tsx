import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ShaderMaterial, Vector3, Vector4 } from 'three';

import { cloudShift } from './cloudDrift';
import { loadEarthMaps, onEarthMaps } from './earthTextures';
import { frame } from './frame';

const MAX_OPACITY = 0.85;

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vWorld = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uClouds;
  uniform vec4 uHas;
  uniform vec3 uSun, uCam;
  uniform float uShift, uOpacity;
  varying vec2 vUv;
  varying vec3 vWorld;

  void main() {
    if (uHas.z < 0.5) discard;
    // textureGrad with the unshifted UV's derivatives: no mip seam where U wraps.
    float a = textureGrad(uClouds, vec2(vUv.x + uShift, vUv.y), dFdx(vUv), dFdy(vUv)).r;
    vec3 n = normalize(vWorld);
    vec3 v = normalize(uCam - vWorld);
    float mu = dot(n, uSun);
    // Lambert from the shared sun, a soft terminator, and a little forward scattering
    // (a silver lining) at the limb when the sun is behind the cloud.
    float lit = smoothstep(-0.12, 0.3, mu) * (0.55 + 0.45 * max(mu, 0.0));
    float forward = pow(max(dot(-v, uSun), 0.0), 6.0) * pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 2.0);
    vec3 col = vec3(0.96, 0.97, 1.0) * min(0.9, lit + forward * 0.35);
    // Feather the silhouette so the shell has no hard edge at the limb.
    float edge = smoothstep(0.0, 0.18, dot(n, v));
    gl_FragColor = vec4(col, a * uOpacity * edge);
  }
`;

/**
 * The cloud shell, 0.6% of a radius above the surface. Full opacity above altitude 1.0,
 * gone by 0.15, so it never covers the port dioramas. It writes no depth and draws before
 * the arcs, markers and pillars, which always sit on top of it.
 */
export function Clouds() {
  const gl = useThree((s) => s.gl);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uClouds: { value: null },
          uHas: { value: new Vector4() },
          uSun: { value: new Vector3() },
          uCam: { value: new Vector3() },
          uShift: { value: 0 },
          uOpacity: { value: 0 },
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    const maps = loadEarthMaps(gl);
    const bind = () => {
      material.uniforms.uClouds.value = maps.clouds;
      (material.uniforms.uHas.value as Vector4).set(0, 0, maps.clouds ? 1 : 0, 0);
    };
    bind();
    const off = onEarthMaps(bind);
    return () => {
      off();
      material.dispose();
    };
  }, [gl, material]);

  useFrame(({ camera }) => {
    const u = material.uniforms;
    (u.uSun.value as Vector3).copy(frame.sunDir);
    camera.getWorldPosition(u.uCam.value as Vector3);
    u.uShift.value = cloudShift();
    u.uOpacity.value = MAX_OPACITY * frame.lod.clouds;
  });

  return (
    <mesh material={material} raycast={() => null} renderOrder={-2}>
      <sphereGeometry args={[1.006, 128, 96]} />
    </mesh>
  );
}
