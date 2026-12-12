/**
 * A transporter's own dispatch desk (fictional): a dense operations tool with a dark side
 * rail, an inbox table and a request page with the lorry-receipt draft. What it shows
 * comes from roadView(), so it holds exactly what the approved request shared.
 */
import { AnimatePresence, motion } from 'motion/react';
import { BadgeCheck, Ban, Bell, Check, Clock, EyeOff, FileText, Inbox, LayoutGrid, Lock, Receipt, Search, ShieldAlert, Truck, Users, Wallet } from 'lucide-react';
import clsx from 'clsx';

import { initials, type PortalStatus, type RoadView } from '@/autopilot/portals';
import type { OutboundRequest, PortalPhase } from '@/autopilot/store';
import type { PortalBrand } from './brands';
import type { TargetRef } from './PartnerPortal';
import { reveal } from './reveal';

/** Earlier jobs in the desk's inbox. Fictional customers, marked as demo. */
const HISTORY = [
  { when: 'Yesterday', from: 'Morbi Tile Exports (demo)', route: 'Morbi → Mundra', load: '6 × 20ft', status: 'Delivered · POD' },
  { when: 'Mon', from: 'Gondal Agro (demo)', route: 'Gondal → Pipavav', load: '3 × 20ft', status: 'Delivered · POD' },
  { when: 'Sun', from: 'Jamnagar Brassworks (demo)', route: 'Jamnagar → Nhava Sheva', load: '4 × 40ft', status: 'In transit' },
  { when: 'Sat', from: 'Rajkot Castings (demo)', route: 'Rajkot → Hazira', load: '2 × 20ft', status: 'Delivered · POD' },
];

const NAV = [
  { icon: Inbox, label: 'Inbox' },
  { icon: Truck, label: 'Trips' },
  { icon: Receipt, label: 'Lorry receipts' },
  { icon: Users, label: 'Drivers' },
  { icon: Wallet, label: 'Billing' },
  { icon: LayoutGrid, label: 'Reports' },
];

const time = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

export function RoadPortal({ view, phase, brand, record, target }: { view: RoadView; phase: PortalPhase; brand: PortalBrand; record: OutboundRequest; target: TargetRef }) {
  return (
    <div className="flex h-full bg-[var(--pt-bg)] text-[12.5px] leading-snug">
      <aside className="hidden w-[172px] shrink-0 flex-col bg-[var(--pt-side)] text-[var(--pt-side-ink)] sm:flex">
        <div className="flex items-center gap-2.5 border-b border-white/10 px-3.5 py-3">
          <HexMark text={initials(brand.wordmark)} />
          <div className="min-w-0">
            <div className="truncate text-[13px] leading-tight font-bold tracking-tight text-white">{brand.wordmark}</div>
            <div className="text-[10.5px] opacity-70">{brand.product}</div>
          </div>
        </div>
        <nav className="flex-1 space-y-px p-2" aria-hidden>
          {NAV.map(({ icon: Icon, label }, i) => (
            <div key={label} className={clsx('flex items-center gap-2.5 rounded-[4px] px-2.5 py-[7px]', i === 0 ? 'bg-[var(--pt-side-active)] font-semibold text-white' : 'opacity-75')}>
              <Icon size={14} />
              <span className="flex-1">{label}</span>
              {i === 0 && phase === 'inbox' && <span className="rounded-[3px] bg-[var(--pt-accent)] px-1.5 text-[10px] font-bold text-[var(--pt-side)]">1</span>}
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 px-3.5 py-2.5 text-[10.5px] opacity-70">{brand.desk}</div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-[var(--pt-line)] bg-[var(--pt-panel)] px-4 py-2.5">
          <div className="min-w-0 flex-1 truncate text-[13px] font-semibold">
            <span className={phase === 'inbox' ? '' : 'text-[var(--pt-muted)]'}>Inbox</span>
            {phase !== 'inbox' && <span className="text-[var(--pt-muted)]"> / </span>}
            {phase !== 'inbox' && <span>{view.ref}</span>}
          </div>
          <div className="hidden w-[190px] items-center gap-1.5 rounded-[4px] border border-[var(--pt-line)] px-2 py-1 text-[11.5px] text-[var(--pt-muted)] md:flex" aria-hidden>
            <Search size={12} /> Search LR, truck, customer
          </div>
          <Bell size={15} className="text-[var(--pt-muted)]" aria-hidden />
        </header>
        <div className="relative min-h-0 flex-1 overflow-y-auto">{phase === 'inbox' ? <InboxTable view={view} record={record} target={target} /> : <RequestPage view={view} phase={phase} record={record} target={target} />}</div>
      </main>
    </div>
  );
}

function HexMark({ text }: { text: string }) {
  return (
    <svg width={30} height={30} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <path d="M16 2 L28 9 V23 L16 30 L4 23 V9 Z" fill="var(--pt-accent)" />
      <text x="16" y="20" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="var(--pt-side)" fontFamily="var(--pt-font)">
        {text.slice(0, 2)}
      </text>
    </svg>
  );
}

/* --- Inbox ---------------------------------------------------------------------------- */

function InboxTable({ view, record, target }: { view: RoadView; record: OutboundRequest; target: TargetRef }) {
  const load = view.perTruckT ? `${view.trucks} × 20ft · ${view.perTruckT} t each` : `${view.trucks} truck${view.trucks === 1 ? '' : 's'}`;
  return (
    <div className="p-4">
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.3 }}
        className="mb-3 flex items-center gap-2 rounded-[4px] border-l-4 border-[var(--pt-accent)] bg-[var(--pt-accent-soft)] px-3 py-2 text-[12px]"
      >
        <Bell size={13} className="text-[var(--pt-accent)]" />
        <span>
          <b>New transport request</b> from One Platform, received by API at {time(record.sentAt)}
        </span>
      </motion.div>
      <div className="overflow-hidden rounded-[4px] border border-[var(--pt-line)] bg-[var(--pt-panel)]">
        <table className="w-full border-collapse text-left">
          <thead className="bg-[var(--pt-bg)] text-[10.5px] tracking-wide text-[var(--pt-muted)] uppercase">
            <tr>
              <th className="px-3 py-2 font-semibold">Received</th>
              <th className="px-3 py-2 font-semibold">Customer</th>
              <th className="px-3 py-2 font-semibold">Route</th>
              <th className="hidden px-3 py-2 font-semibold md:table-cell">Load</th>
              <th className="px-3 py-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            <motion.tr
              ref={target('row')}
              initial={{ opacity: 0, backgroundColor: 'rgba(212,149,15,0.38)' }}
              animate={{ opacity: 1, backgroundColor: 'rgba(212,149,15,0.14)' }}
              transition={{ duration: 0.6 }}
              className="border-t border-[var(--pt-line)] font-semibold shadow-[inset_4px_0_0_var(--pt-accent)]"
            >
              <td className="px-3 py-2.5 whitespace-nowrap">{time(record.sentAt)}</td>
              <td className="px-3 py-2.5">
                One Platform <span className="ml-1 rounded-[3px] border border-[var(--pt-line)] bg-white px-1 text-[9.5px] font-bold text-[var(--pt-muted)]">API</span>
              </td>
              <td className="px-3 py-2.5">
                {view.from} → {view.to}
              </td>
              <td className="hidden px-3 py-2.5 md:table-cell">{load}</td>
              <td className="px-3 py-2.5">
                <StatusChip status="new" />
              </td>
            </motion.tr>
            {HISTORY.map((h) => (
              <tr key={h.from} className="border-t border-[var(--pt-line)] text-[var(--pt-muted)]">
                <td className="px-3 py-2 whitespace-nowrap">{h.when}</td>
                <td className="px-3 py-2">{h.from}</td>
                <td className="px-3 py-2">{h.route}</td>
                <td className="hidden px-3 py-2 md:table-cell">{h.load}</td>
                <td className="px-3 py-2">{h.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const CHIP: Record<PortalStatus, { label: string; cls: string }> = {
  new: { label: 'New', cls: 'bg-[var(--pt-accent)] text-[var(--pt-side)]' },
  reviewing: { label: 'Under review', cls: 'bg-[var(--pt-bg)] text-[var(--pt-muted)] shadow-[inset_0_0_0_1px_var(--pt-line)]' },
  accepted: { label: 'Accepted', cls: 'bg-[var(--pt-ok-soft)] text-[var(--pt-primary)]' },
  quoted: { label: 'Quoted', cls: 'bg-[var(--pt-ok-soft)] text-[var(--pt-primary)]' },
  declined: { label: 'Declined', cls: 'bg-[var(--pt-danger-soft)] text-[var(--pt-danger)]' },
};

function StatusChip({ status }: { status: PortalStatus }) {
  const c = CHIP[status];
  return <span className={clsx('inline-block rounded-[3px] px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide uppercase', c.cls)}>{c.label}</span>;
}

/* --- Request page --------------------------------------------------------------------- */

function RequestPage({ view, phase, record, target }: { view: RoadView; phase: PortalPhase; record: OutboundRequest; target: TargetRef }) {
  const replied = phase === 'reply' && view.status !== 'reviewing';
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 space-y-3 p-4">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1">
            <h3 className="text-[16px] font-bold tracking-tight">Transport request {view.ref}</h3>
            <p className="mt-0.5 text-[11.5px] text-[var(--pt-muted)]">
              From One Platform (API) · received {time(record.sentAt)} · {view.trucks} of {view.totalTrucks} trucks offered to you
            </p>
          </div>
          <StatusChip status={view.status} />
        </div>

        {view.licenceFlag && (
          <div className="flex items-start gap-2 rounded-[4px] border border-[var(--pt-accent)]/40 bg-[var(--pt-accent-soft)] px-3 py-2 text-[11.5px]">
            <ShieldAlert size={14} className="mt-px shrink-0 text-[var(--pt-accent)]" />
            <span>
              <b>Subject to export licence.</b> Plan and accept now; dispatch only after the shipper&apos;s licence clears.
            </span>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-[1.4fr_1fr]">
          <section className="rounded-[4px] border border-[var(--pt-line)] bg-[var(--pt-panel)]">
            <h4 className="border-b border-[var(--pt-line)] px-3 py-2 text-[11px] font-bold tracking-wide text-[var(--pt-muted)] uppercase">Load</h4>
            <dl className="divide-y divide-[var(--pt-line)]">
              {view.shared
                .filter((f) => f.label !== 'Status')
                .map((f) => (
                  <div key={f.label} className="flex gap-3 px-3 py-1.5">
                    <dt className="w-[78px] shrink-0 text-[var(--pt-muted)]">{f.label}</dt>
                    <dd className="min-w-0 font-medium">{f.label === 'Units' ? `${f.value} (${view.trucks} for you)` : f.value}</dd>
                  </div>
                ))}
            </dl>
          </section>
          <section className="rounded-[4px] border border-dashed border-[var(--pt-line)] bg-[var(--pt-panel)] px-3 py-2">
            <h4 className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[var(--pt-muted)] uppercase">
              <EyeOff size={12} /> Not shared with you
            </h4>
            <ul className="mt-1.5 space-y-1 text-[12px]">
              {view.withheld.map((w) => (
                <li key={w} className="flex items-center gap-1.5 text-[var(--pt-muted)]">
                  <Lock size={11} /> {w}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[10.5px] text-[var(--pt-muted)]">The shipper keeps these back until a booking needs them.</p>
          </section>
        </div>

        <section className="rounded-[4px] border border-[var(--pt-line)] bg-[var(--pt-panel)]">
          <h4 className="flex items-center gap-1.5 border-b border-[var(--pt-line)] px-3 py-2 text-[11px] font-bold tracking-wide text-[var(--pt-muted)] uppercase">
            <FileText size={12} /> Lorry receipt draft · one per truck
          </h4>
          <table className="w-full text-left text-[12px]">
            <tbody>
              {view.lr.map((f) => (
                <tr key={f.label} className="border-t border-[var(--pt-line)] first:border-t-0">
                  <td className="w-[150px] px-3 py-1.5 align-top text-[var(--pt-muted)]">{f.label}</td>
                  <td className="px-3 py-1.5 align-top">
                    <span className={clsx('inline-flex items-start gap-1.5', f.state === 'withheld' && 'text-[var(--pt-muted)] italic', f.state === 'pending' && 'text-[var(--pt-muted)]')}>
                      {f.state === 'shared' ? <Check size={12} className="mt-0.5 shrink-0 text-[var(--pt-primary)]" /> : f.state === 'withheld' ? <EyeOff size={12} className="mt-0.5 shrink-0" /> : <Clock size={12} className="mt-0.5 shrink-0" />}
                      <span className={clsx(f.api === 'ident' && f.state === 'shared' && 'font-mono font-semibold text-[var(--pt-primary)]')}>{f.value}</span>
                    </span>
                  </td>
                  <td className="hidden px-3 py-1.5 text-right align-top font-mono text-[10.5px] text-[var(--pt-muted)] lg:table-cell">{f.api}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-[var(--pt-line)] px-3 py-1.5 text-[10.5px] text-[var(--pt-muted)]">
            Field names follow a public B2B freight API (Delhivery B2B, <span className="font-mono">POST /v2/manifest</span>), so a real carrier connection can fill this screen.
          </p>
        </section>

        <AnimatePresence>
          {replied && view.status === 'accepted' && (
            <motion.section ref={reveal} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="scroll-mb-36 rounded-[4px] border border-[var(--pt-line)] bg-[var(--pt-panel)]">
              <h4 className="border-b border-[var(--pt-line)] px-3 py-2 text-[11px] font-bold tracking-wide text-[var(--pt-muted)] uppercase">Trip status</h4>
              <ol className="px-3 py-2">
                {view.tracking.map((s, i) => (
                  <li key={s.label} className="relative flex gap-2.5 pb-2.5 last:pb-0">
                    {i < view.tracking.length - 1 && <span className="absolute top-[18px] bottom-0 left-[8px] w-px bg-[var(--pt-line)]" />}
                    <span
                      className={clsx(
                        'relative z-[1] mt-0.5 grid h-[17px] w-[17px] shrink-0 place-items-center rounded-full border',
                        s.state === 'done' && 'border-[var(--pt-primary)] bg-[var(--pt-primary)] text-white',
                        s.state === 'locked' && 'border-[var(--pt-accent)] bg-[var(--pt-accent-soft)] text-[var(--pt-accent)]',
                        s.state === 'next' && 'border-[var(--pt-primary)] bg-white',
                        s.state === 'planned' && 'border-[var(--pt-line)] bg-white',
                      )}
                    >
                      {s.state === 'done' ? <Check size={10} /> : s.state === 'locked' ? <Lock size={9} /> : null}
                    </span>
                    <div>
                      <div className={clsx('font-semibold', s.state === 'planned' && 'text-[var(--pt-muted)]')}>{s.label}</div>
                      <div className="text-[11px] text-[var(--pt-muted)]">{s.detail}</div>
                    </div>
                  </li>
                ))}
              </ol>
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      <div className="sticky bottom-0 border-t border-[var(--pt-line)] bg-[var(--pt-panel)] px-4 py-2.5">
        {replied && view.replyNote && (
          <div className={clsx('mb-2 flex items-start gap-1.5 text-[12px] font-semibold', view.status === 'declined' ? 'text-[var(--pt-danger)]' : 'text-[var(--pt-primary)]')}>
            {view.status === 'declined' ? <Ban size={14} className="mt-px" /> : <BadgeCheck size={14} className="mt-px" />}
            <span>
              {view.replyNote}
              {view.lrRange && <span className="ml-1 font-mono font-medium text-[var(--pt-ink)]">LRs {view.lrRange}</span>}
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2" aria-hidden>
          <span
            ref={target('action')}
            className={clsx(
              'inline-flex h-8 items-center gap-1.5 rounded-[4px] px-3 text-[12px] font-bold',
              view.status === 'declined' ? 'bg-[var(--pt-bg)] text-[var(--pt-muted)] shadow-[inset_0_0_0_1px_var(--pt-line)]' : 'bg-[var(--pt-primary)] text-[var(--pt-primary-ink)]',
            )}
          >
            {view.status === 'accepted' ? <Check size={13} /> : <Truck size={13} />}
            {view.status === 'accepted' ? `Accepted · ${view.trucks} trucks` : `Accept ${view.trucks} truck${view.trucks === 1 ? '' : 's'}`}
          </span>
          <span className="inline-flex h-8 items-center rounded-[4px] px-3 text-[12px] font-semibold text-[var(--pt-ink)] shadow-[inset_0_0_0_1px_var(--pt-line)]">Counter-offer</span>
          <span className={clsx('inline-flex h-8 items-center rounded-[4px] px-3 text-[12px] font-semibold', view.status === 'declined' ? 'bg-[var(--pt-danger-soft)] text-[var(--pt-danger)]' : 'text-[var(--pt-danger)]')}>
            {view.status === 'declined' ? 'Declined' : 'Decline'}
          </span>
          <span className="ml-auto text-[10.5px] text-[var(--pt-muted)]">{phase === 'reply' && view.status === 'reviewing' ? 'Still reviewing…' : 'The partner’s own actions (simulated)'}</span>
        </div>
      </div>
    </div>
  );
}
