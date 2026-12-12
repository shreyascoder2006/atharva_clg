/**
 * GET /api/maersk/sailings?from=INNSA&to=FRLEH: live sailings from Maersk's schedule API.
 *
 * The key stays on the server: MAERSK_CONSUMER_KEY (from developer.maersk.com, "Create
 * your app", then the app's Consumer Key) is sent as the Consumer-Key header. Without a
 * key the route answers `no_credentials` and the browser shows labelled sample sailings.
 *
 * The endpoint and its query parameters follow Maersk's point-to-point schedules API as
 * far as public material shows it (ocean-products, asked by origin and destination city
 * and country, operator MAEU). Set MAERSK_SCHEDULES_URL to point at another path if the
 * developer portal lists a different one; the response is normalised by
 * `normaliseSchedules`, which also accepts DCSA Commercial Schedules routes. Not yet run
 * against the live API: it needs a key.
 *
 * Licence terms to respect (terms.maersk.com/api-license-terms): no reselling or sharing
 * the data, no product that replaces Maersk's own service, keep the key secret.
 */
import { LOCODE_CITY, normaliseSchedules, type SailingsResponse } from '../src/autopilot/integrations/sailings';

export const MAERSK_DEFAULT_URL = 'https://api.maersk.com/products/ocean-products';

export interface SailingsOptions {
  key?: string | undefined;
  url?: string | undefined;
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

const LOCODE = /^[A-Z]{5}$/;

export async function fetchSailings(from: string, to: string, o: SailingsOptions = {}): Promise<SailingsResponse> {
  if (!LOCODE.test(from) || !LOCODE.test(to)) return { ok: false, error: 'bad_request', message: 'Send from and to as UN/LOCODEs, e.g. from=INNSA&to=FRLEH.' };
  const key = o.key ?? process.env.MAERSK_CONSUMER_KEY;
  if (!key) return { ok: false, error: 'no_credentials', message: 'No Maersk key on the server. Set MAERSK_CONSUMER_KEY to show live sailings.' };
  const a = LOCODE_CITY[from];
  const b = LOCODE_CITY[to];
  if (!a || !b) return { ok: false, error: 'not_found', message: `No city mapping for ${!a ? from : to} yet.` };

  const url = new URL(o.url ?? process.env.MAERSK_SCHEDULES_URL ?? MAERSK_DEFAULT_URL);
  url.searchParams.set('vesselOperatorCarrierCode', 'MAEU');
  url.searchParams.set('collectionOriginCountryCode', a.country);
  url.searchParams.set('collectionOriginCityName', a.city);
  url.searchParams.set('deliveryDestinationCountryCode', b.country);
  url.searchParams.set('deliveryDestinationCityName', b.city);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 8000);
  try {
    const res = await (o.fetchImpl ?? fetch)(url, { headers: { 'Consumer-Key': key, accept: 'application/json' }, signal: ctrl.signal });
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'no_credentials', message: 'Maersk rejected the key, or this API is not enabled for the app.' };
    if (res.status === 404) return { ok: false, error: 'not_found', message: 'No schedules found for this lane, or the endpoint has moved.' };
    if (res.status === 429) return { ok: false, error: 'rate_limited', message: 'Maersk rate limit reached. Try again in a minute.' };
    if (!res.ok) return { ok: false, error: 'api_error', message: `Maersk answered ${res.status}.` };
    const sailings = normaliseSchedules(await res.json()).slice(0, 6);
    return {
      ok: true,
      result: { source: 'live', carrier: 'Maersk', from, to, sailings, asOf: new Date((o.now ?? Date.now)()).toISOString(), note: sailings.length ? null : 'Maersk returned no sailings for this lane in its default window.' },
    };
  } catch (e) {
    return { ok: false, error: 'api_error', message: (e as Error)?.name === 'AbortError' ? 'Maersk did not answer in time.' : 'Could not reach the Maersk API.' };
  } finally {
    clearTimeout(timer);
  }
}

/** Connect-style middleware for the Vite dev and preview servers. */
export function maerskMiddleware(o: SailingsOptions = {}) {
  return async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, next: () => void) => {
    const [path, query = ''] = (req.url ?? '').split('?');
    if (path !== '/api/maersk/sailings') return next();
    if (req.method !== 'GET') {
      res.statusCode = 405;
      return res.end();
    }
    const q = new URLSearchParams(query);
    const out = await fetchSailings((q.get('from') ?? '').toUpperCase(), (q.get('to') ?? '').toUpperCase(), o);
    res.statusCode = !out.ok && out.error === 'bad_request' ? 400 : 200;
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(out));
  };
}
