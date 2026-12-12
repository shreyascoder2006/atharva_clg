/**
 * The target registry: the only way the autopilot touches the UI.
 *
 * A component opts a control in with `useAutopilotTarget(id, handlers)` and attaches the
 * returned ref. The engine can then point at that element and call those handlers, and
 * nothing else: no DOM queries, no synthetic events on arbitrary elements. When the
 * component unmounts, the target disappears with it.
 */
import { useCallback, useLayoutEffect, useRef } from 'react';

export interface TargetHandlers {
  click?: () => void;
  /** Called with a growing prefix while the cursor "types". */
  setValue?: (value: string) => void;
  select?: (value: string) => void;
  focus?: () => void;
}

export interface TargetEntry {
  id: string;
  el: HTMLElement;
  handlers: () => TargetHandlers;
}

export interface Registry {
  get(id: string): TargetEntry | undefined;
  register(id: string, el: HTMLElement, handlers: () => TargetHandlers): () => void;
  /** Resolves once the target is registered; rejects with TargetTimeout after `timeoutMs`. */
  waitFor(id: string, timeoutMs: number, signal?: AbortSignal): Promise<TargetEntry>;
  ids(): string[];
}

export class TargetTimeout extends Error {
  constructor(public readonly target: string) {
    super(`Couldn't find ${target}`);
  }
}

export class Aborted extends Error {
  constructor() {
    super('aborted');
  }
}

export function createRegistry(): Registry {
  const entries = new Map<string, TargetEntry>();
  const waiters = new Set<() => void>();
  const wake = () => waiters.forEach((w) => w());
  return {
    get: (id) => entries.get(id),
    ids: () => [...entries.keys()],
    register(id, el, handlers) {
      const entry = { id, el, handlers };
      entries.set(id, entry);
      wake();
      return () => {
        if (entries.get(id) === entry) entries.delete(id);
      };
    },
    waitFor(id, timeoutMs, signal) {
      const now = entries.get(id);
      if (now) return Promise.resolve(now);
      return new Promise((resolve, reject) => {
        const done = () => {
          waiters.delete(check);
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
        };
        const check = () => {
          const e = entries.get(id);
          if (e) {
            done();
            resolve(e);
          }
        };
        const onAbort = () => {
          done();
          reject(new Aborted());
        };
        const timer = setTimeout(() => {
          done();
          reject(new TargetTimeout(id));
        }, timeoutMs);
        waiters.add(check);
        signal?.addEventListener('abort', onAbort);
      });
    },
  };
}

/** The app's one registry. Tests make their own with createRegistry(). */
export const registry = createRegistry();

/**
 * Register a control as an autopilot target. Pass `null` as the id to opt out (a list
 * item that is not a target). Handlers may change every render; the latest are used.
 */
export function useAutopilotTarget<E extends HTMLElement = HTMLElement>(id: string | null, handlers: TargetHandlers) {
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  return useCallback(
    (el: E | null) => {
      if (!el || !id) return;
      el.dataset.autopilotTarget = id;
      return registry.register(id, el, () => latest.current);
    },
    [id],
  );
}
