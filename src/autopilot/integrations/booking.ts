/**
 * Email-in: a carrier's booking email becomes structured data the shipment can use
 * (booking reference, vessel, sailing date and the cut-offs everyone has to meet).
 *
 * Claude does the extraction on the server (`/api/extract-booking`, same pattern as the
 * brief parser); this file has the schema both sides share, the offline extractor the
 * browser falls back to, and the demo's email. The email is from the demo network's
 * fictional line, at a `.example` address, built from the same ocean view its portal shows.
 */
import { z } from 'zod';

export const CUTOFF_KINDS = ['documentation', 'vgm', 'port', 'other'] as const;

export const BookingExtractSchema = z.object({
  kind: z.enum(['booking_confirmation', 'space_hold', 'quote', 'other']).describe('What the email is: a confirmed booking, space held pending a condition, a rate quote, or something else'),
  carrier: z.string().nullable(),
  bookingRef: z.string().nullable().describe('The booking or space-hold reference exactly as written'),
  vessel: z.string().nullable(),
  voyage: z.string().nullable(),
  portOfLoading: z.string().nullable().describe('UN/LOCODE when given, else the name'),
  portOfDischarge: z.string().nullable(),
  etd: z.string().nullable().describe('Departure date as YYYY-MM-DD'),
  eta: z.string().nullable().describe('Arrival date as YYYY-MM-DD'),
  equipment: z.string().nullable(),
  rate: z.string().nullable().describe('The rate exactly as written, with currency and basis'),
  cutoffs: z.array(z.object({ kind: z.enum(CUTOFF_KINDS), label: z.string(), at: z.string().describe('YYYY-MM-DDTHH:mm in the timezone given, or YYYY-MM-DD') })),
  conditions: z.array(z.string()).describe('Conditions the booking depends on, one short sentence each'),
});
export type BookingExtract = z.infer<typeof BookingExtractSchema>;

export const ExtractRequestSchema = z.object({ text: z.string().min(1).max(12_000) });

export type ExtractResponse =
  | { ok: true; booking: BookingExtract; source: 'claude' }
  | { ok: false; error: 'no_credentials' | 'refusal' | 'max_tokens' | 'invalid_output' | 'rate_limited' | 'api_error' | 'bad_request'; message: string };

export interface Email {
  from: string;
  to: string;
  subject: string;
  receivedAt: number;
  body: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "22 Dec 2026, 12:00" or "Fri 25 Dec 2026" → "2026-12-22T12:00" / "2026-12-25". */
export function isoFromText(s: string): string | null {
  const m = s.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})(?:[,\s]+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  const mon = MONTHS.indexOf(m[2].toLowerCase());
  if (mon < 0) return null;
  const date = `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return m[4] ? `${date}T${m[4].padStart(2, '0')}:${m[5]}` : date;
}

/**
 * The demo line's space-hold email for our RFQ. Cut-offs are set back from the sailing
 * the way lines usually set them: documents three days before, VGM and port two.
 */
export function spaceHoldEmail(o: {
  carrier: string;
  host: string;
  ourRef: string;
  bookingRef: string;
  vessel: string;
  voyage: string;
  pol: { code: string; name: string };
  pod: { code: string; name: string };
  etd: number;
  eta: number;
  equipment: string;
  rate: string | null;
  licenceHeld: boolean;
  receivedAt: number;
}): Email {
  const at = (daysBefore: number, hhmm: string) => `${new Date(o.etd - daysBefore * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${hhmm} IST`;
  const body = [
    'Dear One Platform team,',
    '',
    `Thank you for your request ${o.ourRef}. We have ${o.licenceHeld ? 'held space' : 'confirmed space'} as below.`,
    '',
    `Booking ref: ${o.bookingRef}`,
    `Vessel / voyage: ${o.vessel} / ${o.voyage}`,
    `Port of loading: ${o.pol.name} (${o.pol.code})`,
    `Port of discharge: ${o.pod.name} (${o.pod.code})`,
    `ETD: ${day(o.etd)}`,
    `ETA: ${day(o.eta)}`,
    `Equipment: ${o.equipment}`,
    ...(o.rate ? [`Rate: ${o.rate}`] : []),
    '',
    'Cut-offs:',
    `- SI / documentation cut-off: ${at(3, '12:00')}`,
    `- VGM cut-off: ${at(2, '18:00')}`,
    `- Port (CY) cut-off: ${at(2, '23:59')}`,
    '',
    ...(o.licenceHeld
      ? ['Space is held for 7 days. The booking will be confirmed only once the shipper’s export licence is filed with us.', '']
      : ['Please send shipping instructions before the documentation cut-off.', '']),
    `Regards,`,
    `Sales desk, ${o.carrier} (demo)`,
    `This is a simulated email from a fictional company.`,
  ].join('\n');
  return { from: `sales-desk@${o.host}`, to: 'bookings@one-platform.example', subject: `${o.licenceHeld ? 'Space held' : 'Booking confirmed'} · ${o.bookingRef} · ${o.pol.code} → ${o.pod.code}`, receivedAt: o.receivedAt, body };
}

const line = (text: string, label: RegExp) => text.match(new RegExp(`^\\s*(?:-\\s*)?${label.source}\\s*:\\s*(.+)$`, 'im'))?.[1]?.trim() ?? null;

/** The rules-based extractor: labelled lines only. Used when Claude is not available. */
export function extractOffline(text: string, carrierHint: string | null = null): BookingExtract {
  const vv = line(text, /vessel\s*\/\s*voyage/);
  const [vessel, voyage] = vv ? vv.split('/').map((x) => x.trim()) : [null, null];
  const code = (s: string | null) => s?.match(/\(([A-Z]{5})\)/)?.[1] ?? s;
  const etd = line(text, /ETD/);
  const eta = line(text, /ETA/);
  const cutoffs: BookingExtract['cutoffs'] = [];
  const add = (kind: BookingExtract['cutoffs'][number]['kind'], label: string, re: RegExp) => {
    const v = line(text, re);
    const iso = v ? isoFromText(v) : null;
    if (iso) cutoffs.push({ kind, label, at: iso });
  };
  add('documentation', 'SI / documentation', /SI\s*\/\s*documentation cut-?off/);
  add('vgm', 'VGM', /VGM cut-?off/);
  add('port', 'Port (CY)', /Port\s*\(CY\)\s*cut-?off/);
  const held = /\bheld\b|hold/i.test(text) && /licen[cs]e/i.test(text);
  const conditions = [
    ...(held ? ['Booking confirmed only once the shipper’s export licence is filed.'] : []),
    ...(text.match(/held for (\d+) days/i) ? [`Space held for ${text.match(/held for (\d+) days/i)![1]} days.`] : []),
  ];
  return {
    kind: /booking confirmed|confirmed space/i.test(text) ? 'booking_confirmation' : held ? 'space_hold' : /quote|rate/i.test(text) ? 'quote' : 'other',
    carrier: carrierHint ?? text.match(/Sales desk,\s*(.+?)(?:\s*\(demo\))?$/im)?.[1] ?? null,
    bookingRef: line(text, /Booking ref(?:erence)?/),
    vessel: vessel ?? null,
    voyage: voyage ?? null,
    portOfLoading: code(line(text, /Port of loading/)),
    portOfDischarge: code(line(text, /Port of discharge/)),
    etd: etd ? isoFromText(etd) : null,
    eta: eta ? isoFromText(eta) : null,
    equipment: line(text, /Equipment/),
    rate: line(text, /Rate/),
    cutoffs,
    conditions,
  };
}
