import { useMemo } from 'react';

import { FLAGSHIP, PLACES, type Place, type RouteId, type ShipmentId } from '@/data/shipment';
import { useSchedule } from '@/store/shipment';

export interface LabelSpec {
  id: string;
  place: Place;
  /** Camera distance from the globe centre at which the label is shown. */
  range: [number, number];
  align?: 'left' | 'right' | 'below';
  strong?: boolean;
  /** Ambient network ports: hidden with the network layer. */
  ambient?: boolean;
  /** The ambient corridors this place ends (or sits on). Hovering or tracking one shows the label at any altitude. */
  corridors?: RouteId[];
  /** The live shipment whose route this node is on: at orbit only the selected one's nodes show. */
  shipment?: ShipmentId;
}

/** Endpoints of the ambient corridors, labelled at the lowest priority. */
const AMBIENT_ENDPOINTS: [Place, RouteId[], LabelSpec['align']?][] = [
  [PLACES.shanghai, ['ambShanghaiJnpt', 'ambShanghaiLongBeach', 'ambChancayShanghai']],
  [PLACES.singapore, ['ambShanghaiJnpt']],
  [PLACES.chennai, ['ambChennaiFelixstowe']],
  [PLACES.colombo, ['ambChennaiFelixstowe']],
  // Felixstowe sits due west of Rotterdam, whose label runs left: drop it below.
  [PLACES.felixstowe, ['ambChennaiFelixstowe'], 'below'],
  [PLACES.newark, ['ambRotterdamNewark']],
  [PLACES.mombasa, ['ambJebelAliMombasa']],
  [PLACES.longBeach, ['ambShanghaiLongBeach']],
  [PLACES.chancay, ['ambChancayShanghai'], 'left'],
  [PLACES.santos, ['ambMundraSantos']],
  [PLACES.newcastleAu, ['ambNewcastleKrishnapatnam']],
  [PLACES.krishnapatnam, ['ambNewcastleKrishnapatnam']],
  [PLACES.sanAntonio, ['ambSanAntonioPhiladelphia'], 'left'],
  [PLACES.panama, ['ambSanAntonioPhiladelphia'], 'left'],
  [PLACES.philadelphia, ['ambSanAntonioPhiladelphia']],
  [PLACES.hyd, ['ambAirHydOrd']],
  [PLACES.ord, ['ambAirHydOrd'], 'left'],
  [PLACES.nbo, ['ambAirNboAms']],
  [PLACES.schiphol, ['ambAirNboAms']],
  [PLACES.bog, ['ambAirBogMia'], 'left'],
  [PLACES.mia, ['ambAirBogMia']],
  [PLACES.bom, ['ambAirBomLos'], 'left'],
  [PLACES.los, ['ambAirBomLos'], 'left'],
  [PLACES.chongqing, ['ambRailChongqingDuisburg']],
  [PLACES.portKlang, ['ambChennaiPortKlang']],
  [PLACES.cochin, ['ambCochinDurban'], 'left'],
  [PLACES.durban, ['ambCochinDurban', 'ambJnptDurban']],
  [PLACES.vizag, ['ambVizagChittagong']],
  [PLACES.chittagong, ['ambVizagChittagong']],
  [PLACES.fremantle, ['ambSingaporeFremantle'], 'left'],
  [PLACES.del, ['ambAirDelDxb']],
  [PLACES.dxb, ['ambAirDelDxb'], 'below'],
  [PLACES.sin, ['ambAirBlrSin'], 'below'],
  [PLACES.maa, ['ambAirMaaLhr']],
  [PLACES.lhr, ['ambAirMaaLhr'], 'left'],
  [PLACES.ccu, ['ambAirCcuHkg']],
  [PLACES.hkg, ['ambAirCcuHkg']],
  [PLACES.gru, ['ambAirGruMad'], 'left'],
  [PLACES.mad, ['ambAirGruMad'], 'left'],
  [PLACES.dadri, ['ambRailJnptDadri']],
];

const GLOBAL = 1.5;
const LOCAL = 1.12;

/** Hub labels for the current routing, shared by the 3D driver and the DOM overlay. */
export function usePlaceSpecs(): LabelSpec[] {
  const schedule = useSchedule();
  return useMemo(() => {
    const routes = new Set(schedule.legs.map((l) => l.routeId));
    const g = (place: Place, extra: Partial<LabelSpec> = {}): LabelSpec => ({
      id: `g:${place.id}`,
      place,
      range: [GLOBAL, 99],
      ...extra,
    });
    const l = (place: Place, extra: Partial<LabelSpec> = {}): LabelSpec => ({
      id: `l:${place.id}`,
      place,
      range: [0, LOCAL],
      ...extra,
    });
    const out: LabelSpec[] = [
      g(PLACES.jnpt, { strong: true, align: 'below', shipment: FLAGSHIP }),
      g(PLACES.rotterdam, { strong: true, align: 'left', shipment: FLAGSHIP }),
      g(PLACES.suez, { shipment: FLAGSHIP }),
      g(PLACES.babElMandeb, { align: 'left', shipment: FLAGSHIP }),
      g(PLACES.gibraltar, { align: 'left', shipment: FLAGSHIP }),
      g(PLACES.jebelAli, { shipment: 'SHP-2611-0494' }),
      l(PLACES.chakan, { strong: true, shipment: FLAGSHIP }),
      l(PLACES.talegaon, { shipment: FLAGSHIP }),
      l(PLACES.lonavala, { shipment: FLAGSHIP }),
      l(PLACES.khandala, { align: 'left', shipment: FLAGSHIP }),
      l(PLACES.panvel),
      l(PLACES.mumbai, { align: 'left' }),
      l({ ...PLACES.jnpt, name: 'JNPT · Gate 4' }, { strong: true, shipment: FLAGSHIP }),

      // SHP-2611-0519 and SHP-2611-0494.
      g(PLACES.blr, { strong: true, align: 'below', shipment: 'SHP-2611-0519' }),
      g(PLACES.fra, { strong: true, shipment: 'SHP-2611-0519' }),
      g(PLACES.mundra, { strong: true, align: 'left', shipment: 'SHP-2611-0494' }),
      g(PLACES.surat, { shipment: 'SHP-2611-0494' }),
      l(PLACES.ecity, { strong: true, shipment: 'SHP-2611-0519' }),
      l(PLACES.blr, { strong: true, align: 'left', shipment: 'SHP-2611-0519' }),
      l({ ...PLACES.mundra, name: 'Mundra · MICT' }, { strong: true, align: 'left', shipment: 'SHP-2611-0494' }),
      l(PLACES.surat, { strong: true, shipment: 'SHP-2611-0494' }),

      // Ambient network ports: at mid zoom, or at any altitude while their corridor is hovered or tracked.
      ...AMBIENT_ENDPOINTS.map(([p, corridors, align]) => g(p, { id: `a:${p.id}`, range: [1.15, 2.2], ambient: true, corridors, align })),
    ];
    if (routes.has('seaCape')) out.push(g(PLACES.cape, { align: 'left', shipment: FLAGSHIP }));
    if (routes.has('airDwcAms')) out.push(g(PLACES.schiphol, { shipment: FLAGSHIP }));
    return out;
  }, [schedule]);
}
