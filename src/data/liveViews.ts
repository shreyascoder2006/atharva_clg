/**
 * Live views: places on the network you can zoom into from the globe and see at street
 * level, as a full 3D scene. Two kinds:
 *
 * - `port`: a container terminal with a vessel alongside, ship-to-shore cranes loading it,
 *   terminal trucks shuttling boxes from the yard, RTGs working the stacks, the gate, and
 *   the town or hills behind.
 * - `road`: a stretch of highway on a shipment's road leg, with live traffic, the
 *   shipment's own truck, roadside hazards reported from the driver app, and the
 *   landscape it runs through.
 *
 * Coordinates, UN/LOCODEs and terminal names are real. Layouts, vessels, crane counts and
 * traffic are generated, not surveyed, and every scene says so.
 */
import type { LatLon } from '@/lib/geo';
import { FLAGSHIP, PLACES, SHIPMENT, type ShipmentId } from './shipment';

export type LiveKind = 'port' | 'road';
/** Vegetation, ground and light: monsoon-green India, dry Gulf coast, temperate North Sea. */
export type Biome = 'tropical' | 'arid' | 'temperate';
/** What sits behind the terminal or beside the road. */
export type Backdrop = 'hills' | 'skyline' | 'flat' | 'windfarm';

export interface LiveVessel {
  name: string;
  voyage: string;
  /** Length overall, metres. Sets the hull, the bays and how many cranes work it. */
  loa: number;
  beam: number;
  hull: string;
  funnel: string;
}

export interface LiveView {
  id: string;
  kind: LiveKind;
  name: string;
  /** The terminal, berth or highway stretch. */
  sub: string;
  code?: string;
  at: LatLon;
  tz: string;
  biome: Biome;
  backdrop: Backdrop;
  /** The live shipment this place belongs to, if any: its box and status show in the scene. */
  shipment?: ShipmentId;
  /** Port scenes. */
  vessel?: LiveVessel;
  craneColor?: string;
  water?: string;
  /** Road scenes: a lake or reservoir along one side, and a toll plaza on the stretch. */
  lake?: boolean;
  toll?: string;
  /** One line on what is happening here now, for the tag on the globe and the scene header. */
  activity: string;
}

export const LIVE_VIEWS: LiveView[] = [
  {
    id: 'jnpt',
    kind: 'port',
    name: 'JNPT · Nhava Sheva',
    sub: 'Berth 4 · container terminal',
    code: 'INNSA',
    at: PLACES.jnpt.at,
    tz: 'Asia/Kolkata',
    biome: 'tropical',
    backdrop: 'skyline',
    shipment: FLAGSHIP,
    vessel: { name: SHIPMENT.vessel.replace(/^MV /, ''), voyage: SHIPMENT.voyage, loa: 300, beam: 40, hull: '#1d2a3a', funnel: '#c8a24a' },
    craneColor: '#2f6db0',
    water: '#2d4a46',
    activity: `${SHIPMENT.vessel} ${SHIPMENT.voyage} loading for Rotterdam`,
  },
  {
    id: 'mundra',
    kind: 'port',
    name: 'Mundra',
    sub: 'MICT · Berth 2',
    code: 'INMUN',
    at: PLACES.mundra.at,
    tz: 'Asia/Kolkata',
    biome: 'arid',
    backdrop: 'flat',
    shipment: 'SHP-2611-0494',
    vessel: { name: 'Kutch Pioneer', voyage: '112E', loa: 190, beam: 30, hull: '#5a2323', funnel: '#2b5a8c' },
    craneColor: '#d9661f',
    water: '#3b5c5a',
    activity: 'Feeder MV Kutch Pioneer 112E holding the slot for the yarn box',
  },
  {
    id: 'rotterdam',
    kind: 'port',
    name: 'Port of Rotterdam',
    sub: 'Maasvlakte II · Berth 7',
    code: 'NLRTM',
    at: PLACES.rotterdam.at,
    tz: 'Europe/Amsterdam',
    biome: 'temperate',
    backdrop: 'windfarm',
    shipment: FLAGSHIP,
    vessel: { name: 'Nordic Aurora', voyage: '211E', loa: 366, beam: 51, hull: '#22324a', funnel: '#b23a2e' },
    craneColor: '#d8dde2',
    water: '#3e5257',
    activity: 'Mega-vessel discharge; the Konkan Meridian berths here on arrival',
  },
  {
    id: 'jebelAli',
    kind: 'port',
    name: 'Jebel Ali',
    sub: 'Terminal 3 · Berth 12',
    code: 'AEJEA',
    at: PLACES.jebelAli.at,
    tz: 'Asia/Dubai',
    biome: 'arid',
    backdrop: 'skyline',
    shipment: 'SHP-2611-0494',
    vessel: { name: 'Gulf Horizon', voyage: '308W', loa: 334, beam: 48, hull: '#263544', funnel: '#e0e3e6' },
    craneColor: '#e6e9ec',
    water: '#2f6f73',
    activity: 'Transhipment hub for the Gulf, East Africa and the Subcontinent',
  },
  {
    id: 'singapore',
    kind: 'port',
    name: 'Singapore',
    sub: 'Pasir Panjang · Berth 21',
    code: 'SGSIN',
    at: PLACES.singapore.at,
    tz: 'Asia/Singapore',
    biome: 'tropical',
    backdrop: 'skyline',
    vessel: { name: 'Straits Pioneer', voyage: '064N', loa: 334, beam: 48, hull: '#1f2f45', funnel: '#3a7d5c' },
    craneColor: '#c9a227',
    water: '#2f5a5e',
    activity: 'The world’s busiest transhipment port, on the Shanghai–JNPT lane',
  },
  {
    id: 'durban',
    kind: 'port',
    name: 'Durban',
    sub: 'Pier 2 · container terminal',
    code: 'ZADUR',
    at: PLACES.durban.at,
    tz: 'Africa/Johannesburg',
    biome: 'temperate',
    backdrop: 'hills',
    vessel: { name: 'Malabar Star', voyage: '033S', loa: 260, beam: 37, hull: '#2d3b2f', funnel: '#c9a227' },
    craneColor: '#b8412f',
    water: '#2c5560',
    activity: 'Indian tractors, pharma and spices arriving from JNPT and Kochi',
  },
  {
    id: 'expressway',
    kind: 'road',
    name: 'Mumbai–Pune Expressway',
    sub: 'Khalapur stretch · km 38',
    at: [18.835, 73.275],
    tz: 'Asia/Kolkata',
    biome: 'tropical',
    backdrop: 'hills',
    shipment: FLAGSHIP,
    lake: true,
    toll: 'Khalapur toll plaza',
    activity: `${SHIPMENT.container} on the expressway to JNPT Gate 4`,
  },
  {
    id: 'nh48-gujarat',
    kind: 'road',
    name: 'NH-48 · Gujarat',
    sub: 'Bharuch–Vadodara stretch',
    at: [21.95, 73.07],
    tz: 'Asia/Kolkata',
    biome: 'arid',
    backdrop: 'flat',
    shipment: 'SHP-2611-0494',
    lake: false,
    toll: 'Karjan toll plaza',
    activity: 'Yarn truck from Surat on the way to Mundra',
  },
];

export const LIVE_BY_ID = Object.fromEntries(LIVE_VIEWS.map((v) => [v.id, v])) as Record<string, LiveView>;
