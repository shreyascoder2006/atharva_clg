/**
 * POST /api/parse-requirement: plain English in, a validated ShipmentIntent out.
 *
 * Runs only on the server (the Vite dev middleware in vite.config.ts). Credentials stay
 * here: `new Anthropic()` reads ANTHROPIC_API_KEY or an `ant auth login` profile. Nothing
 * in src/ imports the SDK, and no VITE_ variable ever carries a key.
 *
 * Every failure comes back as a typed error, and the browser falls back to its offline
 * parser, so the feature works without credentials.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

import { ParseRequestSchema, ShipmentIntentSchema, type ParseResponse } from '../src/autopilot/types';

export const MODEL = 'claude-opus-5-5';

export const SYSTEM_PROMPT = `You turn a shipper's plain-English description of a shipment into a structured shipment intent for a logistics planning tool.

Rules:
- Extract only what the user said. Do not add services, places, dates or quantities they did not mention.
- When you have to assume something to fill a field (for example a port for an inland city), fill it, set "assumed": true on that place, and explain the assumption in "notes".
- List every field you could not determine in "missing".
- Use UN/LOCODEs for ports and cities where you are confident of them (for example INNSA for Nhava Sheva / JNPT, FRLEH for Le Havre, FRPAR for Paris). Use null when unsure.
- "Mumbai port" usually means Nhava Sheva (INNSA) for containers; say so in notes and list INBOM, INMUN and INPAV as alternatives.
- For an inland destination reached by sea, choose the main gateway port as the import port, mark it assumed, and list the on-carriage options (inland waterway or road) without choosing one.
- Quantities: convert to metric tonnes ("1000 tons" is 1000 t).
- Never invent licence numbers, licence types beyond the cargo category, prices, provider or company names, or statistics. Licences and compliance are worked out later by a rules engine.
- Defence, military or weapons-related cargo is category "defence_military". Do not speculate about what the equipment is.`;

/** The slice of the client this route uses, so tests can pass a fake. */
export interface ParseClient {
  beta: { messages: { parse: Anthropic['beta']['messages']['parse'] } };
}

export async function parseRequirement(body: unknown, client?: ParseClient): Promise<ParseResponse> {
  const req = ParseRequestSchema.safeParse(body);
  if (!req.success) return { ok: false, error: 'bad_request', message: 'Send { text, answers? } with text up to 4000 characters.' };
  // Answers to the follow-up chips are applied in the browser, by the same code for both parsers.
  const { text } = req.data;

  let c: ParseClient;
  try {
    c = client ?? new Anthropic();
  } catch {
    return { ok: false, error: 'no_credentials', message: 'No Claude credentials on the server. Run `ant auth login` or set ANTHROPIC_API_KEY.' };
  }

  try {
    const message = await c.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      // If the model declines, the API retries on a fallback model it chooses.
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(ShipmentIntentSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: text }],
    });

    if (message.stop_reason === 'refusal') return { ok: false, error: 'refusal', message: 'Claude declined to parse this request.' };
    if (message.stop_reason === 'max_tokens') return { ok: false, error: 'max_tokens', message: 'The response was cut off before it was complete.' };

    const checked = ShipmentIntentSchema.safeParse(message.parsed_output);
    if (!checked.success) return { ok: false, error: 'invalid_output', message: 'The response did not match the shipment schema.' };
    return { ok: true, intent: checked.data, source: 'claude' };
  } catch (e) {
    // Most specific first.
    if (e instanceof Anthropic.BadRequestError) return { ok: false, error: 'bad_request', message: e.message };
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
      return { ok: false, error: 'no_credentials', message: 'Claude credentials were rejected. Run `ant auth login` or check ANTHROPIC_API_KEY.' };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, error: 'rate_limited', message: 'Rate limited. Try again shortly.' };
    if (e instanceof Anthropic.APIConnectionError) return { ok: false, error: 'api_error', message: 'Could not reach the Claude API.' };
    if (e instanceof Anthropic.APIError) return { ok: false, error: 'api_error', message: e.message };
    if (e instanceof Anthropic.AnthropicError && /auth|api key|credential/i.test(e.message))
      return { ok: false, error: 'no_credentials', message: 'No Claude credentials on the server. Run `ant auth login` or set ANTHROPIC_API_KEY.' };
    return { ok: false, error: 'invalid_output', message: e instanceof Error ? e.message : 'Unknown error' };
  }
}

/** Connect-style middleware for the Vite dev server. */
export function parseRequirementMiddleware() {
  return async (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, next: () => void) => {
    if (req.url?.split('?')[0] !== '/api/parse-requirement') return next();
    if (req.method !== 'POST') {
      res.statusCode = 405;
      return res.end();
    }
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 20_000) {
        res.statusCode = 413;
        return res.end();
      }
    }
    let body: unknown = null;
    try {
      body = JSON.parse(raw);
    } catch {
      /* handled as bad_request below */
    }
    const out = await parseRequirement(body);
    res.statusCode = out.ok ? 200 : out.error === 'bad_request' ? 400 : 200;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(out));
  };
}
