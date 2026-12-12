/**
 * A connector at work, on the platform's own side (its colours, not a partner's):
 *
 * - road_checks: once a transporter accepts, its trucks checked on VAHAN (simulated) and
 *   the e-way bill drafted from the Tally invoice, Part B held until dispatch.
 * - email: the carrier's space-hold email, read into booking fields and cut-offs by
 *   Claude (or the offline reader), ready for the plan.
 *
 * The engine opens it, moves it from "working" to "done" and closes it; nothing in it
 * sends anything. Every simulated value says so.
 */
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, BadgeCheck, Cable, CalendarClock, CircleDashed, Loader2, Mail, ShieldCheck, Sparkles, Truck, X } from 'lucide-react';
import clsx from 'clsx';

import { getScript } from '@/autopilot/controller';
import type { Email } from '@/autopilot/integrations/booking';
import type { ExtractOutcome } from '@/autopilot/integrations/clients';
import { roadChecksFor } from '@/autopilot/integrations/connectorData';
import type { EwayField, VehicleCheck } from '@/autopilot/integrations/roadChecks';
import { useAutopilot, type ConnectorView, type OutboundRequest } from '@/autopilot/store';
import { useIsMobile } from '@/components/shell/layout';

export function ConnectorWindow() {
  const view = useAutopilot((s) => s.connector);
  return createPortal(<AnimatePresence>{view && <Window key={`${view.id}-${view.requestId}`} view={view} />}</AnimatePresence>, document.body);
}

const TITLE: Record<ConnectorView['id'], { eyebrow: string; title: string; Icon: typeof Truck }> = {
  road_checks: { eyebrow: 'Connector · before the trucks roll', title: 'Vehicle checks and e-way bill', Icon: Truck },
  email: { eyebrow: 'Connector · partner email', title: 'Booking email read into the plan', Icon: Mail },
};

function Window({ view }: { view: ConnectorView }) {
  const record = useAutopilot((s) => s.outbound.find((o) => o.id === view.requestId));
  const mobile = useIsMobile();
  if (!record) return null;
  const t = TITLE[view.id];
  const close = () => useAutopilot.getState().setConnector(null);

  return (
    <motion.section
      data-autopilot-ui
      data-testid="connector-window"
      data-connector={view.id}
      data-phase={view.phase}
      aria-label={t.title}
      aria-busy={view.phase === 'working'}
      className={
        mobile
          ? 'glass-strong fixed inset-0 z-[72] flex flex-col overflow-hidden'
          : 'glass-strong fixed top-3 z-[72] flex max-h-[calc(100vh-24px-var(--navb,0px))] flex-col overflow-hidden rounded-[22px] shadow-[0_30px_80px_-24px_rgb(15_23_42/0.45)]'
      }
      style={mobile ? undefined : { right: 'calc(var(--ap-w, 0px) + 12px)', width: 'min(820px, calc(100vw - var(--rail, 0px) - var(--ap-w, 0px) - 36px))' }}
      initial={{ opacity: 0, y: mobile ? 30 : -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: mobile ? 20 : -8 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
    >
      <header className="flex items-center gap-2.5 border-b border-hairline px-4 py-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-cobalt/10 text-cobalt">
          <Cable size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="eyebrow text-[10px] text-subtle">{t.eyebrow}</div>
          <div className="flex items-center gap-1.5 truncate text-[14px] font-semibold text-ink">
            <t.Icon size={14} className="shrink-0 text-muted" /> {t.title} · {record.providerName}
          </div>
        </div>
        <span className={clsx('hidden shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold sm:inline-flex', view.phase === 'working' ? 'bg-cobalt/10 text-cobalt' : 'bg-emerald/12 text-emerald')}>
          {view.phase === 'working' ? <Loader2 size={11} className="animate-spin" /> : <BadgeCheck size={12} />}
          {view.phase === 'working' ? 'Working' : 'Done'}
        </span>
        <button onClick={close} aria-label="Close connector" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-slate-900/5 hover:text-ink">
          <X size={15} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">{view.id === 'road_checks' ? <RoadChecks view={view} record={record} /> : <EmailRead view={view} record={record} />}</div>
    </motion.section>
  );
}

function Source({ children, tone = 'violet' }: { children: React.ReactNode; tone?: 'violet' | 'emerald' | 'cobalt' | 'amber' }) {
  const cls = { violet: 'bg-violet/12 text-violet', emerald: 'bg-emerald/12 text-emerald', cobalt: 'bg-cobalt/10 text-cobalt', amber: 'bg-amber/15 text-amber' }[tone];
  return <span className={clsx('shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold', cls)}>{children}</span>;
}

/* --- Vehicle checks and e-way bill --------------------------------------------------- */

const CHECK_COLS = ['Registration', 'Fitness', 'National permit', 'Insurance', 'PUC'];

function RoadChecks({ view, record }: { view: ConnectorView; record: OutboundRequest }) {
  const intent = useAutopilot((s) => s.brief.intent) ?? getScript()?.intent ?? null;
  const invoice = useAutopilot((s) => s.ws.invoice);
  if (!intent) return null;
  const { vehicles, eway } = roadChecksFor(record, intent, invoice, view.licenceHeld);
  const done = view.phase === 'done';

  return (
    <div className="space-y-3.5">
      <section>
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-[12.5px] font-semibold text-ink">Vehicles on VAHAN</h4>
          <Source>Simulated · ULIP VAHAN</Source>
          <span className="ml-auto text-[11px] text-subtle">
            {vehicles.length} of {record.units ?? vehicles.length} trucks shown · demo plates
          </span>
        </div>
        <ul className="mt-2 space-y-2 sm:hidden">
          {vehicles.map((v, i) => (
            <VehicleCard key={v.plate} v={v} i={i} done={done} />
          ))}
        </ul>
        <div className="mt-2 hidden overflow-x-auto rounded-2xl bg-paper shadow-[inset_0_0_0_1px_var(--hud-ring)] sm:block">
          <table className="w-full min-w-[640px] text-[11.5px]">
            <thead>
              <tr className="text-left text-subtle">
                <th className="px-3 py-1.5 font-medium">Vehicle</th>
                {CHECK_COLS.map((c) => (
                  <th key={c} className="px-3 py-1.5 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {vehicles.map((v, i) => (
                <VehicleRow key={v.plate} v={v} i={i} done={done} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <AnimatePresence>
        {done && (
          <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-[12.5px] font-semibold text-ink">E-way bill</h4>
              <Source tone="cobalt">GST e-way bill · draft</Source>
              {eway.number ? <Source tone="emerald">Generated {eway.number} (simulated)</Source> : <Source tone="amber">Part A ready</Source>}
              {eway.km && (
                <span className="ml-auto text-[11px] text-subtle">
                  {eway.km} km · valid {eway.validityDays} day{eway.validityDays === 1 ? '' : 's'} from Part B (1 day per 200 km)
                </span>
              )}
            </div>
            <div className="mt-2 grid gap-2.5 md:grid-cols-[1.6fr_1fr]">
              <Fields title="Part A · the supply" fields={eway.partA} />
              <div className="space-y-2.5">
                <Fields title="Part B · the vehicle" fields={eway.partB} />
                {eway.heldReason && (
                  <p className="flex items-start gap-1.5 rounded-xl bg-amber/10 px-3 py-2 text-[11.5px] text-ink">
                    <AlertTriangle size={13} className="mt-px shrink-0 text-amber" /> {eway.heldReason}
                  </p>
                )}
              </div>
            </div>
            <p className="mt-2 text-[11px] text-subtle">Real generation goes through a GST Suvidha Provider with the exporter&apos;s credentials; this draft is what it would send.</p>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

function VehicleRow({ v, i, done }: { v: VehicleCheck; i: number; done: boolean }) {
  return (
    <motion.tr initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.12 }} className="border-t border-[var(--color-hairline)]">
      <td className="px-3 py-1.5">
        <div className="font-mono font-semibold whitespace-nowrap text-ink">{v.plate}</div>
      </td>
      {CHECK_COLS.map((c) => {
        const check = v.checks.find((x) => x.label === c);
        return (
          <td key={c} className="px-3 py-1.5 align-top">
            {!done || !check ? (
              <span className="flex items-center gap-1 text-subtle">
                <Loader2 size={11} className="animate-spin" /> Checking
              </span>
            ) : (
              <span className={clsx('flex items-start gap-1', check.state === 'ok' ? 'text-ink' : check.state === 'warn' ? 'font-semibold text-amber' : 'font-semibold text-crimson')}>
                {check.state === 'ok' ? <ShieldCheck size={12} className="mt-px shrink-0 text-emerald" /> : <AlertTriangle size={12} className="mt-px shrink-0" />}
                <span className="leading-tight">{check.value}</span>
              </span>
            )}
          </td>
        );
      })}
    </motion.tr>
  );
}

/** The same checks as a card, for narrow screens. */
function VehicleCard({ v, i, done }: { v: VehicleCheck; i: number; done: boolean }) {
  return (
    <motion.li initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.12 }} className="rounded-2xl bg-paper px-3 py-2 shadow-[inset_0_0_0_1px_var(--hud-ring)]">
      <div className="font-mono text-[12px] font-semibold text-ink">{v.plate}</div>
      <dl className="mt-1 space-y-0.5">
        {v.checks.map((c) => (
          <div key={c.label} className="flex items-start gap-2 text-[11.5px]">
            <dt className="w-[104px] shrink-0 text-subtle">{c.label}</dt>
            <dd className={clsx('flex min-w-0 flex-1 items-start gap-1', !done ? 'text-subtle' : c.state === 'ok' ? 'text-ink' : c.state === 'warn' ? 'font-semibold text-amber' : 'font-semibold text-crimson')}>
              {!done ? <Loader2 size={11} className="mt-0.5 animate-spin" /> : c.state === 'ok' ? <ShieldCheck size={12} className="mt-px shrink-0 text-emerald" /> : <AlertTriangle size={12} className="mt-px shrink-0" />}
              {done ? c.value : 'Checking'}
            </dd>
          </div>
        ))}
      </dl>
    </motion.li>
  );
}

const FROM_LABEL: Record<EwayField['from'], string> = { invoice: 'Tally', brief: 'Brief', profile: 'Profile', transporter: 'Transporter', rule: 'Rule', pending: 'Later' };

function Fields({ title, fields }: { title: string; fields: EwayField[] }) {
  return (
    <div className="rounded-2xl bg-paper px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--hud-ring)]">
      <div className="text-[11px] font-semibold text-muted">{title}</div>
      <dl className="mt-1.5 space-y-1">
        {fields.map((f) => (
          <div key={f.label} className="flex items-start gap-2 text-[11.5px]">
            <dt className="w-[92px] shrink-0 text-subtle">{f.label}</dt>
            <dd className={clsx('min-w-0 flex-1', f.from === 'pending' ? 'text-amber' : 'text-ink')}>{f.value}</dd>
            <span className={clsx('shrink-0 rounded px-1 text-[9.5px] font-semibold uppercase', f.from === 'invoice' ? 'bg-emerald/12 text-emerald' : 'bg-slate-900/[0.05] text-subtle')}>{FROM_LABEL[f.from]}</span>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* --- Partner email --------------------------------------------------------------------- */

function EmailRead({ view, record }: { view: ConnectorView; record: OutboundRequest }) {
  const inbox = useAutopilot((s) => (s.ws.inbox?.requestId === record.id ? s.ws.inbox : null));
  if (!inbox) return null;
  return (
    <div className="grid gap-3 md:grid-cols-[1fr_1fr]">
      <EmailView email={inbox.email} />
      <Extracted outcome={inbox.outcome} working={view.phase === 'working' || !inbox.outcome} />
    </div>
  );
}

function EmailView({ email }: { email: Email }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl bg-paper shadow-[inset_0_0_0_1px_var(--hud-ring)]">
      <div className="border-b border-hairline px-3.5 py-2.5 text-[11.5px]">
        <div className="flex items-center gap-2">
          <Mail size={13} className="shrink-0 text-subtle" />
          <span className="min-w-0 flex-1 truncate font-semibold text-ink">{email.subject}</span>
          <Source>Simulated email</Source>
        </div>
        <div className="mt-1 truncate text-subtle">
          From <span className="text-muted">{email.from}</span> · to {email.to} · {new Date(email.receivedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
      <pre className="max-h-[300px] overflow-y-auto px-3.5 py-2.5 font-sans text-[11.5px] leading-[1.55] whitespace-pre-wrap text-ink">{email.body}</pre>
    </section>
  );
}

function Extracted({ outcome, working }: { outcome: ExtractOutcome | null; working: boolean }) {
  if (working || !outcome)
    return (
      <section className="grid min-h-[180px] place-items-center rounded-2xl bg-paper shadow-[inset_0_0_0_1px_var(--hud-ring)]">
        <span className="flex items-center gap-2 text-[12px] text-muted">
          <Sparkles size={14} className="animate-pulse text-violet" /> Reading the email into booking fields…
        </span>
      </section>
    );
  const b = outcome.booking;
  const rows: [string, string | null][] = [
    ['Booking ref', b.bookingRef],
    ['Status', b.kind === 'space_hold' ? 'Space held (not yet confirmed)' : b.kind === 'booking_confirmation' ? 'Booking confirmed' : b.kind === 'quote' ? 'Quote' : 'Other'],
    ['Vessel / voyage', [b.vessel, b.voyage].filter(Boolean).join(' / ') || null],
    ['Lane', b.portOfLoading && b.portOfDischarge ? `${b.portOfLoading} → ${b.portOfDischarge}` : null],
    ['ETD / ETA', b.etd || b.eta ? `${b.etd ?? '?'} → ${b.eta ?? '?'}` : null],
    ['Equipment', b.equipment],
    ['Rate', b.rate],
  ];
  return (
    <motion.section initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="min-w-0 rounded-2xl bg-paper px-3.5 py-2.5 shadow-[inset_0_0_0_1px_var(--hud-ring)]">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-[12.5px] font-semibold text-ink">Read into the plan</h4>
        {outcome.source === 'claude' ? <Source tone="emerald">Read by Claude</Source> : <Source tone="amber">Offline reader</Source>}
      </div>
      {outcome.reason && <p className="mt-0.5 text-[10.5px] text-subtle">{outcome.reason}; the labelled lines were read without Claude.</p>}
      <dl className="mt-2 space-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-2 text-[11.5px]">
            <dt className="w-[96px] shrink-0 text-subtle">{k}</dt>
            <dd className={clsx('min-w-0 flex-1', v ? 'text-ink' : 'text-amber')}>{v ?? 'Not found'}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2.5 text-[11px] font-semibold text-muted">Cut-offs added to the timeline</div>
      <ul className="mt-1 space-y-1">
        {b.cutoffs.map((c) => (
          <li key={`${c.kind}-${c.at}`} className="flex items-center gap-2 text-[11.5px]">
            <CalendarClock size={12} className="shrink-0 text-cobalt" />
            <span className="min-w-0 flex-1 truncate text-ink">{c.label}</span>
            <span className="num shrink-0 text-muted">{c.at.replace('T', ' ')}</span>
          </li>
        ))}
        {!b.cutoffs.length && (
          <li className="flex items-center gap-1.5 text-[11.5px] text-amber">
            <CircleDashed size={12} /> None found: ask the carrier
          </li>
        )}
      </ul>
      {b.conditions.length > 0 && (
        <p className="mt-2 rounded-xl bg-amber/10 px-2.5 py-1.5 text-[11px] text-ink">
          <b>Condition:</b> {b.conditions.join(' ')}
        </p>
      )}
    </motion.section>
  );
}
