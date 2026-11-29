// Extra after-shots for the redesign's acceptance checks (docs/redesign/after/extra-*.jpg):
// orbit views of the Pacific, the Americas, Australia and the north pole (corridors,
// dateline and pole artefacts), the real sun now and 12 hours on, and the photo-to-detail
// hand-off altitude over JNPT. Needs the dev server (dev-only camera hooks).
// usage: node scripts/redesign-extras.cjs http://localhost:5173 docs/redesign/after
const { chromium } = require('playwright');
const [base, out] = process.argv.slice(2);

const settle = async (p, ms = 20000) => {
  let prev = null;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await p.waitForTimeout(500);
    const d = await p.evaluate(() => window.__frame.cameraDistance);
    if (prev !== null && Math.abs(d - prev) / prev < 0.002) break;
    prev = d;
  }
  await p.waitForTimeout(1500);
};
const view = (p, cam, camR) =>
  p.evaluate(([c, r]) => {
    const st = window.__shipment.getState();
    window.__shipment.setState({ focus: { shipmentId: 'view', routeId: 'none', cam: c, camR: r, nonce: (st.focus?.nonce ?? 0) + 1 } });
  }, [cam, camR]);

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${base}/`);
  await p.waitForFunction(() => window.__frame && window.__frame.ready, null, { timeout: 60000 });
  await p.waitForTimeout(15000);
  const shot = (name) => p.screenshot({ path: `${out}/extra-${name}.jpg`, type: 'jpeg', quality: 84 });

  for (const [name, cam] of [['pacific', [18, -150]], ['americas', [5, -75]], ['australia', [-25, 128]], ['north-pole', [78, 40]]]) {
    await view(p, cam, 3.4);
    await settle(p);
    await shot(name);
  }
  // Real sun: now, then 12 hours into the forecast (the terminator sweeps across).
  await p.keyboard.press('1');
  await settle(p);
  await p.evaluate(() => window.__shipment.getState().setRealSun(true));
  await p.waitForTimeout(4000);
  await shot('realsun-now');
  await p.evaluate(() => window.__shipment.getState().scrub(window.__shipment.getState().nowH + 12));
  await p.waitForTimeout(4000);
  await shot('realsun-plus12h');
  await p.evaluate(() => {
    const s = window.__shipment.getState();
    s.scrub(null);
    s.setRealSun(false);
  });
  // The hand-off band over JNPT: photo above, mask-driven detail below.
  await p.evaluate(() => window.__flyTo(18.95, 72.96, 0.09, 30));
  await settle(p);
  await shot('handoff-0.09');
  console.log('console issues', errors.length, errors.slice(0, 5));
  await b.close();
})();
