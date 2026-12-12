/**
 * Partner portals: what a partner sees in its own system when one of our approved
 * requests arrives. Pure: view models built from the request record, the gate request
 * and the brief. The replay opens one after the transporter, broker and ocean sends.
 *
 * Three kinds, each with fields named after a public API or an official format, so a
 * real connector can fill the same screen later:
 * - road: a lorry receipt (LR) per truck. Field names follow a B2B freight manifest API
 *   (Delhivery B2B `POST /v2/manifest`: pickup_location, dropoff_location, d_mode,
 *   invoices[].n_value and .ewaybill, weight in grams, dimensions, GSTINs), and the
 *   tracking steps follow its LR tracking and proof-of-delivery calls.
 * - ocean: a carrier booking request whose events carry DCSA Track & Trace codes, the
 *   standard that carriers' public APIs follow (Maersk's among them).
 * - customs: the broker's desk with the shipping bill the platform drafted for them to
 *   check, sign and file on ICEGATE (integrations/shippingBill.ts).
 *
 * The companies are the demo network's fictional providers, and nothing here is sent
 * anywhere: the partner's reply is the simulated transport's.
 */
import { PROVIDER_BY_ID } from '@/data/providers';
import type { GateRequest, Recipient } from './script';
import type { OutboundRequest } from './store';
import { hashSeed } from './transport';
import type { GateId, Port, ProviderCategory, ShipmentIntent } from './types';

export type PortalKind = 'road' | 'ocean' | 'customs';

/** Which gates open a partner portal, and for which party type. */
export const PORTAL_GATES: Partial<Record<GateId, { kind: PortalKind; category: ProviderCategory }>> = {
  first_mile: { kind: 'road', category: 'transporter' },
  export_customs: { kind: 'customs', category: 'customs_broker' },
  ocean: { kind: 'ocean', category: 'shipping_line' },
};

/** The portal a request record can be opened in, if any. */
export function portalFor(gate: GateId, category: ProviderCategory): PortalKind | null {
  const p = PORTAL_GATES[gate];
  return p && p.category === category ? p.kind : null;
}

/** The recipient whose own system the replay shows: the first one of the portal's party type. */
export function featuredRecipient(request: Pick<GateRequest, 'gate' | 'recipients'>): Recipient | null {
  const p = PORTAL_GATES[request.gate];
  if (!p) return null;
  return request.recipients.find((r) => r.category === p.category) ?? null;
}

/** What the partner can say about a request at this point of the story. */
export type PortalStatus = 'new' | 'reviewing' | 'accepted' | 'quoted' | 'declined';

export function portalStatus(record: Pick<OutboundRequest, 'status'>, phase: 'inbox' | 'detail' | 'reply'): PortalStatus {
  if (phase === 'inbox') return 'new';
  if (phase === 'detail' || record.status === 'sent') return 'reviewing';
  return record.status;
}

export interface PortalField {
  label: string;
  value: string;
  /** The field's name in the public API it mirrors. */
  api?: string;
  /** shared: the partner has it. withheld: kept back by the shipper. pending: comes later. */
  state: 'shared' | 'withheld' | 'pending';
}

export interface PortalStep {
  label: string;
  detail: string;
  state: 'done' | 'next' | 'planned' | 'locked';
}

/** Short company initials, e.g. "Kathiawar Haul Co." → "KHC". */
export function initials(name: string): string {
  const letters = name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .filter((c) => /[A-Z]/.test(c));
  return letters.slice(0, 3).join('') || 'PT';
}

/** The partner's own reference for our request, stable for a provider and gate. */
export function partnerRef(prefix: string, providerId: string, gate: GateId): string {
  return `${prefix}-${String(1000 + (hashSeed(`${providerId}:${gate}`) % 9000)).padStart(4, '0')}`;
}

const sharedValue = (request: GateRequest | null, label: string) => request?.shared.find((f) => f.label === label)?.value;
const isWithheld = (request: GateRequest | null, re: RegExp) => !!request?.withheld.some((w) => re.test(w));

/* --- Road: a transporter's dispatch desk --------------------------------------------- */

export interface RoadView {
  ref: string;
  from: string;
  to: string;
  /** Trucks this partner was asked for. */
  trucks: number;
  /** Trucks the whole consignment needs, across every transporter. */
  totalTrucks: number;
  perTruckT: number | null;
  shared: { label: string; value: string }[];
  withheld: string[];
  licenceFlag: boolean;
  /** The lorry receipt draft, one per truck. */
  lr: PortalField[];
  /** The LR numbers issued on acceptance, e.g. "KHC/LR/26/04170 – 04189". */
  lrRange: string | null;
  tracking: PortalStep[];
  status: PortalStatus;
  replyNote: string | null;
}

export function roadView(record: OutboundRequest, request: GateRequest | null, phase: 'inbox' | 'detail' | 'reply'): RoadView {
  const status = portalStatus(record, phase);
  const trucks = record.units ?? 1;
  const totalTrucks = request?.recipients.reduce((a, r) => a + (r.units ?? 0), 0) || trucks;
  const weight = sharedValue(request, 'Weight');
  const perTruckT = weight && /per unit/i.test(weight) ? Number.parseFloat(weight) || null : null;
  const containers = /container/i.test(sharedValue(request, 'Units') ?? '');
  const licenceFlag = !!request?.licenceFlag;
  const prefix = initials(record.providerName);
  const seq = 1000 + (hashSeed(`${record.providerId}:lr`) % 9000);
  const year = String(new Date(record.sentAt).getFullYear() % 100).padStart(2, '0');
  const lrRange = status === 'accepted' ? `${prefix}/LR/${year}/${String(seq).padStart(5, '0')}${trucks > 1 ? ` – ${String(seq + trucks - 1).padStart(5, '0')}` : ''}` : null;
  const invoiceWithheld = isWithheld(request, /invoice value/i);

  const lr: PortalField[] = [
    { label: 'LR number', value: lrRange ?? 'Issued when the request is accepted', api: 'ident', state: lrRange ? 'shared' : 'pending' },
    { label: 'Pickup location', value: sharedValue(request, 'Pickup') ?? 'To be confirmed', api: 'pickup_location', state: 'shared' },
    { label: 'Drop-off', value: sharedValue(request, 'Drop') ?? 'To be confirmed', api: 'dropoff_location', state: 'shared' },
    { label: 'Payment mode', value: 'Prepaid (no cash on delivery)', api: 'd_mode', state: 'shared' },
    {
      label: 'Weight',
      value: perTruckT ? `${perTruckT} t per LR (${(perTruckT * 1_000_000).toLocaleString('en-IN')} g)` : (sharedValue(request, 'Weight') ?? 'To be confirmed'),
      api: 'weight',
      state: 'shared',
    },
    {
      label: 'Pieces',
      value: containers ? '1 × 20ft container per LR (606 × 244 × 259 cm)' : 'Per piece, from the packing list at dispatch',
      api: 'dimensions[]',
      state: containers ? 'shared' : 'pending',
    },
    { label: 'Goods description', value: sharedValue(request, 'Cargo') ?? 'To be confirmed', api: 'suborders[].description', state: 'shared' },
    {
      label: 'Invoice number and value',
      value: invoiceWithheld ? 'Withheld by the shipper until dispatch' : 'Shared at dispatch',
      api: 'invoices[].n_value',
      state: invoiceWithheld ? 'withheld' : 'pending',
    },
    { label: 'E-way bill', value: 'Generated per vehicle before dispatch', api: 'invoices[].ewaybill', state: 'pending' },
    { label: 'Shipper and consignee GSTIN', value: 'Shared at dispatch', api: 'seller_gst_tin, consignee_gst_tin', state: 'pending' },
  ];

  const accepted = status === 'accepted';
  const tracking: PortalStep[] = [
    { label: 'Manifested', detail: accepted ? `${trucks} LR draft${trucks === 1 ? '' : 's'} created` : 'Once accepted', state: accepted ? 'done' : 'planned' },
    {
      label: 'Pickup scheduled',
      detail: licenceFlag ? 'Locked until the shipper’s export licence clears' : 'Awaiting the shipper’s dispatch release',
      state: accepted ? (licenceFlag ? 'locked' : 'next') : 'planned',
    },
    { label: 'In transit', detail: 'GPS-sealed trucks, live location', state: 'planned' },
    { label: 'Reached drop-off', detail: sharedValue(request, 'Drop') ?? 'Drop-off', state: 'planned' },
    { label: 'Delivered, POD uploaded', detail: 'Proof of delivery per LR', state: 'planned' },
  ];

  return {
    ref: partnerRef('REQ', record.providerId, record.gate),
    from: shortPlace(sharedValue(request, 'Pickup')),
    to: shortPlace(sharedValue(request, 'Drop')),
    trucks,
    totalTrucks,
    perTruckT,
    shared: request?.shared ?? [],
    withheld: request?.withheld ?? [],
    licenceFlag,
    lr,
    lrRange,
    tracking,
    status,
    replyNote: status === 'accepted' || status === 'declined' ? stripSimulated(record.reply?.note) : null,
  };
}

/* --- Who the partner is in their own system ----------------------------------------- */

export interface PartnerIdentity {
  /** The product name in the portal's own header. */
  product: string;
  /** Short wordmark text. */
  wordmark: string;
  /** Shown in the window's address bar. `.example` is reserved, so it can never be a real site. */
  host: string;
  /** The desk the portal is signed in as. */
  desk: string;
}

const KNOWN_PARTNERS: Record<string, PartnerIdentity> = {
  'tr-kathiawar': { product: 'Dispatch Desk', wordmark: 'Kathiawar Haul', host: 'dispatch.kathiawar-haul.example', desk: 'Rajkot dispatch (demo)' },
  'cb-arvind': { product: 'Clearance Desk', wordmark: 'Arvind Clearing House', host: 'desk.arvind-clearing.example', desk: 'Nhava Sheva export cell (demo)' },
  'sl-orion': { product: 'Booking Portal', wordmark: 'ORION LINE', host: 'book.orion-line.example', desk: 'Sales desk · Mumbai (demo)' },
};

const PRODUCT: Record<PortalKind, [product: string, sub: string]> = {
  road: ['Dispatch Desk', 'dispatch'],
  customs: ['Clearance Desk', 'desk'],
  ocean: ['Booking Portal', 'book'],
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The partner's name, product and (reserved, fictional) host in their own system. */
export function partnerIdentity(provider: { id: string; name: string; city?: string } | undefined, kind: PortalKind, fallbackName: string): PartnerIdentity {
  const known = provider && KNOWN_PARTNERS[provider.id];
  if (known) return known;
  const name = provider?.name ?? fallbackName;
  const [product, sub] = PRODUCT[kind];
  return {
    product,
    wordmark: kind === 'ocean' ? name.toUpperCase() : name.replace(/\s+(Co\.|Ltd\.?|Lines?)$/i, ''),
    host: `${sub}.${slug(name)}.example`,
    desk: `${provider?.city ?? 'Head office'} desk (demo)`,
  };
}

/* --- Ocean: a carrier's booking desk ------------------------------------------------- */

export type DcsaEventType = 'shipment' | 'equipment' | 'transport';

export interface OceanEvent {
  /** DCSA event type code: RECE, CONF, GTOT, GTIN, LOAD, DEPA, ARRI, DISC. */
  code: string;
  type: DcsaEventType;
  label: string;
  location: string;
  /** Epoch ms: the receipt time for RECE, the planned day otherwise. */
  when: number;
  state: 'actual' | 'held' | 'planned';
}

export interface OceanView {
  ref: string;
  pol: { name: string; locode: string };
  pod: { name: string; locode: string };
  service: string;
  vessel: string;
  voyage: string;
  etd: number;
  eta: number;
  transitDays: number;
  /** null for break-bulk / RoRo. */
  equipment: { count: number; iso: string; label: string } | null;
  shared: { label: string; value: string }[];
  withheld: string[];
  licenceFlag: boolean;
  status: PortalStatus;
  quote: { priceUsd: number; per: string; transitDays: number; validDays: number } | null;
  events: OceanEvent[];
  replyNote: string | null;
}

const DAY = 86_400_000;
const STARS = ['Vega', 'Rigel', 'Altair', 'Deneb', 'Capella', 'Sirius'];

function portName(p: Port | null | undefined, fallback: string) {
  return { name: p?.name?.replace(/\s*\(.*\)$/, '') ?? fallback, locode: p?.locode ?? fallback };
}

/** The next weekly sailing (a Friday) at least `lead` days after `from`. */
export function nextSailing(from: number, lead = 10): number {
  const d = new Date(from + lead * DAY);
  d.setUTCHours(0, 0, 0, 0);
  const add = (5 - d.getUTCDay() + 7) % 7;
  return d.getTime() + add * DAY;
}

export function oceanView(record: OutboundRequest, request: GateRequest | null, intent: ShipmentIntent | null, phase: 'inbox' | 'detail' | 'reply'): OceanView {
  const status = portalStatus(record, phase);
  const p = PROVIDER_BY_ID[record.providerId];
  const pol = portName(intent?.exportPort, 'INNSA');
  const pod = portName(intent?.importPort, 'FRLEH');
  const h = hashSeed(`${record.providerId}:vessel`);
  const transitDays = record.reply?.transitDays ?? p?.transitDays ?? 25;
  const etd = nextSailing(record.sentAt);
  const eta = etd + transitDays * DAY;
  const equipmentLine = sharedValue(request, 'Equipment') ?? '';
  const count = Number.parseInt(equipmentLine, 10);
  const licenceFlag = !!request?.licenceFlag;
  const brand = (p?.name ?? record.providerName).split(/\s+/)[0];

  const events: OceanEvent[] = [
    { code: 'RECE', type: 'shipment', label: 'Booking request received', location: pol.locode, when: record.sentAt, state: 'actual' },
    { code: 'CONF', type: 'shipment', label: licenceFlag ? 'Booking confirmation held: subject to export licence' : 'Booking confirmed', location: pol.locode, when: etd - 8 * DAY, state: licenceFlag ? 'held' : 'planned' },
    { code: 'GTOT', type: 'equipment', label: 'Empty containers released to the shipper', location: `${pol.locode} depot`, when: etd - 6 * DAY, state: 'planned' },
    { code: 'GTIN', type: 'equipment', label: 'Full containers gated in', location: pol.locode, when: etd - 2 * DAY, state: 'planned' },
    { code: 'LOAD', type: 'equipment', label: 'Loaded on vessel', location: pol.locode, when: etd - DAY, state: 'planned' },
    { code: 'DEPA', type: 'transport', label: 'Vessel departs', location: pol.locode, when: etd, state: 'planned' },
    { code: 'ARRI', type: 'transport', label: 'Vessel arrives', location: pod.locode, when: eta, state: 'planned' },
    { code: 'DISC', type: 'equipment', label: 'Discharged', location: pod.locode, when: eta + DAY, state: 'planned' },
  ];

  return {
    ref: partnerRef('RFQ', record.providerId, record.gate),
    pol,
    pod,
    service: p?.badges.find((b) => /weekly/i.test(b)) ?? `Weekly ${pol.locode} → ${pod.locode}`,
    vessel: `${brand} ${STARS[h % STARS.length]}`,
    voyage: `${String(10 + (h % 80)).padStart(2, '0')}${h % 2 ? 'W' : 'E'}`,
    etd,
    eta,
    transitDays,
    equipment: Number.isFinite(count) && count > 0 ? { count, iso: '22G1', label: '20′ dry container' } : null,
    shared: request?.shared ?? [],
    withheld: request?.withheld ?? [],
    licenceFlag,
    status,
    quote:
      status === 'quoted' && record.reply?.priceUsd != null
        ? { priceUsd: record.reply.priceUsd, per: p?.price.per ?? 'container', transitDays, validDays: 7 }
        : null,
    events,
    replyNote: status === 'quoted' || status === 'declined' ? stripSimulated(record.reply?.note) : null,
  };
}

/* --- Helpers ------------------------------------------------------------------------ */

/** "Rajkot warehouse, Gujarat" → "Rajkot"; "Nhava Sheva (JNPT) (INNSA)" → "Nhava Sheva (JNPT)". */
export function shortPlace(v: string | undefined): string {
  if (!v) return 'To be confirmed';
  return v
    .replace(/\s*\([A-Z]{5}\)$/, '')
    .split(',')[0]!
    .replace(/\s+(warehouse|factory|plant|depot)$/i, '')
    .trim();
}

/** The reply note without the "Simulated partner response:" prefix (the portal says so once). */
function stripSimulated(note: string | undefined): string | null {
  if (!note) return null;
  const s = note.replace(/^Simulated partner response:\s*/i, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
