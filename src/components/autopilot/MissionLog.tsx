/**
 * The running record of a mission: stages, actions, approvals, sends and replies.
 * Announced politely to screen readers as it grows.
 */
import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Cable, CheckCircle2, CircleAlert, Flag, MessageSquareReply, MousePointer2, Send, ShieldCheck, Sparkles } from 'lucide-react';
import clsx from 'clsx';

import { useAutopilot, type LogKind } from '@/autopilot/store';

const ICON: Record<LogKind, { Icon: typeof Send; cls: string }> = {
  stage: { Icon: Flag, cls: 'text-cobalt' },
  action: { Icon: MousePointer2, cls: 'text-subtle' },
  narrate: { Icon: Sparkles, cls: 'text-violet' },
  gate: { Icon: ShieldCheck, cls: 'text-amber' },
  send: { Icon: Send, cls: 'text-emerald' },
  reply: { Icon: MessageSquareReply, cls: 'text-sky' },
  connector: { Icon: Cable, cls: 'text-cobalt' },
  warn: { Icon: CircleAlert, cls: 'text-crimson' },
  done: { Icon: CheckCircle2, cls: 'text-emerald' },
};

export function MissionLog() {
  const log = useAutopilot((s) => s.log);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [log.length]);

  return (
    <div role="log" aria-live="polite" aria-label="Mission log" className="space-y-1 px-4 py-3" data-testid="mission-log">
      {log.map((e) => {
        const { Icon, cls } = ICON[e.kind];
        const stage = e.kind === 'stage';
        return (
          <motion.div
            key={e.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className={clsx('flex items-start gap-2 text-[12.5px] leading-snug', stage ? 'mt-3 font-semibold text-ink first:mt-0' : 'text-muted', e.kind === 'warn' && 'text-crimson')}
          >
            {e.kind === 'send' ? (
              <motion.span className={clsx('mt-0.5 shrink-0', cls)} initial={{ x: -6, y: 6, rotate: -20, opacity: 0 }} animate={{ x: 0, y: 0, rotate: 0, opacity: 1 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                <Icon size={13} />
              </motion.span>
            ) : (
              <Icon size={13} className={clsx('mt-0.5 shrink-0', cls)} />
            )}
            <span className="min-w-0">{e.text}</span>
          </motion.div>
        );
      })}
      <div ref={end} />
    </div>
  );
}
