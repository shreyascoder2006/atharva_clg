import { startRun } from '@/autopilot/controller';
import { GOLDEN_TEXT } from '@/autopilot/golden';
import { applyAnswers, localParse } from '@/autopilot/localParser';
import { useAutopilot, type Speed } from '@/autopilot/store';
import type { Answers } from '@/autopilot/types';

export const PANEL_W = 380;

/** What the demo answers to the follow-up questions. Fixed, so the demo always replays the same way. */
export const DEMO_ANSWERS: Answers = { cargoForm: 'container', containsExplosives: false, incoterm: 'CIF' };

const URL_SPEEDS: Speed[] = [0.25, 0.5, 1, 2, 4, 8];

/** `?autopilot=demo`: the golden sentence, parsed offline, played with a fixed seed. */
export function bootDemo(speed?: number) {
  const s = useAutopilot.getState();
  const answers = DEMO_ANSWERS;
  const base = localParse(GOLDEN_TEXT);
  s.setBrief({ text: GOLDEN_TEXT, base, intent: applyAnswers(base, answers), answers, source: 'offline', reason: 'Demo mode uses the offline parser, so it always replays the same way', parsing: false, error: null });
  s.patch({ demo: true, chatOpen: true });
  if (speed && URL_SPEEDS.includes(speed as Speed)) s.setSpeed(speed as Speed);
  // Let the first frame paint before the cursor starts moving.
  setTimeout(() => startRun(), 600);
}
