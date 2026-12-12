/**
 * What the chat and the voice assistant can do with the brief. Both call these, so a
 * spoken "start autopilot" and a click on Start do exactly the same thing.
 */
import { disposeRun, startRun } from './controller';
import { applyAnswers } from './localParser';
import { parseRequirement } from './parseRequirement';
import { useAutopilot } from './store';
import type { Answers } from './types';

/** Parse a description into a fresh brief (Claude, else the offline parser). */
export async function submitBrief(text: string): Promise<boolean> {
  const t = text.trim();
  const s = useAutopilot.getState();
  if (!t || s.brief.parsing) return false;
  s.setBrief({ text: t, base: null, intent: null, answers: {}, source: null, reason: null, parsing: true, error: null });
  const out = await parseRequirement(t);
  // Ignore a reply for a brief the user has since replaced.
  if (useAutopilot.getState().brief.text !== t) return false;
  useAutopilot.getState().setBrief({ base: out.intent, intent: out.intent, source: out.source, reason: out.reason ?? null, parsing: false });
  return true;
}

export function answerBrief(a: Answers) {
  const { brief, setBrief } = useAutopilot.getState();
  if (!brief.base) return;
  const merged = { ...brief.answers, ...a };
  setBrief({ answers: merged, intent: applyAnswers(brief.base, merged) });
}

/** The fields the planner cannot do without. */
export function briefBlockers(): string[] {
  const intent = useAutopilot.getState().brief.intent;
  if (!intent) return ['a shipment description'];
  return intent.missing.filter((m) => ['commodity', 'quantity', 'origin', 'destination', 'mainMode'].includes(m));
}

export function startFromBrief(): boolean {
  if (briefBlockers().length) return false;
  return startRun();
}

export function newBrief() {
  disposeRun();
  const s = useAutopilot.getState();
  s.resetRun();
  s.setBrief({ text: '', base: null, intent: null, answers: {}, source: null, reason: null, parsing: false, error: null });
}
