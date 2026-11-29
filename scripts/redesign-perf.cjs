// Performance baseline on the production build: first frame, frame time, draws, textures, bytes.
// Run against `npm run build && npx vite preview --port 4173`.
// usage: node scripts/redesign-perf.cjs http://localhost:4173 docs/redesign/after/after-perf.json 3
const { chromium } = require('playwright');
const fs = require('fs');
const [base, out, runsArg = '3'] = process.argv.slice(2);
const INIT = () => {
  const S = (window.__gl = { draws: 0, firstDraw: null, tex: new Map(), data: new Set(), unit: 0, bind: {}, programs: 0 });
  for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
    const p = C.prototype;
    for (const fn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
      const o = p[fn]; if (!o) continue;
      p[fn] = function (...a) { S.draws++; if (S.firstDraw === null) S.firstDraw = performance.now(); return o.apply(this, a); };
    }
    const cp = p.createProgram; p.createProgram = function () { S.programs++; return cp.call(this); };
    const ab = p.activeTexture; p.activeTexture = function (u) { S.unit = u; return ab.call(this, u); };
    const bt = p.bindTexture; p.bindTexture = function (t, tex) { S.bind[S.unit + ':' + t] = tex; return bt.call(this, t, tex); };
    const dt = p.deleteTexture; p.deleteTexture = function (tex) { S.tex.delete(tex); S.data.delete(tex); return dt.call(this, tex); };
    // Bytes per texel by internal format: compressed and 16-bit textures are not 4.
    const BPP = { 0x8058: 4, 0x8c43: 4, 0x8056: 2, 0x8d62: 2, 0x8057: 2, 0x8229: 1, 0x822b: 2, 0x8051: 4, 0x81a5: 2, 0x81a6: 4, 0x88f0: 4, 0x8cac: 4, 0x881a: 8, 0x8814: 16, 0x8c3a: 4, 0x881b: 8,
      0x8e8c: 1, 0x8e8d: 1, 0x93b0: 1, 0x93d0: 1, 0x9278: 1, 0x9279: 1, 0x83f2: 1, 0x83f3: 1, 0x8c4e: 1, 0x8c4f: 1, 0x83f0: 0.5, 0x83f1: 0.5, 0x8c4c: 0.5, 0x8c4d: 0.5, 0x9274: 0.5, 0x9275: 0.5, 0x8d64: 0.5, 0x9270: 0.5 };
    const TYPE_BPP = { 0x8033: 2, 0x8034: 2, 0x8363: 2, 0x1406: 16, 0x140b: 8, 0x8d61: 8 };
    const rec = (target, w, h, bpp, levels) => {
      const tex = S.bind[S.unit + ':' + target]; if (!tex || !w || !h) return;
      const b = w * h * (bpp || 4) * (levels > 1 ? 4 / 3 : 1);
      if (b > (S.tex.get(tex) || 0)) S.tex.set(tex, b);
    };
    const ti = p.texImage2D; p.texImage2D = function (...a) {
      if (a[1] === 0) {
        const src = a[a.length - 1];
        const nine = a.length >= 9;
        const w = nine ? a[3] : src && src.width; const h = nine ? a[4] : src && src.height;
        const type = nine ? a[7] : a[4];
        rec(a[0], w, h, BPP[a[2]] || TYPE_BPP[type] || 4, 1);
      }
      return ti.apply(this, a);
    };
    const ts = p.texStorage2D; if (ts) p.texStorage2D = function (t, l, f, w, h) { rec(t, w, h, BPP[f] || 4, l); return ts.call(this, t, l, f, w, h); };
    const ci = p.compressedTexImage2D; if (ci) p.compressedTexImage2D = function (...a) { if (a[1] === 0) rec(a[0], a[3], a[4], BPP[a[2]] || 1, 1); return ci.apply(this, a); };
    // A texture that receives pixels is a map; one that is only allocated is a render target.
    const mark = (target) => { const tex = S.bind[S.unit + ':' + target]; if (tex) S.data.add(tex); };
    for (const fn of ['texSubImage2D', 'compressedTexSubImage2D']) { const o = p[fn]; if (o) p[fn] = function (...a) { mark(a[0]); return o.apply(this, a); }; }
    const ti2 = p.texImage2D; p.texImage2D = function (...a) { const src = a[a.length - 1]; if (src) mark(a[0]); return ti2.apply(this, a); };
    const ci2 = p.compressedTexImage2D; if (ci2) p.compressedTexImage2D = function (...a) { mark(a[0]); return ci2.apply(this, a); };
    const gm = p.generateMipmap; p.generateMipmap = function (t) { const tex = S.bind[S.unit + ':' + t]; if (tex && S.tex.has(tex)) S.tex.set(tex, (S.tex.get(tex) * 4) / 3); return gm.call(this, t); };
  }
};
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const runs = [];
  for (let i = 0; i < +runsArg; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    await ctx.addInitScript(INIT);
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__gl.firstDraw !== null, null, { timeout: 30000 });
    await page.waitForTimeout(9000);
    const r = await page.evaluate(() => new Promise((res) => {
      const N = 60; let n = 0; const d0 = window.__gl.draws; const t0 = performance.now(); const gaps = []; let last = t0;
      const f = (t) => { gaps.push(t - last); last = t; if (++n >= N) {
        gaps.sort((a, b) => a - b);
        const nav = performance.getEntriesByType('navigation')[0];
        const res2 = performance.getEntriesByType('resource');
        const bytes = res2.reduce((a, e) => a + (e.transferSize || e.encodedBodySize || 0), 0) + (nav ? nav.transferSize || 0 : 0);
        const imgBytes = res2.filter((e) => /\.(jpe?g|png|webp|ktx2|basis|avif)(\?|$)/i.test(e.name)).reduce((a, e) => a + (e.transferSize || e.encodedBodySize || 0), 0);
        res({
          firstFrameMs: Math.round(window.__gl.firstDraw), loadMs: nav ? Math.round(nav.loadEventEnd) : null,
          drawsPerFrame: Math.round((window.__gl.draws - d0) / N), medianFrameMs: +gaps[Math.floor(N / 2)].toFixed(1), p95FrameMs: +gaps[Math.floor(N * 0.95)].toFixed(1),
          textureMB: +([...window.__gl.tex.values()].reduce((a, b) => a + b, 0) / 1048576).toFixed(1), textures: window.__gl.tex.size, programs: window.__gl.programs,
          mapMB: +([...window.__gl.tex.entries()].filter(([t]) => window.__gl.data.has(t)).reduce((a, [, b]) => a + b, 0) / 1048576).toFixed(1),
          targetMB: +([...window.__gl.tex.entries()].filter(([t]) => !window.__gl.data.has(t)).reduce((a, [, b]) => a + b, 0) / 1048576).toFixed(1),
          transferKB: Math.round(bytes / 1024), imageKB: Math.round(imgBytes / 1024), jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
        });
      } else requestAnimationFrame(f); };
      requestAnimationFrame(f);
    }));
    runs.push(r); console.log(JSON.stringify(r));
    await ctx.close();
  }
  const med = (k) => { const v = runs.map((r) => r[k]).filter((x) => x !== null).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  const summary = Object.fromEntries(Object.keys(runs[0]).map((k) => [k, med(k)]));
  fs.writeFileSync(out, JSON.stringify({ viewport: '1600x900', renderer: 'headless Chromium, SwiftShader (CPU rendering, no GPU)', note: 'Frame times are CPU-rendered and only comparable before vs after on this machine.', median: summary, runs }, null, 2));
  console.log('median', JSON.stringify(summary));
  await browser.close();
})();
