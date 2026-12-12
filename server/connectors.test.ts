import { describe, expect, it, vi } from 'vitest';

import { extractBooking } from './extractBooking';
import { fetchSailings, MAERSK_DEFAULT_URL } from './maersk';
import { MODEL, type ParseClient } from './parseRequirement';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Maersk sailings route', () => {
  it('needs a key, and says so', async () => {
    const f = vi.fn();
    expect(await fetchSailings('INNSA', 'FRLEH', { key: '', fetchImpl: f as never })).toMatchObject({ ok: false, error: 'no_credentials' });
    expect(f).not.toHaveBeenCalled();
  });

  it('rejects a lane that is not two UN/LOCODEs', async () => {
    expect(await fetchSailings('Mumbai', 'FRLEH', { key: 'k' })).toMatchObject({ ok: false, error: 'bad_request' });
  });

  it('asks by city and country with the key in the Consumer-Key header, and normalises the answer', async () => {
    const f = vi.fn(async () =>
      json(200, { oceanProducts: [{ transportSchedules: [{ departureDateTime: '2026-12-19T10:00:00', arrivalDateTime: '2027-01-12T06:00:00', firstDepartureVessel: { vesselName: 'VESSEL ONE' }, transportLegs: [] }] }] }),
    );
    const out = await fetchSailings('INNSA', 'FRLEH', { key: 'secret', fetchImpl: f as never, now: () => 0 });
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(`${url.origin}${url.pathname}`).toBe(MAERSK_DEFAULT_URL);
    expect(url.searchParams.get('collectionOriginCityName')).toBe('Nhava Sheva');
    expect(url.searchParams.get('deliveryDestinationCountryCode')).toBe('FR');
    expect(url.searchParams.get('vesselOperatorCarrierCode')).toBe('MAEU');
    expect((init.headers as Record<string, string>)['Consumer-Key']).toBe('secret');
    expect(out).toMatchObject({ ok: true, result: { source: 'live', carrier: 'Maersk', sailings: [{ vessel: 'VESSEL ONE', transitDays: 24 }] } });
  });

  it('maps HTTP failures to typed errors', async () => {
    const at = (status: number) => fetchSailings('INNSA', 'FRLEH', { key: 'k', fetchImpl: (async () => json(status, {})) as never });
    expect(await at(401)).toMatchObject({ error: 'no_credentials' });
    expect(await at(404)).toMatchObject({ error: 'not_found' });
    expect(await at(429)).toMatchObject({ error: 'rate_limited' });
    expect(await at(500)).toMatchObject({ error: 'api_error' });
    expect(await fetchSailings('INNSA', 'FRLEH', { key: 'k', fetchImpl: (async () => { throw new TypeError('down'); }) as never })).toMatchObject({ error: 'api_error' });
  });
});

describe('booking email route', () => {
  const client = (impl: () => unknown) => {
    const parse = vi.fn(async () => impl());
    return { c: { beta: { messages: { parse } } } as unknown as ParseClient, parse };
  };
  const booking = { kind: 'space_hold', carrier: 'Orion', bookingRef: 'ORN-1', vessel: 'V', voyage: '1E', portOfLoading: 'INNSA', portOfDischarge: 'FRLEH', etd: '2026-12-25', eta: null, equipment: null, rate: null, cutoffs: [], conditions: [] };

  it('asks the configured model for a schema-shaped answer', async () => {
    const { c, parse } = client(() => ({ stop_reason: 'end_turn', parsed_output: booking }));
    expect(await extractBooking({ text: 'Booking ref: ORN-1' }, c)).toEqual({ ok: true, booking, source: 'claude' });
    expect((parse.mock.calls[0] as unknown as [Record<string, unknown>])[0].model).toBe(MODEL);
  });

  it('returns typed errors, and rejects an empty email without calling the API', async () => {
    expect(await extractBooking({ text: 'x' }, client(() => ({ stop_reason: 'refusal' })).c)).toMatchObject({ ok: false, error: 'refusal' });
    expect(await extractBooking({ text: 'x' }, client(() => ({ stop_reason: 'end_turn', parsed_output: { kind: 'nope' } })).c)).toMatchObject({ ok: false, error: 'invalid_output' });
    const { c, parse } = client(() => ({}));
    expect(await extractBooking({ text: '' }, c)).toMatchObject({ ok: false, error: 'bad_request' });
    expect(parse).not.toHaveBeenCalled();
  });
});
