/**
 * The approval gate: nothing leaves the platform without this card and a click on
 * "Approve & send". It shows who receives the request, exactly what they get, what is
 * withheld, the compliance status and an indicative cost range. One gate per party type,
 * and no way to approve more than one at a time.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Ban, EyeOff, Pencil, Send, ShieldAlert, SkipForward, Square, Users } from 'lucide-react';
import clsx from 'clsx';

import { getEngine, manualRequest, sendManual } from '@/autopilot/controller';
import { GUIDANCE_LABEL, LICENCE_FLAG } from '@/autopilot/compliance/engine';
import type { GateRequest } from '@/autopilot/script';
import { useAutopilot } from '@/autopilot/store';
import { CATEGORY_LABEL } from '@/data/providers';
import { ghostBtn, primaryBtn } from './fields';
import { RAG_STYLE } from './rag';
import { confirmStop } from './ui';

export function ApprovalGate() {
  const gate = useAutopilot((s) => (s.status === 'awaitingApproval' ? s.gate : null));
  const reviewOpen = useAutopilot((s) => s.ws.reviewOpen);
  const picks = useAutopilot((s) => s.ws.picks);
  const running = useAutopilot((s) => s.status === 'running' || s.status === 'paused');
  // Manual review only when no run is driving the directory.
  const manual = !gate && reviewOpen && !running && picks.length ? manualRequest() : null;
  const request = gate ?? manual;

  return createPortal(
    <AnimatePresence>{request && <GateCard key={`${request.gate}-${request.title}`} request={request} mode={gate ? 'run' : 'manual'} />}</AnimatePresence>,
    document.body,
  );
}

function GateCard({ request, mode }: { request: GateRequest; mode: 'run' | 'manual' }) {
  const setWs = useAutopilot((s) => s.setWs);
  const panel = useAutopilot((s) => s.chatOpen);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);

  // One decision per card: a second click while the card animates out does nothing.
  const [decided, setDecided] = useState(false);
  const decide = (d: 'approve' | 'skip' | 'edit' | 'stop') => {
    if (decided) return;
    if (d !== 'stop') setDecided(true);
    if (mode === 'manual') {
      if (d === 'approve') sendManual(request);
      else setWs({ reviewOpen: false });
      return;
    }
    if (d === 'stop') confirmStop(() => getEngine()?.decideGate('stop'));
    else getEngine()?.decideGate(d);
  };

  const rag = RAG_STYLE[request.rag];
  const fmt = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
  return (
    <motion.div
      data-autopilot-ui
      className={clsx('fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/25 p-4 sm:items-center', panel && 'min-[1100px]:pr-[400px]')}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gate-title"
        data-gate={request.gate}
        data-decided={decided || undefined}
        inert={decided}
        className="glass-strong flex max-h-[calc(100dvh-32px)] w-full max-w-[560px] flex-col overflow-hidden rounded-[22px] outline-none"
        initial={{ y: 18, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 10, opacity: 0 }}
        transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="border-b border-hairline px-5 pt-4 pb-3">
          <div className="eyebrow text-[10px] text-subtle">{mode === 'run' ? 'Approval needed · nothing is sent until you approve' : 'Review before sending'}</div>
          <h2 id="gate-title" className="mt-1 text-[17px] font-semibold text-ink">
            {request.title}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className={clsx('rounded-full px-2 py-0.5 font-semibold', rag.chip)}>Compliance: {rag.label}</span>
            {request.licenceFlag && (
              <span className="inline-flex items-center gap-1 rounded-full bg-crimson-soft px-2 py-0.5 font-semibold text-crimson">
                <ShieldAlert size={11} /> {LICENCE_FLAG}
              </span>
            )}
            <span className="rounded-full bg-slate-900/5 px-2 py-0.5 text-muted">Demo network: simulated partners</span>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <section>
            <h3 className="eyebrow mb-1.5 flex items-center gap-1.5 text-[10px] text-subtle">
              <Users size={11} /> Recipients ({request.recipients.length})
            </h3>
            <ul className="space-y-1">
              {request.recipients.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-900/[0.035] px-3 py-1.5 text-[12.5px]">
                  <span className="min-w-0 truncate font-medium text-ink">{r.name}</span>
                  <span className="shrink-0 text-[11px] text-subtle">
                    {CATEGORY_LABEL[r.category]}
                    {r.units ? ` · ${r.units} truck${r.units === 1 ? '' : 's'}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="eyebrow mb-1.5 flex items-center gap-1.5 text-[10px] text-subtle">
              <Send size={11} /> Exactly what they receive
            </h3>
            <dl className="grid grid-cols-[minmax(90px,auto)_1fr] gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-[12.5px] shadow-[inset_0_0_0_1px_var(--hud-ring)]">
              {request.shared.map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-subtle">{f.label}</dt>
                  <dd className={clsx('text-ink', f.value === LICENCE_FLAG && 'font-semibold text-crimson')}>{f.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {request.withheld.length > 0 && (
            <section>
              <h3 className="eyebrow mb-1.5 flex items-center gap-1.5 text-[10px] text-subtle">
                <EyeOff size={11} /> Not shared with this party
              </h3>
              <p className="text-[12px] text-muted">{request.withheld.join(' · ')}</p>
            </section>
          )}

          <section className="flex items-baseline justify-between gap-3 rounded-xl bg-slate-900/[0.035] px-3 py-2">
            <span className="text-[11.5px] text-subtle">Indicative total · priced {request.costRange.basis}</span>
            <span className="num shrink-0 text-[13px] font-semibold text-ink">
              {fmt(request.costRange.low)} – {fmt(request.costRange.high)}
            </span>
          </section>
          <p className="text-[10.5px] text-subtle">{GUIDANCE_LABEL}. Prices are demo ranges, not offers.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-hairline px-5 py-3">
          <button className={primaryBtn} onClick={() => decide('approve')} data-action="approve">
            <Send size={14} /> Approve &amp; send
          </button>
          <button className={ghostBtn} onClick={() => decide('edit')} data-action="edit">
            <Pencil size={13} /> Edit
          </button>
          {mode === 'run' ? (
            <>
              <button className={ghostBtn} onClick={() => decide('skip')} data-action="skip">
                <SkipForward size={13} /> Skip this stage
              </button>
              <button className={clsx(ghostBtn, 'ml-auto hover:text-crimson')} onClick={() => decide('stop')} data-action="stop">
                <Square size={12} /> Stop
              </button>
            </>
          ) : (
            <button className={clsx(ghostBtn, 'ml-auto')} onClick={() => decide('skip')}>
              <Ban size={13} /> Cancel
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
