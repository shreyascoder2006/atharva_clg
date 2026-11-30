import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  MeshStandardMaterial,
  NormalBlending,
  ShaderMaterial,
  Vector3,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from 'three';

import dotsData from '@/data/globe-dots.json';
import { latLonToVector3 } from '@/lib/geo';
import { PALETTE } from '@/lib/palette';
import { DARK_STAGE } from '@/lib/stage';
import { useShipment } from '@/store/shipment';
import { cloudShift } from './cloudDrift';
import { loadEarthMaps, onEarthMaps } from './earthTextures';
import { frame } from './frame';
import { getLandMasks } from './landTexture';

export const GLOBE_RADIUS = 1;

const camWorld = new Vector3();

/* ---------------------------------------------------------------------------------
 * GlobeCore: the porcelain planet.
 *
 * The original was an unlit near-black sphere that hid the far-side dots. It is now a
 * lit MeshStandardMaterial so the studio key light and the arc shadows read on it, with
 * the surface composed in the shader:
 *
 *  - land masks (global 50m plus six 10m patches under the close-up zones and ports),
 *    giving off-white land, an ice-blue ocean, a lighter coastal shelf and a slate coast;
 *  - roughness from the land mask, so oceans take a soft daylight sheen while land
 *    stays matte;
 *  - bump-mapped relief on land and a wave shimmer on the ocean, both procedural and
 *    faded in by camera altitude, so they add texture up close and never alias in orbit.
 *
 * The relief is stylised (simplex noise), not an elevation model.
 * ------------------------------------------------------------------------------- */

/** 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT). */
const SIMPLEX = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }
`;

export function GlobeCore() {
  const gl = useThree((s) => s.gl);

  const { material, uniforms, patches } = useMemo(() => {
    // 8x anisotropy is indistinguishable from 16x at the limb and costs far less.
    const masks = getLandMasks(Math.min(8, gl.capabilities.getMaxAnisotropy()), gl.capabilities.maxTextureSize);
    // On the photoreal stage the mask-driven surface is only seen at port scale, where it
    // takes over from the photo: re-tinted to the photo's palette so the switch reads as a
    // sharpening, not a palette jump.
    const tint = DARK_STAGE
      ? { ocean: '#123A5E', oceanDeep: '#0B2946', shelf: '#1E5C74', land: '#5F6743', coast: '#B8B29A' }
      : { ocean: PALETTE.ocean, oceanDeep: PALETTE.oceanDeep, shelf: '#E1EDF9', land: PALETTE.land, coast: PALETTE.coast };
    const uniforms: Record<string, { value: unknown }> = {
      uOcean: { value: new Color(tint.ocean) },
      uOceanDeep: { value: new Color(tint.oceanDeep) },
      uShelf: { value: new Color(tint.shelf) },
      uLand: { value: new Color(tint.land) },
      uCoast: { value: new Color(tint.coast) },
      uRim: { value: new Color(PALETTE.rim) },
      // Photoreal stage (PHOTO define): NASA maps, the shared sun, LOD weights.
      uDay: { value: null },
      uNight: { value: null },
      uClouds: { value: null },
      uReliefMap: { value: null },
      uHas: { value: new Vector4(0, 0, 0, 0) },
      uSunView: { value: new Vector3(0, 0, 1) },
      uSunWorld: { value: new Vector3(0, 0, 1) },
      uPhoto: { value: 1 },
      uReliefN: { value: 0 },
      uCloudShift: { value: 0 },
      uCloudShadow: { value: 1 },
      uNightGain: { value: 1.6 },
      uTime: { value: 0 },
      uRelief: { value: 1 },
      uReliefFine: { value: 0 },
      uWave: { value: 0 },
    };
    masks.details.forEach((d, i) => {
      uniforms[`uD${i}`] = { value: d.texture };
      uniforms[`uB${i}`] = { value: new Vector4(...d.bounds) };
      uniforms[`uDw${i}`] = { value: 0 };
    });
    // Each patch's centre and angular radius, to skip the ones on the far side.
    const patches = masks.details.map((d, i) => {
      const [lon0, lon1, lat0, lat1] = d.bounds;
      const centre = latLonToVector3((lat0 + lat1) / 2, (lon0 + lon1) / 2);
      return { centre, radius: centre.angleTo(latLonToVector3(lat0, lon0)), weight: uniforms[`uDw${i}`] };
    });
    const n = masks.details.length;
    const decl = masks.details.map((_, i) => `uniform sampler2D uD${i};\nuniform vec4 uB${i};\nuniform float uDw${i};`).join('\n');
    // The branch reads only a uniform, so control flow stays uniform and the fetch
    // inside keeps valid derivatives for mip selection.
    const blend = masks.details.map((_, i) => `if (uDw${i} > 0.0) mask = detail(mask, uD${i}, uB${i}, ll, uDw${i});`).join('\n');

    const m = new MeshStandardMaterial({ map: masks.global, roughness: 0.94, metalness: 0 });
    if (DARK_STAGE) m.defines = { ...m.defines, PHOTO: '' };

    m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSphere;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSphere = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          uniform vec3 uOcean, uOceanDeep, uShelf, uLand, uCoast, uRim;
          uniform float uTime, uRelief, uReliefFine, uWave;
          varying vec3 vSphere;
          #ifdef PHOTO
          uniform sampler2D uDay, uNight, uClouds, uReliefMap;
          uniform vec4 uHas;
          uniform vec3 uSunView, uSunWorld;
          uniform float uPhoto, uReliefN, uCloudShift, uCloudShadow, uNightGain;

          // ACES filmic fit (Narkowicz). The photoreal surface is tone-mapped here rather
          // than globally, so arcs, markers and pulses keep their exact token colours.
          vec3 acesFit(vec3 x) {
            return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
          }

          // Equirectangular UV of a direction, matching latLonToVector3 and the sphere's UVs.
          vec2 sphereUv(vec3 p) {
            return vec2(fract(atan(p.z, -p.x) / 6.28318530718), 0.5 + asin(clamp(p.y, -1.0, 1.0)) / 3.14159265359);
          }
          #endif
          ${decl}
          ${SIMPLEX}

          // Blend a detail patch over the global mask, feathered at its border so the
          // resolution change never shows as a seam. Within a patch the fetch is
          // unconditional: one inside a per-pixel branch would break mip selection at
          // the edge. Whole patches are switched by a uniform weight instead.
          vec4 detail(vec4 base, sampler2D tex, vec4 b, vec2 ll, float w) {
            vec2 uv = vec2((ll.x - b.x) / (b.y - b.x), (ll.y - b.z) / (b.w - b.z));
            float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
            return mix(base, texture2D(tex, clamp(uv, 0.0, 1.0)), smoothstep(0.0, 0.06, edge) * w);
          }

          // Normal perturbation from a screen-space height gradient (as three's bump map).
          vec3 perturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
            vec3 sx = dFdx(surfPos);
            vec3 sy = dFdy(surfPos);
            vec3 r1 = cross(sy, surfNorm);
            vec3 r2 = cross(surfNorm, sx);
            float det = dot(sx, r1) * faceDir;
            vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
            vec3 n = abs(det) * surfNorm - grad;
            // Flat or degenerate derivatives give a zero vector; keep the surface normal.
            return dot(n, n) > 1e-24 ? normalize(n) : surfNorm;
          }`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          vec4 mask = texture2D(map, vMapUv);
          vec2 ll = vec2(vMapUv.x * 360.0 - 180.0, vMapUv.y * 180.0 - 90.0);
          ${n ? blend : ''}
          float landMask = mask.r;
          float shelf = mask.b * (1.0 - landMask);
          // Oceans deepen towards the poles and away from coasts; shelves read lighter.
          vec3 ocean = mix(uOcean, uOceanDeep, smoothstep(20.0, 75.0, abs(ll.y)) * 0.6);
          ocean = mix(ocean * 0.985, uShelf, shelf * 0.9);
          vec3 surface = mix(ocean, uLand, landMask);
          #ifdef PHOTO
          // The photo draws its own coasts; at port scale a band would only trace the mask's texels.
          surface = mix(surface, uCoast, mask.g * 0.15);
          #else
          surface = mix(surface, uCoast, mask.g * 0.7);
          #endif
          float cloudA = 0.0;
          #ifdef PHOTO
          if (uHas.x > 0.5 && uPhoto > 0.0) {
            vec3 photo = texture2D(uDay, vMapUv).rgb;
            // Grade: a little less saturation and lifted shadows, so the HUD's accent
            // colours stay the loudest thing on screen.
            float luma = dot(photo, vec3(0.2126, 0.7152, 0.0722));
            // Desaturate land only: dark ocean blue turns to charcoal if greyed.
            photo = mix(vec3(luma), photo, mix(1.08, 0.88, landMask));
            photo = photo * 0.97 + 0.006;
            // Ocean: deeper navy at the disc centre, a fresnel lift towards sky blue at
            // grazing angles, a turquoise tint over the shelves.
            float f = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
            float water = 1.0 - landMask;
            photo = mix(photo, photo * vec3(0.62, 0.72, 0.92), water * f * 0.4);
            photo = mix(photo, vec3(0.06, 0.16, 0.32), water * pow(1.0 - f, 3.0) * 0.5);
            photo = mix(photo, photo * vec3(0.82, 1.12, 1.08), shelf * 0.3);
            surface = mix(surface, photo, uPhoto);
          }
          if (uHas.z > 0.5 && uCloudShadow > 0.0) {
            // The cloud above-and-sunward of this point shades it.
            vec3 q = normalize(normalize(vSphere) + uSunWorld * 0.006);
            vec2 cuv = sphereUv(q) + vec2(uCloudShift, 0.0);
            cloudA = textureGrad(uClouds, cuv, dFdx(vMapUv), dFdy(vMapUv)).r * uCloudShadow;
            surface *= 1.0 - 0.22 * cloudA;
          }
          #endif
          diffuseColor.rgb *= surface;
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `#include <roughnessmap_fragment>
          // Silky ocean (the sun lays a soft glint on it) against matte land.
          roughnessFactor = mix(0.3, 0.92, landMask);
          #ifdef PHOTO
          roughnessFactor = mix(0.52, 0.9, landMask);
          #endif`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          #ifdef PHOTO
          // Topography from the NASA-derived normal map (tangent space: x east, y north).
          if (uHas.w > 0.5 && uReliefN > 0.0) {
            vec3 tn = texture2D(uReliefMap, vMapUv).xyz * 2.0 - 1.0;
            vec3 ns = normalize(vSphere);
            vec3 east = normalize(vec3(ns.z, 0.0, -ns.x) + vec3(1e-5, 0.0, 0.0));
            vec3 north = cross(ns, east);
            vec3 wn = normalize(tn.x * east + tn.y * north + tn.z * ns);
            normal = normalize(mix(normal, normalize((viewMatrix * vec4(wn, 0.0)).xyz), uReliefN * landMask));
          }
          #endif
          // Relief on land: two broad octaves always, a fine one as the camera closes in.
          float hLand = 0.0;
          if (uRelief > 0.0) {
            hLand = snoise(vSphere * 14.0) * 0.65 + snoise(vSphere * 47.0) * 0.35;
            if (uReliefFine > 0.0) hLand += snoise(vSphere * 220.0) * 0.22 * uReliefFine;
            hLand *= landMask * uRelief;
          }
          // Wave shimmer on open water, only near the surface.
          float hWave = 0.0;
          if (uWave > 0.0) {
            vec3 q = vSphere * 2600.0;
            hWave = snoise(q + vec3(uTime * 0.25, 0.0, uTime * 0.18)) * 0.6 + snoise(q * 2.3 - vec3(0.0, uTime * 0.3, 0.0)) * 0.4;
            hWave *= (1.0 - landMask) * uWave;
          }
          // Amplitudes in world units (globe radii): a few hundred metres of relief, tens
          // of metres of swell. Enough to catch the key light, not enough to look crumpled.
          float hTotal = hLand * 0.00042 + hWave * 0.000009;
          normal = perturb(-vViewPosition, normal, vec2(dFdx(hTotal), dFdy(hTotal)), faceDirection);`,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
          #ifdef PHOTO
          {
            vec3 nV = normalize(vNormal);
            float sd = dot(nV, uSunView);
            // A soft, faintly warm terminator.
            float band = exp(-pow(abs(sd / 0.16), 2.0));
            outgoingLight *= mix(vec3(1.0), vec3(1.0, 0.8, 0.58), band * 0.45 * uPhoto);
            outgoingLight = acesFit(outgoingLight);
            // City lights on the night side, warm sodium, added after tone mapping so the
            // brightest can pass the bloom threshold. Clouds dim them.
            if (uHas.y > 0.5) {
              float lights = texture2D(uNight, vMapUv).r;
              float nightSide = smoothstep(0.08, -0.18, sd);
              outgoingLight += lights * lights * nightSide * uNightGain * vec3(1.0, 0.761, 0.478) * uPhoto * (1.0 - cloudA * 0.7);
            }
            // Inner limb haze: blue on the day side, nothing at night. The scattering shell
            // outside the planet carries the crisp outer edge.
            float facing = clamp(dot(nV, normalize(vViewPosition)), 0.0, 1.0);
            float limb = pow(1.0 - facing, 3.2);
            float day = smoothstep(-0.15, 0.35, sd);
            outgoingLight = mix(outgoingLight, vec3(0.42, 0.66, 1.0), limb * 0.45 * day);
            // Never hand bloom a negative or non-finite value: its blur would spread one bad
            // pixel across the frame. (max() drops NaN on Direct3D, where this matters.)
            outgoingLight = min(max(outgoingLight, vec3(0.0)), vec3(64.0));
          }
          #else
          // Atmospheric limb: the edge of the sphere lifts towards white, like daylight
          // scattering, so the globe sits in the studio instead of being cut out of it.
          float facing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
          float limb = pow(1.0 - facing, 2.6);
          outgoingLight = mix(outgoingLight, uRim, limb * 0.72);
          #endif
          #include <opaque_fragment>`,
        );
    };
    return { material: m, uniforms, patches };
  }, [gl]);

  // Bind the NASA maps as they arrive (placeholder first, then the full set).
  useEffect(() => {
    if (!DARK_STAGE) return;
    const maps = loadEarthMaps(gl);
    const bind = () => {
      uniforms.uDay.value = maps.day;
      uniforms.uNight.value = maps.night;
      uniforms.uClouds.value = maps.clouds;
      uniforms.uReliefMap.value = maps.relief;
      (uniforms.uHas.value as Vector4).set(maps.day ? 1 : 0, maps.night ? 1 : 0, maps.clouds ? 1 : 0, maps.relief ? 1 : 0);
    };
    bind();
    return onEarthMaps(bind);
  }, [gl, uniforms]);

  useFrame(({ camera }) => {
    uniforms.uTime.value = frame.animTime;
    if (DARK_STAGE) {
      (uniforms.uSunWorld.value as Vector3).copy(frame.sunDir);
      (uniforms.uSunView.value as Vector3).copy(frame.sunDir).transformDirection(camera.matrixWorldInverse);
      uniforms.uPhoto.value = frame.lod.photo;
      uniforms.uReliefN.value = frame.lod.relief * 0.85;
      uniforms.uCloudShadow.value = frame.lod.clouds;
      uniforms.uCloudShift.value = cloudShift();
      // The broad procedural relief only belongs to the mask surface, under the photo.
      uniforms.uRelief.value = 1 - frame.lod.photo;
    }
    uniforms.uReliefFine.value = frame.lod.reliefFine;
    uniforms.uWave.value = frame.lod.waves;
    // A patch is drawn only when the camera is low enough to need it and the patch is
    // on the visible cap (inside the horizon, padded by its own radius).
    const d = camera.getWorldPosition(camWorld).length();
    const horizon = Math.acos(Math.min(1, 1 / Math.max(d, 1)));
    const w = frame.lod.detailMask;
    for (const p of patches) p.weight.value = w > 0 && camWorld.angleTo(p.centre) < horizon + p.radius + 0.05 ? w : 0;
  });

  return (
    <mesh material={material} receiveShadow>
      <sphereGeometry args={[GLOBE_RADIUS, 160, 120]} />
    </mesh>
  );
}

/* ---------------------------------------------------------------------------------
 * Graticule: a clean 15-degree cage, drawn as true parallels and meridians. The
 * original wireframe sphere showed triangle diagonals, which read as noise on white.
 * ------------------------------------------------------------------------------- */
export function Graticule() {
  const geometry = useMemo(() => {
    const pts: number[] = [];
    const push = (lat: number, lon: number) => {
      const v = latLonToVector3(lat, lon, GLOBE_RADIUS * 1.0006);
      pts.push(v.x, v.y, v.z);
    };
    for (let lat = -75; lat <= 75; lat += 15) {
      for (let lon = -180; lon < 180; lon += 2) {
        push(lat, lon);
        push(lat, lon + 2);
      }
    }
    for (let lon = -180; lon < 180; lon += 15) {
      for (let lat = -80; lat < 80; lat += 2) {
        push(lat, lon);
        push(lat + 2, lon);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    return g;
  }, []);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uColor: { value: new Color(PALETTE.coast) }, uOpacity: { value: 0.22 } },
        vertexShader: /* glsl */ `
          varying float vFade;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vec3 n = normalize(world.xyz);
            vFade = smoothstep(0.05, 0.45, dot(n, normalize(cameraPosition - world.xyz)));
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying float vFade;
          void main() { gl_FragColor = vec4(uColor, uOpacity * vFade); }`,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );

  // A fine survey grid over Western India for the port-scale zones, where the 15-degree
  // cage is far off-screen and the land would otherwise read as blank paper.
  const fine = useMemo(() => {
    const pts: number[] = [];
    const push = (lat: number, lon: number) => {
      const v = latLonToVector3(lat, lon, GLOBE_RADIUS * 1.0002);
      pts.push(v.x, v.y, v.z);
    };
    const step = 0.25;
    for (let lat = 15.5; lat <= 22.5 + 1e-6; lat += step) {
      for (let lon = 69.5; lon < 76.5; lon += 0.1) {
        push(lat, lon);
        push(lat, lon + 0.1);
      }
    }
    for (let lon = 69.5; lon <= 76.5 + 1e-6; lon += step) {
      for (let lat = 15.5; lat < 22.5; lat += 0.1) {
        push(lat, lon);
        push(lat + 0.1, lon);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  const fineMaterial = useMemo(() => {
    const m = material.clone();
    m.uniforms.uOpacity.value = 0;
    return m;
  }, [material]);

  const shown = useRef(1);
  useFrame(({ camera }, dt) => {
    // Swap cages with distance: the 15-degree grid fades out on approach and the survey
    // grid fades in at port scale. The Layers popover's Grid switch fades both.
    shown.current += ((useShipment.getState().layers.grid ? 1 : 0) - shown.current) * (1 - Math.exp(-dt * 8));
    const d = camera.getWorldPosition(camWorld).length();
    material.uniforms.uOpacity.value = 0.22 * shown.current * Math.min(1, Math.max(0, (d - 1.25) / 0.6));
    fineMaterial.uniforms.uOpacity.value = 0.15 * shown.current * Math.min(1, Math.max(0, (1.16 - d) / 0.08));
  });

  useEffect(
    () => () => {
      geometry.dispose();
      fine.dispose();
    },
    [geometry, fine],
  );

  return (
    <>
      <lineSegments geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />
      <lineSegments geometry={fine} material={fineMaterial} frustumCulled={false} raycast={() => null} />
    </>
  );
}

/* ---------------------------------------------------------------------------------
 * LandDots: the original Fibonacci dot matrix, kept as an architectural screen over
 * the land. Normal blending in slate replaces additive blue, which would vanish on a
 * light surface. Dots are clamped in pixel size and fade out at port scale, where the
 * 10m coastline detail takes over.
 * ------------------------------------------------------------------------------- */
const dotVertex = /* glsl */ `
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uMaxPx;
  varying float vFade;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;

    // Dots near the limb read as noise, so ease them out. The normal of a point on a
    // unit sphere is its own position.
    vec3 worldNormal = normalize(mat3(modelMatrix) * position);
    vec3 toCamera = normalize(cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz);
    vFade = smoothstep(0.0, 0.4, dot(worldNormal, toCamera));

    gl_PointSize = min(uSize * uPixelRatio * (1.0 / -mv.z), uMaxPx * uPixelRatio);
  }
`;

const dotFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float edge = 1.0 - smoothstep(0.3, 0.5, d);
    gl_FragColor = vec4(uColor, edge * uOpacity * vFade);
  }
`;

export function LandDots() {
  const dpr = useThree((s) => s.viewport.dpr);

  const geometry = useMemo(() => {
    const flat = dotsData.dots as number[];
    const count = flat.length / 2;
    const positions = new Float32Array(count * 3);
    const tmp = new Vector3();
    for (let i = 0; i < count; i++) {
      latLonToVector3(flat[i * 2], flat[i * 2 + 1], GLOBE_RADIUS * 1.0004, tmp);
      positions[i * 3] = tmp.x;
      positions[i * 3 + 1] = tmp.y;
      positions[i * 3 + 2] = tmp.z;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(positions, 3));
    return g;
  }, []);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uSize: { value: 4.2 },
          uPixelRatio: { value: dpr },
          uMaxPx: { value: 4.5 },
          uColor: { value: new Color('#B4C2D4') },
          uOpacity: { value: 0.9 },
        },
        vertexShader: dotVertex,
        fragmentShader: dotFragment,
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
      }),
    [dpr],
  );

  const shown = useRef(1);
  useFrame(({ camera }, dt) => {
    material.uniforms.uPixelRatio.value = dpr;
    shown.current += ((useShipment.getState().layers.landDots ? 1 : 0) - shown.current) * (1 - Math.exp(-dt * 8));
    const d = camera.getWorldPosition(camWorld).length();
    material.uniforms.uOpacity.value = 0.9 * shown.current * Math.min(1, Math.max(0, (d - 1.1) / 0.5));
  });

  useEffect(() => () => geometry.dispose(), [geometry]);

  return <points geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}
