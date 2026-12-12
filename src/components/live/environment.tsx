import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  LineSegments,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Texture,
  type WebGLRenderTarget,
} from 'three';

import { subsolarPoint } from '@/lib/sun';
import { LiveFrameGuard } from './health';
import type { LatLon } from '@/lib/geo';

/* ------------------------------------------------------------------------------------------
 * Time of day
 * ---------------------------------------------------------------------------------------- */

export type TimeOfDay = 'day' | 'dusk' | 'night' | 'live';

export interface SunPose {
  /** Degrees above the horizon (negative below). */
  elev: number;
  /** Degrees clockwise from scene north (-z). */
  azim: number;
}

const PRESET: Record<Exclude<TimeOfDay, 'live'>, SunPose> = {
  day: { elev: 42, azim: 150 },
  dusk: { elev: 2.5, azim: 252 },
  night: { elev: -16, azim: 300 },
};

const RAD = Math.PI / 180;

/** The real sun over `at` right now: elevation and azimuth from the subsolar point. */
export function realSun(at: LatLon, date = new Date()): SunPose {
  const [sLat, sLon] = subsolarPoint(date);
  const p = at[0] * RAD;
  const ps = sLat * RAD;
  const dl = (sLon - at[1]) * RAD;
  const elev = Math.asin(Math.sin(p) * Math.sin(ps) + Math.cos(p) * Math.cos(ps) * Math.cos(dl)) / RAD;
  const azim = Math.atan2(Math.sin(dl) * Math.cos(ps), Math.cos(p) * Math.sin(ps) - Math.sin(p) * Math.cos(ps) * Math.cos(dl)) / RAD;
  return { elev, azim: (azim + 360) % 360 };
}

export function sunPose(tod: TimeOfDay, at: LatLon): SunPose {
  return tod === 'live' ? realSun(at) : PRESET[tod];
}

/** Unit vector toward the sun in scene space: y up, north = -z, east = +x. */
export function sunVector(p: SunPose, out = new Vector3()) {
  const e = p.elev * RAD;
  const a = p.azim * RAD;
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/* ------------------------------------------------------------------------------------------
 * The look: every colour and intensity as a function of sun elevation (and rain)
 * ---------------------------------------------------------------------------------------- */

interface Key {
  elev: number;
  zenith: string;
  horizon: string;
  horizonGain: number;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  fogDensity: number;
  env: number;
  lamps: number;
  stars: number;
  cloudLit: number;
}

/** Keyframes by sun elevation: deep night, blue hour, golden hour, morning, full day. */
const KEYS: Key[] = [
  { elev: -16, zenith: '#050a18', horizon: '#1b2740', horizonGain: 1.15, sun: '#8aa2d6', sunI: 0.5, hemiSky: '#3a4f7a', hemiGround: '#231f1a', hemiI: 0.55, fogDensity: 0.0005, env: 0.38, lamps: 1, stars: 1, cloudLit: 0.06 },
  { elev: -4, zenith: '#13214a', horizon: '#6d5c7c', horizonGain: 1, sun: '#ff8f63', sunI: 0.25, hemiSky: '#43507a', hemiGround: '#24201c', hemiI: 0.42, fogDensity: 0.00045, env: 0.35, lamps: 1, stars: 0.35, cloudLit: 0.22 },
  { elev: 2.5, zenith: '#34507f', horizon: '#f0a565', horizonGain: 1.55, sun: '#ffab6b', sunI: 2.1, hemiSky: '#8a98bc', hemiGround: '#4a3c30', hemiI: 0.5, fogDensity: 0.0004, env: 0.6, lamps: 0.7, stars: 0, cloudLit: 0.95 },
  { elev: 12, zenith: '#4374c2', horizon: '#e3d5c2', horizonGain: 1.3, sun: '#ffdcb5', sunI: 2.5, hemiSky: '#a9c1e2', hemiGround: '#605644', hemiI: 0.62, fogDensity: 0.00031, env: 0.85, lamps: 0, stars: 0, cloudLit: 1.35 },
  { elev: 42, zenith: '#2f6cc6', horizon: '#b8cfe8', horizonGain: 1.28, sun: '#fff1df', sunI: 2.75, hemiSky: '#b7cfee', hemiGround: '#6a6352', hemiI: 0.7, fogDensity: 0.00026, env: 1.0, lamps: 0, stars: 0, cloudLit: 1.6 },
];

export interface Look {
  zenith: Color;
  horizon: Color;
  ground: Color;
  sunColor: Color;
  sunI: number;
  hemiSky: Color;
  hemiGround: Color;
  hemiI: number;
  fog: Color;
  fogDensity: number;
  env: number;
  /** 0 off, 1 full: street lights, floodlights, windows. */
  lamps: number;
  stars: number;
  cloud: number;
  cloudLit: number;
  /** Ground wetness, 0–1. */
  wet: number;
  night: boolean;
}

const c = (hex: string) => new Color(hex);

export function lookAt(elev: number, rain: boolean): Look {
  const e = Math.max(KEYS[0].elev, Math.min(KEYS[KEYS.length - 1].elev, elev));
  let i = 0;
  while (i < KEYS.length - 2 && e > KEYS[i + 1].elev) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = (e - a.elev) / (b.elev - a.elev);
  const mix = (x: string, y: string) => c(x).lerp(c(y), t);
  const n = (x: number, y: number) => x + (y - x) * t;
  const look: Look = {
    zenith: mix(a.zenith, b.zenith),
    horizon: mix(a.horizon, b.horizon).multiplyScalar(n(a.horizonGain, b.horizonGain)),
    ground: c('#2a2c2c'),
    sunColor: mix(a.sun, b.sun),
    sunI: n(a.sunI, b.sunI),
    hemiSky: mix(a.hemiSky, b.hemiSky),
    hemiGround: mix(a.hemiGround, b.hemiGround),
    hemiI: n(a.hemiI, b.hemiI),
    fog: new Color(),
    fogDensity: n(a.fogDensity, b.fogDensity),
    env: n(a.env, b.env),
    lamps: n(a.lamps, b.lamps),
    stars: n(a.stars, b.stars),
    cloud: 0.42,
    cloudLit: n(a.cloudLit, b.cloudLit),
    wet: 0,
    night: elev < -3,
  };
  if (rain) {
    // Monsoon overcast: a low grey ceiling, flat light, thick haze, wet ground.
    const k = elev > 0 ? 1 : 0.6;
    look.zenith.lerp(c('#5d6873').multiplyScalar(elev > 0 ? 1 : 0.25), 0.85 * k);
    look.horizon.lerp(c('#9aa3aa').multiplyScalar(elev > 0 ? 1.15 : 0.3), 0.85 * k);
    look.sunI *= 0.28;
    look.hemiI *= 1.15;
    look.hemiSky.lerp(c('#a7b0b8'), 0.6);
    look.fogDensity *= 3.4;
    look.env *= 0.85;
    look.lamps = Math.max(look.lamps, 0.35);
    look.stars = 0;
    look.cloud = 1;
    look.cloudLit *= 0.55;
    look.wet = 1;
  }
  // Aerial perspective: distance fades towards the horizon, tinted a little by the sky above.
  look.fog.copy(look.horizon).lerp(look.zenith, rain ? 0.05 : 0.2).multiplyScalar(0.86);
  look.ground.copy(look.horizon).multiplyScalar(0.35);
  return look;
}

/* ------------------------------------------------------------------------------------------
 * Sky dome: gradient, sun disc and glow, a moving cloud deck, stars
 * ---------------------------------------------------------------------------------------- */

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * p;
    gl_Position.z = gl_Position.w; // always at the far plane
  }
`;

const skyFrag = /* glsl */ `
  uniform vec3 uZenith, uHorizon, uGround, uSunColor, uSunDir;
  uniform float uSunI, uCloud, uCloudLit, uStars, uTime;
  varying vec3 vDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.42));
    col = mix(col, uGround, smoothstep(0.0, -0.06, h));

    float sd = max(dot(d, uSunDir), 0.0);
    float sunUp = smoothstep(-0.12, 0.04, uSunDir.y);
    col += uSunColor * (pow(sd, 5.0) * 0.28 + pow(sd, 48.0) * 0.6) * uSunI * 0.32 * sunUp;
    col += uSunColor * smoothstep(0.99955, 0.99975, sd) * 30.0 * sunUp * (1.0 - uCloud * 0.85);

    if (uStars > 0.0 && h > 0.0) {
      vec2 g = d.xz / (h + 0.25) * 220.0;
      float s = step(0.9965, hash(floor(g)));
      col += vec3(s) * uStars * 1.6 * smoothstep(0.02, 0.25, h);
    }

    if (h > -0.02) {
      vec2 p = d.xz / (h + 0.09) * 1.3 + vec2(uTime * 0.0025, uTime * 0.0012);
      float n = fbm(p * 1.7);
      float cov = mix(0.62, 0.18, uCloud);
      float cl = smoothstep(cov, cov + 0.28, n) * smoothstep(-0.02, 0.1, h);
      float thick = smoothstep(cov, cov + 0.55, fbm(p * 1.7 + 3.3));
      vec3 lit = mix(uHorizon * 1.05, uSunColor * 1.2 + uHorizon * 0.4, 0.55) * uCloudLit;
      vec3 shade = mix(uZenith, uHorizon, 0.5) * 0.55 * max(uCloudLit, 0.08);
      vec3 cloudCol = mix(lit, shade, thick * 0.75);
      cloudCol += uSunColor * pow(sd, 10.0) * 0.6 * uCloudLit * sunUp;
      col = mix(col, cloudCol, cl * mix(0.85, 0.96, uCloud));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function makeSkyMaterial() {
  return new ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new Color() },
      uHorizon: { value: new Color() },
      uGround: { value: new Color() },
      uSunColor: { value: new Color() },
      uSunDir: { value: new Vector3(0, 1, 0) },
      uSunI: { value: 1 },
      uCloud: { value: 0.4 },
      uCloudLit: { value: 1 },
      uStars: { value: 0 },
      uTime: { value: 0 },
    },
  });
}

function applySky(m: ShaderMaterial, look: Look, sunDir: Vector3) {
  const u = m.uniforms;
  u.uZenith.value.copy(look.zenith);
  u.uHorizon.value.copy(look.horizon);
  u.uGround.value.copy(look.ground);
  u.uSunColor.value.copy(look.sunColor);
  u.uSunDir.value.copy(sunDir);
  u.uSunI.value = look.sunI;
  u.uCloud.value = look.cloud;
  u.uCloudLit.value = look.cloudLit;
  u.uStars.value = look.stars;
}

/* ------------------------------------------------------------------------------------------
 * <Atmosphere>: sky, sun, fill light, fog and image-based lighting for a live scene
 * ---------------------------------------------------------------------------------------- */

export interface AtmosphereProps {
  look: Look;
  sun: SunPose;
  /** Half-size of the sun's shadow frustum, metres, centred on `shadowCenter`. */
  shadowExtent: number;
  shadowCenter?: [number, number, number];
  /** Shadow map size in texels; 0 draws no sun shadows (the Fast graphics level). */
  shadowMap?: number;
}

export function Atmosphere({ look, sun, shadowExtent, shadowCenter = [0, 0, 0], shadowMap = 4096 }: AtmosphereProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const sky = useMemo(() => makeSkyMaterial(), []);
  const dome = useMemo(() => new SphereGeometry(5000, 48, 24), []);
  const light = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const dir = useMemo(() => new Vector3(), []);

  // Sun (or, at night, the moon from a fixed high angle).
  const lightDir = useMemo(() => {
    const d = sunVector(sun, new Vector3());
    return look.night ? sunVector({ elev: 38, azim: (sun.azim + 160) % 360 }) : d.y < 0.03 ? d.setY(0.03).normalize() : d;
  }, [sun, look.night]);

  useLayoutEffect(() => {
    sunVector(sun, dir);
    applySky(sky, look, dir);
    scene.fog = new FogExp2(look.fog.getHex(), look.fogDensity);
    (scene.fog as FogExp2).color.copy(look.fog);
    const l = light.current;
    if (l) {
      l.color.copy(look.sunColor);
      l.intensity = look.sunI;
      l.position.set(shadowCenter[0] + lightDir.x * 900, shadowCenter[1] + lightDir.y * 900, shadowCenter[2] + lightDir.z * 900);
      l.target.position.set(...shadowCenter);
      l.target.updateMatrixWorld();
    }
    const h = hemi.current;
    if (h) {
      h.color.copy(look.hemiSky);
      h.groundColor.copy(look.hemiGround);
      h.intensity = look.hemiI;
    }
  }, [look, sun, sky, scene, dir, lightDir, shadowCenter]);

  // Image-based lighting from the same sky, so metal, glass and water reflect what you see.
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const envScene = new Scene();
    const m = makeSkyMaterial();
    applySky(m, { ...look, sunI: look.sunI * 0.6 }, sunVector(sun));
    envScene.add(new Mesh(dome, m));
    const target: WebGLRenderTarget = pmrem.fromScene(envScene, 0.02, 1, 6000);
    scene.environment = target.texture as Texture;
    scene.environmentIntensity = look.env;
    m.dispose();
    pmrem.dispose();
    return () => {
      if (scene.environment === target.texture) scene.environment = null;
      target.dispose();
    };
  }, [gl, scene, look, sun, dome]);

  useFrame((_, dt) => {
    sky.uniforms.uTime.value += dt;
  });

  useEffect(
    () => () => {
      scene.fog = null;
      sky.dispose();
      dome.dispose();
    },
    [scene, sky, dome],
  );

  const ext = shadowExtent;
  return (
    <>
      <mesh geometry={dome} material={sky} renderOrder={-10} frustumCulled={false} />
      <hemisphereLight ref={hemi} />
      <directionalLight
        ref={light}
        castShadow={shadowMap > 0}
        shadow-mapSize={[Math.max(shadowMap, 512), Math.max(shadowMap, 512)]}
        shadow-bias={-0.00025}
        shadow-normalBias={0.5}
        shadow-camera-left={-ext}
        shadow-camera-right={ext}
        shadow-camera-top={ext}
        shadow-camera-bottom={-ext}
        shadow-camera-near={10}
        shadow-camera-far={2400}
      />
    </>
  );
}

/* ------------------------------------------------------------------------------------------
 * Rain: streaks that fall through a box around the camera's target
 * ---------------------------------------------------------------------------------------- */

const rainVert = /* glsl */ `
  attribute float aEnd;
  uniform float uTime;
  uniform vec3 uCenter;
  uniform float uSize;
  varying float vA;
  void main() {
    vec3 p = position;
    float y = mod(p.y - uTime * 34.0, uSize * 0.6);
    vec3 w = vec3(
      uCenter.x + mod(p.x - uCenter.x + uSize * 0.5, uSize) - uSize * 0.5,
      y + uCenter.y - uSize * 0.1,
      uCenter.z + mod(p.z - uCenter.z + uSize * 0.5, uSize) - uSize * 0.5
    );
    w += vec3(0.35, 1.6, 0.2) * aEnd; // streak length and a little wind
    vA = 1.0 - aEnd * 0.7;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }
`;
const rainFrag = /* glsl */ `
  uniform float uOpacity;
  varying float vA;
  void main() { gl_FragColor = vec4(vec3(0.78, 0.82, 0.86), uOpacity * vA); }
`;

export function Rain({ on, center, size = 220, count = 9000 }: { on: boolean; center: Vector3; size?: number; count?: number }) {
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array(count * 6);
    const end = new Float32Array(count * 2);
    let s = 9;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const x = r() * size * 4;
      const y = r() * size;
      const z = r() * size * 4;
      pos.set([x, y, z, x, y, z], i * 6);
      end.set([0, 1], i * 2);
    }
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aEnd', new BufferAttribute(end, 1));
    return g;
  }, [count, size]);
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: rainVert,
        fragmentShader: rainFrag,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uCenter: { value: new Vector3() }, uSize: { value: size }, uOpacity: { value: 0.32 } },
      }),
    [size],
  );
  const ref = useRef<LineSegments>(null);
  useFrame((_, dt) => {
    mat.uniforms.uTime.value += dt;
    mat.uniforms.uCenter.value.copy(center);
  });
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);
  if (!on) return null;
  return <lineSegments ref={ref} geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />;
}

/* ------------------------------------------------------------------------------------------
 * Post-processing: contact shadows, bloom on lamps and the sun, filmic tone mapping
 * ---------------------------------------------------------------------------------------- */

/**
 * The composer for the High (`full`: ambient occlusion, bloom, tone mapping, vignette) and
 * Balanced (`light`: bloom, tone mapping, vignette) levels. The Fast level renders without
 * one. Bloom's blur spreads any NaN a driver produces over the whole frame, so `onBlack`
 * hears about a solid black frame and the view drops to Fast.
 */
export function LiveEffects({ post, msaa, onBlack }: { post: 'full' | 'light'; msaa: number; onBlack: () => void }) {
  return (
    <>
      {post === 'full' ? (
        <EffectComposer multisampling={msaa}>
          <N8AO aoRadius={6} distanceFalloff={1.2} intensity={2.2} halfRes quality="medium" />
          <Bloom mipmapBlur luminanceThreshold={1.05} luminanceSmoothing={0.25} intensity={0.7} radius={0.62} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.32} darkness={0.42} />
        </EffectComposer>
      ) : (
        <EffectComposer multisampling={msaa}>
          <Bloom mipmapBlur luminanceThreshold={1.08} luminanceSmoothing={0.22} intensity={0.6} radius={0.6} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.32} darkness={0.4} />
        </EffectComposer>
      )}
      <LiveFrameGuard stage="post" onBlack={onBlack} />
    </>
  );
}
