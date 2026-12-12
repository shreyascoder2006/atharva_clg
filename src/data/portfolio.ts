/**
 * Watch-list shipments: the rest of the book, tracked from carrier feeds.
 *
 * They ride six of the ambient corridors on the globe. They have no stakeholder
 * workflow of their own, so "Track on 3D Globe" flies to their corridor instead of
 * selecting them. Every company, vessel and number here is fictional.
 */
import type { LatLon } from '@/lib/geo';
import type { Tone } from '@/lib/palette';
import type { Mode, Role, RouteId } from './shipment';

export interface WatchLeg {
  mode: Mode;
  km: number;
  from: string;
  to: string;
}

export interface WatchShipment {
  id: string;
  origin: string;
  destination: string;
  destTz: string;
  direction: 'Export' | 'Import' | 'Cross-trade';
  routeId: RouteId;
  /** Camera pose for "Track on 3D Globe". */
  focus: { cam: LatLon; camR: number };
  legs: WatchLeg[];
  /** Hours relative to app load, as in the schedule engine. */
  startH: number;
  endH: number;
  plannedEndH: number;
  cargo: string;
  hsCode: string;
  grossKg: number;
  valueUsd: number;
  incoterm: string;
  carrier: string;
  exporter: string;
  forwarder: string;
  baton: Role;
  batonTask: string;
  /** Overrides the time-derived status when something is wrong. */
  issue?: { label: string; tone: Tone };
}

export const WATCHLIST: WatchShipment[] = [
  {
    id: 'SHP-2611-0466',
    origin: 'Shanghai',
    destination: 'JNPT',
    destTz: 'Asia/Kolkata',
    direction: 'Import',
    routeId: 'ambShanghaiJnpt',
    focus: { cam: [6, 92], camR: 2.5 },
    legs: [
      { mode: 'sea', km: 4120, from: 'Shanghai', to: 'Singapore' },
      { mode: 'sea', km: 3940, from: 'Singapore', to: 'JNPT' },
      { mode: 'road', km: 92, from: 'JNPT', to: 'Taloja' },
    ],
    startH: -262,
    endH: 74,
    plannedEndH: 74,
    cargo: 'CNC spindle motors & servo drives',
    hsCode: '8501.52',
    grossKg: 18420,
    valueUsd: 248300,
    incoterm: 'FOB Shanghai',
    carrier: 'MV Pacific Lantern 218W',
    exporter: 'Taloja Machine Tools Pvt Ltd',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'forwarder',
    batonTask: 'Pre-file Bill of Entry before berthing',
  },
  {
    id: 'SHP-2611-0507',
    origin: 'Chennai',
    destination: 'Felixstowe',
    destTz: 'Europe/London',
    direction: 'Export',
    routeId: 'ambChennaiFelixstowe',
    focus: { cam: [22, 41], camR: 2.6 },
    legs: [
      { mode: 'road', km: 38, from: 'Sriperumbudur', to: 'Chennai' },
      { mode: 'sea', km: 720, from: 'Chennai', to: 'Colombo' },
      { mode: 'sea', km: 11460, from: 'Colombo', to: 'Felixstowe' },
    ],
    startH: -214,
    endH: 302,
    plannedEndH: 284,
    cargo: 'Two-wheeler alloy wheels',
    hsCode: '8714.10',
    grossKg: 15960,
    valueUsd: 131700,
    incoterm: 'CIF Felixstowe',
    carrier: 'MV Coromandel Star 061W',
    exporter: 'Kanchi Alloy Castings Ltd',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'forwarder',
    batonTask: 'Rebook UK haulage after the Colombo roll',
    issue: { label: 'Delayed +18h', tone: 'amber' },
  },
  {
    id: 'SHP-2611-0531',
    origin: 'Jebel Ali',
    destination: 'Mombasa',
    destTz: 'Africa/Nairobi',
    direction: 'Cross-trade',
    routeId: 'ambJebelAliMombasa',
    focus: { cam: [7, 52], camR: 2.3 },
    legs: [
      { mode: 'sea', km: 3780, from: 'Jebel Ali', to: 'Mombasa' },
      { mode: 'road', km: 18, from: 'Mombasa', to: 'Changamwe ICD' },
    ],
    startH: -236,
    endH: -20,
    plannedEndH: -26,
    cargo: 'Solar inverters & mounting kits',
    hsCode: '8504.40',
    grossKg: 9840,
    valueUsd: 87400,
    incoterm: 'CFR Mombasa',
    carrier: 'MV Zanzibar Tide 044S',
    exporter: 'Gulf Sunworks FZE',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'exporter',
    batonTask: 'Delivered · awaiting buyer sign-off',
  },
  {
    id: 'SHP-2611-0548',
    origin: 'Mundra',
    destination: 'Santos',
    destTz: 'America/Sao_Paulo',
    direction: 'Export',
    routeId: 'ambMundraSantos',
    focus: { cam: [-22, 24], camR: 3.3 },
    legs: [
      { mode: 'road', km: 336, from: 'Sanand', to: 'Mundra' },
      { mode: 'sea', km: 15481, from: 'Mundra', to: 'Santos' },
    ],
    startH: -312,
    endH: 236,
    plannedEndH: 236,
    cargo: 'Brake assemblies & grey-iron castings',
    hsCode: '8708.30',
    grossKg: 16840,
    valueUsd: 214600,
    incoterm: 'CIF Santos',
    carrier: 'MV Atlantic Meridian 112W',
    exporter: 'Sanand Brake Systems Pvt Ltd',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'forwarder',
    batonTask: 'Send the Cape transit ETA to the Santos broker',
  },
  {
    id: 'SHP-2611-0553',
    origin: 'Newcastle',
    destination: 'Krishnapatnam',
    destTz: 'Asia/Kolkata',
    direction: 'Import',
    routeId: 'ambNewcastleKrishnapatnam',
    focus: { cam: [-20, 112], camR: 3.0 },
    legs: [
      { mode: 'sea', km: 10521, from: 'Newcastle', to: 'Krishnapatnam' },
      { mode: 'road', km: 24, from: 'Krishnapatnam', to: 'Nellore power station' },
    ],
    startH: -188,
    endH: 262,
    plannedEndH: 248,
    cargo: 'Low-ash thermal coal · 12 × 20′ boxes',
    hsCode: '2701.12',
    grossKg: 312000,
    valueUsd: 41200,
    incoterm: 'CFR Krishnapatnam',
    carrier: 'MV Coral Sound 029N',
    exporter: 'Hunter Coast Resources Pty Ltd',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'forwarder',
    batonTask: 'Pre-file the Bill of Entry and confirm the berth',
    issue: { label: 'Delayed +14h', tone: 'amber' },
  },
  {
    id: 'SHP-2611-0561',
    origin: 'Hyderabad',
    destination: 'Chicago',
    destTz: 'America/Chicago',
    direction: 'Export',
    routeId: 'ambAirHydOrd',
    focus: { cam: [66, 10], camR: 3.4 },
    legs: [
      { mode: 'road', km: 46, from: 'Genome Valley', to: 'Hyderabad' },
      { mode: 'air', km: 13282, from: 'Hyderabad', to: "Chicago O'Hare" },
      { mode: 'road', km: 38, from: "O'Hare", to: 'Lake Zurich DC' },
    ],
    startH: -26,
    endH: 21,
    plannedEndH: 21,
    cargo: 'Oncology injectables · 2–8 °C',
    hsCode: '3004.90',
    grossKg: 2140,
    valueUsd: 486000,
    incoterm: 'CIP Chicago',
    carrier: 'B777F charter · HYD–ORD',
    exporter: 'Genome Valley Biologics Ltd',
    forwarder: 'Deccan Air Freight Services',
    baton: 'forwarder',
    batonTask: 'Confirm the cold-chain handover at ORD',
  },
  {
    id: 'SHP-2611-0572',
    origin: 'Chennai',
    destination: 'Port Klang',
    destTz: 'Asia/Kuala_Lumpur',
    direction: 'Export',
    routeId: 'ambChennaiPortKlang',
    focus: { cam: [9, 90], camR: 2.6 },
    legs: [
      { mode: 'road', km: 48, from: 'Sriperumbudur', to: 'Chennai' },
      { mode: 'sea', km: 2860, from: 'Chennai', to: 'Port Klang' },
    ],
    startH: -64,
    endH: 118,
    plannedEndH: 118,
    cargo: 'Wiring harnesses & alternator assemblies',
    hsCode: '8544.30',
    grossKg: 11280,
    valueUsd: 168900,
    incoterm: 'FOB Chennai',
    carrier: 'MV Andaman Crest 207E',
    exporter: 'Coromandel Autotronics Pvt Ltd',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'forwarder',
    batonTask: 'Share the ASEAN-India certificate of origin with the Klang broker',
  },
  {
    id: 'SHP-2611-0576',
    origin: 'Kochi',
    destination: 'Durban',
    destTz: 'Africa/Johannesburg',
    direction: 'Export',
    routeId: 'ambCochinDurban',
    focus: { cam: [-10, 55], camR: 3.0 },
    legs: [
      { mode: 'road', km: 62, from: 'Aluva', to: 'Vallarpadam' },
      { mode: 'sea', km: 6430, from: 'Kochi', to: 'Durban' },
    ],
    startH: -210,
    endH: 196,
    plannedEndH: 178,
    cargo: 'Black pepper & cardamom · 1 × 40′ HC',
    hsCode: '0904.11',
    grossKg: 18200,
    valueUsd: 132400,
    incoterm: 'CFR Durban',
    carrier: 'MV Malabar Star 033S',
    exporter: 'Periyar Spice Exports LLP',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'forwarder',
    batonTask: 'Re-confirm the Durban berth after the weather hold',
    issue: { label: 'Delayed +18h', tone: 'amber' },
  },
  {
    id: 'SHP-2611-0583',
    origin: 'Bengaluru',
    destination: 'Singapore',
    destTz: 'Asia/Singapore',
    direction: 'Export',
    routeId: 'ambAirBlrSin',
    focus: { cam: [8, 92], camR: 2.6 },
    legs: [
      { mode: 'road', km: 41, from: 'Whitefield', to: 'BLR cargo' },
      { mode: 'air', km: 3170, from: 'Bengaluru', to: 'Singapore Changi' },
    ],
    startH: -8,
    endH: 9,
    plannedEndH: 9,
    cargo: 'Avionics line-replaceable units',
    hsCode: '8803.30',
    grossKg: 640,
    valueUsd: 392000,
    incoterm: 'CPT Singapore',
    carrier: 'SQ 7393 · A350F',
    exporter: 'Nandi Aerospace Systems Pvt Ltd',
    forwarder: 'Deccan Air Freight Services',
    baton: 'forwarder',
    batonTask: 'Upload the airworthiness release with the AWB',
  },
  {
    id: 'SHP-2611-0589',
    origin: 'Dadri',
    destination: 'JNPT',
    destTz: 'Asia/Kolkata',
    direction: 'Export',
    routeId: 'ambRailJnptDadri',
    focus: { cam: [23.5, 74.5], camR: 1.55 },
    legs: [
      { mode: 'road', km: 34, from: 'Noida', to: 'Dadri ICD' },
      { mode: 'rail', km: 1480, from: 'Dadri ICD', to: 'JNPT' },
    ],
    startH: -20,
    endH: 26,
    plannedEndH: 26,
    cargo: 'Cotton knitwear · double-stack rake',
    hsCode: '6109.10',
    grossKg: 9600,
    valueUsd: 146500,
    incoterm: 'FOB Nhava Sheva',
    carrier: 'CONCOR double-stack · WDFC',
    exporter: 'Yamuna Knit Fashions Pvt Ltd',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'transporter',
    batonTask: 'Post the rake arrival at JNPT rail yard',
  },
  {
    id: 'SHP-2611-0594',
    origin: 'Santos',
    destination: 'Rotterdam',
    destTz: 'Europe/Amsterdam',
    direction: 'Cross-trade',
    routeId: 'ambSantosRotterdam',
    focus: { cam: [12, -26], camR: 3.4 },
    legs: [{ mode: 'sea', km: 10180, from: 'Santos', to: 'Rotterdam' }],
    startH: -280,
    endH: 140,
    plannedEndH: 140,
    cargo: 'Green coffee beans · 2 × 20′',
    hsCode: '0901.11',
    grossKg: 38400,
    valueUsd: 251000,
    incoterm: 'FOB Santos',
    carrier: 'MV Paulista Bay 021N',
    exporter: 'Serra Mogiana Cafés Ltda',
    forwarder: 'Arabian Gateway Logistics',
    baton: 'forwarder',
    batonTask: 'Lodge the EUDR due-diligence statement before arrival',
  },
];

export const WATCH_BY_ID = Object.fromEntries(WATCHLIST.map((w) => [w.id, w])) as Record<string, WatchShipment>;

/** Trailing 8-week on-time rate, as a percentage. The last point is this week. */
export const OTP_TREND = [91.8, 92.6, 93.1, 92.4, 93.8, 94.0, 93.6, 94.2];
/** Active shipments per week, last 8 weeks. */
export const ACTIVE_TREND = [4, 5, 5, 4, 6, 5, 6, 6];
/** Exceptions per week (holds, rolls, mismatches), last 8 weeks. */
export const RISK_TREND = [3, 2, 4, 3, 2, 3, 2, 3];
/** Cargo value in flight, USD millions, last 8 weeks. */
export const VALUE_TREND = [0.84, 0.91, 0.88, 0.97, 1.02, 0.99, 1.06, 1.12];
