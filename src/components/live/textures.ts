import { CanvasTexture, ClampToEdgeWrapping, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

import { canvas, fbm, finish, heightToNormal, makeNoise, memo } from '@/components/sites/textures';

/**
 * Procedural maps for the live scenes, painted once on first use and cached: a tileable
 * water normal map, the painted ground of a container terminal, asphalt with lane
 * markings, building facades (with a lit-window twin for the night), and a fine detail
 * map that breaks up large flat surfaces. Nothing is downloaded.
 */

/** Tileable wave normals: a sum of integer-frequency swells plus fine noise. */
export function waterNormals(): Texture {
  return memo('live:water', () => {
    // 256² tiles as well as 512² at the repeats the water uses, at a quarter of the build time.
    const S = 256;
    const noise = makeNoise(77);
    const h = new Float32Array(S * S);
    const waves: [number, number, number, number][] = [
      [3, 1, 0.9, 0.3],
      [-2, 4, 0.7, 1.7],
      [5, -3, 0.45, 2.4],
      [-7, -2, 0.3, 0.9],
      [9, 6, 0.22, 4.1],
      [-13, 8, 0.12, 5.3],
    ];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x / S) * Math.PI * 2;
        const v = (y / S) * Math.PI * 2;
        let s = 0;
        for (const [kx, ky, a, ph] of waves) s += a * Math.sin(kx * u + ky * v + ph);
        s += (fbm(noise, x, y, S, 16, 3) - 0.5) * 0.9;
        h[y * S + x] = s;
      }
    const t = finish(heightToNormal(h, S, S, 1.4), false);
    t.colorSpace = NoColorSpace;
    return t;
  });
}

/** Fine grey noise used as a detail map (albedo multiplier) on terrain and slabs. */
export function detailNoise(): Texture {
  return memo('live:detail', () => {
    const S = 256;
    const noise = makeNoise(5);
    const c = canvas(S);
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const v = 0.78 + fbm(noise, x, y, S, 8, 4) * 0.32;
        const i = (y * S + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(255, v * 235);
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    return finish(c, true);
  });
}

/* ------------------------------------------------------------------------------------------
 * Painted ground for a container terminal
 * ---------------------------------------------------------------------------------------- */

export interface GroundPainter {
  /** World extent covered by the canvas: x0..x1, z0..z1 (metres). */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Pixels per metre. */
  ppm: number;
  draw: (ctx: CanvasRenderingContext2D, m: (x: number, z: number) => [number, number], s: number) => void;
}

/** A large painted ground map (base concrete with stains, then the caller's markings). */
export function paintedGround(key: string, p: GroundPainter): Texture {
  return memo(`live:ground:${key}`, () => {
    const w = Math.round((p.x1 - p.x0) * p.ppm);
    const h = Math.round((p.z1 - p.z0) * p.ppm);
    const c = canvas(w, h);
    const ctx = c.getContext('2d')!;
    // Base: concrete with large mottling, done coarse and scaled up (fast and soft).
    const lo = canvas(Math.ceil(w / 8), Math.ceil(h / 8));
    const lctx = lo.getContext('2d')!;
    const img = lctx.createImageData(lo.width, lo.height);
    const noise = makeNoise(13);
    for (let y = 0; y < lo.height; y++)
      for (let x = 0; x < lo.width; x++) {
        const n = fbm(noise, x, y, 256, 4, 4);
        const g = 150 + (n - 0.5) * 46;
        const i = (y * lo.width + x) * 4;
        img.data[i] = g * 0.98;
        img.data[i + 1] = g * 0.98;
        img.data[i + 2] = g * 0.95;
        img.data[i + 3] = 255;
      }
    lctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(lo, 0, 0, w, h);
    const m = (x: number, z: number): [number, number] => [(x - p.x0) * p.ppm, (z - p.z0) * p.ppm];
    p.draw(ctx, m, p.ppm);
    // Oil stains and tyre wear on top of everything.
    let s = 3;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < (w * h) / 9000; i++) {
      const x = r() * w;
      const y = r() * h;
      const rad = 2 + r() * 10 * (p.ppm / 3);
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(30,30,28,${0.05 + r() * 0.12})`);
      g.addColorStop(1, 'rgba(30,30,28,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    t.anisotropy = 16;
    return t;
  });
}

/* ------------------------------------------------------------------------------------------
 * Asphalt for a highway ribbon: u across the carriageway, v along it (tiles in v)
 * ---------------------------------------------------------------------------------------- */

/** A dual carriageway, `lanes` per side, with shoulders, a median and lane markings. */
export function highwayTexture(lanes: number): Texture {
  return memo(`live:highway:${lanes}`, () => {
    const W = 1024;
    const H = 1024;
    const c = canvas(W, H);
    const ctx = c.getContext('2d')!;
    const noise = makeNoise(29);
    // The asphalt grain is painted at half size and scaled up (a quarter of the noise work);
    // the markings below are drawn at full size, so they stay crisp.
    const N = W / 2;
    const lo = canvas(N, N);
    const lctx = lo.getContext('2d')!;
    const img = lctx.createImageData(N, N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const n = fbm(noise, x, y, N, 24, 3) * 0.6 + fbm(noise, x + 9, y + 3, N, 160, 2) * 0.4;
        const g = 62 + (n - 0.5) * 30;
        const i = (y * N + x) * 4;
        img.data[i] = g;
        img.data[i + 1] = g;
        img.data[i + 2] = g * 1.03;
        img.data[i + 3] = 255;
      }
    lctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(lo, 0, 0, W, H);
    // Layout across the width (metres): shoulder 2.5, lanes 3.6, median 4, mirrored.
    const lane = 3.6;
    const shoulder = 2.5;
    const median = 4;
    const total = 2 * (shoulder + lanes * lane) + median;
    const px = (m: number) => (m / total) * W;
    // Median: darker, with a kerb either side.
    ctx.fillStyle = 'rgba(90,96,80,0.9)';
    ctx.fillRect(px(shoulder + lanes * lane), 0, px(median), H);
    // Tyre-polished wheel paths.
    ctx.fillStyle = 'rgba(30,30,32,0.16)';
    for (let side = 0; side < 2; side++)
      for (let l = 0; l < lanes; l++) {
        const base = side === 0 ? shoulder + l * lane : shoulder + lanes * lane + median + l * lane;
        ctx.fillRect(px(base + 0.7), 0, px(0.6), H);
        ctx.fillRect(px(base + 2.3), 0, px(0.6), H);
      }
    // Edge lines (solid white, yellow next to the median) and dashed lane dividers.
    const solid = (m: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(px(m) - px(0.075), 0, px(0.15), H);
    };
    const dashed = (m: number) => {
      ctx.fillStyle = '#e8e6de';
      for (let y = 0; y < H; y += H / 4) ctx.fillRect(px(m) - px(0.075), y, px(0.15), H / 10);
    };
    solid(shoulder, '#e8e6de');
    solid(shoulder + lanes * lane, '#e3b23c');
    solid(shoulder + lanes * lane + median, '#e3b23c');
    solid(total - shoulder, '#e8e6de');
    for (let l = 1; l < lanes; l++) {
      dashed(shoulder + l * lane);
      dashed(shoulder + lanes * lane + median + l * lane);
    }
    const t = finish(c, true);
    t.wrapS = ClampToEdgeWrapping;
    t.wrapT = RepeatWrapping;
    return t;
  });
}

/** Width of the highway texture in metres, for building the ribbon to match. */
export function highwayWidth(lanes: number) {
  return 2 * (2.5 + lanes * 3.6) + 4;
}

/* ------------------------------------------------------------------------------------------
 * Facades: window grids, by day (reflective glass) and night (some rooms lit)
 * ---------------------------------------------------------------------------------------- */

export type FacadeStyle = 'glass' | 'plaster' | 'office';

export function facade(style: FacadeStyle, lit: boolean): Texture {
  return memo(`live:facade:${style}:${lit ? 1 : 0}`, () => {
    const W = 256;
    const H = 512;
    const c = canvas(W, H);
    const ctx = c.getContext('2d')!;
    const cols = style === 'plaster' ? 4 : 6;
    const rows = style === 'plaster' ? 8 : 16;
    let s = style.length * 31 + (lit ? 7 : 3);
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    if (lit) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = style === 'glass' ? '#5d6c7a' : style === 'plaster' ? '#e4e1da' : '#c9ccd0';
      ctx.fillRect(0, 0, W, H);
    }
    const cw = W / cols;
    const rh = H / rows;
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const x = col * cw + cw * 0.14;
        const y = row * rh + rh * (style === 'plaster' ? 0.25 : 0.18);
        const w = cw * 0.72;
        const h = rh * (style === 'plaster' ? 0.45 : 0.62);
        if (lit) {
          if (r() < (style === 'office' ? 0.45 : 0.32)) {
            const warm = r() < 0.7;
            ctx.fillStyle = warm ? `rgb(255,${190 + r() * 40},${120 + r() * 50})` : `rgb(${190 + r() * 40},225,255)`;
            ctx.fillRect(x, y, w, h);
          }
        } else {
          const g = style === 'glass' ? 70 + r() * 40 : 55 + r() * 35;
          ctx.fillStyle = `rgb(${g * 0.85},${g * 0.95},${g * 1.1})`;
          ctx.fillRect(x, y, w, h);
          if (style !== 'glass') {
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.fillRect(x, y, w, h * 0.12);
          }
        }
      }
    if (!lit && style === 'glass') {
      // Mullions.
      ctx.fillStyle = '#9aa5ae';
      for (let col = 0; col <= cols; col++) ctx.fillRect(col * cw - 1, 0, 2, H);
      for (let row = 0; row <= rows; row++) ctx.fillRect(0, row * rh - 1, W, 2);
    }
    const t = finish(c, !lit ? true : true);
    t.wrapS = t.wrapT = RepeatWrapping;
    return t;
  });
}

/** Text panel (hull names, signs) with transparent background. */
export function lettering(text: string, color: string, w = 2048, h = 256, weight = 800): Texture {
  return memo(`live:letter:${text}:${color}:${w}x${h}`, () => {
    const c = canvas(w, h);
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.font = `${weight} ${Math.round(h * 0.62)}px Inter, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2, w * 0.96);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
}
