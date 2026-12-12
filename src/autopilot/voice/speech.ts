/**
 * Speaking aloud (the browser's speech synthesis), with a queue the engine can wait on so
 * the cursor does not race ahead of the narration in voice mode.
 */
import { useAutopilot } from '../store';

let pending = 0;
let lastEnded = 0;
let chosen: SpeechSynthesisVoice | null | undefined;
/** What was said recently, to recognise our own voice coming back through the microphone. */
const recent: { text: string; at: number }[] = [];

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

/** Written forms read badly aloud: "1,000 t", "50 × 20ft", "A → B", "(INNSA)". */
export function forSpeech(text: string): string {
  return text
    .replace(/\(([A-Z]{5})\)/g, '')
    .replace(/(\d)\s*t\b/g, '$1 tonnes')
    .replace(/(\d+)\s*×\s*20ft/g, '$1 twenty-foot containers')
    .replace(/\b20ft\b/g, 'twenty-foot')
    .replace(/→/g, ' to ')
    .replace(/×/g, ' times ')
    .replace(/\bIMDG\b/g, 'I M D G')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The microphone heard something we said ourselves in the last few seconds. */
export function isEcho(heard: string): boolean {
  const h = norm(heard);
  const now = Date.now();
  return !!h && recent.some((r) => now - r.at < 12_000 && r.text.includes(h));
}

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

function pickVoice(): SpeechSynthesisVoice | null {
  if (chosen !== undefined) return chosen;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null; // not loaded yet; try again next time
  const pref = [/en-IN/i, /en-GB/i, /en-US/i, /^en/i];
  for (const re of pref) {
    const v = voices.find((x) => re.test(x.lang) && /google|natural|neural|online/i.test(x.name)) ?? voices.find((x) => re.test(x.lang));
    if (v) return (chosen = v);
  }
  return (chosen = null);
}

/** Queue text to be read aloud. Long text is split into sentences (Chrome cuts off long utterances). */
export function speak(text: string) {
  if (!speechSupported() || !useAutopilot.getState().voice.on || !text.trim()) return;
  const clean = forSpeech(text);
  recent.push({ text: norm(clean), at: Date.now() });
  if (recent.length > 12) recent.shift();
  const parts = clean.match(/[^.!?]+[.!?]*/g) ?? [clean];
  for (const part of parts) {
    const u = new SpeechSynthesisUtterance(part.trim());
    const v = pickVoice();
    if (v) u.voice = v;
    u.rate = 1;
    pending++;
    useAutopilot.getState().setVoice({ speaking: true });
    let finished = false;
    // Some speech engines never fire "end": don't let the run wait on them forever.
    // A long cap while queued, then a cap sized to the sentence once it starts.
    let fallback = setTimeout(() => done(), 30_000);
    u.onstart = () => {
      clearTimeout(fallback);
      fallback = setTimeout(() => done(), 2500 + part.length * 90);
    };
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(fallback);
      pending = Math.max(0, pending - 1);
      lastEnded = Date.now();
      if (!pending) useAutopilot.getState().setVoice({ speaking: false });
    };
    u.onend = done;
    u.onerror = done;
    window.speechSynthesis.speak(u);
  }
}

export function silence() {
  if (!speechSupported()) return;
  window.speechSynthesis.cancel();
  pending = 0;
  lastEnded = Date.now();
  useAutopilot.getState().setVoice({ speaking: false });
}

/** True while speaking, and for a moment after, so the microphone ignores our own voice. */
export function isSpeaking() {
  return pending > 0 || Date.now() - lastEnded < 600;
}

/** Resolves when nothing is queued (immediately when voice is off). */
export function settle(signal: AbortSignal): Promise<void> {
  if (!useAutopilot.getState().voice.on || !pending) return Promise.resolve();
  return new Promise((resolve) => {
    const tick = () => {
      if (signal.aborted || !pending || !useAutopilot.getState().voice.on) return resolve();
      setTimeout(tick, 120);
    };
    tick();
  });
}
