/**
 * The storyboard: a plan turned into the exact steps the ghost cursor plays.
 *
 * Pure. Given the same brief it always produces the same steps, which is what makes a
 * run replayable and testable. Every `send` is preceded by an `approve` for the same
 * gate; the engine enforces that again at run time.
 */
import { CAPABILITY_LABEL, PROVIDER_BY_ID, type Capability } from '@/data/providers';
import type { ViewId } from '@/lib/routes';
import { DEMO_EXPORTER } from './compliance/rules';
import { evaluate, LICENCE_FLAG, type Rag } from './compliance/engine';
import { HS_HINT } from './localParser';
import { capacityLine, coverCapacity, match, type MatchQuery } from './matching';
import { describeUnits, plan as makePlan } from './planner';
import { featuredRecipient, PORTAL_GATES, type PortalKind } from './portals';
import type { ConnectorId } from './store';
import { T } from './targets';
import type { Answers, GateId, Plan, ProviderCategory, ShipmentIntent, StageId } from './types';

export interface Recipient {
  id: string;
  name: string;
  category: ProviderCategory;
  /** Trucks allocated, for a transporter. */
  units?: number;
}

export interface GateRequest {
  gate: GateId;
  stage: StageId;
  title: string;
  recipients: Recipient[];
  /** Exactly what leaves the platform. */
  shared: { label: string; value: string }[];
  /** What this party type does not get (data minimisation). */
  withheld: string[];
  rag: Rag;
  licenceFlag: boolean;
  costRange: { low: number; high: number; basis: string };
}

export type Step =
  | { kind: 'chapter'; stage: StageId; title: string }
  | { kind: 'navigate'; view: ViewId; target: string }
  | { kind: 'ensure'; target: string; value: string; label: string }
  | { kind: 'move'; target: string }
  | { kind: 'click'; target: string; label: string }
  | { kind: 'type'; target: string; text: string; label: string }
  | { kind: 'select'; target: string; value: string; label: string }
  | { kind: 'scroll'; target: string }
  | { kind: 'narrate'; text: string }
  | { kind: 'wait'; ms: number }
  | { kind: 'internal'; target: string; label: string }
  | { kind: 'approve'; gate: GateId; request: GateRequest }
  | { kind: 'send'; gate: GateId; request: GateRequest }
  /** Cut to the partner's own system as the request lands there (no-op if nothing was sent). */
  | { kind: 'portal'; gate: GateId; providerId: string; portal: PortalKind }
  /** Fetch the carrier's sailings for the lane (live, or labelled samples) and show them. */
  | { kind: 'sailings'; from: string; to: string }
  /** A connector at work after a gate's replies: checks before the trucks roll, or reading a partner's email. No-op if nothing came back. */
  | { kind: 'connector'; id: ConnectorId; gate: GateId };

export interface Script {
  /** The brief the script was built from, with the answers applied. */
  intent: ShipmentIntent;
  plan: Plan;
  steps: Step[];
  requests: Partial<Record<GateId, GateRequest>>;
}

const CATEGORY_NAME: Record<ShipmentIntent['cargoCategory'], string> = {
  general: 'general cargo',
  defence_military: 'defence / military (controlled)',
  explosives: 'explosives',
  hazardous: 'hazardous',
  perishable: 'perishable',
  pharma: 'pharma',
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function placeLine(p: { name: string; locode: string | null } | null) {
  return p ? `${p.name}${p.locode ? ` (${p.locode})` : ''}` : 'To be confirmed';
}

export function buildScript(intent: ShipmentIntent, answers: Answers = {}): Script {
  const plan = makePlan(intent, answers);
  const report = evaluate(intent, answers, { profile: DEMO_EXPORTER, drafted: new Set(['invoice', 'packing']) });
  const steps: Step[] = [];
  const requests: Script['requests'] = {};
  const units = plan.units;
  const trucks = units.kind === 'container20' ? units.count : 0;
  const unitLine = describeUnits(units);
  const weightLine = `${plan.tonnes.toLocaleString('en-IN')} t gross`;
  const ready = answers.readyDate ?? 'To be confirmed';
  const controlled = plan.controlled;
  const cargoForTrucks = controlled ? 'Controlled cargo, secure handling (details with the CHA)' : intent.commodity;
  const explosives = report.items.some((i) => i.rule.appliesWhen === 'explosives');
  const oog = units.kind === 'breakbulk';
  const hs = answers.equipmentType ? `${HS_HINT[answers.equipmentType]} (suggested, confirm with your CHA)` : 'To be confirmed with the CHA';
  const flag = (r: GateRequest['shared']) => (report.licenceFlag ? [...r, { label: 'Status', value: LICENCE_FLAG }] : r);

  const go = (view: ViewId) => steps.push({ kind: 'navigate', view, target: T.nav(view) });
  const chapter = (stage: StageId) => {
    const s = plan.stages.find((x) => x.id === stage);
    if (s) steps.push({ kind: 'chapter', stage, title: s.title });
    return !!s;
  };
  const gate = (request: GateRequest) => {
    requests[request.gate] = request;
    steps.push({ kind: 'click', target: T.partners.review, label: 'Review request' });
    steps.push({ kind: 'approve', gate: request.gate, request });
    steps.push({ kind: 'send', gate: request.gate, request });
    const portal = PORTAL_GATES[request.gate];
    const featured = featuredRecipient(request);
    if (portal && featured) steps.push({ kind: 'portal', gate: request.gate, providerId: featured.id, portal: portal.kind });
  };
  const pick = (ids: string[]) => ids.forEach((id) => steps.push({ kind: 'click', target: T.partners.select(id), label: PROVIDER_BY_ID[id].name }));
  const tab = (category: ProviderCategory, label: string) => steps.push({ kind: 'ensure', target: T.partners.tab, value: category, label });
  const need = (caps: Capability[]) => caps.forEach((c) => steps.push({ kind: 'select', target: T.partners.need, value: c, label: CAPABILITY_LABEL[c] }));
  const range = (ids: { id: string; n: number }[], basis: string) => ({
    low: sum(ids.map(({ id, n }) => PROVIDER_BY_ID[id].price.low * n)),
    high: sum(ids.map(({ id, n }) => PROVIDER_BY_ID[id].price.high * n)),
    basis,
  });

  /* 0 · Understand ------------------------------------------------------------------- */
  chapter('understand');
  steps.push({ kind: 'narrate', text: `Plan: ${plan.stages.length - 2} stages for ${plan.tonnes.toLocaleString('en-IN')} t of ${intent.commodity}, ${unitLine}. Anything that leaves the platform waits for your approval.` });

  /* 1 · Consignment ------------------------------------------------------------------ */
  chapter('consignment');
  go('shipments');
  steps.push({ kind: 'click', target: T.shipments.newConsignment, label: 'New consignment' });
  steps.push({ kind: 'type', target: T.consignment.commodity, text: intent.commodity, label: 'Commodity' });
  steps.push({ kind: 'select', target: T.consignment.category, value: intent.cargoCategory, label: `category: ${CATEGORY_NAME[intent.cargoCategory]}` });
  steps.push({ kind: 'type', target: T.consignment.tonnes, text: String(plan.tonnes), label: 'Tonnes' });
  steps.push({ kind: 'select', target: T.consignment.units, value: units.kind, label: unitLine });
  steps.push({ kind: 'type', target: T.consignment.origin, text: `${intent.origin?.name ?? ''} ${intent.origin?.kind ?? ''}`.trim(), label: 'Origin' });
  steps.push({ kind: 'type', target: T.consignment.destination, text: `${intent.destination?.name ?? ''}${intent.importPort ? ` via ${intent.importPort.name}` : ''}`, label: 'Destination' });
  steps.push({ kind: 'click', target: T.consignment.create, label: 'Create consignment' });
  steps.push({ kind: 'narrate', text: 'Consignment created. It is in Fleet Command and on the globe.' });

  /* 2 · Compliance ------------------------------------------------------------------- */
  chapter('compliance');
  go('documents');
  steps.push({ kind: 'ensure', target: T.documents.tab, value: 'compliance', label: 'Compliance' });
  steps.push({ kind: 'type', target: T.compliance.iec, text: DEMO_EXPORTER.iec, label: 'IEC' });
  steps.push({ kind: 'type', target: T.compliance.gstin, text: DEMO_EXPORTER.gstin, label: 'GSTIN' });
  steps.push({ kind: 'type', target: T.compliance.adCode, text: DEMO_EXPORTER.adCode, label: 'AD code' });
  steps.push({ kind: 'type', target: T.compliance.lut, text: DEMO_EXPORTER.lut, label: 'LUT' });
  steps.push({ kind: 'click', target: T.compliance.tally, label: 'Import invoice from Tally' });
  steps.push({ kind: 'narrate', text: 'Invoice imported from Tally: items, quantities and value are entered once, not typed again. The value goes only to the partners who need it.' });
  steps.push({ kind: 'click', target: T.compliance.drafts, label: 'Generate invoice & packing list drafts' });
  steps.push({ kind: 'scroll', target: T.compliance.summary });
  steps.push({
    kind: 'narrate',
    text: report.canBook
      ? 'Compliance: nothing blocking. Guidance only, confirm with your licensed customs broker.'
      : `Compliance is ${report.rag}: ${report.blocking.length} item${report.blocking.length === 1 ? '' : 's'} block dispatch (${report.blocking.map((b) => b.rule.title).join('; ')}). Requests for quotes can still go out, flagged "${LICENCE_FLAG}".`,
  });

  /* 3 · First mile ------------------------------------------------------------------- */
  const pol = intent.exportPort;
  const pod = intent.importPort;
  const originRegion = intent.origin?.region ?? '';
  if (chapter('first_mile')) {
    go('partners');
    tab('transporter', 'Transporters');
    steps.push({ kind: 'type', target: T.partners.from, text: `${intent.origin?.name ?? ''}, ${originRegion}`, label: 'From' });
    steps.push({ kind: 'type', target: T.partners.to, text: placeLine(pol), label: 'To' });
    const caps: Capability[] = [oog ? 'odc_trailer' : 'container_20ft', ...(explosives ? (['imdg_class1'] as Capability[]) : [])];
    need(caps);
    steps.push({ kind: 'type', target: T.partners.quantity, text: oog ? '1' : String(trucks), label: oog ? 'Consignment' : 'Trucks' });
    const q: MatchQuery = { categories: ['transporter'], covers: ['IN-GJ', 'IN-MH'], needs: caps, prefers: controlled ? ['secure_escort', 'gps_sealed'] : [] };
    const cover = coverCapacity(match(q), oog ? 8 : trucks);
    pick(cover.allocations.map((a) => a.provider.id));
    steps.push({ kind: 'narrate', text: `${capacityLine(cover)} (${cover.allocations.map((a) => a.units).join(' + ')}).` });
    gate({
      gate: 'first_mile',
      stage: 'first_mile',
      title: `First-mile transport: ${intent.origin?.name} → ${pol?.name}`,
      recipients: cover.allocations.map((a) => ({ id: a.provider.id, name: a.provider.name, category: 'transporter', units: a.units })),
      shared: flag([
        { label: 'Pickup', value: `${intent.origin?.name} ${intent.origin?.kind ?? ''}, ${originRegion}`.trim() },
        { label: 'Drop', value: placeLine(pol) },
        { label: 'Units', value: oog ? 'Out-of-gauge, specialised trailers' : `${trucks} × 20ft container trailer` },
        { label: 'Weight', value: oog ? weightLine : `${units.perUnitT ?? 20} t per unit` },
        { label: 'Cargo', value: cargoForTrucks },
        { label: 'Ready', value: ready },
      ]),
      withheld: ['Invoice value', 'Buyer and end user', 'HS code and licence details'],
      rag: report.rag,
      licenceFlag: report.licenceFlag,
      costRange: range(cover.allocations.map((a) => ({ id: a.provider.id, n: a.units })), 'per truck, indicative demo range'),
    });
    steps.push({ kind: 'connector', id: 'road_checks', gate: 'first_mile' });
  }

  /* 4 · Export customs --------------------------------------------------------------- */
  if (chapter('export_customs')) {
    tab('customs_broker', 'Customs brokers');
    steps.push({ kind: 'type', target: T.partners.from, text: placeLine(pol), label: 'Port' });
    const caps: Capability[] = ['export_clearance', ...(controlled ? (['defence_scomet'] as Capability[]) : []), 'aeo'];
    need(caps);
    const top = match({ categories: ['customs_broker'], covers: [pol?.locode ?? 'INNSA'], needs: caps }).slice(0, 2);
    pick(top.map((m) => m.provider.id));
    gate({
      gate: 'export_customs',
      stage: 'export_customs',
      title: `Export clearance at ${pol?.name}`,
      recipients: top.map((m) => ({ id: m.provider.id, name: m.provider.name, category: 'customs_broker' })),
      shared: flag([
        { label: 'Exporter', value: `${DEMO_EXPORTER.name} · IEC ${DEMO_EXPORTER.iec}` },
        { label: 'Commodity', value: intent.commodity },
        { label: 'HS code', value: hs },
        { label: 'Quantity', value: `${weightLine} · ${unitLine}` },
        { label: 'Port of export', value: placeLine(pol) },
        { label: 'Licences', value: report.blocking.length ? `${report.blocking.length} pending (listed in the request)` : 'None outstanding' },
      ]),
      withheld: ['Invoice value (shared once appointed)'],
      rag: report.rag,
      licenceFlag: report.licenceFlag,
      costRange: range(top.map((m) => ({ id: m.provider.id, n: 1 })), 'per shipment, both brokers, indicative demo range'),
    });
  }

  /* 5 · Ocean ------------------------------------------------------------------------ */
  if (chapter('ocean')) {
    const lane = `${pol?.locode ?? 'INNSA'}-${pod?.locode ?? 'FRLEH'}`;
    const caps: Capability[] = ['restricted_cargo', ...(explosives ? (['imdg_class1'] as Capability[]) : []), ...(oog ? (['breakbulk_roro'] as Capability[]) : [])];
    const ranked = match({ categories: ['forwarder', 'shipping_line'], covers: [lane], needs: controlled ? caps : caps.filter((c) => c !== 'restricted_cargo') });
    // Ask a carrier directly as well as forwarders: if no line made the top three, the best line takes the third place.
    const bestLine = ranked.find((m) => m.provider.category === 'shipping_line');
    const top3 = ranked.slice(0, 3);
    const top = bestLine && !top3.includes(bestLine) ? [...top3.slice(0, 2), bestLine] : top3;
    for (const category of ['forwarder', 'shipping_line'] as const) {
      const here = top.filter((m) => m.provider.category === category);
      if (!here.length) continue;
      tab(category, category === 'forwarder' ? 'Freight forwarders' : 'Shipping lines');
      steps.push({ kind: 'type', target: T.partners.from, text: placeLine(pol), label: 'Port of loading' });
      steps.push({ kind: 'type', target: T.partners.to, text: placeLine(pod), label: 'Port of discharge' });
      need(controlled ? caps : caps.filter((c) => c !== 'restricted_cargo'));
      pick(here.map((m) => m.provider.id));
    }
    if (pol?.locode && pod?.locode) steps.push({ kind: 'sailings', from: pol.locode, to: pod.locode });
    const lines = top.filter((m) => m.provider.category === 'shipping_line').length;
    const asked = lines === 1 && top.length > 1 ? `The ${top.length - lines} best forwarder${top.length - lines === 1 ? '' : 's'} and the best shipping line` : `Top ${top.length} by score`;
    steps.push({ kind: 'narrate', text: `${asked} for ${lane}. Replies will be ranked on cost, speed, carbon and reliability.` });
    gate({
      gate: 'ocean',
      stage: 'ocean',
      title: `Ocean freight RFQ: ${placeLine(pol)} → ${placeLine(pod)}`,
      recipients: top.map((m) => ({ id: m.provider.id, name: m.provider.name, category: m.provider.category })),
      shared: flag([
        { label: 'Lane', value: `${placeLine(pol)} → ${placeLine(pod)}` },
        { label: 'Equipment', value: unitLine },
        { label: 'Weight', value: weightLine },
        { label: 'Cargo class', value: controlled ? 'Restricted (export licence required)' : intent.commodity },
        { label: 'Ready', value: ready },
        { label: 'Incoterm', value: answers.incoterm ?? 'To be confirmed' },
      ]),
      withheld: ['Invoice value', 'End user'],
      rag: report.rag,
      licenceFlag: report.licenceFlag,
      costRange: range(top.map((m) => ({ id: m.provider.id, n: Math.max(1, trucks) })), `${oog ? 'shipment' : 'per container'}, across the three, indicative demo range`),
    });
    if (lines) steps.push({ kind: 'connector', id: 'email', gate: 'ocean' });
  }

  /* 6 · Destination ------------------------------------------------------------------ */
  if (chapter('destination')) {
    if (intent.services.includes('import_customs')) {
      tab('customs_broker', 'Customs brokers');
      steps.push({ kind: 'type', target: T.partners.from, text: placeLine(pod), label: 'Port' });
      const caps: Capability[] = ['import_clearance', ...(controlled ? (['defence_import'] as Capability[]) : [])];
      need(caps);
      const top = match({ categories: ['customs_broker'], covers: [pod?.locode ?? 'FRLEH'], needs: caps }).slice(0, 2);
      pick(top.map((m) => m.provider.id));
      gate({
        gate: 'import_customs',
        stage: 'destination',
        title: `Import clearance at ${pod?.name}`,
        recipients: top.map((m) => ({ id: m.provider.id, name: m.provider.name, category: 'customs_broker' })),
        shared: flag([
          { label: 'Commodity', value: intent.commodity },
          { label: 'HS code', value: hs },
          { label: 'Quantity', value: `${weightLine} · ${unitLine}` },
          { label: 'Port of discharge', value: placeLine(pod) },
          { label: 'Import authorisation', value: controlled ? 'Upload pending (held by the French importer)' : 'Not required' },
        ]),
        withheld: ['Invoice value (shared once appointed)'],
        rag: report.rag,
        licenceFlag: report.licenceFlag,
        costRange: range(top.map((m) => ({ id: m.provider.id, n: 1 })), 'per shipment, both brokers, indicative demo range'),
      });
    }
    if (intent.services.includes('on_carriage') && plan.onCarriage) {
      const barge = plan.onCarriage === 'inland_waterway_seine';
      steps.push({ kind: 'select', target: T.partners.onCarriageMode, value: plan.onCarriage, label: barge ? 'Barge (Seine)' : 'Road' });
      if (!answers.onCarriage && !intent.onCarriage?.chosen) steps.push({ kind: 'narrate', text: `You did not choose how to reach ${intent.destination?.name}; showing ${barge ? 'barge on the Seine' : 'road'}. Switch with the toggle any time.` });
      tab(barge ? 'barge' : 'transporter', barge ? 'Barge operators' : 'Transporters');
      steps.push({ kind: 'type', target: T.partners.from, text: placeLine(pod), label: 'From' });
      steps.push({ kind: 'type', target: T.partners.to, text: `${intent.destination?.name}, ${intent.destination?.region ?? ''}`, label: 'To' });
      const caps: Capability[] = barge ? ['barge'] : [oog ? 'odc_trailer' : 'container_20ft'];
      need(caps);
      const found = match({ categories: [barge ? 'barge' : 'transporter'], covers: ['FR-NOR', 'FR-IDF'], needs: caps, prefers: controlled ? ['secure', 'secure_escort'] : [] });
      const chosen = barge ? found.slice(0, 1).map((m) => ({ id: m.provider.id, n: 1 })) : coverCapacity(found, trucks || 8).allocations.map((a) => ({ id: a.provider.id, n: a.units }));
      pick(chosen.map((c) => c.id));
      gate({
        gate: 'on_carriage',
        stage: 'destination',
        title: `On-carriage ${pod?.name} → ${intent.destination?.name} by ${barge ? 'barge (Seine)' : 'road'}`,
        recipients: chosen.map((c) => ({ id: c.id, name: PROVIDER_BY_ID[c.id].name, category: PROVIDER_BY_ID[c.id].category, units: barge ? undefined : c.n })),
        shared: flag([
          { label: 'From', value: placeLine(pod) },
          { label: 'To', value: intent.warehousing ? `${intent.warehousing.region}, secure warehouse` : `${intent.destination?.name}` },
          { label: 'Units', value: unitLine },
          { label: 'Weight', value: weightLine },
          { label: 'Cargo', value: cargoForTrucks },
        ]),
        withheld: ['Invoice value', 'Buyer and end user', 'HS code and licence details'],
        rag: report.rag,
        licenceFlag: report.licenceFlag,
        costRange: range(chosen, barge ? 'per barge, indicative demo range' : 'per truck, indicative demo range'),
      });
    }
  }

  /* 7 · Warehousing ------------------------------------------------------------------ */
  if (chapter('warehousing')) {
    tab('warehouse', 'Warehouses');
    steps.push({ kind: 'type', target: T.partners.to, text: intent.warehousing?.region ?? 'Destination region', label: 'Region' });
    const caps: Capability[] = controlled ? ['secure', 'bonded'] : ['bonded'];
    need(caps);
    steps.push({ kind: 'type', target: T.partners.quantity, text: String(plan.tonnes), label: 'Tonnes' });
    const top = match({ categories: ['warehouse'], covers: ['FR-IDF'], needs: caps, minCapacity: plan.tonnes }).slice(0, 2);
    pick(top.map((m) => m.provider.id));
    const months = Math.max(1, Math.ceil((intent.warehousing?.durationDays ?? answers.warehouseDays ?? 30) / 30));
    gate({
      gate: 'warehousing',
      stage: 'warehousing',
      title: `Secure storage, ${intent.warehousing?.region ?? 'destination'}`,
      recipients: top.map((m) => ({ id: m.provider.id, name: m.provider.name, category: 'warehouse' })),
      shared: flag([
        { label: 'Space', value: `${weightLine} · ${unitLine}` },
        { label: 'Requirements', value: caps.map((c) => (c === 'secure' ? 'Secure' : 'Bonded')).join(' + ') },
        { label: 'Duration', value: intent.warehousing?.durationDays ? `${intent.warehousing.durationDays} days` : 'To be confirmed (priced per month)' },
        { label: 'Near', value: intent.warehousing?.nearFactory ? 'The consignee’s factory' : intent.warehousing?.region ?? '' },
      ]),
      withheld: ['Invoice value', 'Buyer and end user'],
      rag: report.rag,
      licenceFlag: report.licenceFlag,
      costRange: range(top.slice(0, 1).map((m) => ({ id: m.provider.id, n: plan.tonnes * months })), `per tonne-month × ${months} month${months === 1 ? '' : 's'}, indicative demo range`),
    });
  }

  /* 8 · Wrap-up ---------------------------------------------------------------------- */
  chapter('wrap_up');
  go('tower');
  steps.push({ kind: 'internal', target: T.tower.track, label: 'Fly the route' });
  steps.push({
    kind: 'narrate',
    text: report.canBook ? 'All requests are out. Book once you have the replies you want.' : `Requests are out. Booking and dispatch stay disabled until ${report.blocking.length} blocking item${report.blocking.length === 1 ? '' : 's'} clear.`,
  });
  steps.push({ kind: 'internal', target: T.summary.open, label: 'Mission summary' });

  return { intent, plan, steps, requests };
}

/** Every send must follow an approve with the same gate. Returns the offending index, or -1. */
export function firstUngatedSend(steps: Step[]): number {
  const approved = new Set<GateId>();
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.kind === 'approve') approved.add(s.gate);
    if (s.kind === 'send' && !approved.has(s.gate)) return i;
  }
  return -1;
}
