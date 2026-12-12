/**
 * The voice assistant: listens (the browser's speech recognition), turns phrases into the
 * same actions the buttons take, and reads the run aloud.
 *
 * It adds no new powers: "approve" decides the one open gate, exactly like the button,
 * and the engine still refuses any send whose gate was not approved.
 */
import { answerBrief, briefBlockers, newBrief, startFromBrief, submitBrief } from '@/autopilot/briefActions';
import { getEngine } from '@/autopilot/controller';
import { questions } from '@/autopilot/planner';
import type { GateRequest } from '@/autopilot/script';
import { isActive, useAutopilot, type LogEntry } from '@/autopilot/store';
import { HELP_TEXT, interpret, nextSpeed, type VoiceContext } from '@/autopilot/voice/commands';
import { isEcho, isSpeaking, silence, speak, speechSupported } from '@/autopilot/voice/speech';
import type { Answers } from '@/autopilot/types';
import { bootDemo } from './boot';

/* --- Minimal Web Speech API types (not in lib.dom for every TS version) ---------------- */

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const voiceSupported = () => !!recognitionCtor() && speechSupported();

/* --- State ------------------------------------------------------------------------------ */

let rec: Recognition | null = null;
let unsub: (() => void) | null = null;
let stopPending: ReturnType<typeof setTimeout> | null = null;
let lastSaid = '';

const st = () => useAutopilot.getState();

function say(text: string) {
  lastSaid = text;
  st().setVoice({ reply: text });
  speak(text);
}

/* --- On / off --------------------------------------------------------------------------- */

export function startVoice() {
  const Ctor = recognitionCtor();
  if (!Ctor || !speechSupported()) {
    st().setVoice({ error: 'Voice needs Chrome or Edge (speech recognition is not available in this browser).' });
    return;
  }
  st().setVoice({ on: true, error: null, heard: '', reply: '' });
  st().setChatOpen(true);
  rec = new Ctor();
  rec.lang = navigator.language?.startsWith('en') ? navigator.language : 'en-IN';
  rec.continuous = true;
  rec.interimResults = true;
  rec.onstart = () => st().setVoice({ listening: true });
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const text = r[0].transcript.trim();
      // While talking, ignore our own voice coming back, but let a short command through
      // ("pause", "stop", "approve") and stop talking to listen: you can always interrupt.
      if (isSpeaking() && (isEcho(text) || text.split(/\s+/).length > 4)) continue;
      if (!r.isFinal) st().setVoice({ heard: text });
      else if (text) {
        if (isSpeaking()) silence();
        st().setVoice({ heard: text });
        void handle(text);
      }
    }
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      st().setVoice({ error: 'Microphone access was blocked. Allow it in the address bar and try again.' });
      stopVoice();
    } else if (e.error === 'network') st().setVoice({ error: 'Speech recognition needs an internet connection.' });
  };
  // Chrome ends continuous recognition after a while: restart it while voice mode is on.
  rec.onend = () => {
    st().setVoice({ listening: false });
    if (st().voice.on) setTimeout(() => st().voice.on && safeStart(), 250);
  };
  safeStart();
  watchRun();
  const s = st();
  if (isActive(s.status)) say(s.gate ? gatePrompt(s.gate) : 'Voice on. I will read each stage aloud.');
  else if (s.brief.intent) say(briefPrompt());
  else say('Voice on. Describe your shipment, or say run the demo.');
}

function safeStart() {
  try {
    rec?.start();
  } catch {
    /* already started */
  }
}

export function stopVoice() {
  st().setVoice({ on: false, listening: false });
  unsub?.();
  unsub = null;
  if (rec) {
    rec.onend = null;
    rec.abort();
    rec = null;
  }
  silence();
}

export function toggleVoice() {
  if (st().voice.on) stopVoice();
  else startVoice();
}

/* --- Narration ------------------------------------------------------------------------ */

const RAG_SPOKEN = { red: 'red, blocking items are open', amber: 'amber', green: 'green' } as const;

function gatePrompt(g: GateRequest) {
  const names = g.recipients.map((r) => r.name);
  const who = names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  return [
    `Approval needed. ${g.title.replace(/→/g, 'to')}.`,
    `${names.length} recipient${names.length === 1 ? '' : 's'}: ${who}.`,
    `Compliance is ${RAG_SPOKEN[g.rag]}.`,
    g.licenceFlag ? 'The request is marked subject to export licence.' : '',
    'Say approve, skip, or edit.',
  ]
    .filter(Boolean)
    .join(' ');
}

function nextQuestion() {
  const { base, answers } = st().brief;
  if (!base) return null;
  return questions(base).find((q) => !q.chips.some((c) => Object.entries(c.answer).every(([k, v]) => answers[k as keyof Answers] === v))) ?? null;
}

function briefPrompt() {
  const i = st().brief.intent;
  if (!i) return 'Describe your shipment.';
  const what = `${i.quantity ? `${i.quantity.value.toLocaleString('en-IN')} tonnes of ` : ''}${i.commodity}`;
  const route = `${i.origin?.name ?? i.exportPort?.name ?? 'origin to be confirmed'} to ${i.destination?.name ?? 'destination to be confirmed'}`;
  const q = nextQuestion();
  const blockers = briefBlockers();
  if (blockers.length) return `I have ${what}, ${route}. I still need ${blockers.join(' and ')}. Please describe it again with those.`;
  if (q) return `Got it: ${what}, ${route}. ${q.text} Say ${q.chips.map((c) => c.label.replace(/,/g, '')).join(', or ')}.`;
  return `Got it: ${what}, ${route}. Say start autopilot when you are ready.`;
}

/** Read the run aloud as it happens: stages, narration, gates, sends, the end. */
function watchRun() {
  unsub?.();
  let seen = st().log.length ? st().log[st().log.length - 1].id : 0;
  let gateSpoken: GateRequest | null = null;
  unsub = useAutopilot.subscribe((s, prev) => {
    if (!s.voice.on) return;
    if (s.log !== prev.log) {
      const fresh: LogEntry[] = s.log.filter((e) => e.id > seen);
      if (s.log.length) seen = s.log[s.log.length - 1].id;
      for (const e of fresh) {
        if (e.kind === 'stage') say(`${e.text}.`);
        else if (e.kind === 'narrate') say(e.text);
        else if (e.kind === 'send') {
          const n = /^Sent to (\d+ partners?)/.exec(e.text)?.[1];
          if (n) say(`Request sent to ${n}${e.text.includes('subject to export licence') ? ', marked subject to export licence' : ''}.`);
        }
        else if (e.kind === 'done') say('Mission complete. Say summary to see the results.');
        else if (e.kind === 'warn' && /^Paused: couldn/.test(e.text)) say(`${e.text} Say resume to retry, skip, or stop.`);
      }
    }
    if (s.gate && s.status === 'awaitingApproval' && s.gate !== gateSpoken) {
      gateSpoken = s.gate;
      say(gatePrompt(s.gate));
    }
    if (!s.gate) gateSpoken = null;
  });
}

/* --- Commands ------------------------------------------------------------------------- */

function context(): VoiceContext {
  const s = st();
  const base = s.brief.base;
  return {
    gateOpen: s.status === 'awaitingApproval' && !!s.gate,
    running: s.status === 'running' || s.status === 'awaitingApproval',
    paused: s.status === 'paused',
    briefReady: !!s.brief.intent && !briefBlockers().length,
    stopPending: !!stopPending,
    summaryOpen: s.summaryOpen,
    chips: base && !isActive(s.status) ? questions(base).flatMap((q) => q.chips.map((c) => c.label)) : [],
  };
}

async function handle(text: string) {
  const cmd = interpret(text, context());
  const engine = getEngine();
  const s = st();
  switch (cmd.kind) {
    case 'approve':
      engine?.decideGate('approve');
      return say('Approved. Sending.');
    case 'approveAll':
      return say('I approve one stage at a time, so you see each request. Say approve for this one.');
    case 'skip':
      if (s.status === 'awaitingApproval') engine?.decideGate('skip');
      else engine?.skipStage();
      return say('Skipped. Nothing was sent for that stage.');
    case 'edit':
      engine?.decideGate('edit');
      return say('Paused so you can change the selection. Say resume to review the request again.');
    case 'pause':
      engine?.pause();
      return say('Paused.');
    case 'resume':
      engine?.resume();
      return say('Resuming.');
    case 'stop':
      if (stopPending) clearTimeout(stopPending);
      stopPending = setTimeout(() => (stopPending = null), 10_000);
      return say('Stop the autopilot? Nothing else will be sent. Say yes to stop, or no to keep going.');
    case 'confirmStop':
      if (stopPending) clearTimeout(stopPending);
      stopPending = null;
      if (s.status === 'awaitingApproval') engine?.decideGate('stop');
      else engine?.stop();
      return say('Stopped.');
    case 'cancelStop':
      if (stopPending) clearTimeout(stopPending);
      stopPending = null;
      return say('Carrying on.');
    case 'start':
      if (!s.brief.intent) return say('Describe your shipment first, or say run the demo.');
      if (isActive(s.status)) return say('The autopilot is already running.');
      if (!startFromBrief()) return say(`I still need ${briefBlockers().join(' and ')}.`);
      return say('Starting the autopilot.');
    case 'demo':
      if (isActive(s.status)) return say('The autopilot is already running.');
      bootDemo();
      return say('Running the demo mission.');
    case 'speed':
      s.setSpeed(cmd.speed);
      return say(cmd.speed === 0.25 ? 'Quarter speed.' : cmd.speed === 0.5 ? 'Half speed.' : `${cmd.speed} times speed.`);
    case 'faster':
    case 'slower': {
      const v = nextSpeed(s.speed, cmd.kind === 'faster' ? 1 : -1);
      s.setSpeed(v);
      return say(v === s.speed ? `Already at ${v} times.` : `Speed ${v} times.`);
    }
    case 'summary':
      if (s.status === 'idle' || !s.log.length) return say('There is no mission to summarise yet.');
      s.setSummaryOpen(true);
      return say('Here is the mission summary.');
    case 'closeSummary':
      s.setSummaryOpen(false);
      return say('Closed.');
    case 'newBrief':
      newBrief();
      return say('Ready for a new shipment. Describe it.');
    case 'help':
      return say(HELP_TEXT);
    case 'repeat':
      return speak(lastSaid || HELP_TEXT);
    case 'voiceOff':
      say('Voice off.');
      return setTimeout(stopVoice, 900);
    case 'answer': {
      const chip = questions(s.brief.base!)
        .flatMap((q) => q.chips)
        .find((c) => c.label === cmd.chip);
      if (chip) answerBrief(chip.answer);
      const q = nextQuestion();
      if (q) return say(`${cmd.chip}. ${q.text} Say ${q.chips.map((c) => c.label.replace(/,/g, '')).join(', or ')}.`);
      return say(`${cmd.chip}. Say start autopilot when you are ready.`);
    }
    case 'describe': {
      s.setChatOpen(true);
      say('Let me read that.');
      const ok = await submitBrief(cmd.text);
      if (ok) say(briefPrompt());
      return;
    }
    case 'unknown':
      if (cmd.text.split(' ').length > 1) say('Sorry, I did not catch that. Say help to hear the commands.');
      return;
  }
}
