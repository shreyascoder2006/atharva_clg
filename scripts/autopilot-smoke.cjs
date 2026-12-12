/**
 * Autopilot smoke test (Playwright). Run with the dev server up:
 *
 *   npm run dev
 *   npm run smoke:autopilot            # or: node scripts/autopilot-smoke.cjs http://127.0.0.1:5173
 *
 * Run 1 plays /?autopilot=demo&speed=8 (SPEED=1 for real time) and approves every gate;
 * the transporter's, the customs broker's and the shipping line's own portals must open
 * after their sends, the invoice must come in from Tally, the sailings card must show
 * (live or labelled sample), and the truck-check and carrier-email connectors must run.
 * Run 2 replays the same brief and skips the transporter gate: zero transporter
 * requests may go out, and no transporter portal or truck check may open. A screenshot
 * is saved at every gate, at each portal's reply, each connector and each summary.
 * Exits non-zero on any failure.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://127.0.0.1:5173';
const SPEED = process.env.SPEED || '8';
const OUT = path.resolve(process.argv[3] || 'test-results/autopilot');
const GATE = '[data-gate]:not([data-decided])';
const EXPECTED = ['first_mile', 'export_customs', 'ocean', 'import_customs', 'on_carriage', 'warehousing'];
const TRANSPORTERS = /Kathiawar|Girline|Sabar|Konkanpath|Heavy Axle|Sentinel|Tapi Valley|owner-driver/;

function check(ok, msg) {
  if (!ok) throw new Error(`FAILED: ${msg}`);
  console.log(`ok · ${msg}`);
}

/** Screenshot once per name. */
async function once(page, name, settle = 250) {
  const shot = path.join(OUT, `${name}.png`);
  if (fs.existsSync(shot)) return;
  await page.waitForTimeout(settle);
  await page.screenshot({ path: shot });
}

async function play(page, decide, tag, portals = [], extras = { connectors: [], tally: false, sailings: null }) {
  const seen = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 1_200_000) {
    const connector = await page.$('[data-testid="connector-window"]');
    if (connector) {
      const id = await connector.getAttribute('data-connector');
      if (!extras.connectors.includes(id)) extras.connectors.push(id);
      if ((await connector.getAttribute('data-phase')) === 'done') await once(page, `${tag}-connector-${id}`);
    }
    if (!extras.tally && (await page.$('[data-testid="tally-invoice"]'))) {
      extras.tally = true;
      await once(page, `${tag}-tally-invoice`, 150);
    }
    const sailings = await page.$('[data-testid="sailings-card"]:not([data-source="loading"])');
    if (sailings && !extras.sailings) {
      extras.sailings = await sailings.getAttribute('data-source');
      await once(page, `${tag}-sailings`, 150);
    }
    const portal = await page.$('[data-testid="partner-portal"]');
    if (portal) {
      const kind = await portal.getAttribute('data-kind');
      if (!portals.includes(kind)) portals.push(kind);
      const shot = path.join(OUT, `${tag}-portal-${kind}.png`);
      if ((await portal.getAttribute('data-phase')) === 'reply' && !fs.existsSync(shot)) {
        await page.waitForTimeout(320); // the reply scrolls into view; the window stays ~0.6 s at speed 8
        await page.screenshot({ path: shot });
      }
    }
    const gate = await page.$(GATE);
    if (gate) {
      const id = await gate.getAttribute('data-gate');
      seen.push(id);
      await page.waitForTimeout(350); // let the card settle for the screenshot
      await page.screenshot({ path: path.join(OUT, `${tag}-gate-${seen.length}-${id}.png`) });
      await page.click(`${GATE} [data-action="${decide(id)}"]`);
      continue;
    }
    if (await page.$('[data-testid="mission-summary"]')) return seen;
    const alert = await page.$('[role="alert"]');
    if (alert) throw new Error(`${tag}: run paused: ${await alert.innerText()}`);
    await page.waitForTimeout(150);
  }
  throw new Error(`${tag}: timed out after gates ${seen.join(', ')}`);
}

/** "Sent to …" lines in the mission log, i.e. what actually left the platform. */
async function sentLines(page) {
  const log = await page.innerText('[data-testid="mission-log"]');
  return log.split('\n').filter((l) => /^Sent to /.test(l.trim()));
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/-(portal|connector|tally|sailings)/.test(f)) fs.rmSync(path.join(OUT, f));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${BASE}/?autopilot=demo&speed=${SPEED}`);
    check(await page.waitForSelector('[data-testid="demo-badge"]', { timeout: 10_000 }).then(() => true), 'demo badge "Demo network: simulated partners" is shown');

    const portals1 = [];
    const extras1 = { connectors: [], tally: false, sailings: null };
    const run1 = await play(page, () => 'approve', 'run1', portals1, extras1);
    check(JSON.stringify(run1) === JSON.stringify(EXPECTED), `run 1 stops at all six gates in order (${run1.join(', ')})`);
    check(JSON.stringify(portals1) === JSON.stringify(['road', 'customs', 'ocean']), `run 1 opens the transporter's, the broker's and the shipping line's own portals (${portals1.join(', ')})`);
    check(!(await page.$('[data-testid="partner-portal"]')), 'partner portals close when their part of the story ends');
    check(extras1.tally, 'the invoice is imported from Tally (the preview is shown)');
    check(extras1.sailings === 'sample' || extras1.sailings === 'live', `the sailings card shows ${extras1.sailings ?? 'nothing'} sailings, labelled`);
    check(JSON.stringify(extras1.connectors) === JSON.stringify(['road_checks', 'email']), `the truck checks and the carrier email connectors run (${extras1.connectors.join(', ')})`);
    check(!(await page.$('[data-testid="connector-window"]')), 'connector windows close when their part of the story ends');
    await page.waitForTimeout(2500); // let the last simulated replies land
    await page.screenshot({ path: path.join(OUT, 'run1-summary.png') });
    const sent1 = await sentLines(page);
    check(sent1.length === 6, 'run 1 sends exactly one request batch per approved gate');
    const ocean1 = sent1.find((l) => /Orion Meridional Line/.test(l)) ?? '';
    check(/^Sent to 3 partners:/.test(ocean1.trim()), `the ocean RFQ goes to two forwarders and the shipping line together (${ocean1.trim() || 'not sent'})`);
    const connectorsText = await page.innerText('[data-testid="connector-summary"]');
    check(/Invoice · Tally/.test(connectorsText) && /Shipping bill/.test(connectorsText) && /Booking email/.test(connectorsText), 'the summary lists the connectors the run used');
    check(await page.isDisabled('[data-testid="mission-summary"] [data-action="book"]'), 'Book stays disabled while blocking items are open');
    check(await page.isDisabled('[data-testid="mission-summary"] [data-action="dispatch"]'), 'Dispatch stays disabled while blocking items are open');

    await page.click('[aria-label="Close summary"]');
    await page.click('text=Run again');
    const portals2 = [];
    const extras2 = { connectors: [], tally: false, sailings: null };
    const run2 = await play(page, (id) => (id === 'first_mile' ? 'skip' : 'approve'), 'run2', portals2, extras2);
    check(run2[0] === 'first_mile', 'run 2 reaches the transporter gate first');
    check(!portals2.includes('road'), 'run 2 opens no transporter portal (nothing was sent to them)');
    check(!extras2.connectors.includes('road_checks'), 'run 2 runs no truck checks (no transporter accepted)');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, 'run2-summary.png') });
    const sent2 = await sentLines(page);
    check(sent2.length === 5, 'run 2 sends five batches (the skipped gate sends none)');
    check(!sent2.some((l) => TRANSPORTERS.test(l)), 'run 2 sends zero transporter requests');
    const summary = await page.innerText('[data-testid="mission-summary"]');
    check(/Transporters\s+Skipped, nothing sent/.test(summary), 'summary records the transporter gate as skipped');
    check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    console.log(`\nScreenshots: ${OUT}`);
  } catch (e) {
    await page.screenshot({ path: path.join(OUT, 'failure.png') }).catch(() => {});
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
