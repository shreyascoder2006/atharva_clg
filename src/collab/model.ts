/**
 * The shared shipment workspace: who works on the shipment, the tasks handed to them, and
 * the rules for what each company may do. Pure data and functions, used by both the
 * server (which enforces the rules) and the browser (which shows them).
 *
 * No `@/` imports: the server loads this file without the app's path aliases.
 */

export type PersonaRole = 'exporter' | 'forwarder' | 'broker' | 'transporter' | 'warehouse';
export const PERSONA_ORDER: PersonaRole[] = ['exporter', 'transporter', 'broker', 'forwarder', 'warehouse'];

export interface Persona {
  role: PersonaRole;
  label: string;
  org: string;
  person: string;
  title: string;
  initials: string;
  /** One line on what this company does on the platform. */
  does: string;
}

/** Fictional companies. The first four match the shipment's existing parties. */
export const PERSONAS: Record<PersonaRole, Persona> = {
  exporter: {
    role: 'exporter',
    label: 'Exporter',
    org: 'Deccan Precision Components Pvt Ltd',
    person: 'Ananya Kulkarni',
    title: 'Head of Exports · Chakan',
    initials: 'AK',
    does: 'Finds partners, hands out the work and tracks the whole shipment.',
  },
  transporter: {
    role: 'transporter',
    label: 'Transporter',
    org: 'Sahyadri Roadlines',
    person: 'Ramesh Patil',
    title: 'Fleet desk · Pune',
    initials: 'RP',
    does: 'Moves the container from the factory to the port.',
  },
  broker: {
    role: 'broker',
    label: 'Customs Broker',
    org: 'Nhava Sheva Clearing House',
    person: 'Priya Menon',
    title: 'Licensed CHA · JNPT',
    initials: 'PM',
    does: 'Files the shipping bill and clears export customs.',
  },
  forwarder: {
    role: 'forwarder',
    label: 'Freight Forwarder',
    org: 'Arabian Gateway Logistics',
    person: 'Farhan Shaikh',
    title: 'Ocean Ops Lead · Navi Mumbai',
    initials: 'FS',
    does: 'Books the vessel, submits the VGM and issues the bill of lading.',
  },
  warehouse: {
    role: 'warehouse',
    label: 'Warehouse',
    org: 'Rheinkai Bonded Stores',
    person: 'Lena Hoffmann',
    title: 'Inbound supervisor · Duisburg',
    initials: 'LH',
    does: 'Receives and stores the goods at destination.',
  },
};

export const isPersonaRole = (x: unknown): x is PersonaRole => typeof x === 'string' && x in PERSONAS;

export type TaskStatus = 'assigned' | 'accepted' | 'in_progress' | 'done' | 'declined';
export const STATUS_LABEL: Record<TaskStatus, string> = {
  assigned: 'Waiting for reply',
  accepted: 'Accepted',
  in_progress: 'In progress',
  done: 'Done',
  declined: 'Declined',
};

/** Milestones on the shipment's timeline that a finished task proves. */
export type TaskMilestone = 'gateIn' | 'leo' | 'vgm' | 'ebl';

export interface CollabDoc {
  name: string;
  size: number;
  /** SHA-256 of the file's bytes, computed in the uploader's browser. */
  sha256: string;
  by: PersonaRole;
  at: number;
}

export interface CollabQuery {
  id: string;
  by: PersonaRole;
  text: string;
  at: number;
  answer?: string;
  answeredAt?: number;
}

export interface CollabTask {
  id: string;
  shipment: string;
  role: PersonaRole;
  title: string;
  detail: string;
  status: TaskStatus;
  milestone?: TaskMilestone;
  /** Can't be finished before this task is done. */
  after?: string;
  /** A document that must be uploaded before the task can be marked done. */
  needsDoc?: string;
  docs: CollabDoc[];
  queries: CollabQuery[];
  note?: string;
  declineReason?: string;
  updatedAt: number;
}

export type EventKind = 'assigned' | 'accepted' | 'declined' | 'started' | 'done' | 'document' | 'query' | 'answer' | 'reset';

export interface CollabEvent {
  seq: number;
  at: number;
  actor: PersonaRole;
  taskId: string | null;
  kind: EventKind;
  text: string;
}

export interface CollabState {
  seq: number;
  tasks: CollabTask[];
  events: CollabEvent[];
}

export type CollabAction =
  | { kind: 'accept' }
  | { kind: 'decline'; reason: string }
  | { kind: 'start' }
  | { kind: 'done'; note?: string }
  | { kind: 'document'; name: string; size: number; sha256: string }
  | { kind: 'query'; text: string }
  | { kind: 'answer'; queryId: string; text: string }
  | { kind: 'assign'; role: PersonaRole; title: string; detail?: string };

export const FLAGSHIP_SHIPMENT = 'SHP-2611-0482';
export const MAX_DOC_BYTES = 25 * 1024 * 1024;
const MAX_EVENTS = 200;

export function seedState(now: number): CollabState {
  const task = (t: Omit<CollabTask, 'shipment' | 'status' | 'docs' | 'queries' | 'updatedAt'>): CollabTask => ({
    ...t,
    shipment: FLAGSHIP_SHIPMENT,
    status: 'assigned',
    docs: [],
    queries: [],
    updatedAt: now,
  });
  const tasks = [
    task({
      id: 't-gatein',
      role: 'transporter',
      title: 'Deliver the container to JNPT and gate in',
      detail: 'Pick up from Chakan, drive to JNPT Gate 4 and upload the gate-in slip or photo.',
      milestone: 'gateIn',
      needsDoc: 'Gate-in slip or photo',
    }),
    task({
      id: 't-leo',
      role: 'broker',
      title: 'File the shipping bill and get the Let Export Order',
      detail: 'File on ICEGATE once the box is at the terminal, then upload the shipping bill.',
      milestone: 'leo',
      after: 't-gatein',
      needsDoc: 'Shipping bill',
    }),
    task({
      id: 't-vgm',
      role: 'forwarder',
      title: 'Submit the VGM to the terminal',
      detail: 'Weigh the packed container and submit the verified gross mass before the cut-off.',
      milestone: 'vgm',
      after: 't-gatein',
    }),
    task({
      id: 't-ebl',
      role: 'forwarder',
      title: 'Issue the bill of lading',
      detail: 'Issue the e-BL after customs clearance so the exporter can present it to the bank.',
      milestone: 'ebl',
      after: 't-leo',
      needsDoc: 'Bill of lading',
    }),
    task({
      id: 't-store',
      role: 'warehouse',
      title: 'Receive and store the goods at Duisburg',
      detail: 'Book a bonded bay, receive the container and upload the goods received note.',
      needsDoc: 'Goods received note',
    }),
  ];
  return { seq: 0, tasks, events: [] };
}

export type ApplyResult = { ok: true; state: CollabState; event: CollabEvent; task: CollabTask } | { ok: false; status: number; error: string };

const fail = (error: string, status = 409): ApplyResult => ({ ok: false, status, error });
const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.trim().slice(0, max) : '');

/**
 * Apply one action from one company. Every permission rule lives here, so the server is
 * what decides who may do what, not the buttons on the screen.
 */
export function applyAction(state: CollabState, actor: PersonaRole, taskId: string | null, action: CollabAction, now: number): ApplyResult {
  const who = PERSONAS[actor];

  if (action.kind === 'assign') {
    if (actor !== 'exporter') return fail('Only the exporter can hand out tasks.', 403);
    if (!isPersonaRole(action.role) || action.role === 'exporter') return fail('Pick a partner to assign the task to.', 400);
    const title = clean(action.title, 120);
    if (!title) return fail('Give the task a title.', 400);
    const task: CollabTask = {
      id: `t-${now.toString(36)}-${state.seq + 1}`,
      shipment: FLAGSHIP_SHIPMENT,
      role: action.role,
      title,
      detail: clean(action.detail, 400),
      status: 'assigned',
      docs: [],
      queries: [],
      updatedAt: now,
    };
    return commit(state, task, { actor, kind: 'assigned', text: `${who.org} assigned "${title}" to ${PERSONAS[action.role].org}` }, now, true);
  }

  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return fail('That task does not exist.', 404);
  const owner = actor === task.role;

  switch (action.kind) {
    case 'accept': {
      if (!owner) return fail('Only the assigned company can accept this task.', 403);
      if (task.status !== 'assigned') return fail('This task has already been answered.');
      return commit(state, { ...task, status: 'accepted', updatedAt: now }, { actor, kind: 'accepted', text: `${who.org} accepted "${task.title}"` }, now);
    }
    case 'decline': {
      if (!owner) return fail('Only the assigned company can decline this task.', 403);
      if (task.status !== 'assigned') return fail('This task has already been answered.');
      const reason = clean(action.reason, 300);
      if (!reason) return fail('Say why you are declining, so the exporter can find someone else.', 400);
      return commit(
        state,
        { ...task, status: 'declined', declineReason: reason, updatedAt: now },
        { actor, kind: 'declined', text: `${who.org} declined "${task.title}": ${reason}` },
        now,
      );
    }
    case 'start': {
      if (!owner) return fail('Only the assigned company can update this task.', 403);
      if (task.status !== 'accepted') return fail('Accept the task before starting it.');
      return commit(state, { ...task, status: 'in_progress', updatedAt: now }, { actor, kind: 'started', text: `${who.org} started "${task.title}"` }, now);
    }
    case 'done': {
      if (!owner) return fail('Only the assigned company can finish this task.', 403);
      if (task.status !== 'accepted' && task.status !== 'in_progress') return fail(task.status === 'done' ? 'This task is already done.' : 'Accept the task first.');
      const before = task.after ? state.tasks.find((t) => t.id === task.after) : undefined;
      if (before && before.status !== 'done') return fail(`Waiting on ${PERSONAS[before.role].org}: "${before.title}".`);
      if (task.needsDoc && task.docs.length === 0) return fail(`Upload the ${task.needsDoc.toLowerCase()} first.`);
      const note = clean(action.note, 300) || undefined;
      return commit(state, { ...task, status: 'done', note, updatedAt: now }, { actor, kind: 'done', text: `${who.org} completed "${task.title}"` }, now);
    }
    case 'document': {
      if (!owner) return fail('Only the assigned company can upload to this task.', 403);
      if (task.status === 'assigned' || task.status === 'declined') return fail('Accept the task before uploading documents.');
      const name = clean(action.name, 200);
      if (!name) return fail('The file has no name.', 400);
      if (typeof action.size !== 'number' || !(action.size > 0) || action.size > MAX_DOC_BYTES) return fail('Files must be between 1 byte and 25 MB.', 400);
      if (typeof action.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(action.sha256)) return fail('The file fingerprint is not a valid SHA-256.', 400);
      const doc: CollabDoc = { name, size: action.size, sha256: action.sha256, by: actor, at: now };
      return commit(
        state,
        { ...task, docs: [...task.docs, doc], updatedAt: now },
        { actor, kind: 'document', text: `${who.org} uploaded ${name} to "${task.title}"` },
        now,
      );
    }
    case 'query': {
      if (!owner) return fail('Only the assigned company can raise a question on this task.', 403);
      const text = clean(action.text, 500);
      if (!text) return fail('Write the question first.', 400);
      const q: CollabQuery = { id: `q-${state.seq + 1}`, by: actor, text, at: now };
      return commit(state, { ...task, queries: [...task.queries, q], updatedAt: now }, { actor, kind: 'query', text: `${who.org} asked: ${text}` }, now);
    }
    case 'answer': {
      if (actor !== 'exporter') return fail('Only the exporter answers questions.', 403);
      const q = task.queries.find((x) => x.id === action.queryId);
      if (!q) return fail('That question does not exist.', 404);
      if (q.answer) return fail('That question has already been answered.');
      const text = clean(action.text, 500);
      if (!text) return fail('Write the answer first.', 400);
      const queries = task.queries.map((x) => (x.id === q.id ? { ...x, answer: text, answeredAt: now } : x));
      return commit(state, { ...task, queries, updatedAt: now }, { actor, kind: 'answer', text: `${who.org} answered: ${text}` }, now);
    }
    default:
      return fail('Unknown action.', 400);
  }
}

function commit(state: CollabState, task: CollabTask, e: Omit<CollabEvent, 'seq' | 'at' | 'taskId'>, now: number, isNew = false): ApplyResult {
  const seq = state.seq + 1;
  const event: CollabEvent = { ...e, seq, at: now, taskId: task.id };
  const tasks = isNew ? [...state.tasks, task] : state.tasks.map((t) => (t.id === task.id ? task : t));
  return { ok: true, task, event, state: { seq, tasks, events: [...state.events, event].slice(-MAX_EVENTS) } };
}

/** Can this company see this task? The exporter sees everything; a partner only its own work. */
export const canSee = (role: PersonaRole, task: Pick<CollabTask, 'role'>) => role === 'exporter' || task.role === role;

/** What one company is allowed to see of the workspace. */
export function visibleTo(state: CollabState, role: PersonaRole): CollabState {
  const tasks = state.tasks.filter((t) => canSee(role, t));
  const ids = new Set(tasks.map((t) => t.id));
  const events = state.events.filter((e) => e.kind === 'reset' || (e.taskId !== null && ids.has(e.taskId)));
  return { seq: state.seq, tasks, events };
}

/** The open task a task is waiting on, if any. */
export function waitingOn(tasks: CollabTask[], task: CollabTask): CollabTask | undefined {
  const before = task.after ? tasks.find((t) => t.id === task.after) : undefined;
  return before && before.status !== 'done' ? before : undefined;
}
