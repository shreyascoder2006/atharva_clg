/**
 * The exporter's window reacting to partners: a toast for each change, and a finished
 * task moving the matching milestone on the shipment's timeline and globe.
 */
import { useShipment } from '@/store/shipment';
import type { Tone } from '@/lib/palette';

import { PERSONAS, type CollabEvent, type CollabTask, type EventKind, type TaskMilestone } from './model';
import { onCollabEvent, useCollab } from './store';

const TONE: Record<EventKind, Tone> = {
  assigned: 'cobalt',
  accepted: 'emerald',
  declined: 'crimson',
  started: 'cobalt',
  done: 'emerald',
  document: 'cobalt',
  query: 'amber',
  answer: 'cobalt',
  reset: 'slate',
};

const TITLE: Record<EventKind, string> = {
  assigned: 'Task assigned',
  accepted: 'Task accepted',
  declined: 'Task declined',
  started: 'Work started',
  done: 'Task completed',
  document: 'Document uploaded',
  query: 'Question from a partner',
  answer: 'Question answered',
  reset: 'Workspace reset',
};

/** The shipment store's action for each milestone a partner can prove. */
function moveMilestone(m: TaskMilestone) {
  const s = useShipment.getState();
  if (m === 'gateIn') s.confirmGateIn();
  else if (m === 'leo') s.clearCustoms();
  else if (m === 'vgm') s.submitVgm();
  else if (m === 'ebl') s.issueEbl();
}

export function startExporterBridge(): () => void {
  return onCollabEvent((event: CollabEvent, task: CollabTask) => {
    if (useCollab.getState().me !== 'exporter' || event.actor === 'exporter') return;
    useShipment.getState().pushToast({ tone: TONE[event.kind], title: `${TITLE[event.kind]} · ${PERSONAS[event.actor].org}`, body: event.text }, 5200);
    if (event.kind === 'done' && task.milestone) moveMilestone(task.milestone);
  });
}
