import { afterEach, describe, expect, it, vi } from 'vitest';

import { GOLDEN_INTENT, GOLDEN_TEXT } from './golden';
import { comparable, localParse } from './localParser';
import { parseRequirement } from './parseRequirement';

const respond = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

afterEach(() => vi.useRealTimers());

describe('client parser', () => {
  it('uses Claude’s intent when the route answers with a valid one', async () => {
    const out = await parseRequirement(GOLDEN_TEXT, {}, respond({ ok: true, intent: GOLDEN_INTENT, source: 'claude' }) as unknown as typeof fetch);
    expect(out.source).toBe('claude');
    expect(comparable(out.intent)).toEqual(comparable(GOLDEN_INTENT));
  });

  it('falls back to the offline parser on a typed error, with a reason', async () => {
    const out = await parseRequirement(GOLDEN_TEXT, {}, respond({ ok: false, error: 'no_credentials', message: '' }) as unknown as typeof fetch);
    expect(out.source).toBe('offline');
    expect(out.reason).toMatch(/credentials/);
    expect(comparable(out.intent)).toEqual(comparable(localParse(GOLDEN_TEXT)));
  });

  it('falls back when the response does not validate, or the network fails', async () => {
    expect((await parseRequirement(GOLDEN_TEXT, {}, respond({ ok: true, intent: { commodity: 1 } }) as unknown as typeof fetch)).source).toBe('offline');
    const down = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect((await parseRequirement(GOLDEN_TEXT, {}, down as unknown as typeof fetch)).source).toBe('offline');
  });

  it('gives up on Claude after 6 seconds', async () => {
    vi.useFakeTimers();
    const hang = vi.fn((_: unknown, init?: RequestInit) => new Promise<Response>((_r, reject) => init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))));
    const p = parseRequirement(GOLDEN_TEXT, {}, hang as unknown as typeof fetch);
    await vi.advanceTimersByTimeAsync(6001);
    const out = await p;
    expect(out.source).toBe('offline');
    expect(out.reason).toMatch(/6 s/);
  });
});
