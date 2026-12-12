/**
 * Live sailings for the ocean leg, from a carrier's own schedule API (Maersk).
 *
 * The server route (`server/maersk.ts`) calls the API with the key it holds and returns
 * normalised sailings; without a key it says so, and the browser shows sample sailings,
 * labelled as samples, so the demo never breaks. Sample vessels are named "Sample vessel
 * A" and so on: they are not Maersk's ships and must never read as real data.
 *
 * `normaliseSchedules` accepts the two response shapes the route may see: Maersk's
 * ocean-products schedules (oceanProducts[].transportSchedules[]) and the DCSA Commercial
 * Schedules point-to-point routes that DCSA-compliant carriers publish. It is defensive:
 * unknown fields are ignored and incomplete sailings are dropped, never guessed.
 */
export interface Sailing {
  vessel: string;
  voyage: string | null;
  service: string | null;
  /** ISO date-times. */
  etd: string;
  eta: string;
  transitDays: number;
  /** UN/LOCODEs or names of the ports where the cargo changes ship. */
  transshipments: string[];
}

export interface SailingsResult {
  source: 'live' | 'sample';
  carrier: string;
  from: string;
  to: string;
  sailings: Sailing[];
  /** When the data was fetched, ISO. */
  asOf: string;
  /** Why it is a sample, or anything the person should know. */
  note: string | null;
}

export type SailingsResponse = { ok: true; result: SailingsResult } | { ok: false; error: 'no_credentials' | 'bad_request' | 'api_error' | 'rate_limited' | 'not_found'; message: string };

/** City names and countries the route sends for each UN/LOCODE (the API asks by city). */
export const LOCODE_CITY: Record<string, { city: string; country: string }> = {
  INNSA: { city: 'Nhava Sheva', country: 'IN' },
  INMUN: { city: 'Mundra', country: 'IN' },
  INPAV: { city: 'Pipavav', country: 'IN' },
  INBOM: { city: 'Mumbai', country: 'IN' },
  INMAA: { city: 'Chennai', country: 'IN' },
  FRLEH: { city: 'Le Havre', country: 'FR' },
  NLRTM: { city: 'Rotterdam', country: 'NL' },
  DEHAM: { city: 'Hamburg', country: 'DE' },
  BEANR: { city: 'Antwerp', country: 'BE' },
};

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / DAY));

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const at = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((o, k) => obj(o)?.[k], v);

function fromMaersk(json: unknown): Sailing[] {
  const out: Sailing[] = [];
  for (const product of arr(at(json, 'oceanProducts'))) {
    for (const s of arr(at(product, 'transportSchedules'))) {
      const etd = str(at(s, 'departureDateTime'));
      const eta = str(at(s, 'arrivalDateTime'));
      const legs = arr(at(s, 'transportLegs'));
      const vessel = str(at(s, 'firstDepartureVessel', 'vesselName')) ?? str(at(legs[0], 'transport', 'vessel', 'vesselName'));
      if (!etd || !eta || !vessel) continue;
      const minutes = Number(str(at(s, 'transitTime')) ?? NaN);
      out.push({
        vessel,
        voyage: str(at(legs[0], 'transport', 'carrierDepartureVoyageNumber')),
        service: str(at(legs[0], 'transport', 'carrierServiceName')) ?? str(at(legs[0], 'transport', 'carrierServiceCode')),
        etd,
        eta,
        transitDays: Number.isFinite(minutes) ? Math.round(minutes / 1440) : days(etd, eta),
        transshipments: legs.slice(1).map((l) => str(at(l, 'facilities', 'startLocation', 'UNLocationCode')) ?? str(at(l, 'facilities', 'startLocation', 'cityName'))).filter((x): x is string => !!x),
      });
    }
  }
  return out;
}

function fromDcsa(json: unknown): Sailing[] {
  const out: Sailing[] = [];
  for (const r of arr(json)) {
    const etd = str(at(r, 'placeOfReceipt', 'dateTime'));
    const eta = str(at(r, 'placeOfDelivery', 'dateTime'));
    const legs = arr(at(r, 'legs'));
    const first = legs.find((l) => str(at(l, 'transport', 'vesselName')) ?? str(at(l, 'transport', 'vessel', 'name')));
    const vessel = str(at(first, 'transport', 'vesselName')) ?? str(at(first, 'transport', 'vessel', 'name'));
    if (!etd || !eta || !vessel) continue;
    const partner = arr(at(first, 'transport', 'servicePartners'))[0];
    const transitDays = Number(at(r, 'transitTime'));
    out.push({
      vessel,
      voyage: str(at(partner, 'carrierExportVoyageNumber')) ?? str(at(first, 'transport', 'carrierExportVoyageNumber')),
      service: str(at(first, 'transport', 'carrierServiceName')) ?? str(at(partner, 'carrierServiceName')),
      etd,
      eta,
      transitDays: Number.isFinite(transitDays) ? transitDays : days(etd, eta),
      transshipments: legs.slice(1).map((l) => str(at(l, 'departure', 'location', 'UNLocationCode'))).filter((x): x is string => !!x),
    });
  }
  return out;
}

/** Sailings from either response shape, soonest first. */
export function normaliseSchedules(json: unknown): Sailing[] {
  const list = obj(json) && 'oceanProducts' in (json as Json) ? fromMaersk(json) : fromDcsa(json);
  return list.sort((a, b) => Date.parse(a.etd) - Date.parse(b.etd));
}

/**
 * Sample sailings for when no key is set or the API is unreachable: weekly, from the
 * next Friday at least ten days out, labelled as samples everywhere they appear.
 */
export function sampleSailings(from: string, to: string, now: number, note: string): SailingsResult {
  const d = new Date(now + 10 * DAY);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7));
  const base = d.getTime();
  const sailings: Sailing[] = [0, 1, 2].map((k) => {
    const transit = [24, 26, 23][k];
    const etd = new Date(base + k * 7 * DAY).toISOString();
    return { vessel: `Sample vessel ${'ABC'[k]}`, voyage: `S${k + 1}W`, service: 'Sample weekly service', etd, eta: new Date(Date.parse(etd) + transit * DAY).toISOString(), transitDays: transit, transshipments: k === 1 ? ['Sample hub'] : [] };
  });
  return { source: 'sample', carrier: 'Maersk', from, to, sailings, asOf: new Date(now).toISOString(), note };
}

/** "Fri 25 Dec". */
export const sailingDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
