/**
 * Voice commands: what a spoken phrase means, given what is on screen. Pure.
 *
 * Approval by voice follows the same rule as the mouse: "approve" approves the one gate
 * that is open, nothing more. There is no spoken "approve all".
 */
import type { Speed } from '../store';
import { SPEEDS } from '../store';

export type VoiceCommand =
  | { kind: 'approve' }
  | { kind: 'approveAll' } // refused, with an explanation
  | { kind: 'skip' }
  | { kind: 'edit' }
  | { kind: 'pause' }
  | { kind: 'resume' }
  | { kind: 'stop' }
  | { kind: 'confirmStop' }
  | { kind: 'cancelStop' }
  | { kind: 'start' }
  | { kind: 'demo' }
  | { kind: 'speed'; speed: Speed }
  | { kind: 'faster' }
  | { kind: 'slower' }
  | { kind: 'summary' }
  | { kind: 'closeSummary' }
  | { kind: 'newBrief' }
  | { kind: 'help' }
  | { kind: 'repeat' }
  | { kind: 'voiceOff' }
  | { kind: 'answer'; chip: string }
  | { kind: 'describe'; text: string }
  | { kind: 'unknown'; text: string };

export interface VoiceContext {
  /** A gate is open and waiting for a decision. */
  gateOpen: boolean;
  running: boolean;
  paused: boolean;
  /** A brief is ready to start. */
  briefReady: boolean;
  /** Waiting for "yes" after "stop". */
  stopPending: boolean;
  summaryOpen: boolean;
  /** Follow-up chips on screen, by label. */
  chips: string[];
}

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9.×\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SPOKEN_SPEED: [RegExp, Speed][] = [
  [/\b(quarter|0\.25|point two five|0 25)\b/, 0.25],
  [/\b(half|0\.5|point five)\b/, 0.5],
  [/\b(normal|one|1|regular|standard)\b/, 1],
  [/\b(double|two|2)\b/, 2],
  [/\b(four|4|max|maximum)\b/, 4],
];

const has = (t: string, re: RegExp) => re.test(t);

export function interpret(raw: string, ctx: VoiceContext): VoiceCommand {
  const t = normalise(raw);
  if (!t) return { kind: 'unknown', text: raw };

  if (ctx.stopPending) {
    if (has(t, /^(yes|yeah|yep|confirm|stop it|yes stop|confirm stop|do it)\b/)) return { kind: 'confirmStop' };
    if (has(t, /^(no|nope|cancel|dont|do not|keep going|continue)\b/)) return { kind: 'cancelStop' };
  }

  if (has(t, /\b(approve|send|accept)\b.*\b(all|everything|every)\b|\b(all|everything)\b.*\bapprove/)) return { kind: 'approveAll' };
  if (has(t, /\b(voice off|stop listening|turn off voice|mute)\b/)) return { kind: 'voiceOff' };
  if (has(t, /\b(help|what can i say|commands)\b/)) return { kind: 'help' };
  if (has(t, /\b(repeat|say that again|again please)\b/)) return { kind: 'repeat' };
  if (has(t, /\b(stop|abort|end the run|cancel the run)\b/) && (ctx.running || ctx.gateOpen || ctx.paused)) return { kind: 'stop' };

  if (ctx.gateOpen) {
    if (has(t, /\b(approve|approved|send it|approve and send|go ahead|yes send|confirm)\b/)) return { kind: 'approve' };
    if (has(t, /\bskip\b/)) return { kind: 'skip' };
    if (has(t, /\b(edit|change|modify)\b/)) return { kind: 'edit' };
  } else if (has(t, /\bskip\b/) && (ctx.running || ctx.paused)) return { kind: 'skip' };

  if (has(t, /\b(pause|hold on|hold|wait)\b/)) return { kind: 'pause' };
  if (has(t, /\b(resume|continue|carry on|go on|keep going|unpause|play)\b/)) return { kind: 'resume' };

  if (has(t, /\b(faster|speed up|quicker)\b/)) return { kind: 'faster' };
  if (has(t, /\b(slower|slow down)\b/)) return { kind: 'slower' };
  if (has(t, /\bspeed\b|\bx\b|×/)) {
    for (const [re, speed] of SPOKEN_SPEED) if (re.test(t)) return { kind: 'speed', speed };
  }

  if (has(t, /\b(close|hide)\b.*\bsummary\b/) || (ctx.summaryOpen && has(t, /^(close|done|ok|okay)\b/))) return { kind: 'closeSummary' };
  if (has(t, /\b(summary|results|show me the results)\b/)) return { kind: 'summary' };
  if (has(t, /\b(new brief|new shipment|start over|reset)\b/)) return { kind: 'newBrief' };
  if (has(t, /\b(run|play|show|start)\b.*\bdemo\b|^demo\b/)) return { kind: 'demo' };
  if (has(t, /^(start|begin|go|lets go|launch)\b|\bstart (the )?autopilot\b|\brun (it|the autopilot)\b/) && !has(t, /\b(export|ship|import|send|transport|tons?|tonnes?|kg)\b/)) return { kind: 'start' };

  // Follow-up chips: match a spoken label ("electronics", "no explosives", "CIF").
  const chip = matchChip(t, ctx.chips);
  if (chip) return { kind: 'answer', chip };

  // Anything long enough while nothing is running is a shipment description.
  if (!ctx.running && !ctx.paused && !ctx.gateOpen && t.split(' ').length >= 5) return { kind: 'describe', text: raw.trim() };
  return { kind: 'unknown', text: raw };
}

function matchChip(t: string, chips: string[]): string | null {
  // Longest label first, so "no explosives" wins over a bare "explosives" elsewhere.
  const sorted = [...chips].sort((a, b) => b.length - a.length);
  for (const c of sorted) {
    const n = normalise(c);
    if (t === n || t.includes(n)) return c;
    // "containerized" for "Containerised", "class one" for "Class 1".
    const loose = n.replace(/is(e|ed)\b/g, 'iz$1').replace(/\b1\b/, 'one');
    if (t.includes(loose)) return c;
  }
  return null;
}

export function nextSpeed(current: Speed, dir: 1 | -1): Speed {
  const i = SPEEDS.indexOf(current);
  const j = Math.min(SPEEDS.length - 1, Math.max(0, (i < 0 ? SPEEDS.indexOf(1) : i) + dir));
  return SPEEDS[j];
}

export const HELP_TEXT =
  'Describe a shipment, then say start autopilot. At each approval, say approve, skip, or edit. Anytime: pause, resume, stop, faster, slower, quarter speed, summary, or voice off.';
