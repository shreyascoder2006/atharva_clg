/**
 * The browser's side of the shared workspace: who is signed in (per browser tab), the
 * tasks this company may see, and a live connection to the server.
 */
import { create } from 'zustand';

import { isPersonaRole, PERSONAS, type CollabAction, type CollabEvent, type CollabState, type CollabTask, type PersonaRole } from './model';

const KEY = 'collab.as';

export type LinkStatus = 'connecting' | 'live' | 'offline';

interface CollabStore {
  me: PersonaRole | null;
  tasks: CollabTask[];
  events: CollabEvent[];
  link: LinkStatus;
  /** The exporter's partner-tasks drawer. */
  drawerOpen: boolean;
  setDrawer: (open: boolean) => void;
}

/** sessionStorage is per tab, so two tabs can be signed in as two different companies. */
function initialMe(): PersonaRole | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const as = q.get('as');
    if (isPersonaRole(as)) {
      sessionStorage.setItem(KEY, as);
      return as;
    }
    // Autopilot links are an exporter's demo: skip the login screen for them.
    if (q.has('autopilot')) return 'exporter';
    const saved = sessionStorage.getItem(KEY);
    return isPersonaRole(saved) ? saved : null;
  } catch {
    return null;
  }
}

export const useCollab = create<CollabStore>((set) => ({
  me: typeof window === 'undefined' ? null : initialMe(),
  tasks: [],
  events: [],
  link: 'connecting',
  drawerOpen: false,
  setDrawer: (drawerOpen) => set({ drawerOpen }),
}));

type Listener = (event: CollabEvent, task: CollabTask) => void;
const listeners = new Set<Listener>();

/** Called for every live change from another window (not for the initial load). */
export function onCollabEvent(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function signIn(role: PersonaRole) {
  try {
    sessionStorage.setItem(KEY, role);
  } catch {
    /* private mode: the choice lasts until reload */
  }
  const q = new URLSearchParams(window.location.search);
  if (q.has('as')) {
    q.set('as', role);
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
  }
  useCollab.setState({ me: role, tasks: [], events: [], link: 'connecting' });
}

export function signOut() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
  const q = new URLSearchParams(window.location.search);
  q.delete('as');
  q.delete('autopilot');
  const search = q.toString();
  window.history.replaceState(null, '', window.location.pathname + (search ? `?${search}` : ''));
  useCollab.setState({ me: null, tasks: [], events: [], drawerOpen: false });
}

function load(state: CollabState) {
  useCollab.setState({ tasks: state.tasks, events: state.events });
}

/** Open the live connection for the signed-in company. Returns a function that closes it. */
export function connect(role: PersonaRole): () => void {
  if (typeof EventSource === 'undefined') {
    useCollab.setState({ link: 'offline' });
    return () => {};
  }
  const es = new EventSource(`/api/collab/stream?as=${role}`);
  useCollab.setState({ link: 'connecting' });
  es.onopen = () => useCollab.setState({ link: 'live' });
  es.onerror = () => useCollab.setState({ link: es.readyState === EventSource.CLOSED ? 'offline' : 'connecting' });
  es.onmessage = (m) => {
    let msg: { type: 'reset'; state: CollabState } | { type: 'event'; event: CollabEvent; task: CollabTask };
    try {
      msg = JSON.parse(m.data);
    } catch {
      return;
    }
    useCollab.setState({ link: 'live' });
    if (msg.type === 'reset') return load(msg.state);
    const { event, task } = msg;
    useCollab.setState((s) => {
      if (s.events.some((e) => e.seq === event.seq)) return s;
      const known = s.tasks.some((t) => t.id === task.id);
      return {
        tasks: known ? s.tasks.map((t) => (t.id === task.id ? task : t)) : [...s.tasks, task],
        events: [...s.events, event].slice(-200),
      };
    });
    listeners.forEach((fn) => fn(event, task));
  };
  return () => es.close();
}

/** Send one action. Resolves to an error message the UI can show, or null on success. */
export async function act(taskId: string | null, action: CollabAction): Promise<string | null> {
  const as = useCollab.getState().me;
  if (!as) return 'Sign in first.';
  try {
    const res = await fetch('/api/collab/action', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ as, taskId, action }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return res.ok ? null : (body.error ?? `The server said ${res.status}.`);
  } catch {
    return 'Could not reach the workspace server. Is the app running with `npm run dev`?';
  }
}

export async function resetWorkspace(): Promise<void> {
  await fetch('/api/collab/reset', { method: 'POST' }).catch(() => undefined);
}

export const personaOf = (role: PersonaRole) => PERSONAS[role];
