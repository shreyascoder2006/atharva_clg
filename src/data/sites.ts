/**
 * Places on the network you can zoom into: the factories, godowns and ships behind the
 * three live shipments. Each opens as a 3D site twin (components/sites) at real scale,
 * from the outside in. Companies and vessels are the platform's fictional seed data.
 */
import type { LatLon } from '@/lib/geo';
import { FLAGSHIP, PLACES, SHIPMENT, type ShipmentId } from './shipment';

/**
 * Off until the site scenes land: with it off, no site tags show on the globe and zooming
 * in never enters a site, so the Control Tower behaves exactly as before.
 */
export const SITE_TWINS = false;

export type SiteKind = 'factory' | 'godown' | 'ship';

/** Which scene a site uses, and how it is dressed. */
export type SiteVariant = 'machining' | 'pharma' | 'textile' | 'icd' | 'dc' | 'cold' | 'mainliner' | 'feeder';

export interface Site {
  id: string;
  kind: SiteKind;
  variant: SiteVariant;
  name: string;
  operator: string;
  place: string;
  /** Fixed sites; ships follow their shipment's vessel instead. */
  at?: LatLon;
  /** Where a ship waits while its shipment is not at sea. */
  berth?: LatLon;
  shipment: ShipmentId;
  /** One line on what is happening there now. */
  activity: string;
  facts: { label: string; value: string }[];
  /** Painted on signage, cartons and screens inside the scene. */
  sign: string;
}

export const SITES: Site[] = [
  {
    id: 'chakan-plant',
    kind: 'factory',
    variant: 'machining',
    name: 'Chakan plant',
    operator: SHIPMENT.shipper,
    place: 'Chakan MIDC, Pune',
    at: PLACES.chakan.at,
    shipment: FLAGSHIP,
    activity: `Machining and packing ${SHIPMENT.packages.replace(' PLT', ' pallets')} of ${SHIPMENT.cargo.toLowerCase()} into ${SHIPMENT.container}`,
    facts: [
      { label: 'Product', value: SHIPMENT.cargo },
      { label: 'HS code', value: SHIPMENT.hsCode },
      { label: 'Outbound', value: `${SHIPMENT.packages} · ${SHIPMENT.grossKg.toLocaleString('en-US')} kg` },
      { label: 'Container', value: SHIPMENT.container },
    ],
    sign: 'DECCAN PRECISION COMPONENTS',
  },
  {
    id: 'ecity-plant',
    kind: 'factory',
    variant: 'pharma',
    name: 'Electronic City plant',
    operator: 'Kaveri Biologics Pvt Ltd',
    place: 'Electronic City, Bengaluru',
    at: PLACES.ecity.at,
    shipment: 'SHP-2611-0519',
    activity: 'Filling and packing insulin biosimilar vials into qualified 2–8 °C shippers',
    facts: [
      { label: 'Product', value: 'Insulin biosimilar vials' },
      { label: 'HS code', value: '3004.31' },
      { label: 'Storage', value: '2–8 °C, GMP grade C packing hall' },
      { label: 'Outbound', value: '2 × PMC ULD' },
    ],
    sign: 'KAVERI BIOLOGICS',
  },
  {
    id: 'surat-mill',
    kind: 'factory',
    variant: 'textile',
    name: 'Sachin GIDC yarn mill',
    operator: 'Tapi Technical Textiles Ltd',
    place: 'Sachin GIDC, Surat',
    at: PLACES.surat.at,
    shipment: 'SHP-2611-0494',
    activity: 'Winding polyester filament yarn onto cones and palletising for Jebel Ali',
    facts: [
      { label: 'Product', value: 'Polyester filament yarn (FDY)' },
      { label: 'HS code', value: '5402.47' },
      { label: 'Lines', value: '12 winders · 2 packing cells' },
    ],
    sign: 'TAPI TECHNICAL TEXTILES',
  },
  {
    id: 'talegaon-icd',
    kind: 'godown',
    variant: 'icd',
    name: 'Talegaon ICD',
    operator: 'Talegaon Inland Container Depot',
    place: 'Talegaon Dabhade, Pune',
    at: PLACES.talegaon.at,
    shipment: FLAGSHIP,
    activity: 'Bonded CFS shed: export cargo aggregated, examined and stuffed before rail to JNPT',
    facts: [
      { label: 'Type', value: 'Container freight station, customs bonded' },
      { label: 'Racking', value: '5 levels · 1,560 pallet positions' },
      { label: 'Rail', value: 'Daily rake to JNPT' },
    ],
    sign: 'TALEGAON ICD · CFS',
  },
  {
    id: 'duisburg-dc',
    kind: 'godown',
    variant: 'dc',
    name: 'duisport consignee DC',
    operator: SHIPMENT.consignee,
    place: 'duisport, Duisburg',
    at: PLACES.duisburg.at,
    shipment: FLAGSHIP,
    activity: `Inbound bay reserved for ${SHIPMENT.container} after rail from Rotterdam`,
    facts: [
      { label: 'Inbound', value: `${SHIPMENT.packages} · ${SHIPMENT.cargo}` },
      { label: 'Racking', value: '6 levels · narrow aisle' },
      { label: 'Consignee', value: SHIPMENT.consignee },
    ],
    sign: 'RHEIN-RUHR ANTRIEBSTECHNIK',
  },
  {
    id: 'morfelden-dc',
    kind: 'godown',
    variant: 'cold',
    name: 'Mörfelden pharma DC',
    operator: 'Main-Taunus Pharma Logistik',
    place: 'Mörfelden, near Frankfurt',
    at: PLACES.morfelden.at,
    shipment: 'SHP-2611-0519',
    activity: 'GDP cold store: 2–8 °C chamber awaiting the vials from FRA',
    facts: [
      { label: 'Chamber', value: '2–8 °C, mapped and alarmed' },
      { label: 'Racking', value: '4 levels · 640 pallet positions' },
      { label: 'Inbound', value: '2 × PMC ULD from SKB 761' },
    ],
    sign: 'MAIN-TAUNUS PHARMA LOGISTIK',
  },
  {
    id: 'jafza-dc',
    kind: 'godown',
    variant: 'dc',
    name: 'JAFZA consignee DC',
    operator: 'Gulf Weave Trading FZE',
    place: 'Jebel Ali Free Zone, Dubai',
    at: PLACES.jafza.at,
    shipment: 'SHP-2611-0494',
    activity: 'Yarn bay waiting on the Mundra release of SHP-2611-0494',
    facts: [
      { label: 'Inbound', value: 'Polyester filament yarn · 22 pallets' },
      { label: 'Racking', value: '5 levels · selective' },
    ],
    sign: 'GULF WEAVE TRADING',
  },
  {
    id: 'konkan-meridian',
    kind: 'ship',
    variant: 'mainliner',
    name: `${SHIPMENT.vessel} ${SHIPMENT.voyage}`,
    operator: 'Arabian Gateway Logistics (booking)',
    place: 'JNPT → Suez → Rotterdam',
    berth: [18.93, 72.93],
    shipment: FLAGSHIP,
    activity: `${SHIPMENT.container} loaded under deck, bay 34, for Rotterdam`,
    facts: [
      { label: 'Type', value: 'Container ship · 6,600 TEU' },
      { label: 'Length', value: '300 m · beam 40 m' },
      { label: 'Your box', value: `${SHIPMENT.container} · bay 34` },
    ],
    sign: 'KONKAN MERIDIAN',
  },
  {
    id: 'kutch-pioneer',
    kind: 'ship',
    variant: 'feeder',
    name: 'MV Kutch Pioneer 112E',
    operator: 'Feeder service, Mundra → Jebel Ali',
    place: 'Mundra → Jebel Ali',
    berth: [22.72, 69.69],
    shipment: 'SHP-2611-0494',
    activity: 'Feeder holding the 112E slot for the yarn box',
    facts: [
      { label: 'Type', value: 'Feeder container ship · 1,700 TEU' },
      { label: 'Length', value: '170 m · beam 27 m' },
    ],
    sign: 'KUTCH PIONEER',
  },
];

export const SITE_BY_ID = Object.fromEntries(SITES.map((s) => [s.id, s])) as Record<string, Site>;
