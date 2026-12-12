/**
 * The customs broker's side of export clearance: a shipping bill drafted by the
 * platform, which the appointed broker checks, signs with their digital signature and
 * files on ICEGATE themselves.
 *
 * ICEGATE publishes a JSON filing API for bills of entry and shipping bills (an API
 * contract for fresh and amendment filing, and the "SB CACHE01" JSON schema), but only a
 * registered filer with a Class 3 digital signature may use it. So the platform does what
 * it can do lawfully: prepare a complete, checked draft and hand it to the broker. The
 * draft is grouped the way a shipping bill is (header, exporter, invoice, items, scheme,
 * licences); `platformJson` is our own structure, to be mapped field by field to SB
 * CACHE01 once the schema is added to the repository. Filing and the SB number are
 * simulated, and held while any licence that blocks dispatch is open.
 *
 * Pure: built from the brief, the compliance report, the imported invoice and the request.
 */
import { PROVIDER_BY_ID } from '@/data/providers';
import { evaluate } from '../compliance/engine';
import { DEMO_EXPORTER } from '../compliance/rules';
import { HS_HINT } from '../localParser';
import type { PortalField, PortalStep } from '../portals';
import type { GateRequest } from '../script';
import type { OutboundRequest } from '../store';
import { hashSeed, rng } from '../transport';
import type { Answers, ShipmentIntent } from '../types';
import { invoiceMoney, type ImportedInvoice } from './tally';

export interface SbSection {
  title: string;
  fields: PortalField[];
}

export interface SbDocument {
  name: string;
  source: string;
  state: 'attached' | 'pending';
}

export interface ShippingBillView {
  ref: string;
  status: 'new' | 'reviewing' | 'accepted' | 'declined';
  broker: string;
  brokerLicence: string;
  portCode: string;
  sections: SbSection[];
  documents: SbDocument[];
  steps: PortalStep[];
  filing: 'not_started' | 'held' | 'filed';
  heldReason: string | null;
  /** Simulated, only once filed. */
  sbNumber: string | null;
  leo: string | null;
  platformJson: Record<string, unknown>;
  licenceFlag: boolean;
}

/** ICEGATE location codes for the demo's ports: the UN/LOCODE plus the site digit. */
export const PORT_CODE: Record<string, string> = { INNSA: 'INNSA1', INMUN: 'INMUN1', INPAV: 'INPAV1', INBOM: 'INBOM1' };

const shared = (label: string, value: string): PortalField => ({ label, value, state: 'shared' });
const withheld = (label: string, value = 'Released when you are appointed'): PortalField => ({ label, value, state: 'withheld' });
const pending = (label: string, value: string): PortalField => ({ label, value, state: 'pending' });

export function brokerLicence(providerId: string): string {
  return `DEMO-CB-${String(hashSeed(`cb:${providerId}`) % 9000 + 1000)}`;
}

export function shippingBillView(opts: {
  record: OutboundRequest;
  request: GateRequest | null;
  intent: ShipmentIntent;
  answers: Answers;
  invoice: ImportedInvoice | null;
  phase: 'inbox' | 'detail' | 'reply';
  now: number;
}): ShippingBillView {
  const { record, request, intent, answers, invoice, phase, now } = opts;
  const report = evaluate(intent, answers, { profile: DEMO_EXPORTER, drafted: new Set(['invoice', 'packing']) });
  const licenceFlag = request?.licenceFlag ?? report.licenceFlag;
  const status: ShippingBillView['status'] = phase === 'inbox' ? 'new' : phase === 'detail' || record.status === 'sent' ? 'reviewing' : record.status === 'declined' ? 'declined' : 'accepted';
  const pol = intent.exportPort;
  const portCode = PORT_CODE[pol?.locode ?? ''] ?? (pol?.locode ? `${pol.locode}1` : 'To be confirmed');
  const hs = invoice?.lines.find((l) => l.hsn)?.hsn ?? (answers.equipmentType ? `${HS_HINT[answers.equipmentType]} (suggested)` : null);
  const invoiceShared = request ? !request.withheld.some((w) => /invoice value/i.test(w)) : false;
  const blockingDocs = report.blocking.filter((b) => b.rule.document?.kind === 'upload');

  const sections: SbSection[] = [
    {
      title: 'Header',
      fields: [shared('Port of export', `${portCode} · ${pol?.name ?? ''}`), shared('Type', 'Shipping bill for export · duty-free goods'), shared('Mode', 'Sea · containerised'), shared('Port of discharge', `${intent.importPort?.locode ?? ''} · ${intent.importPort?.name ?? 'To be confirmed'}`), shared('Country of destination', intent.destination?.country ?? '—')],
    },
    {
      title: 'Exporter',
      fields: [shared('Name', DEMO_EXPORTER.name), shared('IEC', DEMO_EXPORTER.iec), shared('GSTIN', DEMO_EXPORTER.gstin), shared('AD code', DEMO_EXPORTER.adCode)],
    },
    {
      title: 'Invoice',
      fields: invoice
        ? [
            shared('Number and date', `${invoice.voucherNo} · ${invoice.date}`),
            shared('Incoterm', answers.incoterm ?? 'To be confirmed'),
            invoiceShared ? shared('Value', `${invoiceMoney(invoice, invoice.total)} ${invoice.currency}`) : withheld('Value'),
            invoiceShared ? shared('Consignee', `${invoice.buyer}${invoice.buyerCountry ? `, ${invoice.buyerCountry}` : ''}`) : withheld('Consignee'),
          ]
        : [pending('Invoice', 'Import it from Tally to fill this section'), shared('Incoterm', answers.incoterm ?? 'To be confirmed')],
    },
    {
      title: 'Items',
      fields: invoice
        ? invoice.lines.map((l, i) => shared(`Item ${i + 1}`, `${l.name} · ${l.quantity.toLocaleString('en-IN')} ${l.unit} · HS ${l.hsn ?? hs ?? 'to be classified by you'}`))
        : [shared('Goods', `${intent.commodity} · HS ${hs ?? 'to be classified by you'}`)],
    },
    {
      title: 'Scheme and tax',
      fields: [shared('IGST', `Not paid · export under LUT ${DEMO_EXPORTER.lut}`), pending('Export incentive', 'Your call (RoDTEP or none)')],
    },
    {
      title: 'Licences',
      fields: blockingDocs.length ? blockingDocs.map((b) => pending(b.rule.title, 'Upload pending')) : [shared('Licences', 'None required')],
    },
  ];

  const documents: SbDocument[] = [
    { name: 'Commercial invoice', source: invoice ? `Imported from Tally (${invoice.voucherNo})` : 'Platform draft', state: 'attached' },
    { name: 'Packing list', source: 'Platform draft', state: 'attached' },
    ...blockingDocs.map((b) => ({ name: b.rule.document?.name ?? b.rule.title, source: b.rule.authority, state: 'pending' as const })),
  ];

  const replied = phase === 'reply' && status === 'accepted';
  const held = licenceFlag || blockingDocs.length > 0;
  const filed = replied && !held;
  const heldReason = held ? `${blockingDocs.map((b) => b.rule.document?.name ?? b.rule.title).slice(0, 2).join(' and ')} still to be uploaded.` : null;
  const steps: PortalStep[] = [
    { label: 'Draft received', detail: 'From One Platform, prefilled from your invoice and profile', state: 'done' },
    { label: 'Check and classify', detail: 'HS code, scheme and values confirmed by the broker', state: replied ? 'done' : phase === 'detail' ? 'next' : 'planned' },
    { label: 'Documents on e-SANCHIT', detail: held ? 'Waiting for the licence documents' : 'Invoice and packing list uploaded', state: replied ? (held ? 'locked' : 'done') : 'planned' },
    { label: 'Sign and file on ICEGATE', detail: "With the broker's Class 3 digital signature", state: filed ? 'done' : held && replied ? 'locked' : 'planned' },
    { label: 'Shipping bill number', detail: filed ? 'Issued (simulated)' : 'Issued by ICEGATE on filing', state: filed ? 'done' : 'planned' },
    { label: 'Let export order', detail: 'After customs examination at the port', state: filed ? 'next' : 'planned' },
  ];

  const rand = rng(hashSeed(`sb:${record.id}`));
  const ref = `CB-${String(hashSeed(`${record.providerId}:${record.gate}`) % 9000 + 1000)}`;
  const platformJson = {
    _note: 'One Platform draft. Mapped to ICEGATE SB CACHE01 v1.2 field names once the schema is added.',
    header: { portOfExport: portCode, mode: 'SEA', portOfDischarge: intent.importPort?.locode ?? null, destinationCountry: intent.destination?.country ?? null },
    exporter: { iec: DEMO_EXPORTER.iec, gstin: DEMO_EXPORTER.gstin, adCode: DEMO_EXPORTER.adCode },
    customsBroker: { licence: brokerLicence(record.providerId) },
    invoice: invoice ? { number: invoice.voucherNo, date: invoice.date, currency: invoice.currency, incoterm: answers.incoterm ?? null, value: invoiceShared ? invoice.total : '(released on appointment)' } : null,
    items: (invoice?.lines ?? []).map((l) => ({ description: l.name, hs: l.hsn ?? hs, quantity: l.quantity, unit: l.unit })),
    igst: { status: 'LUT', lut: DEMO_EXPORTER.lut },
    licences: blockingDocs.map((b) => ({ name: b.rule.title, status: 'UPLOAD_PENDING' })),
  };

  return {
    ref,
    status,
    broker: PROVIDER_BY_ID[record.providerId]?.name ?? record.providerName,
    brokerLicence: brokerLicence(record.providerId),
    portCode,
    sections,
    documents,
    steps,
    filing: !replied ? 'not_started' : held ? 'held' : 'filed',
    heldReason,
    sbNumber: filed ? `SIM-SB-${String(Math.floor(rand() * 1e7)).padStart(7, '0')}` : null,
    leo: filed ? new Date(now + 86_400_000).toISOString().slice(0, 10) : null,
    platformJson,
    licenceFlag,
  };
}
