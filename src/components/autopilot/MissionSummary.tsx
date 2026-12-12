/**
 * The end of a mission: what was sent to whom, what came back (simulated), ocean quotes
 * ranked, where compliance stands, and why booking and dispatch are still disabled.
 */
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AppWindow, Ban, CheckCircle2, CircleDashed, SkipForward, Trophy, X } from 'lucide-react';
import clsx from 'clsx';

import { getScript } from '@/autopilot/controller';
import { GUIDANCE_LABEL } from '@/autopilot/compliance/engine';
import { portalFor } from '@/autopilot/portals';
import { useAutopilot, type OutboundRequest } from '@/autopilot/store';
import { currentCompliance, gateSummaries, rankOceanQuotes } from '@/autopilot/summary';
import { SIMULATED_LABEL } from '@/autopilot/transport';
import { GATE_IDS } from '@/autopilot/types';
import { ConnectorSummary } from './ConnectorSummary';
import { ghostBtn, primaryBtn } from './fields';
import { RAG_STYLE } from './rag';

export function MissionSummary() {
  const open = useAutopilot((s) => s.summaryOpen);
  return createPortal(<AnimatePresence>{open && <SummaryCard key="summary" />}</AnimatePresence>, document.body);
}

function SummaryCard() {
  const s = useAutopilot();
  const intent = s.brief.intent;
  const script = getScript();
  if (!intent || !script) return null;
  const gates = GATE_IDS.filter((g) => script.steps.some((st) => st.kind === 'approve' && st.gate === g));
  const rows = gateSummaries(gates, s.outbound, s.skippedGates);
  const ranked = rankOceanQuotes(s.outbound);
  const report = currentCompliance(intent, s.brief.answers, s.ws);
  const rag = RAG_STYLE[report.rag];
  const close = () => s.setSummaryOpen(false);
  const blockedReason = report.blocking.length
    ? `Disabled: ${report.blocking.length} blocking item${report.blocking.length === 1 ? '' : 's'} open (${report.blocking.map((b) => b.rule.title).join(', ')}).`
    : 'Disabled in this demo: replies are simulated.';

  return (
    <motion.div data-autopilot-ui className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/30 p-4 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="summary-title"
        data-testid="mission-summary"
        onClick={(e) => e.stopPropagation()}
        className="glass-strong flex max-h-[calc(100dvh-32px)] w-full max-w-[680px] flex-col overflow-hidden rounded-[22px]"
        initial={{ y: 18, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 10, opacity: 0 }}
        transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 pt-4 pb-3">
          <div>
            <div className="eyebrow text-[10px] text-subtle">Mission summary · demo network, simulated partners</div>
            <h2 id="summary-title" className="mt-1 text-[17px] font-semibold text-ink">
              {intent.commodity}, {script.plan.tonnes.toLocaleString('en-IN')} t · {intent.origin?.name ?? intent.exportPort?.name} → {intent.destination?.name}
            </h2>
            {s.ws.consignmentId && <div className="num mt-0.5 text-[11.5px] text-subtle">{s.ws.consignmentId} · Planned, not booked</div>}
          </div>
          <button onClick={close} aria-label="Close summary" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-slate-900/5 hover:text-ink">
            <X size={15} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section>
            <h3 className="eyebrow mb-2 text-[10px] text-subtle">Requests</h3>
            <ul className="space-y-1.5">
              {rows.map((r) => (
                <li key={r.gate} className="rounded-xl bg-slate-900/[0.035] px-3 py-2 text-[12.5px]">
                  <div className="flex items-center gap-2">
                    {r.state === 'sent' ? <CheckCircle2 size={14} className="text-emerald" /> : r.state === 'skipped' ? <SkipForward size={14} className="text-amber" /> : <CircleDashed size={14} className="text-subtle" />}
                    <span className="font-semibold text-ink">{r.label}</span>
                    <span className="ml-auto text-[11.5px] text-subtle">
                      {r.state === 'sent' ? `${r.requests.length} sent · ${r.replied} replied` : r.state === 'skipped' ? 'Skipped, nothing sent' : 'Not reached'}
                    </span>
                  </div>
                  {r.requests.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 pl-6 text-[11.5px] text-muted">
                      {r.requests.map((o) => (
                        <li key={o.id} className="flex items-center justify-between gap-3">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate">{o.providerName}</span>
                            <PortalLink request={o} />
                          </span>
                          <span className={clsx('shrink-0', o.status === 'declined' && 'text-crimson', o.status === 'sent' && 'text-subtle')} title={SIMULATED_LABEL}>
                            {o.status === 'sent' ? 'Awaiting reply' : o.status === 'quoted' ? `Quoted $${o.reply?.priceUsd?.toLocaleString('en-US')}` : o.status === 'accepted' ? 'Accepted' : 'Declined'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <ConnectorSummary />

          {ranked.length > 0 && (
            <section>
              <h3 className="eyebrow mb-2 text-[10px] text-subtle">Ocean quotes, ranked (balanced weights)</h3>
              <ol className="space-y-1">
                {ranked.map((q, i) => (
                  <li key={q.request.id} className="flex items-center gap-2 rounded-xl px-3 py-1.5 text-[12.5px] shadow-[inset_0_0_0_1px_var(--hud-ring)]">
                    {i === 0 ? <Trophy size={13} className="text-gold" /> : <span className="num w-[13px] text-center text-[11px] text-subtle">{i + 1}</span>}
                    <span className="min-w-0 flex-1 truncate text-ink">{q.request.providerName}</span>
                    <span className="num text-muted">${q.request.reply?.priceUsd?.toLocaleString('en-US')}</span>
                    {q.request.reply?.transitDays != null && <span className="num text-subtle">{q.request.reply.transitDays} d</span>}
                    <span className="num w-10 text-right font-semibold text-ink">{q.score}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-1 text-[10.5px] text-subtle">{SIMULATED_LABEL}s. Not offers.</p>
            </section>
          )}

          <section>
            <h3 className="eyebrow mb-2 text-[10px] text-subtle">Compliance</h3>
            <div className="flex items-center gap-2 text-[12.5px]">
              <span className={clsx('h-2.5 w-2.5 rounded-full', rag.dot)} />
              <span className="font-semibold text-ink">{rag.label}</span>
            </div>
            {report.blocking.length > 0 && (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[12px] text-muted">
                {report.blocking.map((b) => (
                  <li key={b.rule.id}>
                    {b.rule.title}: {b.display}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1.5 text-[10.5px] text-subtle">{GUIDANCE_LABEL}.</p>
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-hairline px-5 py-3">
          <button className={primaryBtn} disabled title={blockedReason} data-action="book">
            <Ban size={13} /> Book
          </button>
          <button className={ghostBtn} disabled title={blockedReason} data-action="dispatch">
            Dispatch
          </button>
          <span className="min-w-0 flex-1 text-[11px] text-subtle">{blockedReason}</span>
        </div>
      </motion.div>
    </motion.div>
  );
}

/** Opens a partner's own system (simulated) for a request it can be shown in. */
function PortalLink({ request }: { request: OutboundRequest }) {
  const kind = portalFor(request.gate, request.category);
  if (!kind) return null;
  const open = () => {
    const s = useAutopilot.getState();
    s.setSummaryOpen(false);
    s.setPortal({ kind, requestId: request.id, gate: request.gate, phase: 'reply', manual: true });
  };
  return (
    <button onClick={open} className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold text-cobalt hover:bg-cobalt-soft" title="See this request in the partner's own system (simulated)">
      <AppWindow size={11} /> Their portal
    </button>
  );
}
