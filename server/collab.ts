/**
 * The shared workspace server: one in-memory copy of the shipment's tasks, changed only
 * through `applyAction`, and pushed live to every open window with server-sent events.
 *
 *   GET  /api/collab/state?as=<role>    what that company may see
 *   GET  /api/collab/stream?as=<role>   live updates, filtered the same way
 *   POST /api/collab/action             { as, taskId, action }
 *   POST /api/collab/reset              back to the seeded tasks
 *
 * Demo login: the company is named in the request. In production it would come from a
 * signed session (phone OTP or magic link), never from the request body.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

import { applyAction, canSee, isPersonaRole, seedState, visibleTo, type CollabAction, type CollabState, type PersonaRole } from '../src/collab/model';

type Client = { role: PersonaRole; res: ServerResponse };

export function createCollabHub(now: () => number = Date.now) {
  let state: CollabState = seedState(now());
  const clients = new Set<Client>();

  const send = (c: Client, payload: unknown) => c.res.write(`data: ${JSON.stringify(payload)}\n\n`);

  return {
    get state() {
      return state;
    },
    clients,
    act(role: PersonaRole, taskId: string | null, action: CollabAction) {
      const out = applyAction(state, role, taskId, action, now());
      if (!out.ok) return out;
      state = out.state;
      for (const c of clients) if (canSee(c.role, out.task)) send(c, { type: 'event', event: out.event, task: out.task });
      return out;
    },
    reset() {
      state = seedState(now());
      for (const c of clients) send(c, { type: 'reset', state: visibleTo(state, c.role) });
    },
    subscribe(role: PersonaRole, res: ServerResponse) {
      const c = { role, res };
      clients.add(c);
      send(c, { type: 'reset', state: visibleTo(state, role) });
      return () => clients.delete(c);
    },
  };
}

export type CollabHub = ReturnType<typeof createCollabHub>;

function json(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new Error('too_large');
  }
  return JSON.parse(raw);
}

/** Connect-style middleware for the Vite dev and preview servers. */
export function collabMiddleware(hub: CollabHub = createCollabHub()) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!url.pathname.startsWith('/api/collab/')) return next();
    const route = url.pathname.slice('/api/collab/'.length);

    if (req.method === 'GET' && (route === 'state' || route === 'stream')) {
      const as = url.searchParams.get('as');
      if (!isPersonaRole(as)) return json(res, 400, { error: 'Unknown company.' });
      if (route === 'state') return json(res, 200, visibleTo(hub.state, as));
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      const off = hub.subscribe(as, res);
      const beat = setInterval(() => res.write(': keep-alive\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(beat);
        off();
      });
      return;
    }

    if (req.method === 'POST' && route === 'reset') {
      hub.reset();
      return json(res, 200, { ok: true });
    }

    if (req.method === 'POST' && route === 'action') {
      let body: unknown;
      try {
        body = await readJson(req);
      } catch (e) {
        return json(res, e instanceof Error && e.message === 'too_large' ? 413 : 400, { error: 'Bad request.' });
      }
      const b = body as { as?: unknown; taskId?: unknown; action?: unknown };
      if (!b || !isPersonaRole(b.as)) return json(res, 400, { error: 'Unknown company.' });
      if (!b.action || typeof b.action !== 'object' || typeof (b.action as { kind?: unknown }).kind !== 'string') return json(res, 400, { error: 'Missing action.' });
      const taskId = typeof b.taskId === 'string' ? b.taskId : null;
      const out = hub.act(b.as, taskId, b.action as CollabAction);
      if (!out.ok) return json(res, out.status, { error: out.error });
      return json(res, 200, { ok: true, event: out.event, task: out.task });
    }

    return json(res, 404, { error: 'Not found.' });
  };
}
