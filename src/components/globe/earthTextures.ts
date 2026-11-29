import { LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture, type WebGLRenderer } from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

/**
 * The photoreal Earth's maps, from NASA imagery (see scripts/earth-textures/).
 *
 * A 2k WebP day map arrives first so the first frame is instant, then the full KTX2 set
 * replaces it: an 8k day map on desktops whose GPU takes 8192 textures, 4k on phones and
 * smaller GPUs, and 4k night lights, clouds and relief normals. If KTX2 fails, WebP
 * fallbacks take over. Every map is equirectangular with 180°W at the left edge.
 *
 * Compressed textures ignore flipY, so the KTX2 maps were flipped at encode time; the
 * WebP fallbacks are flipped by the loader as usual. Either way they sample with the same
 * UVs as the land mask.
 */
export interface EarthMaps {
  day: Texture | null;
  night: Texture | null;
  clouds: Texture | null;
  relief: Texture | null;
  /** Bumped whenever a map is swapped in, so materials can rebind. */
  version: number;
}

const BASE = `${import.meta.env.BASE_URL}textures/earth/`;
const maps: EarthMaps = { day: null, night: null, clouds: null, relief: null, version: 0 };
const listeners = new Set<() => void>();
let started = false;

function publish(key: keyof Omit<EarthMaps, 'version'>, tex: Texture, color: boolean, anisotropy: number) {
  tex.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  tex.wrapS = RepeatWrapping; // Clouds drift across the dateline.
  tex.anisotropy = anisotropy;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  const old = maps[key];
  maps[key] = tex;
  maps.version++;
  listeners.forEach((l) => l());
  // The placeholder day map is no longer needed once the full one is bound.
  if (old && old !== tex) window.setTimeout(() => old.dispose(), 1000);
}

export function onEarthMaps(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Start loading once per page; later calls return the same shared maps. */
export function loadEarthMaps(gl: WebGLRenderer): EarthMaps {
  if (started) return maps;
  started = true;
  const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  const phone = Math.min(window.innerWidth, window.innerHeight) < 700;
  const big = !phone && gl.capabilities.maxTextureSize >= 8192;
  const webp = new TextureLoader();

  // First frame: the small day map.
  webp.load(`${BASE}day_2k.webp`, (t) => {
    if (!maps.day) publish('day', t, true, anisotropy);
  });

  const fallback = () => {
    webp.load(`${BASE}day_4k.webp`, (t) => publish('day', t, true, anisotropy));
    webp.load(`${BASE}night_2k.webp`, (t) => publish('night', t, true, anisotropy));
    webp.load(`${BASE}clouds_2k.webp`, (t) => publish('clouds', t, false, anisotropy));
    webp.load(`${BASE}relief_2k.webp`, (t) => publish('relief', t, false, anisotropy));
  };

  // Phones take the light WebP set: half-resolution clouds, no 8k anything.
  if (phone) {
    fallback();
    return maps;
  }

  const ktx2 = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).detectSupport(gl);
  let failed = false;
  const fail = () => {
    if (failed) return;
    failed = true;
    fallback();
  };
  const load = (file: string, key: keyof Omit<EarthMaps, 'version'>, color: boolean) =>
    ktx2.loadAsync(`${BASE}${file}`).then((t) => {
      if (!failed) publish(key, t, color, anisotropy);
    });
  // Day first: it is what the viewer sees; the rest follow. Any failure switches the
  // whole set to WebP, so KTX2 and WebP maps never race each other.
  load(big ? 'day_8k.ktx2' : 'day_4k.ktx2', 'day', true)
    .then(() => Promise.all([load('night_4k.ktx2', 'night', true), load('clouds_4k.ktx2', 'clouds', false), load('relief_4k.ktx2', 'relief', false)]))
    .catch(fail);
  return maps;
}
