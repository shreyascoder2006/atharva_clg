import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

/**
 * Procedural PBR maps for the site twins: albedo, roughness and normal maps painted at
 * runtime, so the interiors carry real surface detail (mottled concrete, saw-cut joints,
 * corrugated cladding, wood grain, kraft board) without downloading texture sets.
 * Every map is generated once and cached.
 */

const cache = new Map<string, Texture>();

export function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Seeded value noise, tileable over `period` cells. */
export function makeNoise(seed: number) {
  const p = new Uint8Array(512);
  let s = seed;
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  // Hot path (millions of calls per texture): each wrapped index and corner hash once, no
  // closures. Same values as hashing p[p[x mod period] + y mod period] at each corner.
  return (x: number, y: number, period: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    let x0 = xi % period;
    if (x0 < 0) x0 += period;
    let y0 = yi % period;
    if (y0 < 0) y0 += period;
    const x1 = x0 + 1 === period ? 0 : x0 + 1;
    const y1 = y0 + 1 === period ? 0 : y0 + 1;
    const p0 = p[x0];
    const p1 = p[x1];
    const h00 = p[p0 + y0];
    const h10 = p[p1 + y0];
    const h01 = p[p0 + y1];
    const h11 = p[p1 + y1];
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = h00 + (h10 - h00) * u;
    const b = h01 + (h11 - h01) * u;
    return (a + (b - a) * v) / 255;
  };
}

/** Fractal noise in [0, 1], tileable on a `size`-pixel square. */
export function fbm(noise: ReturnType<typeof makeNoise>, x: number, y: number, size: number, base: number, octaves: number) {
  let total = 0;
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const f = base * 2 ** o;
    total += amp * noise((x / size) * f, (y / size) * f, f);
    norm += amp;
    amp *= 0.5;
  }
  return total / norm;
}

export function finish(c: HTMLCanvasElement, color: boolean, repeat: [number, number] = [1, 1]): Texture {
  const t = new CanvasTexture(c);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
}

/** A normal map from a height field (Sobel), in tangent space. */
export function heightToNormal(height: Float32Array, w: number, h: number, strength: number) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const at = (x: number, y: number) => height[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function memo<T extends Texture>(key: string, make: () => T): T {
  const hit = cache.get(key);
  if (hit) return hit as T;
  const t = make();
  cache.set(key, t);
  return t;
}

export interface PbrSet {
  map: Texture;
  roughnessMap: Texture;
  normalMap: Texture;
}

/**
 * Concrete slab: mottled trowel finish, faint tyre tracks and saw-cut joints every
 * `jointPx`. `tone` tints it (warm grey, epoxy green, cold-store white).
 */
export function concrete(tone: [number, number, number] = [138, 140, 141], key = 'concrete', jointPx = 256): PbrSet {
  return {
    map: memo(`${key}:map`, () => paintConcrete(tone, jointPx).albedo),
    roughnessMap: memo(`${key}:rough`, () => paintConcrete(tone, jointPx).rough),
    normalMap: memo(`${key}:normal`, () => paintConcrete(tone, jointPx).normal),
  };
}

const concreteJobs = new Map<string, { albedo: Texture; rough: Texture; normal: Texture }>();
function paintConcrete(tone: [number, number, number], jointPx: number) {
  const k = `${tone.join(',')}:${jointPx}`;
  const hit = concreteJobs.get(k);
  if (hit) return hit;
  const S = 1024;
  const noise = makeNoise(11);
  const a = canvas(S);
  const r = canvas(S);
  const actx = a.getContext('2d')!;
  const rctx = r.getContext('2d')!;
  const aimg = actx.createImageData(S, S);
  const rimg = rctx.createImageData(S, S);
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const big = fbm(noise, x, y, S, 3, 3);
      const mid = fbm(noise, x + 37, y + 91, S, 14, 3);
      const fine = noise((x / S) * 180, (y / S) * 180, 180);
      // Saw-cut joints: thin dark lines on a grid.
      const jx = Math.min(x % jointPx, jointPx - (x % jointPx));
      const jy = Math.min(y % jointPx, jointPx - (y % jointPx));
      const joint = Math.min(jx, jy) < 1.2 ? 1 : 0;
      const shade = 0.86 + 0.16 * (big - 0.5) * 2 * 0.6 + 0.08 * (mid - 0.5) + 0.05 * (fine - 0.5) - joint * 0.35;
      const i = (y * S + x) * 4;
      aimg.data[i] = tone[0] * shade;
      aimg.data[i + 1] = tone[1] * shade;
      aimg.data[i + 2] = tone[2] * shade;
      aimg.data[i + 3] = 255;
      // Worn patches are smoother (and shinier) than fresh trowel finish.
      const rough = 0.48 + 0.22 * mid - 0.12 * big + 0.06 * fine + joint * 0.3;
      rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = Math.min(255, rough * 255);
      rimg.data[i + 3] = 255;
      height[y * S + x] = fine * 0.35 + mid * 0.5 - joint * 2;
    }
  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  const job = { albedo: finish(a, true), rough: finish(r, false), normal: finish(heightToNormal(height, S, S, 1.2), false) };
  concreteJobs.set(k, job);
  return job;
}

const corrugatedSets = new Map<string, PbrSet>();

/** Trapezoidal steel cladding (vertical ribs, faint run streaks), cached per colour. */
export function cladding(color: [number, number, number], key: string): PbrSet {
  const hit = corrugatedSets.get(key);
  if (hit) return hit;
  const W = 256;
  const H = 512;
  const noise = makeNoise(5);
  const a = canvas(W, H);
  const actx = a.getContext('2d')!;
  const img = actx.createImageData(W, H);
  const height = new Float32Array(W * H);
  const rib = 64;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x % rib) / rib;
      const prof = u < 0.15 ? 1 : u < 0.3 ? 1 - (u - 0.15) / 0.15 : u < 0.85 ? 0 : (u - 0.85) / 0.15;
      height[y * W + x] = prof;
      const streak = noise((x / W) * 40, (y / H) * 4, 40) * 0.06 + noise((x / W) * 8, (y / H) * 2, 8) * 0.05;
      const s = 0.95 + streak - prof * 0.04;
      const i = (y * W + x) * 4;
      img.data[i] = color[0] * s;
      img.data[i + 1] = color[1] * s;
      img.data[i + 2] = color[2] * s;
      img.data[i + 3] = 255;
    }
  actx.putImageData(img, 0, 0);
  const set = { map: finish(a, true), roughnessMap: finish(flat(W, 0.5), false), normalMap: finish(heightToNormal(height, W, H, 4), false) };
  corrugatedSets.set(key, set);
  return set;
}

function flat(size: number, v: number) {
  const c = canvas(size, size);
  const ctx = c.getContext('2d')!;
  const g = Math.round(v * 255);
  ctx.fillStyle = `rgb(${g},${g},${g})`;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/** Pallet timber: pale pine with grain and the odd knot. */
export function wood(): Texture {
  return memo('wood', () => {
    const W = 256;
    const H = 512;
    const noise = makeNoise(23);
    const c = canvas(W, H);
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const warp = fbm(noise, x, y, W, 4, 3) * 18;
        const grain = Math.sin((x + warp) * 0.42) * 0.5 + 0.5;
        const fine = noise((x / W) * 120, (y / H) * 12, 120);
        const s = 0.82 + grain * 0.1 + fine * 0.08;
        const i = (y * W + x) * 4;
        img.data[i] = 196 * s;
        img.data[i + 1] = 160 * s;
        img.data[i + 2] = 112 * s;
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    return finish(c, true);
  });
}

/**
 * A shipping carton: kraft board, a strip of tape across the top and a printed label with
 * the shipper, the shipment and a barcode. The same face is used on every side.
 */
export function carton(lines: string[], tone: 'kraft' | 'white' = 'kraft', accent = '#1f2937'): Texture {
  return memo(`carton:${tone}:${lines.join('|')}`, () => {
    const S = 512;
    const noise = makeNoise(31);
    const c = canvas(S);
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(S, S);
    const base = tone === 'kraft' ? [181, 140, 96] : [236, 238, 240];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const fiber = noise((x / S) * 220, (y / S) * 30, 220) * 0.06 + noise((x / S) * 24, (y / S) * 24, 24) * 0.05;
        const s = 0.95 + fiber;
        const i = (y * S + x) * 4;
        img.data[i] = base[0] * s;
        img.data[i + 1] = base[1] * s;
        img.data[i + 2] = base[2] * s;
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    // Tape and edge scuffs.
    ctx.fillStyle = tone === 'kraft' ? 'rgba(150,110,60,0.55)' : 'rgba(120,150,190,0.35)';
    ctx.fillRect(S * 0.42, 0, S * 0.16, S);
    // Label.
    ctx.fillStyle = '#fbfbf8';
    ctx.fillRect(70, 150, 372, 230);
    ctx.fillStyle = accent;
    ctx.font = '600 26px Inter, Arial, sans-serif';
    lines.forEach((l, i) => ctx.fillText(l.slice(0, 26), 88, 190 + i * 34));
    // Barcode.
    let bx = 88;
    let seed = lines.join('').length * 13 + 7;
    while (bx < 420) {
      seed = (seed * 16807) % 2147483647;
      const wbar = 2 + (seed % 4);
      if (seed % 3) ctx.fillRect(bx, 300, wbar, 60);
      bx += wbar + 2;
    }
    return finish(c, true);
  });
}

/** A text sign: dark letters on a painted panel (or light on dark). */
export function sign(text: string, bg = '#f4f5f6', fg = '#0f2a4a', w = 2048, h = 256): Texture {
  return memo(`sign:${text}:${bg}:${fg}:${w}x${h}`, () => {
    const c = canvas(w, h);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.font = `700 ${Math.round(h * 0.52)}px Inter, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + h * 0.03, w * 0.94);
    const t = finish(c, true);
    t.wrapS = t.wrapT = 1001; // ClampToEdge
    return t;
  });
}

/**
 * Floor markings for a hall: walkway lines, zone boxes and painted zone names, as a
 * transparent decal over the slab. `draw` paints in metres (the callback gets a scale).
 */
export function markings(key: string, widthM: number, depthM: number, draw: (ctx: CanvasRenderingContext2D, px: number) => void): Texture {
  return memo(`markings:${key}`, () => {
    const px = 24;
    const c = canvas(Math.round(widthM * px), Math.round(depthM * px));
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    draw(ctx, px);
    const t = finish(c, true);
    t.wrapS = t.wrapT = 1001;
    return t;
  });
}

/** Container side: vertical corrugation as a normal map, with light grime. */
export function containerSides(): PbrSet {
  const hit = corrugatedSets.get('container');
  if (hit) return hit;
  const W = 256;
  const H = 128;
  const noise = makeNoise(41);
  const a = canvas(W, H);
  const actx = a.getContext('2d')!;
  const img = actx.createImageData(W, H);
  const height = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x % 32) / 32;
      height[y * W + x] = u < 0.2 ? 1 : u < 0.5 ? 1 - (u - 0.2) / 0.3 : u < 0.7 ? 0 : (u - 0.7) / 0.3;
      const g = 0.9 + noise((x / W) * 30, (y / H) * 6, 30) * 0.1 - (y > H * 0.85 ? 0.08 : 0);
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255 * g;
      img.data[i + 3] = 255;
    }
  actx.putImageData(img, 0, 0);
  const set = { map: finish(a, true), roughnessMap: finish(flat(64, 0.62), false), normalMap: finish(heightToNormal(height, W, H, 5), false) };
  corrugatedSets.set('container', set);
  return set;
}

/** A live screen: a canvas the scene repaints, with a texture that follows it. */
export function screen(w: number, h: number) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d')!;
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return { ctx, tex, w, h };
}
