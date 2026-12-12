/**
 * Voice mode: the mic toggle for the panel header, and the caption strip that shows what
 * was heard and what the assistant replied.
 */
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import clsx from 'clsx';

import { useAutopilot } from '@/autopilot/store';
import { toggleVoice, voiceSupported } from './voiceAssistant';

export function VoiceButton() {
  const on = useAutopilot((s) => s.voice.on);
  const supported = voiceSupported();
  return (
    <button
      onClick={toggleVoice}
      disabled={!supported}
      aria-pressed={on}
      aria-label={on ? 'Turn voice off' : 'Turn voice on'}
      title={supported ? (on ? 'Voice on: speak commands. Click to turn off.' : 'Voice mode: talk to the autopilot') : 'Voice needs Chrome or Edge'}
      data-testid="voice-toggle"
      className={clsx(
        'relative grid h-8 w-8 place-items-center rounded-lg transition-colors disabled:opacity-40',
        on ? 'bg-crimson text-white' : 'text-muted hover:bg-slate-900/5 hover:text-ink',
      )}
    >
      {on ? <Mic size={15} /> : <MicOff size={15} />}
      {on && <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 animate-ping rounded-full bg-crimson/70" />}
    </button>
  );
}

export function VoiceCaption() {
  const v = useAutopilot((s) => s.voice);
  return (
    <AnimatePresence>
      {(v.on || v.error) && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="overflow-hidden border-b border-hairline bg-slate-900/[0.03]"
          aria-live="polite"
          data-testid="voice-caption"
        >
          <div className="space-y-1 px-4 py-2 text-[11.5px]">
            {v.error ? (
              <div className="text-crimson">{v.error}</div>
            ) : (
              <>
                <div className="flex items-center gap-1.5 text-subtle">
                  <span className={clsx('h-1.5 w-1.5 rounded-full', v.speaking ? 'bg-violet' : v.listening ? 'animate-pulse bg-crimson' : 'bg-subtle')} />
                  {v.speaking ? 'Speaking…' : v.listening ? 'Listening. Say “help” for commands.' : 'Starting the microphone…'}
                </div>
                {v.heard && (
                  <div className="text-ink">
                    <Mic size={10} className="mr-1 inline text-subtle" />“{v.heard}”
                  </div>
                )}
                {v.reply && (
                  <div className="text-muted">
                    <Volume2 size={10} className="mr-1 inline text-violet" />
                    {v.reply}
                  </div>
                )}
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
