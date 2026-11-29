"""
Prepare the photoreal globe's source rasters from NASA imagery.

Inputs (public domain, NASA Earth Observatory / Visible Earth), downloaded into SRC:
  day21600.jpg  Blue Marble Next Generation, July 2004, topography + bathymetry, 21600x10800
                .../images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x21600x10800.jpg
  topo5400.jpg  BMNG July with topography shading, 5400x2700   (.../bmng/bmng-topography/july/...)
  base5400.jpg  BMNG July without shading, 5400x2700            (.../bmng/bmng-base/july/...)
  night3km.jpg  Black Marble 2016, 3 km, 13500x6750             (.../imagerecords/144000/144898/BlackMarble_2016_3km.jpg)
  (all under https://assets.science.nasa.gov/content/dam/science/esd/eo/images/)

Outputs into OUT: raw RGBA rasters for the KTX2 encoder (<name>.<w>x<h>.rgba) and WebP
fallbacks / the first-frame placeholder.

The cloud layer is generated here: no NASA cloud mosaic is reachable from the build
environment (the Blue Marble cloud record was not migrated with the others). It is
domain-warped 3D noise evaluated on the sphere, so it has no dateline seam and no pole
pinching, shaped by cloud climatology: the ITCZ, the dry subtropics, the mid-latitude
storm tracks, and thinner cover over the hot deserts (found from the Blue Marble colours).

usage: python3 -I prepare.py <SRC dir> <OUT dir>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
# --clouds-preview: only regenerate a 1024px cloud preview over an existing day_4k.webp.
PREVIEW = len(sys.argv) > 3 and sys.argv[3] == '--clouds-preview'


def save_rgba(name: str, img: Image.Image):
    img = img.convert('RGBA')
    path = OUT / f'{name}.{img.width}x{img.height}.rgba'
    path.write_bytes(img.tobytes())
    print('wrote', path.name)


def save_webp(name: str, img: Image.Image, quality: int):
    path = OUT / f'{name}.webp'
    img.convert('RGB').save(path, 'WEBP', quality=quality, method=6)
    print('wrote', path.name, f'{path.stat().st_size / 1048576:.2f} MB')


# --- Day, night lights and relief (skipped in preview mode) ---------------------------------
def lum(path):
    a = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32) / 255.0
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


if PREVIEW:
    day4 = Image.open(OUT / 'day_4k.webp').convert('RGB')
else:
    day = Image.open(SRC / 'day21600.jpg').convert('RGB')
    day8 = day.resize((8192, 4096), Image.LANCZOS)
    del day
    save_rgba('day', day8)
    day4 = day8.resize((4096, 2048), Image.LANCZOS)
    del day8
    save_rgba('day', day4)
    save_webp('day_4k', day4, 82)
    save_webp('day_2k', day4.resize((2048, 1024), Image.LANCZOS), 80)

    # Night lights: keep the lights, drop the faint moonlit terrain under them.
    night = Image.open(SRC / 'night3km.jpg').convert('L').resize((4096, 2048), Image.BOX)
    n = np.asarray(night, dtype=np.float32) / 255.0
    n = np.clip((n - 0.06) / 0.94, 0, 1) ** 0.9
    night = Image.fromarray((n * 255 + 0.5).astype(np.uint8), 'L')
    save_rgba('night', night)
    save_webp('night_2k', night.resize((2048, 1024), Image.BOX), 82)

    # Relief normal map from the BMNG hillshade. The shaded product divided by the
    # unshaded one leaves the hillshade NASA baked in (lit from the north-west). A slope
    # facing that light is brighter, so its normal tilts towards it:
    # n.xy = k * shade * light.xy, in tangent space (x east, y north).
    shade = lum(SRC / 'topo5400.jpg') / np.maximum(lum(SRC / 'base5400.jpg'), 0.035) - 1.0
    shade = np.clip(shade, -0.6, 0.6)
    shade_img = Image.fromarray(((shade + 0.6) / 1.2 * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(0.8))
    shade = np.asarray(shade_img.resize((4096, 2048), Image.LANCZOS), dtype=np.float32) / 255.0 * 1.2 - 0.6
    light = np.array([-0.7071, 0.7071], dtype=np.float32)
    k = 1.35
    nx, ny = k * shade * light[0], k * shade * light[1]
    nz = np.ones_like(nx)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack([nx / norm, ny / norm, nz / norm], -1) * 0.5 + 0.5
    relief = Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), 'RGB')
    save_rgba('relief', relief)
    save_webp('relief_2k', relief.resize((2048, 1024), Image.LANCZOS), 90)
    del shade, nx, ny, nz, norm, rgb

# --- Clouds ---------------------------------------------------------------------------------
rng = np.random.default_rng(20261129)
perm = np.concatenate([rng.permutation(256)] * 2).astype(np.int32)
grads = rng.normal(size=(256, 3)).astype(np.float32)
grads /= np.linalg.norm(grads, axis=1, keepdims=True)


def noise3(x, y, z):
    """Gradient noise in about [-1, 1], vectorised."""
    xi, yi, zi = np.floor(x), np.floor(y), np.floor(z)
    xf, yf, zf = x - xi, y - yi, z - zi
    xi, yi, zi = xi.astype(np.int32) & 255, yi.astype(np.int32) & 255, zi.astype(np.int32) & 255
    u, v, w = (t * t * t * (t * (t * 6 - 15) + 10) for t in (xf, yf, zf))
    out = np.zeros_like(x)
    for dx in (0, 1):
        wx = u if dx else 1 - u
        for dy in (0, 1):
            wy = v if dy else 1 - v
            for dz in (0, 1):
                wz = w if dz else 1 - w
                h = perm[perm[perm[(xi + dx) & 255] + ((yi + dy) & 255)] + ((zi + dz) & 255)]
                g = grads[h]
                out += wx * wy * wz * (g[..., 0] * (xf - dx) + g[..., 1] * (yf - dy) + g[..., 2] * (zf - dz))
    return out * 1.6


def fbm(x, y, z, octaves, freq, gain=0.5):
    total = np.zeros_like(x)
    amp, norm = 1.0, 0.0
    for i in range(octaves):
        f = freq * 2.0 ** i
        total += amp * noise3(x * f + i * 17.1, y * f - i * 9.3, z * f + i * 5.7)
        norm += amp
        amp *= gain
    return total / norm


def smoothstep(a, b_, x):
    t = np.clip((x - a) / (b_ - a), 0, 1)
    return t * t * (3 - 2 * t)


def make_clouds(W, H, day_rgb):
    lon = (np.arange(W, dtype=np.float32) + 0.5) / W * 360.0 - 180.0
    lat = 90.0 - (np.arange(H, dtype=np.float32) + 0.5) / H * 180.0
    LON, LAT = np.meshgrid(np.radians(lon), np.radians(lat))
    px = (np.cos(LAT) * np.cos(LON)).astype(np.float32)
    py = np.sin(LAT).astype(np.float32)
    pz = (np.cos(LAT) * np.sin(LON)).astype(np.float32)
    del LON, LAT
    # Clouds stretch east-west: squash the noise domain a little in latitude.
    py = py * 1.35
    # Two warp stages: the second curls the first into storm-like swirls.
    w1 = [fbm(px + o, py, pz - o, 3, 1.6) for o in (0.0, 31.4, -27.2)]
    qx, qy, qz = px + 0.55 * w1[0], py + 0.55 * w1[1], pz + 0.55 * w1[2]
    w2 = [fbm(qx - o, qy + o, qz, 3, 3.1) for o in (11.7, -6.3, 19.9)]
    rx, ry, rz = qx + 0.28 * w2[0], qy + 0.28 * w2[1], qz + 0.28 * w2[2]
    del w1, w2, qx, qy, qz
    body = fbm(rx, ry, rz, 7, 4.2, 0.55) * 0.5 + 0.5
    # Cumulus breakup: fine cells that punch holes into the thinner parts of a deck.
    cells = fbm(px * 1.0, py * 1.0, pz * 1.0, 4, 18.0, 0.6) * 0.5 + 0.5
    wisp = fbm(rx, ry * 0.75, rz, 3, 6.0) * 0.5 + 0.5
    del rx, ry, rz, px, py, pz

    la = lat[:, None]
    alat = np.abs(la)
    cover = (
        0.42
        + 0.16 * np.exp(-(((la - 6.0) / 7.0) ** 2))  # ITCZ
        + 0.20 * np.exp(-(((alat - 55.0) / 13.0) ** 2))  # storm tracks
        - 0.16 * np.exp(-(((alat - 24.0) / 9.0) ** 2))  # dry subtropics
    ) + np.zeros((1, W), np.float32)
    # Hot deserts (bright, red-yellow, little green in the Blue Marble) stay mostly clear.
    b = day_rgb
    desert = np.clip((b[..., 0] - b[..., 2] - 0.12) * 4.0, 0, 1) * np.clip((b[..., 0] - 0.45) * 4.0, 0, 1)
    cover = cover - desert * 0.22
    thresh = 1.0 - np.clip(cover, 0.05, 0.95)

    dense = smoothstep(thresh - 0.015, thresh + 0.07, body)
    # Thin edges of a deck break into cells; thick cores stay solid.
    core = smoothstep(thresh + 0.05, thresh + 0.18, body)
    dense = dense * np.maximum(core, smoothstep(0.38, 0.62, cells))
    cirrus = smoothstep(0.52, 0.88, wisp) * 0.16
    clouds = np.clip(dense * (0.8 + 0.2 * core) + cirrus * (1 - dense), 0, 1)
    return clouds



W, H = (1024, 512) if PREVIEW else (4096, 2048)
day_small = np.asarray(day4.resize((W, H), Image.BILINEAR), dtype=np.float32) / 255.0
clouds = make_clouds(W, H, day_small)
cloud_img = Image.fromarray((clouds * 255 + 0.5).astype(np.uint8), 'L')
if PREVIEW:
    d = day4.resize((W, H), Image.LANCZOS)
    Image.composite(Image.new('RGB', d.size, (255, 255, 255)), d, cloud_img.point(lambda v: int(v * 0.92))).save(OUT / 'preview_clouds.jpg', quality=85)
else:
    save_rgba('clouds', cloud_img)
    save_webp('clouds_2k', cloud_img.resize((2048, 1024), Image.LANCZOS), 82)
print('cloud cover', float(clouds.mean()))
