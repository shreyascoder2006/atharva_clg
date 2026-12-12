import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';

import { GOLDEN_INTENT, GOLDEN_TEXT } from '../src/autopilot/golden';
import { MODEL, parseRequirement, type ParseClient } from './parseRequirement';

const client = (impl: () => unknown): { c: ParseClient; parse: ReturnType<typeof vi.fn> } => {
  const parse = vi.fn(async () => impl());
  return { c: { beta: { messages: { parse } } } as unknown as ParseClient, parse };
};

describe('server parse route', () => {
  it('asks the configured model for a schema-shaped answer and returns it', async () => {
    const { c, parse } = client(() => ({ stop_reason: 'end_turn', parsed_output: GOLDEN_INTENT }));
    const out = await parseRequirement({ text: GOLDEN_TEXT }, c);
    expect(out).toEqual({ ok: true, intent: GOLDEN_INTENT, source: 'claude' });
    const args = parse.mock.calls[0][0] as Record<string, unknown>;
    expect(args.model).toBe(MODEL);
    expect(args.max_tokens).toBe(16000);
    expect(args.fallbacks).toBe('default');
    expect((args.output_config as { effort: string }).effort).toBe('low');
  });

  it('returns typed errors for refusals, truncation and bad output', async () => {
    expect(await parseRequirement({ text: 'x' }, client(() => ({ stop_reason: 'refusal', parsed_output: null })).c)).toMatchObject({ ok: false, error: 'refusal' });
    expect(await parseRequirement({ text: 'x' }, client(() => ({ stop_reason: 'max_tokens', parsed_output: null })).c)).toMatchObject({ ok: false, error: 'max_tokens' });
    expect(await parseRequirement({ text: 'x' }, client(() => ({ stop_reason: 'end_turn', parsed_output: { nope: 1 } })).c)).toMatchObject({ ok: false, error: 'invalid_output' });
  });

  it('maps SDK errors, most specific first', async () => {
    const auth = new Anthropic.AuthenticationError(401, undefined, 'no', new Headers());
    const rate = new Anthropic.RateLimitError(429, undefined, 'slow', new Headers());
    const conn = new Anthropic.APIConnectionError({ message: 'down' });
    expect(await parseRequirement({ text: 'x' }, client(() => { throw auth; }).c)).toMatchObject({ error: 'no_credentials' });
    expect(await parseRequirement({ text: 'x' }, client(() => { throw rate; }).c)).toMatchObject({ error: 'rate_limited' });
    expect(await parseRequirement({ text: 'x' }, client(() => { throw conn; }).c)).toMatchObject({ error: 'api_error' });
  });

  it('rejects a malformed request without calling the API', async () => {
    const { c, parse } = client(() => ({}));
    expect(await parseRequirement({ text: '' }, c)).toMatchObject({ ok: false, error: 'bad_request' });
    expect(parse).not.toHaveBeenCalled();
  });
});
