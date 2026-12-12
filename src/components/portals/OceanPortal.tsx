/**
 * A shipping line's own booking portal (fictional): an airy customer portal with a deep
 * sea-teal top bar, quote-request cards and a booking page with the lane, the proposed
 * sailing and the shipment events under their DCSA codes. Built from oceanView().
 */
import { AnimatePresence, motion } from 'motion/react';
import { Anchor, Ban, BadgeCheck, CalendarDays, EyeOff, Lock, Send, Ship, ShieldAlert } from 'lucide-react';
import clsx from 'clsx';

import type { OceanView, PortalStatus } from '@/autopilot/portals';
import type { OutboundRequest, PortalPhase } from '@/autopilot/store';
import type { PortalBrand } from './brands';
import type { TargetRef } from './PartnerPortal';
import { reveal } from './reveal';

const HISTORY = [
  { route: ['INMUN', 'NLRTM'], eq: '12 × 45G1', who: 'Kutch Salt Works (demo)', status: 'Quoted' },
  { route: ['INNSA', 'DEHAM'], eq: '30 × 22G1', who: 'Pune Auto Parts (demo)', status: 'Booked' },
  { route: ['INMAA', 'SGSIN'], eq: '8 × 22G1', who: 'Chennai Textiles (demo)', status: 'Booked' },
];

const NAV = ['Book', 'Schedules', 'Track', 'Documents', 'Quotes'];

const time = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

export function OceanPortal({ view, phase, brand, record, target }: { view: OceanView; phase: PortalPhase; brand: PortalBrand; record: OutboundRequest; target: TargetRef }) {
  return (
    <div className="flex h-full flex-col bg-[var(--pt-bg)] text-[13px] leading-normal">
      <header className="flex items-center gap-5 bg-[var(--pt-nav)] px-5 py-2.5 text-[var(--pt-nav-ink)]">
        <div className="flex shrink-0 items-center gap-2">
          <BeltMark />
          <span className="text-[13px] font-semibold tracking-[0.22em] text-white">{brand.wordmark}</span>
        </div>
        <nav className="hidden flex-1 items-center gap-4 text-[12.5px] md:flex" aria-hidden>
          {NAV.map((n) => (
            <span key={n} className={clsx('py-1', n === 'Quotes' ? 'font-semibold text-white shadow-[inset_0_-2px_0_var(--pt-accent)]' : 'opacity-75')}>
              {n}
            </span>
          ))}
        </nav>
        <span className="ml-auto truncate text-[11.5px] opacity-80">{brand.desk}</span>
      </header>
      <div className="relative min-h-0 flex-1 overflow-y-auto">{phase === 'inbox' ? <QuoteInbox view={view} record={record} target={target} /> : <BookingPage view={view} phase={phase} record={record} target={target} />}</div>
    </div>
  );
}

function BeltMark() {
  return (
    <svg width={26} height={26} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <circle cx="16" cy="16" r="14" fill="none" stroke="var(--pt-accent)" strokeWidth="2.2" />
      <circle cx="10.5" cy="19.5" r="2.4" fill="#fff" />
      <circle cx="16" cy="16" r="2.4" fill="#fff" />
      <circle cx="21.5" cy="12.5" r="2.4" fill="#fff" />
    </svg>
  );
}

const STATUS: Record<PortalStatus, { label: string; cls: string }> = {
  new: { label: 'New', cls: 'bg-[var(--pt-accent)] text-white' },
  reviewing: { label: 'Pricing', cls: 'bg-[var(--pt-ok-soft)] text-[var(--pt-primary)]' },
  quoted: { label: 'Quoted', cls: 'bg-[var(--pt-primary)] text-white' },
  accepted: { label: 'Accepted', cls: 'bg-[var(--pt-primary)] text-white' },
  declined: { label: 'Declined', cls: 'bg-[var(--pt-danger-soft)] text-[var(--pt-danger)]' },
};

function Pill({ status }: { status: PortalStatus }) {
  const s = STATUS[status];
  return <span className={clsx('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', s.cls)}>{s.label}</span>;
}

/* --- Quote requests ---------------------------------------------------------------------- */

function QuoteInbox({ view, record, target }: { view: OceanView; record: OutboundRequest; target: TargetRef }) {
  return (
    <div className="mx-auto max-w-[760px] px-5 py-5">
      <div className="flex flex-wrap items-end gap-3">
        <h3 className="text-[19px] font-semibold tracking-tight">Quote requests</h3>
        <div className="ml-auto flex rounded-full bg-[var(--pt-panel)] p-0.5 text-[11.5px] shadow-[inset_0_0_0_1px_var(--pt-line)]" aria-hidden>
          <span className="rounded-full bg-[var(--pt-nav)] px-3 py-1 font-semibold text-white">New · 1</span>
          <span className="px-3 py-1 text-[var(--pt-muted)]">Quoted</span>
          <span className="px-3 py-1 text-[var(--pt-muted)]">Booked</span>
        </div>
      </div>
      <div className="mt-4 space-y-2.5">
        <motion.div
          ref={target('row')}
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.2, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-xl bg-[var(--pt-panel)] p-4 shadow-[0_8px_24px_-14px_rgb(10_52_70/0.45),inset_0_0_0_1.5px_var(--pt-accent)]"
        >
          <div className="flex items-center gap-2">
            <Pill status="new" />
            <span className="text-[11.5px] text-[var(--pt-muted)]">
              {view.ref} · received {time(record.sentAt)} via API from One Platform
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Lane pol={view.pol.locode} pod={view.pod.locode} big />
            <div className="text-[12px] text-[var(--pt-muted)]">
              <div>
                <b className="text-[var(--pt-ink)]">{view.equipment ? `${view.equipment.count} × ${view.equipment.iso}` : 'Break-bulk / RoRo'}</b> {view.equipment ? `· ${view.equipment.label}` : ''}
              </div>
              <div>{view.licenceFlag ? 'Restricted cargo · subject to export licence' : 'General cargo'}</div>
            </div>
          </div>
        </motion.div>
        {HISTORY.map((h) => (
          <div key={h.who} className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl bg-[var(--pt-panel)] px-4 py-3 text-[12px] text-[var(--pt-muted)] shadow-[inset_0_0_0_1px_var(--pt-line)]">
            <Lane pol={h.route[0]!} pod={h.route[1]!} />
            <span>{h.eq}</span>
            <span className="flex-1">{h.who}</span>
            <span className="font-semibold">{h.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Lane({ pol, pod, big }: { pol: string; pod: string; big?: boolean }) {
  return (
    <span className={clsx('inline-flex items-center gap-2 font-semibold tracking-wide', big ? 'text-[17px] text-[var(--pt-ink)]' : 'text-[12.5px] text-[var(--pt-ink)]')}>
      {pol}
      <span className="inline-flex items-center gap-1 text-[var(--pt-primary)]">
        <span className="w-5 border-t-2 border-dotted border-current" />
        <Ship size={big ? 15 : 12} />
        <span className="w-5 border-t-2 border-dotted border-current" />
      </span>
      {pod}
    </span>
  );
}

/* --- Booking page ------------------------------------------------------------------------- */

function BookingPage({ view, phase, record, target }: { view: OceanView; phase: PortalPhase; record: OutboundRequest; target: TargetRef }) {
  const replied = phase === 'reply' && view.status !== 'reviewing';
  const cargo = view.shared.filter((f) => ['Equipment', 'Weight', 'Cargo class', 'Ready', 'Incoterm'].includes(f.label));
  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-[780px] flex-1 space-y-3.5 px-5 py-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11.5px] text-[var(--pt-muted)]">
            Quotes / <b className="text-[var(--pt-ink)]">{view.ref}</b> · from One Platform via API at {time(record.sentAt)}
          </span>
          <span className="ml-auto">
            <Pill status={view.status} />
          </span>
        </div>

        <section className="overflow-hidden rounded-xl bg-[var(--pt-panel)] shadow-[0_8px_24px_-16px_rgb(10_52_70/0.5),inset_0_0_0_1px_var(--pt-line)]">
          <div className="flex items-center justify-between gap-4 bg-gradient-to-r from-[var(--pt-nav)] to-[var(--pt-primary)] px-5 py-4 text-white">
            <Port code={view.pol.locode} name={view.pol.name} />
            <div className="flex flex-1 items-center gap-1.5 text-white/80">
              <span className="flex-1 border-t-2 border-dotted border-white/50" />
              <Ship size={18} />
              <span className="flex-1 border-t-2 border-dotted border-white/50" />
            </div>
            <Port code={view.pod.locode} name={view.pod.name} right />
          </div>
          <dl className="grid grid-cols-2 gap-px bg-[var(--pt-line)] text-[12px] sm:grid-cols-4">
            {[
              ['Service', view.service],
              ['Vessel / voyage', `${view.vessel} · ${view.voyage}`],
              ['ETD (planned)', day(view.etd)],
              ['ETA (planned)', `${day(view.eta)} · ${view.transitDays} d`],
            ].map(([k, v]) => (
              <div key={k} className="bg-[var(--pt-panel)] px-4 py-2.5">
                <dt className="text-[10.5px] text-[var(--pt-muted)]">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {view.licenceFlag && (
          <div className="flex items-start gap-2 rounded-xl bg-[var(--pt-accent-soft)] px-4 py-2.5 text-[12px]">
            <ShieldAlert size={15} className="mt-px shrink-0 text-[var(--pt-accent)]" />
            <span>
              <b>Restricted cargo.</b> We can quote and hold space, but the booking is confirmed only once the shipper&apos;s export licence is filed.
            </span>
          </div>
        )}

        <div className="grid gap-3.5 md:grid-cols-[1.35fr_1fr]">
          <section className="rounded-xl bg-[var(--pt-panel)] px-4 py-3 shadow-[inset_0_0_0_1px_var(--pt-line)]">
            <h4 className="text-[12px] font-semibold text-[var(--pt-muted)]">Cargo and equipment</h4>
            <dl className="mt-1.5 space-y-1">
              {cargo.map((f) => (
                <div key={f.label} className="flex gap-3 text-[12.5px]">
                  <dt className="w-[86px] shrink-0 text-[var(--pt-muted)]">{f.label}</dt>
                  <dd className="font-medium">{f.label === 'Equipment' && view.equipment ? `${f.value} (ISO ${view.equipment.iso})` : f.value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="rounded-xl bg-[var(--pt-panel)] px-4 py-3 shadow-[inset_0_0_0_1px_var(--pt-line)]">
            <h4 className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--pt-muted)]">
              <EyeOff size={13} /> Not shared with you
            </h4>
            <ul className="mt-1.5 space-y-1 text-[12.5px] text-[var(--pt-muted)]">
              {view.withheld.map((w) => (
                <li key={w} className="flex items-center gap-1.5">
                  <Lock size={11} /> {w}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="rounded-xl bg-[var(--pt-panel)] px-4 py-3 shadow-[inset_0_0_0_1px_var(--pt-line)]">
          <h4 className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--pt-muted)]">
            <CalendarDays size={13} /> Shipment events
          </h4>
          <ol className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {view.events.map((e) => (
              <li key={e.code} className="flex items-center gap-2 text-[12px]">
                <span
                  className={clsx(
                    'w-[42px] shrink-0 rounded-md py-0.5 text-center font-mono text-[10.5px] font-semibold',
                    e.state === 'actual' && 'bg-[var(--pt-primary)] text-white',
                    e.state === 'held' && 'bg-[var(--pt-accent-soft)] text-[var(--pt-accent)]',
                    e.state === 'planned' && 'bg-[var(--pt-bg)] text-[var(--pt-muted)] shadow-[inset_0_0_0_1px_var(--pt-line)]',
                  )}
                >
                  {e.code}
                </span>
                <span className={clsx('min-w-0 flex-1 truncate', e.state === 'planned' && 'text-[var(--pt-muted)]')} title={e.label}>
                  {e.label}
                </span>
                <span className="shrink-0 text-[11px] text-[var(--pt-muted)]">
                  {e.location} · {e.state === 'actual' ? time(e.when) : day(e.when)}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2.5 text-[10.5px] text-[var(--pt-muted)]">
            Event codes follow the DCSA Track &amp; Trace standard that carriers&apos; public APIs use (Maersk&apos;s among them), so a real carrier feed can drive this list.
          </p>
        </section>

        <AnimatePresence>
          {replied && view.quote && (
            <motion.section ref={reveal} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="scroll-mb-36 flex items-center gap-3 rounded-xl bg-[var(--pt-ok-soft)] px-4 py-3">
              <Anchor size={18} className="shrink-0 text-[var(--pt-primary)]" />
              <div className="min-w-0 flex-1 text-[12.5px]">
                <div className="font-semibold">
                  Quote sent: ${view.quote.priceUsd.toLocaleString('en-US')} per {view.quote.per} · {view.quote.transitDays} days port to port
                </div>
                <div className="text-[11.5px] text-[var(--pt-muted)]">Valid {view.quote.validDays} days · space held on {view.vessel} {view.voyage} · booking confirmation held until the export licence is filed</div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      <div className="sticky bottom-0 border-t border-[var(--pt-line)] bg-[var(--pt-panel)]/95 px-5 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[780px] flex-wrap items-center gap-2.5" aria-hidden>
          <div className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12px] shadow-[inset_0_0_0_1px_var(--pt-line)]">
            <span className="text-[var(--pt-muted)]">Rate per container</span>
            <span className="font-mono font-semibold">{replied && view.quote ? `$${view.quote.priceUsd.toLocaleString('en-US')}` : phase === 'reply' && view.status === 'declined' ? 'n/a' : 'Pricing…'}</span>
          </div>
          <span
            ref={target('action')}
            className={clsx(
              'inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold',
              view.status === 'declined' ? 'bg-[var(--pt-bg)] text-[var(--pt-muted)] shadow-[inset_0_0_0_1px_var(--pt-line)]' : 'bg-[var(--pt-accent)] text-white',
            )}
          >
            {view.status === 'quoted' ? <BadgeCheck size={14} /> : <Send size={13} />}
            {view.status === 'quoted' ? 'Quote sent' : 'Send quote'}
          </span>
          <span className={clsx('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold', view.status === 'declined' ? 'bg-[var(--pt-danger-soft)] text-[var(--pt-danger)]' : 'text-[var(--pt-muted)]')}>
            {view.status === 'declined' && <Ban size={13} />}
            {view.status === 'declined' ? 'Declined' : 'Decline'}
          </span>
          <span className="ml-auto text-[10.5px] text-[var(--pt-muted)]">
            {phase === 'reply' && view.status === 'reviewing' ? 'Still pricing…' : replied && view.replyNote ? view.replyNote : 'The partner’s own actions (simulated)'}
          </span>
        </div>
      </div>
    </div>
  );
}

function Port({ code, name, right }: { code: string; name: string; right?: boolean }) {
  return (
    <div className={clsx('shrink-0', right && 'text-right')}>
      <div className="text-[22px] leading-none font-semibold tracking-wider">{code}</div>
      <div className="mt-1 text-[11.5px] text-white/75">{name}</div>
    </div>
  );
}
