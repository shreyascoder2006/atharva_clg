/**
 * The browser side of parsing: ask the server route (Claude), validate what comes back,
 * and fall back to the offline parser on any failure. The brief always gets an intent.
 */
import { applyAnswers, localParse } from './localParser';
import { ShipmentIntentSchema, type Answers, type ShipmentIntent } from './types';

export const PARSE_TIMEOUT_MS = 6000;

export interface ParseOutcome {
  intent: ShipmentIntent;
  source: 'claude' | 'offline';
  /** Why the offline parser was used, when it was. */
  reason?: string;
}

const REASON: Record<string, string> = {
  no_credentials: 'No Claude credentials on the server',
  refusal: 'Claude declined this request',
  max_tokens: 'Claude’s response was cut off',
  invalid_output: 'Claude’s response did not validate',
  rate_limited: 'Claude is rate limited',
  api_error: 'The Claude API could not be reached',
  bad_request: 'The request was not accepted',
};

export async function parseRequirement(text: string, answers: Answers = {}, fetcher: typeof fetch = fetch): Promise<ParseOutcome> {
  const offline = (reason: string): ParseOutcome => ({ intent: localParse(text, answers), source: 'offline', reason });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PARSE_TIMEOUT_MS);
  try {
    const res = await fetcher('/api/parse-requirement', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, answers }),
      signal: ctrl.signal,
    });
    if (!res.ok && res.status !== 400) return offline(`Parser route unavailable (${res.status})`);
    const body = (await res.json()) as { ok?: boolean; intent?: unknown; error?: string };
    if (!body?.ok) return offline(REASON[body?.error ?? ''] ?? 'The parser route returned an error');
    const checked = ShipmentIntentSchema.safeParse(body.intent);
    if (!checked.success) return offline('Claude’s response did not validate');
    return { intent: applyAnswers(checked.data, answers), source: 'claude' };
  } catch (e) {
    return offline((e as Error)?.name === 'AbortError' ? 'Claude took longer than 6 s' : 'You appear to be offline');
  } finally {
    clearTimeout(timer);
  }
}
