import { describe, expect, it } from 'vitest';
import { PROVIDERS } from '@/data/providers';
import { evaluate } from './compliance/engine';
import { DEMO_EXPORTER } from './compliance/rules';
import { EXAMPLES, GOLDEN_INTENT, GOLDEN_TEXT } from './golden';
import { applyAnswers, comparable, localParse, parseQuantity } from './localParser';
import { capacityLine, coverCapacity, match } from './matching';
import { plan, questions } from './planner';
import { buildScript, firstUngatedSend } from './script';
import { T } from './targets';
import { GATE_IDS, ShipmentIntentSchema } from './types';

describe('localParser', () => {
  it('parses the golden sentence exactly', () => {
    expect(localParse(GOLDEN_TEXT)).toEqual(GOLDEN_INTENT);
  });
  it('produces schema-valid output for every example', () => {
    for (const t of EXAMPLES) expect(ShipmentIntentSchema.safeParse(localParse(t)).success).toBe(true);
  });
  it('reads units: t, tons, tonnes, MT, kg', () => {
    expect(parseQuantity('1000 tons')).toBe(1000);
    expect(parseQuantity('12.5 tonnes')).toBe(12.5);
    expect(parseQuantity('3 MT of rice')).toBe(3);
    expect(parseQuantity('40,000 kg')).toBe(40);
    expect(parseQuantity('800kgs')).toBe(0.8);
    expect(parseQuantity('no number here')).toBeNull();
  });
  it('handles variants of the golden sentence', () => {
    const a = localParse('Export 1,000 tonnes of military equipment from my Rajkot warehouse to Mumbai port and then by sea to Paris, France. Store it near the factory for 60 days.');
    expect(a.cargoCategory).toBe('defence_military');
    expect(a.quantity?.value).toBe(1000);
    expect(a.origin?.name).toBe('Rajkot');
    expect(a.exportPort?.locode).toBe('INNSA');
    expect(a.importPort?.locode).toBe('FRLEH');
    expect(a.mainMode).toBe('sea');
    expect(a.warehousing?.durationDays).toBe(60);
    expect(a.missing).not.toContain('warehouseDuration');
    const b = localParse('I want to export 1000000 kg of defense equipment to Paris France by sea from Rajkot warehouse via Nhava Sheva port');
    expect(b.quantity?.value).toBe(1000);
    expect(b.exportPort).toMatchObject({ locode: 'INNSA', assumed: false });
  });
  it('maps commodity keywords to categories', () => {
    expect(localParse('export 10 t of ammunition to paris by sea').cargoCategory).toBe('defence_military');
    expect(localParse('export 10 t of fresh mangoes to paris by air').cargoCategory).toBe('perishable');
    expect(localParse('export 10 t of auto parts to hamburg by sea').cargoCategory).toBe('general');
  });
  it('folds answers in the same way for either parser path', () => {
    const a = applyAnswers(GOLDEN_INTENT, { equipmentType: 'vehicles', cargoForm: 'container', containsExplosives: false, incoterm: 'FOB', onCarriage: 'road' });
    expect(a.missing).toEqual(['readyDate', 'buyerAndEndUser', 'warehouseDuration']);
    expect(a.onCarriage?.chosen).toBe('road');
    expect(comparable(a)).toEqual(comparable(applyAnswers(localParse(GOLDEN_TEXT), { equipmentType: 'vehicles', cargoForm: 'container', containsExplosives: false, incoterm: 'FOB', onCarriage: 'road' })));
  });
});

describe('planner', () => {
  it('needs 50 × 20ft for 1000 t', () => {
    const p = plan(GOLDEN_INTENT);
    expect(p.units).toEqual({ kind: 'container20', count: 50, perUnitT: 20 });
    expect(p.controlled).toBe(true);
  });
  it('switches to break-bulk when out of gauge', () => {
    expect(plan(GOLDEN_INTENT, { cargoForm: 'out_of_gauge' }).units.kind).toBe('breakbulk');
  });
  it('lists the stages in order', () => {
    expect(plan(GOLDEN_INTENT).stages.map((s) => s.id)).toEqual(['understand', 'consignment', 'compliance', 'first_mile', 'export_customs', 'ocean', 'destination', 'warehousing', 'wrap_up']);
    expect(plan(GOLDEN_INTENT).stages.find((s) => s.id === 'destination')?.gates).toEqual(['import_customs', 'on_carriage']);
  });
  it('asks at most four follow-ups, equipment type first', () => {
    const q = questions(GOLDEN_INTENT);
    expect(q.length).toBeLessThanOrEqual(4);
    expect(q.map((x) => x.id)).toEqual(['equipmentType', 'cargoForm', 'containsExplosives', 'readyIncoterm']);
    expect(q[0].chips.every((c) => /confirm with your CHA/.test(c.hint ?? ''))).toBe(true);
  });
});

describe('compliance', () => {
  const r = evaluate(GOLDEN_INTENT, {}, { profile: DEMO_EXPORTER, drafted: new Set(['invoice', 'packing']) });
  it('blocks dispatch on the defence licences, not on profile fields', () => {
    expect(r.rag).toBe('red');
    expect(r.canBook).toBe(false);
    expect(r.blocking.map((b) => b.rule.id).sort()).toEqual(['dps', 'euc', 'fr-import', 'scomet']);
    expect(r.licenceFlag).toBe(true);
  });
  it('never shows a licence number: licences stay upload pending', () => {
    for (const id of ['scomet', 'euc', 'fr-import']) expect(r.items.find((i) => i.rule.id === id)?.display).toBe('Upload pending');
  });
  it('adds Class 1 rules for explosives and ODC rules out of gauge', () => {
    const ids = evaluate(GOLDEN_INTENT, { containsExplosives: true, cargoForm: 'out_of_gauge' }).items.map((i) => i.rule.id);
    expect(ids).toEqual(expect.arrayContaining(['imdg', 'peso', 'port-dg', 'class1-carrier', 'survey', 'odc', 'bb']));
  });
  it('clears when documents are uploaded', () => {
    const all = evaluate(GOLDEN_INTENT, {}, { profile: DEMO_EXPORTER, drafted: new Set(['invoice', 'packing']), uploaded: new Set(['scomet', 'euc', 'dps', 'fr-import']) });
    expect(all.canBook).toBe(true);
  });
  it('treats general cargo to the EU as amber at worst', () => {
    const g = evaluate(localParse(EXAMPLES[1]), {}, { profile: DEMO_EXPORTER, drafted: new Set(['invoice', 'packing']) });
    expect(g.canBook).toBe(true);
    expect(g.rag).toBe('amber');
  });
});

describe('providers and matching', () => {
  it('has 40–60 fictional providers across six categories', () => {
    expect(PROVIDERS.length).toBeGreaterThanOrEqual(40);
    expect(PROVIDERS.length).toBeLessThanOrEqual(60);
    expect(new Set(PROVIDERS.map((p) => p.category)).size).toBe(6);
    expect(new Set(PROVIDERS.map((p) => p.id)).size).toBe(PROVIDERS.length);
    expect(PROVIDERS.filter((p) => p.kind === 'driver').every((p) => /DEMO/.test(p.vehicleNo ?? ''))).toBe(true);
  });
  it('filters hard, then ranks', () => {
    const m = match({ categories: ['customs_broker'], covers: ['INNSA'], needs: ['export_clearance', 'defence_scomet', 'aeo'] });
    expect(m.length).toBeGreaterThanOrEqual(2);
    expect(m.every((x) => x.provider.capabilities.includes('defence_scomet'))).toBe(true);
    expect([...m].sort((a, b) => b.score - a.score)).toEqual(m);
  });
  it('explains a match from data only', () => {
    const [top] = match({ categories: ['transporter'], covers: ['IN-GJ', 'IN-MH'], needs: ['container_20ft'] });
    expect(top.why).toContain(`${top.provider.onTimePct}% on time`);
  });
  it('covers 50 trucks exactly, fleets first', () => {
    const m = match({ categories: ['transporter'], covers: ['IN-GJ', 'IN-MH'], needs: ['container_20ft'], prefers: ['secure_escort', 'gps_sealed'] });
    const c = coverCapacity(m, 50);
    expect(c.covered).toBe(50);
    expect(c.allocations.map((a) => a.units)).toEqual([20, 18, 12]);
    expect(capacityLine(c)).toBe('Selected capacity: 50 / 50 trucks');
  });
});

describe('script', () => {
  const s = buildScript(GOLDEN_INTENT);
  it('precedes every send with an approve for the same gate', () => {
    expect(firstUngatedSend(s.steps)).toBe(-1);
    const sends = s.steps.filter((x) => x.kind === 'send');
    expect(sends.map((x) => x.kind === 'send' && x.gate)).toEqual([...GATE_IDS]);
  });
  it('detects a send without its approve', () => {
    const bad = s.steps.filter((x) => !(x.kind === 'approve' && x.gate === 'ocean'));
    expect(firstUngatedSend(bad)).toBeGreaterThan(-1);
  });
  it('keeps invoice value and buyer away from transporters', () => {
    const fm = s.requests.first_mile!;
    expect(fm.withheld).toEqual(expect.arrayContaining(['Invoice value', 'Buyer and end user']));
    expect(JSON.stringify(fm.shared)).not.toMatch(/defence|invoice value/i);
    expect(fm.recipients.reduce((a, r) => a + (r.units ?? 0), 0)).toBe(50);
  });
  it('flags RFQs as subject to licence while blocking items are open', () => {
    for (const r of Object.values(s.requests)) expect(r!.shared).toContainEqual({ label: 'Status', value: 'Subject to export licence' });
  });
  it('asks the top three for ocean freight', () => {
    expect(s.requests.ocean!.recipients).toHaveLength(3);
  });
  it('asks a shipping line directly as well as the two best forwarders', () => {
    const r = s.requests.ocean!.recipients;
    expect(r.filter((x) => x.category === 'forwarder')).toHaveLength(2);
    expect(r.find((x) => x.category === 'shipping_line')?.id).toBe('sl-orion');
  });
  it('cuts to the partner’s own system right after the transporter, broker and ocean sends', () => {
    const at = s.steps.flatMap((x, i) => (x.kind === 'portal' ? [i] : []));
    expect(at.map((i) => s.steps[i])).toEqual([
      { kind: 'portal', gate: 'first_mile', providerId: 'tr-kathiawar', portal: 'road' },
      { kind: 'portal', gate: 'export_customs', providerId: 'cb-arvind', portal: 'customs' },
      { kind: 'portal', gate: 'ocean', providerId: 'sl-orion', portal: 'ocean' },
    ]);
    for (const i of at) expect(s.steps[i - 1]).toMatchObject({ kind: 'send', gate: (s.steps[i] as { gate: string }).gate });
  });
  it('imports the invoice from Tally before the drafts are generated', () => {
    const tally = s.steps.findIndex((x) => x.kind === 'click' && x.target === T.compliance.tally);
    const drafts = s.steps.findIndex((x) => x.kind === 'click' && x.target === T.compliance.drafts);
    expect(tally).toBeGreaterThan(-1);
    expect(tally).toBeLessThan(drafts);
  });
  it('runs the connectors where they belong: checks after the trucks, sailings before the ocean gate, the email after it', () => {
    const at = (pred: (x: (typeof s.steps)[number]) => boolean) => s.steps.findIndex(pred);
    const road = at((x) => x.kind === 'connector' && x.id === 'road_checks');
    const sailings = at((x) => x.kind === 'sailings');
    const email = at((x) => x.kind === 'connector' && x.id === 'email');
    expect(s.steps[road - 1]).toMatchObject({ kind: 'portal', gate: 'first_mile' });
    expect(s.steps[sailings]).toEqual({ kind: 'sailings', from: 'INNSA', to: 'FRLEH' });
    expect(sailings).toBeLessThan(at((x) => x.kind === 'approve' && x.gate === 'ocean'));
    expect(s.steps[email - 1]).toMatchObject({ kind: 'portal', gate: 'ocean' });
  });
  it('is deterministic', () => {
    expect(buildScript(GOLDEN_INTENT)).toEqual(s);
  });
});
