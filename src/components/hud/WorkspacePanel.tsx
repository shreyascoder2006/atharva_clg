import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BadgeCheck,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileCheck2,
  FileSearch,
  FileText,
  Landmark,
  Link2,
  Lock,
  Radio,
  Scale,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import clsx from 'clsx';

import { FLEET } from '@/data/fleet';
import { DOCUMENTS, ESCROW, FLAGSHIP, ROLES, SHIPMENT, T, ULIP, type Access, type DocMeta, type Role, type ShipmentId } from '@/data/shipment';
import { formatAgo, formatDuration, formatKg, formatStamp, formatUsd } from '@/lib/format';
import { batonAt, escrowStatus, milestoneStatuses } from '@/lib/schedule';
import { partyOf, usePlan, useSchedule, useShipment, type FeedItem } from '@/store/shipment';
import { BAR_H, GAP, SHEET_PEEK, useHudLayout } from '@/components/shell/hudLayout';
import { CoPilot } from './CoPilot';
import { useFleetPanel } from './FleetWorkspace';
import { primaryAction, shipmentDetails, type ActionSpec, type Kpi, type PanelModel } from './panelModel';
import { toneText } from './tone';
import { RoleAvatar } from './ui';

/**
 * The context panel: who holds the baton, what is blocking, and the one thing to do
 * next, then Overview, Documents and Activity tabs. A right-hand column from 1100px,
 * a bottom sheet with a Next step peek below that.
 */
export function WorkspacePanel() {
  const role = useShipment((s) => s.role);
  const selected = useShipment((s) => s.selected);
  const open = useShipment((s) => s.panelOpen);
  const setPanel = useShipment((s) => s.setPanel);
  const focusMode = useShipment((s) => s.focusMode);
  const layout = useHudLayout();
  if (focusMode) return null;

  const body = selected === FLAGSHIP ? <FlagshipPanel role={role} sheet={layout.sheet} /> : <FleetPanel id={selected as FleetId} role={role} sheet={layout.sheet} />;

  if (layout.sheet) {
    return (
      <motion.aside
        aria-label={`${ROLES[role].label} workspace`}
        className={clsx('glass pointer-events-auto absolute flex flex-col overflow-hidden rounded-2xl', open ? 'z-40' : 'z-20')}
        style={{ left: layout.rail + GAP, right: GAP, bottom: layout.navBottom + GAP }}
        initial={false}
        animate={{ height: open ? 'min(72vh, 620px)' : SHEET_PEEK }}
        transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
      >
        <button
          onClick={() => setPanel(!open)}
          aria-expanded={open}
          aria-label={open ? 'Collapse workspace' : 'Expand workspace'}
          className="mx-auto mt-1.5 mb-0.5 grid h-4 w-14 shrink-0 place-items-center rounded-full"
        >
          <span className="h-1 w-9 rounded-full bg-[var(--hud-track)]" />
        </button>
        <div className={clsx('scroll-quiet min-h-0 flex-1 px-3 pb-3', open ? 'overflow-y-auto' : 'overflow-hidden')}>{body}</div>
      </motion.aside>
    );
  }

  return (
    <>
      <AnimatePresence initial={false}>
        {open && (
          <motion.aside
            key="panel"
            aria-label={`${ROLES[role].label} workspace`}
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 24, opacity: 0 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="glass pointer-events-auto absolute z-20 flex flex-col rounded-2xl"
            style={{ top: BAR_H + GAP * 2, right: GAP, bottom: GAP, width: layout.panelW }}
          >
            {/* Edge handle: collapse to the screen edge. */}
            <button
              onClick={() => setPanel(false)}
              aria-label="Collapse workspace"
              title="Collapse workspace"
              className="glass absolute top-3.5 -left-3 grid h-10 w-6 place-items-center rounded-full text-muted transition-colors hover:text-ink"
            >
              <ChevronRight size={14} />
            </button>
            <PanelHeader role={role} />
            <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-3 pb-3">{body}</div>
          </motion.aside>
        )}
      </AnimatePresence>
      {!open && (
        <button
          onClick={() => setPanel(true)}
          aria-label="Open workspace"
          title="Open workspace"
          className="glass pointer-events-auto absolute z-20 flex w-10 flex-col items-center gap-2 rounded-2xl py-3 text-muted transition-colors hover:text-ink"
          style={{ top: BAR_H + GAP * 2, right: GAP }}
        >
          <ChevronLeft size={15} />
          <RoleAvatar role={role} size={24} />
        </button>
      )}
    </>
  );
}

function PanelHeader({ role }: { role: Role }) {
  const selected = useShipment((s) => s.selected);
  const party = useShipment((s) => partyOf(s.assignments, selected, role));
  return (
    <div className="flex items-center gap-2.5 px-4 pt-3.5 pb-2.5">
      <RoleAvatar role={role} size={26} />
      <h2 className="min-w-0 truncate text-[14px] leading-tight">
        <span className="font-semibold text-ink">{ROLES[role].label}</span> <span className="text-muted">· {party.org}</span>
      </h2>
    </div>
  );
}

/* --- Shipments ------------------------------------------------------------------------ */

function FlagshipPanel({ role, sheet }: { role: Role; sheet: boolean }) {
  const model = useFlagshipPanel(role);
  const disruption = useShipment((s) => s.disruption);
  return <PanelBody model={model} sheet={sheet} top={disruption ? <CoPilot /> : undefined} />;
}

type FleetId = Exclude<ShipmentId, typeof FLAGSHIP>;

function FleetPanel({ id, role, sheet }: { id: FleetId; role: Role; sheet: boolean }) {
  const model = useFleetPanel(id, role);
  return <PanelBody model={model} sheet={sheet} />;
}

const NEXT_FOR: Record<Role, string> = {
  exporter: 'Present the e-BL to the bank for the LC drawdown',
  forwarder: 'Submit the VGM, then issue the e-BL',
  broker: 'Reconcile the documents and file for LEO',
  transporter: 'Deliver to JNPT Gate 4 and confirm gate-in',
};

/** The flagship's full workflow: X-Ray, disruptions, the driver phone, the LC. */
function useFlagshipPanel(role: Role): PanelModel {
  const schedule = useSchedule();
  const plan = usePlan();
  const s = useShipment();
  const gateIn = s.actuals.gateIn !== undefined;
  const leo = s.actuals.leo !== undefined;
  const ebl = s.actuals.ebl !== undefined;
  const sees = DOCUMENTS.find((d) => d.id === 'ci')!.access[role] !== 'none';
  const baton = batonAt(schedule, s.nowH, s.nowH);

  const actions: Record<Role, ActionSpec[]> = {
    exporter: [
      {
        id: 'xray',
        label: s.docsVerified ? 'View the reconciled documents' : 'Resolve the mismatch in Document X-Ray',
        icon: <FileSearch size={14} />,
        onClick: () => s.setXray(true),
        primary: !s.docsVerified,
      },
      {
        id: 'lc',
        label: 'Present the e-BL for the LC drawdown',
        icon: <Landmark size={14} />,
        onClick: s.presentLc,
        disabled: !ebl && 'Waits for the e-BL',
        done: s.actuals.lc !== undefined && 'LC proceeds credited',
        primary: ebl,
      },
      { id: 'share', label: 'Share a live tracking link with the buyer', icon: <Link2 size={14} />, onClick: s.shareLink },
      { id: 'twin', label: 'Inspect the 3D cargo twin', icon: <Box size={14} />, onClick: s.startDive },
    ],
    forwarder: [
      {
        id: 'vgm',
        label: 'Submit VGM (SOLAS VI/2)',
        icon: <Scale size={14} />,
        onClick: s.submitVgm,
        disabled: !gateIn && 'Needs the weighbridge reading at gate-in',
        done: s.actuals.vgm !== undefined && 'VGM accepted · 12,846 kg',
        primary: gateIn,
      },
      {
        id: 'ebl',
        label: 'Issue the e-BL and anchor its SHA-256',
        icon: <FileCheck2 size={14} />,
        onClick: s.issueEbl,
        disabled: !s.docsVerified ? 'Blocked by the document mismatch' : !leo && 'Waits for customs LEO',
        done: ebl && 'e-BL issued and anchored',
        primary: leo && s.docsVerified,
      },
      { id: 'xray', label: 'Open Document X-Ray (pricing read-only)', icon: <FileSearch size={14} />, onClick: () => s.setXray(true) },
      { id: 'twin', label: 'Inspect the 3D cargo twin', icon: <Box size={14} />, onClick: s.startDive },
    ],
    broker: [
      {
        id: 'xray',
        label: s.docsVerified ? 'Documents reconciled' : 'Run Document X-Ray',
        icon: <FileSearch size={14} />,
        onClick: () => s.setXray(true),
        primary: !s.docsVerified,
      },
      {
        id: 'leo',
        label: 'File for clearance · Let Export Order',
        icon: <ShieldCheck size={14} />,
        onClick: s.clearCustoms,
        disabled: !s.docsVerified ? 'Blocked by the document mismatch' : s.customs === 'active' ? 'RMS hold: use the Co-Pilot' : !gateIn && 'Waits for gate-in at JNPT',
        done: leo && 'LEO granted',
        primary: s.docsVerified && gateIn && s.customs !== 'active',
      },
      { id: 'icegate', label: 'Open ICEGATE status (SB 4471823)', icon: <Radio size={14} />, onClick: () => s.setLens('ulip') },
    ],
    transporter: [
      {
        id: 'phone',
        label: s.phoneOpen ? 'Driver app is open' : 'Open the driver magic-link app',
        icon: <Smartphone size={14} />,
        onClick: () => s.setPhone(true),
        primary: !gateIn,
        done: gateIn && 'Gate-in confirmed by the driver',
      },
      {
        id: 'push',
        label: 'Push the route and pre-gate slot to the driver',
        icon: <Send size={14} />,
        onClick: () => s.pushToast({ tone: 'violet', title: 'Route pushed to driver', body: 'Magic link refreshed · pre-gate token PG-0482 · Gate 4' }),
      },
      { id: 'ulip', label: 'FASTag and VAHAN feeds', icon: <Radio size={14} />, onClick: () => s.setLens('ulip') },
    ],
  };

  const st = milestoneStatuses(schedule, s.nowH, s.nowH);
  const escrow = ESCROW.find((e) => e.id === role)!;
  const esc = escrowStatus(st[escrow.trigger]);
  const cutoffIn = T.cutoff - s.nowH;
  const roleKpis: Record<Role, Kpi[]> = {
    exporter: [
      { key: 'value', label: 'Invoice value', value: formatUsd(SHIPMENT.invoiceValueUsd), mono: true },
      { key: 'eta', label: 'Buyer ETA', value: formatStamp(schedule.deliveredH, 'Europe/Berlin').slice(0, 16), mono: true },
      { key: 'co2', label: 'Scope 3 CO₂e', value: formatKg(schedule.co2Kg), mono: true, tone: schedule.co2Kg > plan.co2Kg * 1.05 ? 'amber' : undefined },
      { key: 'incoterm', label: 'Incoterm', value: SHIPMENT.incoterm },
    ],
    forwarder: [
      { key: 'vessel', label: 'Vessel', value: `${SHIPMENT.vessel} ${SHIPMENT.voyage}` },
      {
        key: 'cutoff',
        label: 'CY cutoff in',
        value: schedule.rolled ? 'Rolled · next sailing' : formatDuration(Math.max(0, cutoffIn)),
        tone: schedule.rolled ? 'crimson' : cutoffIn < 6 ? 'amber' : undefined,
        mono: true,
      },
      { key: 'atd', label: 'ATD JNPT', value: formatStamp(schedule.byId.atd.plannedH).slice(4, 16), mono: true },
      { key: 'booking', label: 'Booking', value: SHIPMENT.bookingRef, mono: true },
    ],
    broker: [
      { key: 'sb', label: 'Shipping Bill', value: SHIPMENT.shippingBill, mono: true },
      { key: 'rms', label: 'RMS lane', value: s.customs === 'active' ? 'Examination' : 'Facilitation', tone: s.customs === 'active' ? 'crimson' : undefined },
      {
        key: 'leo',
        label: 'LEO',
        value: leo ? 'Granted' : `ETA ${formatDuration(Math.max(0, schedule.byId.leo.plannedH - s.nowH))}`,
        tone: !leo && !s.docsVerified ? 'crimson' : undefined,
        mono: true,
      },
      { key: 'hs', label: 'HS code', value: SHIPMENT.hsCode, mono: true },
    ],
    transporter: [
      { key: 'truck', label: 'Truck', value: SHIPMENT.truck, mono: true },
      {
        key: 'gate',
        label: 'ETA Gate 4',
        value: gateIn ? 'Gated in' : formatDuration(Math.max(0, schedule.gateInH - s.nowH)),
        tone: s.highway === 'active' ? 'crimson' : undefined,
        mono: true,
      },
      { key: 'eway', label: 'e-Way Bill', value: 'Valid · 36h left' },
      { key: 'fastag', label: 'FASTag', value: `${ULIP[0].latencyMs}ms · live`, mono: true },
    ],
  };
  const kpis: Kpi[] = [
    ...roleKpis[role].slice(0, 3),
    {
      key: 'escrow',
      label: `Escrow ${escrow.triggerLabel}`,
      value: `${escrow.amount} · ${esc === 'released' ? 'Released' : esc === 'blocked' ? 'Blocked' : 'Locked'}`,
      tone: esc === 'released' ? 'emerald' : esc === 'blocked' ? 'crimson' : undefined,
      mono: true,
    },
  ];
  const extra = roleKpis[role].slice(3).map((k) => ({ key: k.key, label: k.label, value: k.value, mono: k.mono }));

  return {
    baton: { role: baton.role, task: baton.task, mine: baton.role === role },
    next: NEXT_FOR[role],
    alerts: s.docsVerified
      ? []
      : [
          {
            id: 'docs',
            tone: 'crimson',
            title: 'Gross weight mismatch · invoice vs packing list',
            detail: (
              <>
                <span className="num">12,400 kg ≠ 12,850 kg</span> · blocks customs clearance
              </>
            ),
            action: sees ? { id: 'xray', label: 'Resolve the mismatch in Document X-Ray', icon: <FileSearch size={14} />, onClick: () => s.setXray(true), primary: true } : undefined,
          },
        ],
    actions: actions[role],
    kpis,
    details: shipmentDetails(FLEET[FLAGSHIP], schedule, plan, kpis, extra),
    docs: DOCUMENTS,
    mismatchDocs: s.docsVerified ? [] : ['ci'],
    xray: true,
  };
}

/* --- Panel body ------------------------------------------------------------------------ */

type TabId = 'overview' | 'documents' | 'activity';
const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'documents', label: 'Documents' },
  { id: 'activity', label: 'Activity' },
];

function PanelBody({ model, sheet, top }: { model: PanelModel; sheet: boolean; top?: ReactNode }) {
  const [tab, setTab] = useState<TabId>('overview');
  const id = useId();
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ overview: null, documents: null, activity: null });
  const primary = primaryAction(model);

  const onKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  };

  return (
    <div className="space-y-3">
      <AnimatePresence mode="wait" initial={false}>
        {top ? (
          <motion.div key="top" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {top}
          </motion.div>
        ) : (
          <motion.div key="next" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <NextStep model={model} primary={primary} compact={sheet} />
          </motion.div>
        )}
      </AnimatePresence>

      <div>
        <div role="tablist" aria-label="Workspace" className="hud-sunken flex gap-0.5 rounded-xl p-1" onKeyDown={onKey}>
          {TABS.map((t) => {
            const active = t.id === tab;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el;
                }}
                role="tab"
                id={`${id}-${t.id}-tab`}
                aria-selected={active}
                aria-controls={`${id}-${t.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(t.id)}
                className={clsx(
                  'relative h-8 flex-1 rounded-lg text-[12.5px] font-semibold transition-colors',
                  active ? 'text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {active && <motion.span layoutId="panel-tab" className="absolute inset-0 rounded-lg bg-[var(--hud-raised-hover)] shadow-[0_1px_2px_rgb(0_0_0/0.1)]" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <span className="relative">{t.label}</span>
              </button>
            );
          })}
        </div>
        <div role="tabpanel" id={`${id}-${tab}`} aria-labelledby={`${id}-${tab}-tab`} tabIndex={0} className="pt-3 outline-none">
          {tab === 'overview' && <Overview model={model} primary={primary} />}
          {tab === 'documents' && <Documents model={model} />}
          {tab === 'activity' && <Feed />}
        </div>
      </div>
    </div>
  );
}

/* --- Next step ------------------------------------------------------------------------- */

function NextStep({ model, primary, compact }: { model: PanelModel; primary: ActionSpec | null; compact: boolean }) {
  const [allAlerts, setAllAlerts] = useState(false);
  const holder = ROLES[model.baton.role];
  const [first, ...rest] = model.alerts;
  const shownAlerts = first ? (allAlerts ? model.alerts : [first]) : [];
  return (
    <section aria-labelledby="next-step-title" className="hud-raised rounded-2xl p-3.5">
      <div className="flex items-center gap-2.5">
        <RoleAvatar role={model.baton.role} size={28} ring={model.baton.mine} />
        <div className="min-w-0 flex-1 leading-tight">
          <h2 id="next-step-title" className="text-[12px] font-medium text-muted">
            {model.baton.mine ? 'Your move' : `Baton with the ${holder.label.toLowerCase()}`}
          </h2>
          <p className="truncate text-[14px] font-semibold text-ink">{model.baton.task}</p>
        </div>
      </div>

      {shownAlerts.map((a) => (
        <div key={a.id} className="mt-3 flex items-start gap-2">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" style={{ color: toneText(a.tone) }} />
          <div className="min-w-0 flex-1 text-[12px] leading-snug">
            <p className="font-semibold" style={{ color: toneText(a.tone) }}>
              {a.title}
            </p>
            {a.detail && <p className={clsx('mt-0.5 text-muted', compact && 'line-clamp-1')}>{a.detail}</p>}
            {a.action && (!primary || a.action.onClick !== primary.onClick) && a.action.id !== primary?.id && (
              <button onClick={a.action.onClick} className="mt-1 font-semibold" style={{ color: toneText('cobalt') }}>
                {a.action.label}
              </button>
            )}
          </div>
        </div>
      ))}
      {rest.length > 0 && (
        <button onClick={() => setAllAlerts((v) => !v)} className="mt-1.5 ml-6 text-[12px] font-semibold text-muted hover:text-ink" aria-expanded={allAlerts}>
          {allAlerts ? 'Show fewer' : `+${rest.length} more`}
        </button>
      )}

      {primary ? (
        <button
          onClick={primary.onClick}
          className="group mt-3 flex min-h-10 w-full items-center gap-2.5 rounded-xl bg-gold px-3 py-2 text-left text-[13px] font-semibold text-gold-ink shadow-[0_8px_20px_-8px_rgb(232_181_74/0.5),inset_0_1px_0_rgb(255_255_255/0.2)] transition-all hover:brightness-110 active:scale-[0.99]"
        >
          <span className="shrink-0">{primary.icon}</span>
          <span className="min-w-0 flex-1">{primary.label}</span>
          <ArrowRight size={14} className="shrink-0 opacity-70 transition-transform group-hover:translate-x-0.5" />
        </button>
      ) : (
        <p className="mt-3 text-[12px] text-muted">Nothing is waiting on you right now.</p>
      )}
      {!model.baton.mine && !compact && <p className="mt-2 text-[12px] leading-snug text-muted">Then: {model.next}</p>}
    </section>
  );
}

/* --- Overview -------------------------------------------------------------------------- */

function Overview({ model, primary }: { model: PanelModel; primary: ActionSpec | null }) {
  const [more, setMore] = useState(false);
  const others = model.actions.filter((a) => a.id !== primary?.id);
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-1.5">
        {model.kpis.map((k) => (
          <div key={k.key} className="hud-raised rounded-xl px-2.5 py-2">
            <dt className="truncate text-[11.5px] text-muted">{k.label}</dt>
            <dd className={clsx(k.mono && 'num', 'truncate text-[13px] font-semibold text-ink')} style={k.tone ? { color: toneText(k.tone) } : undefined}>
              {k.value}
            </dd>
          </div>
        ))}
      </dl>

      {model.note && <p className="text-[12px] leading-snug text-ink">{model.note}</p>}

      <section aria-labelledby="details-title">
        <h3 id="details-title" className="mb-1.5 text-[12.5px] font-semibold text-ink">
          Shipment details
        </h3>
        <dl className="hud-raised divide-y divide-[var(--color-hairline)] rounded-xl">
          {model.details.map((d) => (
            <div key={d.key} className="flex items-baseline justify-between gap-3 px-2.5 py-1.5">
              <dt className="shrink-0 text-[12px] text-muted">{d.label}</dt>
              <dd className="min-w-0 text-right">
                <span className={clsx(d.mono && 'num', 'text-[12.5px] font-semibold text-ink')}>{d.value}</span>
                {d.sub && (
                  <span className="num ml-1.5 text-[11.5px] font-medium" style={{ color: d.subTone ? toneText(d.subTone) : 'var(--color-muted)' }}>
                    {d.sub}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {others.length > 0 && (
        <section>
          <h3>
            <button
              onClick={() => setMore((v) => !v)}
              aria-expanded={more}
              className="flex w-full items-center justify-between text-[12.5px] font-semibold text-ink"
            >
              More actions <span className="flex items-center gap-1 text-[12px] font-medium text-muted">{others.length} {more ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</span>
            </button>
          </h3>
          <AnimatePresence initial={false}>
            {more && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="space-y-1.5 pt-2">
                  {others.map((a) => (
                    <ActionRow key={a.id} a={a} />
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}
    </div>
  );
}

export function ActionRow({ a }: { a: ActionSpec }) {
  if (a.done) {
    return (
      <div className="flex min-h-10 items-center gap-2.5 rounded-xl px-3 text-[12.5px] font-semibold" style={{ color: toneText('emerald') }}>
        <BadgeCheck size={15} />
        {a.done}
      </div>
    );
  }
  const disabled = !!a.disabled;
  return (
    <button
      onClick={a.onClick}
      disabled={disabled}
      className="hud-raised group flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold text-ink transition-colors enabled:hover:bg-[var(--hud-raised-hover)] disabled:cursor-not-allowed"
    >
      <span className={disabled ? 'text-subtle' : 'text-muted'}>{disabled ? <Lock size={14} /> : a.icon}</span>
      <span className="min-w-0 flex-1">
        <span className={disabled ? 'text-muted' : ''}>{a.label}</span>
        {disabled && <span className="block text-[11.5px] font-medium text-muted">{a.disabled}</span>}
      </span>
      {!disabled && <ArrowRight size={13} className="text-subtle transition-transform group-hover:translate-x-0.5" />}
    </button>
  );
}

/* --- Documents ------------------------------------------------------------------------- */

const ACCESS_LABEL: Record<Access, string> = { full: 'Full', view: 'View', redacted: 'Redacted', none: 'No access' };

function Documents({ model }: { model: PanelModel }) {
  const role = useShipment((s) => s.role);
  const [open, setOpen] = useState(false);
  const visible = model.docs.filter((d) => d.access[role] !== 'none').length;
  const issues = model.mismatchDocs.length;
  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="hud-raised hud-hover flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors"
      >
        <FileText size={15} className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1 text-[12.5px] text-ink">
          <span className="font-semibold">
            {visible} of {model.docs.length} visible to you
          </span>
          {issues > 0 && (
            <span className="font-semibold" style={{ color: toneText('crimson') }}>
              {' '}
              · {issues} mismatch
            </span>
          )}
        </span>
        {open ? <ChevronUp size={14} className="text-subtle" /> : <ChevronDown size={14} className="text-subtle" />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <DocList role={role} docs={model.docs} mismatch={model.mismatchDocs} xray={model.xray} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DocList({ role, docs, mismatch, xray: xrayEnabled }: { role: Role; docs: DocMeta[]; mismatch: string[]; xray: boolean }) {
  const setXray = useShipment((s) => s.setXray);
  const docsVerified = useShipment((s) => s.docsVerified);
  const sorted = [...docs].sort((a, b) => Number(a.access[role] === 'none') - Number(b.access[role] === 'none'));
  return (
    <ul className="hud-raised mt-1.5 divide-y divide-[var(--color-hairline)] overflow-hidden rounded-xl">
      {sorted.map((d) => {
        const access = d.access[role];
        const locked = access === 'none';
        const opensXray = xrayEnabled && (d.id === 'ci' || d.id === 'pl' || d.id === 'ebl');
        const flagged = mismatch.includes(d.id) && !locked;
        return (
          <li key={d.id}>
            <button
              disabled={locked || !opensXray}
              onClick={() => opensXray && setXray(true)}
              title={locked || access === 'redacted' ? d.restriction : undefined}
              className={clsx('flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition-colors', locked ? 'cursor-not-allowed' : opensXray ? 'hud-hover' : 'cursor-default')}
            >
              <FileText size={14} className="shrink-0" style={{ color: flagged ? toneText('crimson') : 'var(--color-subtle)' }} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className={clsx('block truncate text-[12.5px] font-semibold', locked ? 'text-muted' : 'text-ink')}>{d.name}</span>
                <span className="num block truncate text-[11px] text-muted">{flagged ? 'Gross weight differs from the packing list' : locked ? d.restriction : d.ref}</span>
              </span>
              {xrayEnabled && d.id === 'ebl' && docsVerified && !locked && (
                <span className="flex items-center gap-1 text-[11.5px] font-medium" style={{ color: toneText('emerald') }}>
                  <Sparkles size={11} /> SHA-256
                </span>
              )}
              <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-muted">
                {locked && <Lock size={11} />}
                {ACCESS_LABEL[access]}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* --- Activity -------------------------------------------------------------------------- */

const SOURCE_LABEL: Record<string, string> = {
  fastag: 'FASTag',
  icegate: 'ICEGATE',
  vahan: 'VAHAN',
  portgate: 'Port Gate',
  ai: 'AI Co-Pilot',
};

export function Feed() {
  const feed = useShipment((s) => s.feed);
  const nowH = useShipment((s) => s.nowH);
  return (
    <section aria-labelledby="feed-title">
      <h3 id="feed-title" className="mb-1.5 text-[12.5px] font-semibold text-ink">
        Live activity <span className="font-medium text-muted">· all parties</span>
      </h3>
      <ol className="hud-raised divide-y divide-[var(--color-hairline)] overflow-hidden rounded-xl">
        <AnimatePresence initial={false}>
          {feed.slice(0, 10).map((f) => (
            <motion.li key={f.id} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-start gap-2 px-2.5 py-2">
              <FeedIcon f={f} />
              <span className="min-w-0 flex-1 text-[12px] leading-snug">
                <span className="font-semibold text-ink">{f.source in ROLES ? ROLES[f.source as Role].label : SOURCE_LABEL[f.source]}</span>{' '}
                <span className="text-muted">{f.text}</span>
              </span>
              <span className="num shrink-0 text-[11px] text-muted">{formatAgo(nowH - f.h)}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}

function FeedIcon({ f }: { f: FeedItem }) {
  if (f.source in ROLES) return <RoleAvatar role={f.source as Role} size={20} />;
  return (
    <span className="hud-sunken grid h-5 w-5 shrink-0 place-items-center rounded-full text-muted">
      {f.source === 'ai' ? <Sparkles size={11} /> : <Radio size={11} />}
    </span>
  );
}
