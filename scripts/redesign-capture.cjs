// Before/after capture for the Control Tower redesign (docs/redesign/).
// Needs the dev server (`npm run dev`): it uses the dev-only __frame and __flyTo hooks.
// Uses the Playwright that ships with the environment; it is not a project dependency.
// usage: node scripts/redesign-capture.cjs http://localhost:5173 docs/redesign/after after
const { chromium } = require('playwright');
const fs = require('fs');
const [base, outDir, label = 'before'] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [[1366, 768], [1600, 900], [1920, 1080], [390, 844]];
const SHOTS = [
  { key: '1', name: '1-exporter' },
  { key: '2', name: '2-forwarder' },
  { key: '3', name: '3-broker' },
  { key: '4', name: '4-transporter' },
  { fly: [18.95, 72.96, 0.01, 45], name: '5-jnpt-port' },
];

// GL instrumentation: draw calls and approximate texture memory per context.
const INIT = () => {
  const S = (window.__gl = { draws: 0, firstDraw: null, tex: new Map(), data: new Set(), unit: 0, bind: {} });
  for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
    const p = C.prototype;
    for (const fn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
      const o = p[fn];
      if (!o) continue;
      p[fn] = function (...a) { S.draws++; if (S.firstDraw === null) S.firstDraw = performance.now(); return o.apply(this, a); };
    }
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
    const gm = p.generateMipmap; p.generateMipmap = function (t) { const tex = S.bind[S.unit + ':' + t]; if (tex && S.tex.has(tex)) S.tex.set(tex, S.tex.get(tex) * 4 / 3); return gm.call(this, t); };
  }
};

const MEASURE = () => {
  const W = innerWidth, H = innerHeight;
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
  const anchorEls = [...document.querySelectorAll('[style*="will-change: transform, opacity"]')];
  const anchorSet = new Set(anchorEls);
  const inAnchor = (el) => { for (let p = el; p; p = p.parentElement) if (anchorSet.has(p)) return true; return false; };
  // HUD surfaces: top-level glass/nav/aside/buttons that are not globe labels.
  const all = [...document.querySelectorAll('.glass, .glass-strong, nav, aside, button')].filter((e) => vis(e) && !inAnchor(e) && !e.closest('[aria-hidden="true"]'));
  const set = new Set(all);
  const surfaces = all.filter((e) => { for (let p = e.parentElement; p; p = p.parentElement) if (set.has(p)) return false; return true; });
  const rects = surfaces.map((e) => e.getBoundingClientRect());
  const G = 4; let covered = 0, cells = 0;
  for (let y = G / 2; y < H; y += G) for (let x = G / 2; x < W; x += G) { cells++; if (rects.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) covered++; }
  // Labels: anchors with written opacity, on screen.
  const labels = anchorEls.filter((e) => +e.style.opacity > 0.1).map((e) => {
    const inner = e.firstElementChild || e; const r = inner.getBoundingClientRect();
    return { text: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), r: { l: r.left, t: r.top, rt: r.right, b: r.bottom } };
  }).filter((l) => l.r.rt > 0 && l.r.l < W && l.r.b > 0 && l.r.t < H && l.r.rt - l.r.l > 1);
  const hit = (a, b) => a.l < b.rt && b.l < a.rt && a.t < b.b && b.t < a.b;
  const overlaps = [];
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) if (hit(labels[i].r, labels[j].r)) overlaps.push(`${labels[i].text} × ${labels[j].text}`);
  const underHud = labels.filter((l) => rects.some((r) => hit(l.r, { l: r.left, t: r.top, rt: r.right, b: r.bottom }))).map((l) => l.text);
  // Text occurrences of the document mismatch on screen (outside globe labels).
  // Count elements whose own text (not their children's) mentions it, so a chip with a dot still counts once.
  const ownText = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('');
  const mismatch = [...document.querySelectorAll('body *')].filter((e) => vis(e) && !inAnchor(e) && /mismatch|12,400/i.test(ownText(e))).length;
  return {
    surfaces: surfaces.map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)),
    unobstructedPct: +(100 * (1 - covered / cells)).toFixed(1),
    labelsVisible: labels.length, labelOverlaps: overlaps, labelsUnderHud: underHud, mismatchTextNodes: mismatch,
    textureMB: +([...window.__gl.tex.values()].reduce((a, b) => a + b, 0) / 1048576).toFixed(1), textures: window.__gl.tex.size,
    mapMB: +([...window.__gl.tex.entries()].filter(([t]) => window.__gl.data.has(t)).reduce((a, [, b]) => a + b, 0) / 1048576).toFixed(1),
    altitude: window.__frame ? +window.__frame.altitude.toFixed(4) : null,
  };
};

async function settle(page, ms = 15000) {
  const t0 = Date.now(); let prev = null, stable = 0;
  while (Date.now() - t0 < ms) {
    await page.waitForTimeout(400);
    const a = await page.evaluate(() => (window.__frame ? window.__frame.cameraDistance : 0));
    if (prev !== null && Math.abs(a - prev) / prev < 0.002) { if (++stable >= 3) break; } else stable = 0;
    prev = a;
  }
  await page.waitForTimeout(900); // label fades (300ms) and panel transitions
}

async function drawsPerFrame(page) {
  return page.evaluate(() => new Promise((res) => {
    let n = 0; const d0 = window.__gl.draws; const t0 = performance.now();
    const f = () => { if (++n >= 20) res({ draws: Math.round((window.__gl.draws - d0) / 20), msPerFrame: +((performance.now() - t0) / 20).toFixed(1) }); else requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }));
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const results = [];
  const errors = [];
  for (const [w, h] of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await ctx.addInitScript(INIT);
    const page = await ctx.newPage();
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|GPU stall/.test(m.text())) errors.push(`${w}x${h} [${m.type()}] ${m.text().slice(0, 200)}`); });
    page.on('pageerror', (e) => errors.push(`${w}x${h} [pageerror] ${e.message}`));
    await page.goto(base + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__frame && window.__frame.ready, null, { timeout: 30000 });
    await settle(page, 20000);
    for (const s of SHOTS) {
      if (s.key) await page.keyboard.press(s.key);
      else await page.evaluate((a) => window.__flyTo(...a), s.fly);
      await settle(page);
      const file = `${w}x${h}-${s.name}.jpg`;
      await page.screenshot({ path: `${outDir}/${file}`, type: 'jpeg', quality: 82 });
      const m = await page.evaluate(MEASURE);
      const perf = await drawsPerFrame(page);
      results.push({ viewport: `${w}x${h}`, shot: s.name, file, ...m, ...perf });
      console.log(`${w}x${h} ${s.name}: unobstructed ${m.unobstructedPct}% · surfaces ${m.surfaces.length} · labels ${m.labelsVisible} · overlaps ${m.labelOverlaps.length} · under HUD ${m.labelsUnderHud.length} · mismatch ${m.mismatchTextNodes} · draws ${perf.draws} · alt ${m.altitude}`);
    }
    await ctx.close();
  }
  fs.writeFileSync(`${outDir}/${label}-metrics.json`, JSON.stringify({ label, capturedAt: new Date().toISOString(), renderer: 'headless Chromium, SwiftShader (CPU)', results, consoleIssues: errors }, null, 2));
  console.log('console issues:', errors.length); errors.slice(0, 10).forEach((e) => console.log(e));
  // Acceptance check (redesign #4): after the redesign, no two visible globe labels may
  // intersect and none may sit under the HUD, in any role zone or at port scale.
  if (label !== 'before') {
    const bad = results.filter((r) => r.labelOverlaps.length || r.labelsUnderHud.length);
    bad.forEach((r) => console.log(`FAIL ${r.viewport} ${r.shot}: overlaps ${JSON.stringify(r.labelOverlaps)} under HUD ${JSON.stringify(r.labelsUnderHud)}`));
    if (bad.length || errors.length) process.exitCode = 1;
    else console.log('labels: no overlaps and none under the HUD in', results.length, 'views');
  }
  await browser.close();
})();
