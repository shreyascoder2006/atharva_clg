import { describe, expect, it } from 'vitest';
import { GOLDEN_INTENT } from './golden';
import { featuredRecipient, initials, nextSailing, oceanView, portalFor, portalStatus, roadView, shortPlace } from './portals';
import { buildScript } from './script';
import type { OutboundRequest } from './store';

const script = buildScript(GOLDEN_INTENT);
const fm = script.requests.first_mile!;
const ocean = script.requests.ocean!;
const SENT = Date.UTC(2026, 11, 12, 9, 30); // a Saturday

function record(p: Partial<OutboundRequest> & Pick<OutboundRequest, 'gate' | 'providerId' | 'providerName' | 'category'>): OutboundRequest {
  return { id: `rq-${p.gate}-${p.providerId}-1`, sentAt: SENT, status: 'sent', simulated: true, ...p };
}

describe('which requests open a portal', () => {
  it('maps transporters on the first mile to the road desk and lines on the ocean leg to the booking portal', () => {
    expect(portalFor('first_mile', 'transporter')).toBe('road');
    expect(portalFor('ocean', 'shipping_line')).toBe('ocean');
    expect(portalFor('ocean', 'forwarder')).toBeNull();
    expect(portalFor('warehousing', 'warehouse')).toBeNull();
  });
  it('features the first recipient of the portal’s party type', () => {
    expect(featuredRecipient(fm)?.id).toBe('tr-kathiawar');
    expect(featuredRecipient(ocean)?.id).toBe('sl-orion');
    expect(featuredRecipient(script.requests.warehousing!)).toBeNull();
  });
  it('tells the story in order: new in the inbox, under review, then the reply', () => {
    expect(portalStatus({ status: 'accepted' }, 'inbox')).toBe('new');
    expect(portalStatus({ status: 'accepted' }, 'detail')).toBe('reviewing');
    expect(portalStatus({ status: 'sent' }, 'reply')).toBe('reviewing');
    expect(portalStatus({ status: 'quoted' }, 'reply')).toBe('quoted');
  });
});

describe('road desk', () => {
  const base = record({ gate: 'first_mile', providerId: 'tr-kathiawar', providerName: 'Kathiawar Haul Co.', category: 'transporter', units: 20 });

  it('shows only what the approved request shared', () => {
    const v = roadView(base, fm, 'detail');
    expect(v.shared).toEqual(fm.shared);
    expect(v.withheld).toEqual(fm.withheld);
    // The withheld list names what is kept back; none of the data itself appears.
    expect(JSON.stringify({ shared: v.shared, lr: v.lr, tracking: v.tracking })).not.toMatch(/defence|end user|HS code/i);
    const invoice = v.lr.find((f) => f.api === 'invoices[].n_value')!;
    expect(invoice.state).toBe('withheld');
  });

  it('fills the lorry receipt with B2B manifest field names', () => {
    const v = roadView(base, fm, 'detail');
    expect(v.lr.map((f) => f.api)).toEqual(expect.arrayContaining(['ident', 'pickup_location', 'dropoff_location', 'd_mode', 'weight', 'dimensions[]', 'invoices[].ewaybill']));
    expect(v.lr.find((f) => f.api === 'weight')!.value).toBe('20 t per LR (2,00,00,000 g)');
    expect(v.trucks).toBe(20);
    expect(v.totalTrucks).toBe(50);
    expect(v.from).toBe('Rajkot');
    expect(v.to).toBe('Nhava Sheva (JNPT)');
  });

  it('issues one LR per truck on acceptance, and keeps pickup locked while the licence is pending', () => {
    const before = roadView(base, fm, 'reply');
    expect(before.lrRange).toBeNull();
    expect(before.status).toBe('reviewing');
    const v = roadView({ ...base, status: 'accepted', reply: { note: 'Simulated partner response: accepted for 20 trucks, subject to export licence.', at: SENT + 5000 } }, fm, 'reply');
    expect(v.lrRange).toMatch(/^KHC\/LR\/26\/\d{5} – \d{5}$/);
    const [first, last] = v.lrRange!.split('/').pop()!.split(' – ').map(Number);
    expect(last! - first! + 1).toBe(20);
    expect(v.tracking.find((s) => s.label === 'Pickup scheduled')!.state).toBe('locked');
    expect(v.replyNote).toBe('Accepted for 20 trucks, subject to export licence.');
  });

  it('shows a decline as a decline, with no LRs', () => {
    const v = roadView({ ...base, status: 'declined', reply: { note: 'Simulated partner response: declined, no capacity for the dates.', at: SENT } }, fm, 'reply');
    expect(v.status).toBe('declined');
    expect(v.lrRange).toBeNull();
  });
});

describe('ocean booking portal', () => {
  const base = record({ gate: 'ocean', providerId: 'sl-orion', providerName: 'Orion Meridional Line', category: 'shipping_line' });

  it('describes the lane, equipment and sailing from the request', () => {
    const v = oceanView(base, ocean, GOLDEN_INTENT, 'detail');
    expect(v.pol.locode).toBe('INNSA');
    expect(v.pod.locode).toBe('FRLEH');
    expect(v.equipment).toEqual({ count: 50, iso: '22G1', label: '20′ dry container' });
    expect(v.service).toBe('Weekly INNSA → FRLEH (demo)');
    expect(new Date(v.etd).getUTCDay()).toBe(5);
    expect(v.eta - v.etd).toBe(v.transitDays * 86_400_000);
    expect(v.withheld).toEqual(expect.arrayContaining(['Invoice value', 'End user']));
  });

  it('lists DCSA events in order, with the booking confirmation held while the licence is pending', () => {
    const v = oceanView(base, ocean, GOLDEN_INTENT, 'detail');
    expect(v.events.map((e) => e.code)).toEqual(['RECE', 'CONF', 'GTOT', 'GTIN', 'LOAD', 'DEPA', 'ARRI', 'DISC']);
    expect(v.events[0]).toMatchObject({ state: 'actual', when: SENT });
    expect(v.events[1]!.state).toBe('held');
    const planned = v.events.slice(2).map((e) => e.when);
    expect([...planned].sort((a, b) => a - b)).toEqual(planned);
  });

  it('shows the quote only once the reply is in', () => {
    const quoted = { ...base, status: 'quoted' as const, reply: { priceUsd: 1612, transitDays: 24, note: 'Simulated partner response: quote per container, subject to export licence.', at: SENT } };
    expect(oceanView(quoted, ocean, GOLDEN_INTENT, 'detail').quote).toBeNull();
    const v = oceanView(quoted, ocean, GOLDEN_INTENT, 'reply');
    expect(v.quote).toEqual({ priceUsd: 1612, per: 'container', transitDays: 24, validDays: 7 });
    expect(v.replyNote).toBe('Quote per container, subject to export licence.');
  });
});

describe('helpers', () => {
  it('makes short names and places', () => {
    expect(initials('Kathiawar Haul Co.')).toBe('KHC');
    expect(initials('Mahesh P. (owner-driver)')).toBe('MP');
    expect(shortPlace('Rajkot warehouse, Gujarat')).toBe('Rajkot');
    expect(shortPlace('Nhava Sheva (JNPT) (INNSA)')).toBe('Nhava Sheva (JNPT)');
  });
  it('finds the next Friday sailing at least ten days out', () => {
    const d = nextSailing(SENT);
    expect(new Date(d).getUTCDay()).toBe(5);
    expect(d - SENT).toBeGreaterThanOrEqual(10 * 86_400_000 - 9.5 * 3_600_000);
  });
});
