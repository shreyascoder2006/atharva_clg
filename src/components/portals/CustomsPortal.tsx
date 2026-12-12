/**
 * A customs broker's own clearance desk (fictional): a job queue, and the shipping bill
 * draft the platform prepared for them, grouped the way a shipping bill is. The broker
 * checks it, uploads the documents and files it on ICEGATE with their own digital
 * signature; that filing, the SB number and the let export order are simulated here, and
 * held while a licence that blocks dispatch is open. Built from shippingBillView().
 *
 * Its look is its own (plum header, ledger-style cards) and deliberately unlike any
 * government portal: this is the broker's software, not ICEGATE.
 */
import { AnimatePresence, motion } from 'motion/react';
import { BadgeCheck, Braces, CircleDashed, FileCheck2, FileClock, Lock, PenLine, ShieldAlert, Stamp } from 'lucide-react';
import clsx from 'clsx';

import type { PortalField } from '@/autopilot/portals';
import type { OutboundRequest, PortalPhase } from '@/autopilot/store';
import type { ShippingBillView } from '@/autopilot/integrations/shippingBill';
import type { PortalBrand } from './brands';
import type { TargetRef } from './PartnerPortal';
import { reveal } from './reveal';

const QUEUE = [
  { ref: 'CB-2207', who: 'Vapi Dyes & Intermediates (demo)', port: 'INNSA1', what: 'Shipping bill · 6 lines', status: 'Filed' },
  { ref: 'CB-2203', who: 'Morbi Ceramic Tiles (demo)', port: 'INMUN1', what: 'Shipping bill · 2 lines', status: 'LEO granted' },
];

const NAV = ['Jobs', 'Filings', 'e-Documents', 'Clients', 'Billing'];

const time = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

const STATUS: Record<ShippingBillView['status'], { label: string; cls: string }> = {
  new: { label: 'New job', cls: 'bg-[var(--pt-accent)] text-white' },
  reviewing: { label: 'Checking', cls: 'bg-[var(--pt-bg)] text-[var(--pt-primary)] shadow-[inset_0_0_0_1px_var(--pt-line)]' },
  accepted: { label: 'Accepted', cls: 'bg-[var(--pt-primary)] text-white' },
  declined: { label: 'Declined', cls: 'bg-[var(--pt-danger-soft)] text-[var(--pt-danger)]' },
};

function Pill({ status }: { status: ShippingBillView['status'] }) {
  const s = STATUS[status];
  return <span className={clsx('rounded-md px-2 py-0.5 text-[11px] font-semibold', s.cls)}>{s.label}</span>;
}

export function CustomsPortal({ view, phase, brand, record, target }: { view: ShippingBillView; phase: PortalPhase; brand: PortalBrand; record: OutboundRequest; target: TargetRef }) {
  return (
    <div className="flex h-full flex-col bg-[var(--pt-bg)] text-[13px] leading-normal">
      <header className="flex items-center gap-4 bg-[var(--pt-nav)] px-5 py-2.5 text-[var(--pt-nav-ink)]">
        <div className="flex shrink-0 items-center gap-2">
          <SealMark />
          <div className="leading-tight">
            <div className="text-[13px] font-semibold text-white">{brand.wordmark}</div>
            <div className="text-[10px] opacity-75">{brand.product}</div>
          </div>
        </div>
        <nav className="hidden flex-1 items-center gap-1 text-[12px] md:flex" aria-hidden>
          {NAV.map((n) => (
            <span key={n} className={clsx('rounded-md px-2.5 py-1', n === 'Jobs' ? 'bg-white/15 font-semibold text-white' : 'opacity-75')}>
              {n}
            </span>
          ))}
        </nav>
        <span className="ml-auto truncate text-[11.5px] opacity-80">{brand.desk}</span>
      </header>
      <div className="relative min-h-0 flex-1 overflow-y-auto">{phase === 'inbox' ? <JobQueue view={view} record={record} target={target} /> : <DraftPage view={view} phase={phase} record={record} target={target} />}</div>
    </div>
  );
}

function SealMark() {
  return (
    <svg width={26} height={26} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <path d="M16 3 L27 8 V16 C27 22.5 22 27 16 29 C10 27 5 22.5 5 16 V8 Z" fill="none" stroke="var(--pt-accent)" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M11 16.5 L14.5 20 L21.5 12.5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* --- Job queue -------------------------------------------------------------------------- */

function JobQueue({ view, record, target }: { view: ShippingBillView; record: OutboundRequest; target: TargetRef }) {
  return (
    <div className="mx-auto max-w-[760px] px-5 py-5">
      <div className="flex flex-wrap items-end gap-3">
        <h3 className="text-[18px] font-semibold tracking-tight">Jobs</h3>
        <span className="text-[11.5px] text-[var(--pt-muted)]">Licence {view.brokerLicence} (demo)</span>
        <div className="ml-auto flex gap-1 text-[11.5px]" aria-hidden>
          <span className="rounded-md bg-[var(--pt-primary)] px-2.5 py-1 font-semibold text-white">To check · 1</span>
          <span className="rounded-md px-2.5 py-1 text-[var(--pt-muted)] shadow-[inset_0_0_0_1px_var(--pt-line)]">Filed</span>
        </div>
      </div>
      <div className="mt-4 overflow-hidden rounded-lg bg-[var(--pt-panel)] shadow-[inset_0_0_0_1px_var(--pt-line)]">
        <div className="grid grid-cols-[86px_1fr_88px_96px] gap-3 border-b border-[var(--pt-line)] px-4 py-2 text-[10.5px] font-semibold tracking-wide text-[var(--pt-muted)] uppercase">
          <span>Job</span>
          <span>Exporter · document</span>
          <span>Port</span>
          <span className="text-right">Status</span>
        </div>
        <motion.div
          ref={target('row')}
          initial={{ opacity: 0, backgroundColor: 'var(--pt-accent-soft)' }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2, duration: 0.35 }}
          className="grid grid-cols-[86px_1fr_88px_96px] items-center gap-3 border-b border-[var(--pt-line)] bg-[var(--pt-accent-soft)] px-4 py-3 shadow-[inset_3px_0_0_var(--pt-accent)]"
        >
          <span className="font-mono text-[12px] font-semibold">{view.ref}</span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">{view.sections.find((s) => s.title === 'Exporter')?.fields[0]?.value}</span>
            <span className="block truncate text-[11.5px] text-[var(--pt-muted)]">
              Shipping bill draft · received {time(record.sentAt)} from One Platform
              {view.licenceFlag ? ' · controlled goods' : ''}
            </span>
          </span>
          <span className="font-mono text-[12px]">{view.portCode}</span>
          <span className="text-right">
            <Pill status="new" />
          </span>
        </motion.div>
        {QUEUE.map((q) => (
          <div key={q.ref} className="grid grid-cols-[86px_1fr_88px_96px] items-center gap-3 border-b border-[var(--pt-line)] px-4 py-2.5 text-[12px] text-[var(--pt-muted)] last:border-0">
            <span className="font-mono">{q.ref}</span>
            <span className="min-w-0 truncate">
              {q.who} · {q.what}
            </span>
            <span className="font-mono">{q.port}</span>
            <span className="text-right font-semibold">{q.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* --- The draft ------------------------------------------------------------------------ */

function DraftPage({ view, phase, record, target }: { view: ShippingBillView; phase: PortalPhase; record: OutboundRequest; target: TargetRef }) {
  const replied = phase === 'reply' && view.status === 'accepted';
  const json = JSON.stringify(view.platformJson, null, 2).split('\n');
  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-[800px] flex-1 space-y-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11.5px] text-[var(--pt-muted)]">
            Jobs / <b className="text-[var(--pt-ink)]">{view.ref}</b> · shipping bill draft from One Platform at {time(record.sentAt)}
          </span>
          <span className="ml-auto">
            <Pill status={view.status} />
          </span>
        </div>

        {view.licenceFlag && (
          <div className="flex items-start gap-2 rounded-lg bg-[var(--pt-danger-soft)] px-3.5 py-2 text-[12px]">
            <ShieldAlert size={15} className="mt-px shrink-0 text-[var(--pt-danger)]" />
            <span>
              <b>Controlled goods.</b> We check and prepare now; the bill is filed only once the export licence is uploaded.
            </span>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-[1.45fr_1fr]">
          <section className="rounded-lg bg-[var(--pt-panel)] shadow-[inset_0_0_0_1px_var(--pt-line)]">
            <h4 className="flex items-center gap-1.5 border-b border-[var(--pt-line)] px-4 py-2 text-[12px] font-semibold">
              <PenLine size={13} className="text-[var(--pt-primary)]" /> Shipping bill draft
              <span className="ml-auto font-mono text-[10.5px] font-normal text-[var(--pt-muted)]">port {view.portCode}</span>
            </h4>
            <div className="divide-y divide-[var(--pt-line)]">
              {view.sections.map((s) => (
                <div key={s.title} className="grid grid-cols-[92px_1fr] gap-3 px-4 py-2">
                  <div className="pt-px text-[10.5px] font-semibold tracking-wide text-[var(--pt-muted)] uppercase">{s.title}</div>
                  <dl className="min-w-0 space-y-0.5">
                    {s.fields.map((f) => (
                      <Field key={f.label} f={f} />
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </section>

          <div className="space-y-3">
            <section className="rounded-lg bg-[var(--pt-panel)] px-4 py-2.5 shadow-[inset_0_0_0_1px_var(--pt-line)]">
              <h4 className="text-[12px] font-semibold text-[var(--pt-muted)]">Documents</h4>
              <ul className="mt-1.5 space-y-1.5">
                {view.documents.map((d) => (
                  <li key={d.name} className="flex items-start gap-2 text-[12px]">
                    {d.state === 'attached' ? <FileCheck2 size={14} className="mt-px shrink-0 text-[var(--pt-accent)]" /> : <FileClock size={14} className="mt-px shrink-0 text-[var(--pt-danger)]" />}
                    <span className="min-w-0">
                      <span className="block truncate font-medium" title={d.name}>
                        {d.name}
                      </span>
                      <span className="block truncate text-[11px] text-[var(--pt-muted)]">{d.state === 'attached' ? d.source : `Pending · ${d.source}`}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-lg bg-[var(--pt-panel)] px-4 py-2.5 shadow-[inset_0_0_0_1px_var(--pt-line)]">
              <h4 className="text-[12px] font-semibold text-[var(--pt-muted)]">Filing</h4>
              <ol className="mt-1.5 space-y-1">
                {view.steps.map((s) => (
                  <li key={s.label} className="flex items-start gap-2 text-[12px]">
                    {s.state === 'done' ? (
                      <BadgeCheck size={14} className="mt-px shrink-0 text-[var(--pt-accent)]" />
                    ) : s.state === 'locked' ? (
                      <Lock size={13} className="mt-0.5 shrink-0 text-[var(--pt-danger)]" />
                    ) : (
                      <CircleDashed size={14} className={clsx('mt-px shrink-0', s.state === 'next' ? 'text-[var(--pt-primary)]' : 'text-[var(--pt-muted)]')} />
                    )}
                    <span className={clsx('min-w-0', s.state === 'planned' && 'text-[var(--pt-muted)]')}>
                      <span className={clsx('font-medium', s.state === 'next' && 'text-[var(--pt-primary)]')}>{s.label}</span>
                      <span className="block text-[11px] text-[var(--pt-muted)]">{s.detail}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>

        <section className="rounded-lg bg-[#1d1626] px-4 py-2.5 text-[#e9e2f2]">
          <h4 className="flex items-center gap-1.5 text-[11.5px] font-semibold">
            <Braces size={13} className="text-[var(--pt-accent)]" /> As received over the API
            <span className="ml-auto text-[10.5px] font-normal opacity-70">{json.length} lines</span>
          </h4>
          <pre className="mt-1.5 max-h-[104px] overflow-hidden font-mono text-[10.5px] leading-[1.45] opacity-90 [mask-image:linear-gradient(to_bottom,#000_60%,transparent)]">{json.slice(0, 9).join('\n')}</pre>
        </section>

        <AnimatePresence>
          {replied && (
            <motion.section
              ref={reveal}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={clsx('flex scroll-mb-36 items-center gap-3 rounded-lg px-4 py-3', view.filing === 'filed' ? 'bg-[var(--pt-ok-soft)]' : 'bg-[var(--pt-danger-soft)]')}
            >
              {view.filing === 'filed' ? <Stamp size={18} className="shrink-0 text-[var(--pt-accent)]" /> : <Lock size={17} className="shrink-0 text-[var(--pt-danger)]" />}
              <div className="min-w-0 flex-1 text-[12.5px]">
                <div className="font-semibold">{view.filing === 'filed' ? `Filed (simulated): SB ${view.sbNumber}` : 'Job accepted. Filing held'}</div>
                <div className="text-[11.5px] text-[var(--pt-muted)]">{view.filing === 'filed' ? `Let export order expected ${view.leo}, after examination at ${view.portCode}` : view.heldReason}</div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      <div className="sticky bottom-0 border-t border-[var(--pt-line)] bg-[var(--pt-panel)]/95 px-5 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[800px] flex-wrap items-center gap-2.5" aria-hidden>
          <span ref={target('action')} className={clsx('inline-flex h-8 items-center gap-1.5 rounded-md px-4 text-[12.5px] font-semibold', view.status === 'declined' ? 'bg-[var(--pt-bg)] text-[var(--pt-muted)]' : 'bg-[var(--pt-primary)] text-white')}>
            <BadgeCheck size={14} />
            {replied ? 'Accepted' : 'Accept job'}
          </span>
          <span
            className={clsx(
              'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold',
              view.filing === 'filed' ? 'bg-[var(--pt-accent)] text-white' : 'text-[var(--pt-muted)] shadow-[inset_0_0_0_1px_var(--pt-line)]',
            )}
          >
            {view.filing === 'held' ? <Lock size={12} /> : <Stamp size={13} />}
            {view.filing === 'filed' ? 'Filed' : 'Sign and file'}
          </span>
          <span className="ml-auto text-[10.5px] text-[var(--pt-muted)]">{phase === 'reply' && view.status === 'reviewing' ? 'Still checking…' : 'The broker’s own actions (simulated)'}</span>
        </div>
      </div>
    </div>
  );
}

function Field({ f }: { f: PortalField }) {
  return (
    <div className="flex gap-2 text-[12px]">
      <dt className="w-[104px] shrink-0 text-[var(--pt-muted)]">{f.label}</dt>
      <dd className={clsx('min-w-0 flex-1', f.state === 'shared' ? 'font-medium' : 'text-[var(--pt-muted)] italic')}>
        {f.state === 'withheld' && <Lock size={10} className="mr-1 inline -translate-y-px" />}
        {f.state === 'pending' && <CircleDashed size={10} className="mr-1 inline -translate-y-px text-[var(--pt-danger)]" />}
        {f.value}
      </dd>
    </div>
  );
}
