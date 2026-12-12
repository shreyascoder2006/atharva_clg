/**
 * POST /api/extract-booking: a carrier or forwarder email in, a validated BookingExtract
 * out (reference, vessel, dates, cut-offs, conditions).
 *
 * Same pattern as the brief parser: the Claude key stays on the server, every failure is
 * a typed error, and the browser falls back to its rules-based extractor.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

import { BookingExtractSchema, ExtractRequestSchema, type ExtractResponse } from '../src/autopilot/integrations/booking';
import { MODEL, type ParseClient } from './parseRequirement';

export const EXTRACT_PROMPT = `You read emails from shipping lines and freight forwarders and extract the booking details a logistics platform needs.

Rules:
- Extract only what the email says. Use null for anything it does not state; never guess a vessel, date, reference or rate.
- Copy references, vessel names and rates exactly as written.
- Dates as YYYY-MM-DD; cut-offs as YYYY-MM-DDTHH:mm in the timezone the email gives.
- "kind": booking_confirmation only if the email confirms the booking; space_hold if space is held pending a condition; quote for a rate offer.
- List every condition the booking depends on (for example a licence, a payment or a deadline), one short sentence each.`;

export async function extractBooking(body: unknown, client?: ParseClient): Promise<ExtractResponse> {
  const req = ExtractRequestSchema.safeParse(body);
  if (!req.success) return { ok: false, error: 'bad_request', message: 'Send { text } with up to 12,000 characters.' };
  let c: ParseClient;
  try {
    c = client ?? new Anthropic();
  } catch {
    return { ok: false, error: 'no_credentials', message: 'No Claude credentials on the server.' };
  }
  try {
    const message = await c.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(BookingExtractSchema) },
      system: EXTRACT_PROMPT,
      messages: [{ role: 'user', content: req.data.text }],
    });
    if (message.stop_reason === 'refusal') return { ok: false, error: 'refusal', message: 'Claude declined to read this email.' };
    if (message.stop_reason === 'max_tokens') return { ok: false, error: 'max_tokens', message: 'The response was cut off.' };
    const checked = BookingExtractSchema.safeParse(message.parsed_output);
    if (!checked.success) return { ok: false, error: 'invalid_output', message: 'The response did not match the booking schema.' };
    return { ok: true, booking: checked.data, source: 'claude' };
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError) return { ok: false, error: 'bad_request', message: e.message };
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { ok: false, error: 'no_credentials', message: 'Claude credentials were rejected.' };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: 'rate_limited', message: 'Rate limited. Try again shortly.' };
    if (e instanceof Anthropic.APIConnectionError) return { ok: false, error: 'api_error', message: 'Could not reach the Claude API.' };
    if (e instanceof Anthropic.APIError) return { ok: false, error: 'api_error', message: e.message };
    if (e instanceof Anthropic.AnthropicError && /auth|api key|credential/i.test(e.message)) return { ok: false, error: 'no_credentials', message: 'No Claude credentials on the server.' };
    return { ok: false, error: 'invalid_output', message: e instanceof Error ? e.message : 'Unknown error' };
  }
}

export function extractBookingMiddleware() {
  return async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, next: () => void) => {
    if (req.url?.split('?')[0] !== '/api/extract-booking') return next();
    if (req.method !== 'POST') {
      res.statusCode = 405;
      return res.end();
    }
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 40_000) {
        res.statusCode = 413;
        return res.end();
      }
    }
    let body: unknown = null;
    try {
      body = JSON.parse(raw);
    } catch {
      /* handled as bad_request */
    }
    const out = await extractBooking(body);
    res.statusCode = !out.ok && out.error === 'bad_request' ? 400 : 200;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(out));
  };
}
