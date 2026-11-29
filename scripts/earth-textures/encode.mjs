// Encode the prepared rasters (prepare.py) to KTX2 for public/textures/earth/.
//
// - Day (8k for desktop, 4k for phones and GPUs below 8192): UASTC + Zstandard with RDO,
//   sRGB. Normals: UASTC, linear, tuned for normal maps. Night lights and clouds: ETC1S.
// - Every map is flipped at encode time: compressed textures ignore flipY, and the land
//   mask they are sampled alongside is an un-flipped CanvasTexture convention.
// - ktx2-encoder is pinned to 0.5.4: 0.6 bundles a Basis build that refuses images over
//   12 megapixels, and the 8k day map is 33.5.
//
// usage: node scripts/earth-textures/encode.mjs <prepared dir> <out dir> [only-name ...]
import { readFileSync, writeFileSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { encodeToKTX2 } from 'ktx2-encoder';

const [dir, out, ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

const JOBS = {
  'day.8192x4096': { file: 'day_8k.ktx2', isUASTC: true, enableRDO: true, rdoQualityLevel: 2.5, uastcLDRQualityLevel: 1, needSupercompression: true, isSetKTX2SRGBTransferFunc: true, isPerceptual: true },
  'day.4096x2048': { file: 'day_4k.ktx2', isUASTC: true, enableRDO: true, rdoQualityLevel: 2.0, uastcLDRQualityLevel: 1, needSupercompression: true, isSetKTX2SRGBTransferFunc: true, isPerceptual: true },
  'relief.4096x2048': { file: 'relief_4k.ktx2', isUASTC: true, isNormalMap: true, enableRDO: true, rdoQualityLevel: 1.5, uastcLDRQualityLevel: 1, needSupercompression: true, isPerceptual: false },
  'night.4096x2048': { file: 'night_4k.ktx2', isUASTC: false, qualityLevel: 180, compressionLevel: 2, isSetKTX2SRGBTransferFunc: true, isPerceptual: true },
  'clouds.4096x2048': { file: 'clouds_4k.ktx2', isUASTC: false, qualityLevel: 180, compressionLevel: 2, isPerceptual: false },
};

for (const name of readdirSync(dir).filter((f) => f.endsWith('.rgba'))) {
  const key = name.replace(/\.rgba$/, '');
  const job = JOBS[key];
  if (!job || (only.length && !only.includes(key))) continue;
  const [w, h] = key.split('.')[1].split('x').map(Number);
  const data = new Uint8Array(readFileSync(join(dir, name)));
  const t0 = Date.now();
  const { file, ...opts } = job;
  const ktx = await encodeToKTX2(new Uint8Array(0), {
    ...opts,
    generateMipmap: true,
    isYFlip: true,
    imageDecoder: async () => ({ data, width: w, height: h }),
  });
  writeFileSync(join(out, file), ktx);
  console.log(`${file}: ${(statSync(join(out, file)).size / 1048576).toFixed(2)} MB in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
