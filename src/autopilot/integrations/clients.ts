/**
 * The browser side of the two server-backed connectors. Both always return something
 * usable: live sailings or labelled samples; Claude's extraction or the offline one.
 */
import { BookingExtractSchema, extractOffline, type BookingExtract } from './booking';
import { sampleSailings, type SailingsResponse, type SailingsResult } from './sailings';

const SAILINGS_REASON: Record<string, string> = {
  no_credentials: 'Sample sailings: no Maersk key on the server yet',
  not_found: 'Sample sailings: Maersk had no schedule for this lane',
  rate_limited: 'Sample sailings: Maersk rate limit reached',
  api_error: 'Sample sailings: the Maersk API could not be reached',
  bad_request: 'Sample sailings: the lane was not understood',
};

export async function loadSailings(from: string, to: string, fetcher: typeof fetch = fetch, now = Date.now(), timeoutMs = 8000): Promise<SailingsResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetcher(`/api/maersk/sailings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal: ctrl.signal });
    if (!res.ok && res.status !== 400) return sampleSailings(from, to, now, `Sample sailings: the schedules route is unavailable (${res.status})`);
    const body = (await res.json()) as SailingsResponse;
    if (body.ok) return body.result;
    return sampleSailings(from, to, now, SAILINGS_REASON[body.error] ?? 'Sample sailings');
  } catch (e) {
    return sampleSailings(from, to, now, (e as Error)?.name === 'AbortError' ? 'Sample sailings: Maersk took too long' : 'Sample sailings: offline');
  } finally {
    clearTimeout(timer);
  }
}

export interface ExtractOutcome {
  booking: BookingExtract;
  source: 'claude' | 'offline';
  reason: string | null;
}

const EXTRACT_REASON: Record<string, string> = {
  no_credentials: 'No Claude credentials on the server',
  refusal: 'Claude declined this email',
  max_tokens: 'Claude’s response was cut off',
  invalid_output: 'Claude’s response did not validate',
  rate_limited: 'Claude is rate limited',
  api_error: 'The Claude API could not be reached',
  bad_request: 'The email was not accepted',
};

export async function extractBooking(text: string, carrierHint: string | null, fetcher: typeof fetch = fetch, timeoutMs = 8000): Promise<ExtractOutcome> {
  const offline = (reason: string): ExtractOutcome => ({ booking: extractOffline(text, carrierHint), source: 'offline', reason });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetcher('/api/extract-booking', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: ctrl.signal });
    if (!res.ok && res.status !== 400) return offline(`Extraction route unavailable (${res.status})`);
    const body = (await res.json()) as { ok?: boolean; booking?: unknown; error?: string };
    if (!body?.ok) return offline(EXTRACT_REASON[body?.error ?? ''] ?? 'The extraction route returned an error');
    const checked = BookingExtractSchema.safeParse(body.booking);
    if (!checked.success) return offline('Claude’s response did not validate');
    return { booking: checked.data, source: 'claude', reason: null };
  } catch (e) {
    return offline((e as Error)?.name === 'AbortError' ? 'Claude took too long' : 'You appear to be offline');
  } finally {
    clearTimeout(timer);
  }
}
