/**
 * Partner marketplace: forwarders bidding for the selected shipment.
 *
 * The four companies are fictional. Every name, quote, score, contact and statistic
 * below is invented demo data and does not describe any real company.
 */
import type { ShipmentId } from './shipment';

export type PartnerId = 'harbourline' | 'swiftwing' | 'konkan' | 'trident';
export type CarbonGrade = 'A' | 'B' | 'C' | 'D';

export interface Partner {
  id: PartnerId;
  name: string;
  /** Short form for escrow payees, ledgers and chat bylines. */
  short: string;
  kind: string;
  monogram: string;
  accent: string;
  contact: { person: string; title: string };
  /** On-time performance over the last 90 days, 0–1. */
  otp: number;
  /** Average customs clearance at origin, hours. */
  customsHrs: number;
  /** Share of boxes that incurred demurrage in the last 90 days, 0–1. */
  demurrageRate: number;
  carbon: CarbonGrade;
  /** g CO2e per tonne-km, well-to-wheel, blended across the partner's network. */
  gPerTkm: number;
  rating: number;
  /** Shipments handled on the platform in the last 90 days. */
  volume90d: number;
}

export interface Quote {
  partner: PartnerId;
  priceUsd: number;
  transitDays: number;
  /** Hours the bid stays open. */
  validH: number;
  includes: string[];
}

export const PARTNERS: Record<PartnerId, Partner> = {
  harbourline: {
    id: 'harbourline',
    name: 'Harbourline Maritime India',
    short: 'Harbourline',
    kind: 'Ocean carrier · integrated logistics',
    monogram: 'HM',
    accent: '#0EA5E9',
    contact: { person: 'Nikhil Rao', title: 'Key Account Lead · Mumbai' },
    otp: 0.94,
    customsHrs: 7.6,
    demurrageRate: 0.031,
    carbon: 'A',
    gPerTkm: 9.4,
    rating: 4.7,
    volume90d: 412,
  },
  swiftwing: {
    id: 'swiftwing',
    name: 'Swiftwing Express Global',
    short: 'Swiftwing Express',
    kind: 'Express & air freight',
    monogram: 'SW',
    accent: '#2563EB',
    contact: { person: 'Kavya Menon', title: 'Global Accounts · Bengaluru' },
    otp: 0.97,
    customsHrs: 4.2,
    demurrageRate: 0.012,
    carbon: 'C',
    gPerTkm: 36.1,
    rating: 4.6,
    volume90d: 268,
  },
  konkan: {
    id: 'konkan',
    name: 'Konkan Multimodal',
    short: 'Konkan Multimodal',
    kind: 'Multimodal · CFS & rail',
    monogram: 'KM',
    accent: '#059669',
    contact: { person: 'Rohit Bhosale', title: 'Multimodal Desk · Navi Mumbai' },
    otp: 0.91,
    customsHrs: 6.1,
    demurrageRate: 0.044,
    carbon: 'A',
    gPerTkm: 8.7,
    rating: 4.4,
    volume90d: 356,
  },
  trident: {
    id: 'trident',
    name: 'Trident Global Forwarding',
    short: 'Trident Global Fwd',
    kind: 'Ocean, air & customs brokerage',
    monogram: 'TG',
    accent: '#D97706',
    contact: { person: 'Sara Fernandes', title: 'Trade Lane Manager · Mumbai' },
    otp: 0.95,
    customsHrs: 3.4,
    demurrageRate: 0.022,
    carbon: 'B',
    gPerTkm: 14.8,
    rating: 4.8,
    volume90d: 509,
  },
};

export const PARTNER_IDS = Object.keys(PARTNERS) as PartnerId[];

/** The forwarder on every shipment before anyone is reassigned. */
export const INCUMBENT = { org: 'Arabian Gateway Logistics', short: 'Arabian Gateway' };

const ocean = ['Door pickup', 'Export customs', 'Ocean freight', 'Destination THC'];
const air = ['Pickup in reefer', 'Air cargo LEO', 'PMC ULD build', 'Cold-chain monitoring'];

/** Live bids per shipment, in USD for the whole move. */
export const QUOTES: Record<ShipmentId, Quote[]> = {
  'SHP-2611-0482': [
    { partner: 'harbourline', priceUsd: 3480, transitDays: 24, validH: 30, includes: ocean },
    { partner: 'swiftwing', priceUsd: 4920, transitDays: 21, validH: 18, includes: [...ocean.slice(0, 3), 'Priority stowage'] },
    { partner: 'konkan', priceUsd: 3120, transitDays: 26, validH: 40, includes: ['ICD rail haul', ...ocean.slice(1)] },
    { partner: 'trident', priceUsd: 3890, transitDays: 23, validH: 22, includes: [...ocean, 'Customs brokerage'] },
  ],
  'SHP-2611-0519': [
    { partner: 'harbourline', priceUsd: 4610, transitDays: 3, validH: 12, includes: air.slice(0, 3) },
    { partner: 'swiftwing', priceUsd: 4180, transitDays: 2, validH: 10, includes: air },
    { partner: 'konkan', priceUsd: 4390, transitDays: 3, validH: 16, includes: air.slice(0, 3) },
    { partner: 'trident', priceUsd: 4520, transitDays: 2, validH: 8, includes: [...air, 'EU import pre-alert'] },
  ],
  'SHP-2611-0494': [
    { partner: 'harbourline', priceUsd: 1260, transitDays: 5, validH: 36, includes: ocean },
    { partner: 'swiftwing', priceUsd: 1690, transitDays: 4, validH: 20, includes: ocean.slice(0, 3) },
    { partner: 'konkan', priceUsd: 1090, transitDays: 6, validH: 48, includes: ['Hazira CFS stuffing', ...ocean.slice(1)] },
    { partner: 'trident', priceUsd: 1340, transitDays: 5, validH: 26, includes: [...ocean, 'RMS query support'] },
  ],
};

/* --- Priority scoring ---------------------------------------------------------------- */

export type Priority = 'cost' | 'speed' | 'carbon' | 'reliability';
export type Weights = Record<Priority, number>;

/**
 * Presets lead decisively with their criterion; the small secondary weights only break
 * near-ties. A blended mix is what the sliders are for.
 */
export const PRIORITY_PRESETS: { id: string; label: string; weights: Weights }[] = [
  { id: 'balanced', label: 'Balanced', weights: { cost: 50, speed: 50, carbon: 50, reliability: 50 } },
  { id: 'cost', label: 'Lowest Cost', weights: { cost: 100, speed: 10, carbon: 5, reliability: 15 } },
  { id: 'speed', label: 'Fastest Transit', weights: { cost: 10, speed: 100, carbon: 0, reliability: 20 } },
  { id: 'carbon', label: 'Greenest CO₂e', weights: { cost: 10, speed: 0, carbon: 100, reliability: 5 } },
];

export interface ScoredQuote {
  quote: Quote;
  /** 0–100: how well the bid fits the weights. */
  score: number;
  /** Each criterion normalised to 0–1 across the bids, 1 best. */
  parts: Record<Priority, number>;
}

/**
 * Re-score bids for a set of priority weights. Each criterion is min-max normalised
 * across the bids on the table, so the score says how a bid ranks here, not globally.
 * Speed blends transit time with customs clearance; reliability blends on-time
 * performance with the demurrage rate.
 */
export function scoreQuotes(quotes: Quote[], w: Weights): ScoredQuote[] {
  const bids = quotes.map((q) => {
    const p = PARTNERS[q.partner];
    return { priceUsd: q.priceUsd, transitDays: q.transitDays, customsHrs: p.customsHrs, gPerTkm: p.gPerTkm, otp: p.otp, demurrageRate: p.demurrageRate };
  });
  return scoreBids(bids, w)
    .map(({ index, score, parts }) => ({ quote: quotes[index], score, parts }))
    .sort((a, b) => b.score - a.score);
}

/** The numbers a bid is scored on. Anything that can be expressed this way can be ranked. */
export interface BidFacts {
  priceUsd: number;
  transitDays: number;
  customsHrs: number;
  gPerTkm: number;
  /** On time, 0–1. */
  otp: number;
  demurrageRate: number;
}

/** The scoring core behind scoreQuotes, for any list of bids (the autopilot's RFQ replies use it). Unsorted. */
export function scoreBids(bids: BidFacts[], w: Weights): { index: number; score: number; parts: Record<Priority, number> }[] {
  const norm = (vals: number[], lowerBetter: boolean) => {
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return vals.map((v) => (hi === lo ? 1 : lowerBetter ? (hi - v) / (hi - lo) : (v - lo) / (hi - lo)));
  };
  const cost = norm(bids.map((b) => b.priceUsd), true);
  const transit = norm(bids.map((b) => b.transitDays), true);
  const customs = norm(bids.map((b) => b.customsHrs), true);
  const carbon = norm(bids.map((b) => b.gPerTkm), true);
  const otp = norm(bids.map((b) => b.otp), false);
  const dem = norm(bids.map((b) => b.demurrageRate), true);
  const total = w.cost + w.speed + w.carbon + w.reliability || 1;
  return bids.map((_, i) => {
    const parts = {
      cost: cost[i],
      speed: 0.75 * transit[i] + 0.25 * customs[i],
      carbon: carbon[i],
      reliability: 0.7 * otp[i] + 0.3 * dem[i],
    };
    const score = (100 * (w.cost * parts.cost + w.speed * parts.speed + w.carbon * parts.carbon + w.reliability * parts.reliability)) / total;
    return { index: i, score, parts };
  });
}

export type Badge = 'Best Value' | 'Fastest Customs' | 'Lowest Carbon' | 'Most Reliable';

/** Highlight badges for a shipment's bids: each one goes to the single best partner. */
export function quoteBadges(quotes: Quote[]): Partial<Record<PartnerId, Badge[]>> {
  const out: Partial<Record<PartnerId, Badge[]>> = {};
  const give = (id: PartnerId, b: Badge) => (out[id] = [...(out[id] ?? []), b]);
  const best = <T>(xs: T[], key: (x: T) => number) => xs.reduce((a, b) => (key(b) < key(a) ? b : a));
  give(best(quotes, (q) => q.priceUsd).partner, 'Best Value');
  give(best(quotes, (q) => PARTNERS[q.partner].customsHrs).partner, 'Fastest Customs');
  give(best(quotes, (q) => PARTNERS[q.partner].gPerTkm).partner, 'Lowest Carbon');
  give(best(quotes, (q) => -PARTNERS[q.partner].otp).partner, 'Most Reliable');
  return out;
}
