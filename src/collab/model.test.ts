import { describe, expect, it } from 'vitest';

import { ROLES } from '@/data/shipment';
import { applyAction, PERSONAS, seedState, visibleTo, type CollabState, type PersonaRole } from './model';
import { createCollabHub } from '../../server/collab';

const HASH = 'a'.repeat(64);

function run(state: CollabState, steps: [PersonaRole, string | null, Parameters<typeof applyAction>[3]][]): CollabState {
  let s = state;
  for (const [who, id, action] of steps) {
    const out = applyAction(s, who, id, action, 1000);
    if (!out.ok) throw new Error(`${who} ${action.kind}: ${out.error}`);
    s = out.state;
  }
  return s;
}

describe('shared workspace rules', () => {
  it('uses the same fictional companies as the shipment', () => {
    for (const r of ['exporter', 'forwarder', 'broker', 'transporter'] as const) {
      expect(PERSONAS[r].org).toBe(ROLES[r].org);
      expect(PERSONAS[r].person).toBe(ROLES[r].person);
    }
  });

  it('only the assigned company can act on its task', () => {
    const s = seedState(0);
    const out = applyAction(s, 'broker', 't-gatein', { kind: 'accept' }, 1);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.status).toBe(403);
    expect(applyAction(s, 'transporter', 't-gatein', { kind: 'accept' }, 1).ok).toBe(true);
  });

  it('a task needing a document cannot be finished without one', () => {
    const s = run(seedState(0), [['transporter', 't-gatein', { kind: 'accept' }]]);
    const out = applyAction(s, 'transporter', 't-gatein', { kind: 'done' }, 2);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/upload/i);
    const s2 = run(s, [
      ['transporter', 't-gatein', { kind: 'document', name: 'gate-in.jpg', size: 2048, sha256: HASH }],
      ['transporter', 't-gatein', { kind: 'done' }],
    ]);
    expect(s2.tasks.find((t) => t.id === 't-gatein')?.status).toBe('done');
  });

  it('a task waits for the one before it', () => {
    let s = run(seedState(0), [
      ['broker', 't-leo', { kind: 'accept' }],
      ['broker', 't-leo', { kind: 'document', name: 'sb.pdf', size: 10, sha256: HASH }],
    ]);
    const out = applyAction(s, 'broker', 't-leo', { kind: 'done' }, 3);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/Waiting on Sahyadri Roadlines/);
    s = run(s, [
      ['transporter', 't-gatein', { kind: 'accept' }],
      ['transporter', 't-gatein', { kind: 'document', name: 'g.jpg', size: 10, sha256: HASH }],
      ['transporter', 't-gatein', { kind: 'done' }],
      ['broker', 't-leo', { kind: 'done' }],
    ]);
    expect(s.tasks.find((t) => t.id === 't-leo')?.status).toBe('done');
  });

  it('rejects a bad file fingerprint and oversized files', () => {
    const s = run(seedState(0), [['transporter', 't-gatein', { kind: 'accept' }]]);
    expect(applyAction(s, 'transporter', 't-gatein', { kind: 'document', name: 'x', size: 10, sha256: 'nope' }, 1).ok).toBe(false);
    expect(applyAction(s, 'transporter', 't-gatein', { kind: 'document', name: 'x', size: 26 * 1024 * 1024, sha256: HASH }, 1).ok).toBe(false);
  });

  it('partners ask, only the exporter answers, and only the exporter assigns', () => {
    let s = run(seedState(0), [
      ['warehouse', 't-store', { kind: 'accept' }],
      ['warehouse', 't-store', { kind: 'query', text: 'How many pallets?' }],
    ]);
    const q = s.tasks.find((t) => t.id === 't-store')!.queries[0];
    expect(applyAction(s, 'warehouse', 't-store', { kind: 'answer', queryId: q.id, text: '24' }, 1).ok).toBe(false);
    s = run(s, [['exporter', 't-store', { kind: 'answer', queryId: q.id, text: '24 pallets' }]]);
    expect(s.tasks.find((t) => t.id === 't-store')!.queries[0].answer).toBe('24 pallets');
    expect(applyAction(s, 'forwarder', null, { kind: 'assign', role: 'broker', title: 'x' }, 1).ok).toBe(false);
    s = run(s, [['exporter', null, { kind: 'assign', role: 'broker', title: 'Get the certificate of origin' }]]);
    expect(s.tasks.at(-1)?.role).toBe('broker');
  });

  it('a partner sees only its own tasks and their events', () => {
    const s = run(seedState(0), [
      ['transporter', 't-gatein', { kind: 'accept' }],
      ['broker', 't-leo', { kind: 'accept' }],
    ]);
    const v = visibleTo(s, 'transporter');
    expect(v.tasks.map((t) => t.id)).toEqual(['t-gatein']);
    expect(v.events.every((e) => e.taskId === 't-gatein')).toBe(true);
    expect(visibleTo(s, 'exporter').tasks).toHaveLength(s.tasks.length);
  });

  it('the server pushes a change only to the windows allowed to see it', () => {
    const hub = createCollabHub(() => 5);
    const got: Record<string, string[]> = { exporter: [], transporter: [], broker: [] };
    for (const role of ['exporter', 'transporter', 'broker'] as const) {
      const res = { write: (chunk: string) => got[role].push(chunk) } as unknown as import('node:http').ServerResponse;
      hub.subscribe(role, res);
    }
    hub.act('transporter', 't-gatein', { kind: 'accept' });
    const events = (role: string) => got[role].filter((c) => c.includes('"type":"event"')).length;
    expect(events('exporter')).toBe(1);
    expect(events('transporter')).toBe(1);
    expect(events('broker')).toBe(0);
  });
});
