import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BackSide, Color, NormalBlending, ShaderMaterial, Vector3 } from 'three';

import { PALETTE } from '@/lib/palette';
import { frame } from './frame';

const vertexShader = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Rim glow. Rendered on the inside of a slightly larger sphere so it sits behind the
 * planet's silhouette rather than washing over its face.
 *
 * On a dark background this was additive. Here it is a normal-blended cobalt haze
 * whose alpha falls to zero at the shell's own silhouette, so there is no hard outer
 * edge against the porcelain backdrop.
 */
const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uPower;
  uniform float uFade;
  varying vec3 vNormal;

  void main() {
    float z = clamp(-vNormal.z, 0.0, 1.0);
    float rim = pow(smoothstep(0.0, 0.62, z), uPower) * (1.0 - smoothstep(0.62, 1.0, z));
    gl_FragColor = vec4(uColor, rim * uIntensity * uFade);
  }
`;

const cam = new Vector3();

export function Atmosphere({
  radius = 1.12,
  color = PALETTE.halo,
  intensity = 0.42,
  power = 1.7,
}: {
  radius?: number;
  color?: string;
  intensity?: number;
  power?: number;
}) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uColor: { value: new Color(color) },
          uIntensity: { value: intensity },
          uPower: { value: power },
          uFade: { value: 1 },
        },
        vertexShader,
        fragmentShader,
        blending: NormalBlending,
        side: BackSide,
        transparent: true,
        depthWrite: false,
      }),
    [color, intensity, power],
  );

  useFrame(({ camera }) => {
    // Inside the shell (port-scale zones) the haze would fill the screen.
    const d = camera.getWorldPosition(cam).length();
    material.uniforms.uFade.value = Math.min(1, Math.max(0, (d - radius - 0.08) / 0.5));
  });

  return (
    <mesh material={material} raycast={() => null} renderOrder={-1}>
      <sphereGeometry args={[radius, 96, 64]} />
    </mesh>
  );
}

const scatterVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vWorld = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Single scattering through a thin shell, after O'Neil (GPU Gems 2), with ten samples
 * per pixel. Blue on the day side, reddening towards the terminator (sunlight crosses
 * more air there), nothing on the night side. Density falls off exponentially with
 * height, so the outer edge is a hairline rather than a glow.
 */
const scatterFragment = /* glsl */ `
  uniform vec3 uCam, uSun;
  uniform float uRa, uFade;
  varying vec3 vWorld;

  vec2 rsi(vec3 o, vec3 d, float r) {
    float b = dot(o, d);
    float c = dot(o, o) - r * r;
    float h = b * b - c;
    if (h < 0.0) return vec2(1e5, -1e5);
    h = sqrt(h);
    return vec2(-b - h, -b + h);
  }

  void main() {
    vec3 d = normalize(vWorld - uCam);
    vec2 ta = rsi(uCam, d, uRa);
    vec2 tp = rsi(uCam, d, 1.0);
    float t0 = max(ta.x, 0.0);
    float t1 = tp.x > 0.0 ? min(ta.y, tp.x) : ta.y;
    float seg = max(t1 - t0, 0.0);
    if (seg <= 0.0) discard;
    float ds = seg / 10.0;
    vec3 sum = vec3(0.0);
    float od = 0.0;
    vec3 beta = vec3(0.32, 0.78, 1.9);
    for (int i = 0; i < 10; i++) {
      vec3 p = uCam + d * (t0 + ds * (float(i) + 0.5));
      float h = (length(p) - 1.0) / (uRa - 1.0);
      float dens = exp(-h * 4.5);
      od += dens * ds;
      float mu = dot(normalize(p), uSun);
      // Behind the terminator the planet shadows the air.
      float lit = smoothstep(-0.1, 0.16, mu);
      // A low sun crosses more air, so blue is scattered out before it arrives: orange.
      vec3 sunAtt = exp(-beta * 0.16 / max(mu + 0.2, 0.06));
      vec3 viewAtt = exp(-beta * od * 14.0);
      sum += dens * lit * sunAtt * viewAtt * ds;
    }
    float cosT = dot(d, uSun);
    float phaseR = 0.75 * (1.0 + cosT * cosT);
    float g = 0.76;
    float phaseM = 1.5 * ((1.0 - g * g) / (2.0 + g * g)) * (1.0 + cosT * cosT) / pow(1.0 + g * g - 2.0 * g * cosT, 1.5);
    vec3 col = sum * (beta * phaseR * 6.5 + vec3(1.0, 0.92, 0.82) * phaseM * 1.0);
    col = 1.0 - exp(-col * 1.6);
    // Looking straight down, the path through the air is short and its blue would only
    // veil the ocean; towards the limb the path is long. Weight by path length so the
    // rim stays bright and the face of the planet stays clear.
    col *= 0.18 + 0.82 * smoothstep(0.03, 0.2, seg);
    gl_FragColor = vec4(col * uFade, 1.0);
  }
`;

/**
 * The photoreal stage's atmosphere: a thin scattering shell (about 2.5% of the radius),
 * drawn additively. The surface shader adds the matching inner limb haze.
 */
export function AtmosphereScatter({ radius = 1.025 }: { radius?: number }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uCam: { value: new Vector3() }, uSun: { value: new Vector3() }, uRa: { value: radius }, uFade: { value: 1 } },
        vertexShader: scatterVertex,
        fragmentShader: scatterFragment,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [radius],
  );

  useFrame(({ camera }) => {
    const u = material.uniforms;
    camera.getWorldPosition(u.uCam.value as Vector3);
    (u.uSun.value as Vector3).copy(frame.sunDir);
    // Entering the shell, the haze would fill the screen: fade it as for the classic rim.
    const d = (u.uCam.value as Vector3).length();
    u.uFade.value = Math.min(1, Math.max(0, (d - radius - 0.02) / 0.25));
  });

  return (
    <mesh material={material} raycast={() => null} renderOrder={-1}>
      <sphereGeometry args={[radius, 128, 96]} />
    </mesh>
  );
}
