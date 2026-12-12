import { motion } from 'motion/react';
import {
  AlertOctagon,
  Box,
  ChevronDown,
  CloudLightning,
  FileSearch,
  Maximize2,
  MoreHorizontal,
  Plane,
  RotateCcw,
  Ship,
  ShieldAlert,
  Smartphone,
  Sun,
  TrainFront,
  Truck,
  Video,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';

import { FLEET, MODE_LABEL } from '@/data/fleet';
import { DISRUPTIONS, ROLE_ORDER, ROLES, SHIPMENT_IDS, type DisruptionKind, type Mode, type ShipmentId } from '@/data/shipment';
import { formatStamp, formatTime } from '@/lib/format';
import { cargoAt, batonAt } from '@/lib/schedule';
import { DARK_STAGE } from '@/lib/stage';
import { usePlanFor, useScheduleFor, useSelectedSchedule, useShipment, useViewHour } from '@/store/shipment';
import { useHudLayout } from '@/components/shell/hudLayout';
import { MenuItem, MenuSeparator, Popover } from './Popover';
import { useShipmentStatus, type ShipmentStatus } from './shipmentStatus';
import { RoleAvatar } from './ui';
import { toneText } from './tone';

/**
 * The Control Tower's one top row: which shipment, acting as whom, the live clock, the
 * disruption simulator, and an overflow for everything else.
 */
export function CommandBar({ switcherOpen, onSwitcher }: { switcherOpen: boolean; onSwitcher: (open: boolean) => void }) {
  const { phone } = useHudLayout();
  return (
    <header className="glass pointer-events-auto flex h-14 items-center gap-2 rounded-2xl pr-2 pl-2">
      <ShipmentSwitcher open={switcherOpen} onOpenChange={onSwitcher} compact={phone} />
      {!phone && (
        <div className="flex min-w-0 flex-1 justify-center">
          <RolePicker />
        </div>
      )}
      {phone && <div className="flex-1" />}
      {!phone && <LiveClock />}
      {!phone && <SimulateMenu />}
      <OverflowMenu phone={phone} />
    </header>
  );
}

/** Exceptions carry colour; a shipment that is simply moving reads neutral. */
function exceptionTone(status: ShipmentStatus) {
  return status.alert || status.label === 'Re-planned' ? status.tone : 'slate';
}

/* --- Shipment switcher ------------------------------------------------------------- */

const MODE_ICON: Record<Mode, typeof Ship> = { road: Truck, rail: TrainFront, sea: Ship, air: Plane };

function ShipmentSwitcher({ open, onOpenChange, compact }: { open: boolean; onOpenChange: (o: boolean) => void; compact: boolean }) {
  const id = useShipment((s) => s.selected);
  const def = FLEET[id];
  const schedule = useScheduleFor(id);
  const plan = usePlanFor(id);
  const status = useShipmentStatus(id, schedule, plan);
  const tone = exceptionTone(status);

  return (
    <Popover
      label="Shipments"
      kind="dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="w-[min(380px,calc(100vw-32px))]"
      trigger={(p) => (
        <button
          {...p}
          className="hud-hover flex h-11 min-w-0 items-center gap-2.5 rounded-xl px-2.5 text-left transition-colors"
          title="Switch shipment (⌘K)"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            {status.alert && <span className="absolute inset-0 animate-ping rounded-full opacity-60" style={{ background: toneText(tone) }} />}
            <span className="relative h-2 w-2 rounded-full" style={{ background: tone === 'slate' ? 'var(--color-subtle)' : toneText(tone) }} />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="flex items-baseline gap-2">
              <span className="num text-[13px] font-semibold text-ink">{id}</span>
              {!compact && (
                <span className="truncate text-[12.5px] text-muted max-[1280px]:hidden">
                  {def.origin} → {def.destination}
                </span>
              )}
            </span>
            <span className="block truncate text-[11.5px] font-medium" style={{ color: toneText(tone) }}>
              {status.label}
            </span>
          </span>
          <ChevronDown size={14} className="shrink-0 text-subtle" aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-baseline justify-between px-2.5 pt-1.5 pb-2">
            <h2 className="text-[13px] font-semibold text-ink">Live shipments</h2>
            <kbd className="num rounded-md px-1.5 py-px text-[11px] text-subtle hud-sunken">⌘K</kbd>
          </div>
          <div role="radiogroup" aria-label="Live shipments" className="space-y-0.5">
            {SHIPMENT_IDS.map((sid) => (
              <ShipmentRow key={sid} id={sid} onPick={close} />
            ))}
          </div>
          <p className="px-2.5 pt-2 pb-1 text-[11.5px] leading-snug text-muted">You can also click a route on the globe. The other trade lanes are under Layers.</p>
        </div>
      )}
    </Popover>
  );
}

function ShipmentRow({ id, onPick }: { id: ShipmentId; onPick: () => void }) {
  const def = FLEET[id];
  const schedule = useScheduleFor(id);
  const plan = usePlanFor(id);
  const status = useShipmentStatus(id, schedule, plan);
  const selected = useShipment((s) => s.selected === id);
  const select = useShipment((s) => s.selectShipment);
  const h = useViewHour();
  const progress = Math.min(1, cargoAt(schedule, h).s / schedule.totalKm);
  const tone = exceptionTone(status);

  return (
    <button
      role="radio"
      aria-checked={selected}
      onClick={() => {
        select(id);
        onPick();
      }}
      className={clsx(
        'block w-full rounded-xl px-2.5 py-2 text-left transition-colors',
        selected ? 'bg-[var(--hud-raised-hover)] shadow-[inset_0_0_0_1.5px_rgb(37_99_235/0.55)]' : 'hud-hover',
      )}
    >
      <span className="flex items-center gap-2">
        <span className="flex items-center gap-0.5 text-subtle">
          {def.modes.map((m) => {
            const Icon = MODE_ICON[m];
            return <Icon key={m} size={13} aria-label={MODE_LABEL[m]} />;
          })}
        </span>
        <span className="num text-[12.5px] font-semibold text-ink">{id}</span>
        <span className="ml-auto text-[11.5px] font-medium" style={{ color: toneText(tone) }}>
          {status.label}
        </span>
      </span>
      <span className="mt-0.5 flex items-baseline justify-between gap-2">
        <span className="truncate text-[12px] text-ink">
          {def.origin} → {def.destination}
        </span>
        <span className="num shrink-0 text-[11px] text-muted">ETA {formatStamp(schedule.deliveredH, def.destTz).slice(4, 10)}</span>
      </span>
      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-[var(--hud-track)]">
        <motion.span
          className="block h-full rounded-full"
          style={{ background: status.tone === 'crimson' ? 'var(--color-crimson)' : 'var(--color-emerald)' }}
          animate={{ width: `${Math.max(2, progress * 100)}%` }}
          transition={{ duration: 0.4 }}
        />
      </span>
    </button>
  );
}

/* --- Role picker ------------------------------------------------------------------- */

/** Acting as: the active role by name, the other three as avatars. Keys 1–4. */
export function RolePicker() {
  const role = useShipment((s) => s.role);
  const setRole = useShipment((s) => s.setRole);
  const selected = useShipment((s) => s.selected);
  const schedule = useSelectedSchedule();
  const nowH = useShipment((s) => s.nowH);
  const baton = batonAt(schedule, nowH, nowH);

  return (
    <div role="radiogroup" aria-label="Acting as" className="hud-sunken flex items-center gap-0.5 rounded-xl p-1">
      {ROLE_ORDER.map((r, i) => {
        const active = r === role;
        const meta = ROLES[r];
        return (
          <button
            key={r}
            role="radio"
            aria-checked={active}
            onClick={() => setRole(r)}
            className={clsx('relative flex h-9 items-center gap-2 rounded-lg px-2 text-[12.5px] font-semibold transition-colors', active ? 'text-ink' : 'text-muted hover:text-ink')}
            title={`${meta.label} · ${FLEET[selected].zones[r].label} (${i + 1})`}
          >
            {active && (
              <motion.span
                layoutId="tower-role-pill"
                className="absolute inset-0 rounded-lg bg-[var(--hud-raised-hover)] shadow-[0_1px_2px_rgb(0_0_0/0.12)]"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative flex items-center gap-2">
              <RoleAvatar role={r} size={22} />
              {active && <span className="whitespace-nowrap max-[1180px]:hidden">{meta.label}</span>}
              {baton.role === r && (
                <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-[var(--hud-thumb)]" style={{ background: toneText(meta.tone) }} title="Holds the baton" />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* --- Clock --------------------------------------------------------------------------- */

function LiveClock() {
  const nowH = useShipment((s) => s.nowH);
  return (
    <div className="flex h-11 items-center gap-2 px-2 max-[1100px]:hidden" title="India Standard Time">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--tone-text-emerald)]" aria-hidden />
      <span className="num text-[13px] font-semibold text-ink">{formatTime(nowH, 'Asia/Kolkata')}</span>
      <span className="text-[11.5px] font-medium text-muted">IST</span>
    </div>
  );
}

/* --- Simulate ------------------------------------------------------------------------ */

const DISRUPTION_ICON: Record<DisruptionKind, React.ReactNode> = {
  customs_hold: <ShieldAlert size={14} />,
  highway_delay: <Truck size={14} />,
  red_sea: <CloudLightning size={14} />,
};

export function SimulateMenu() {
  const trigger = useShipment((s) => s.triggerDisruption);
  const active = useShipment((s) => s.disruption);
  const highway = useShipment((s) => s.highway);
  const customs = useShipment((s) => s.customs);
  const redSea = useShipment((s) => s.redSea);
  const gateIn = useShipment((s) => s.actuals.gateIn !== undefined || s.driving);
  const leo = useShipment((s) => s.actuals.leo !== undefined);

  const reason = (k: DisruptionKind): string | null => {
    if (active) return 'Resolve the active disruption first';
    if (k === 'highway_delay') return highway !== 'none' ? 'Already simulated' : gateIn ? 'Truck already gated in' : null;
    if (k === 'customs_hold') return customs !== 'none' ? 'Already simulated' : leo ? 'Customs already cleared' : null;
    return redSea !== 'none' ? 'Already simulated' : null;
  };

  return (
    <Popover
      label="Disruption simulator"
      kind="menu"
      align="end"
      className="w-[320px]"
      trigger={(p) => (
        <button
          {...p}
          aria-label={active ? 'Disruption live: simulator' : 'Simulate a disruption'}
          className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold text-[var(--tone-text-crimson)] transition-colors hover:bg-crimson/10"
        >
          {active ? <AlertOctagon size={15} className="animate-pulse" /> : <Zap size={15} />}
          <span className="max-[1024px]:hidden">{active ? 'Disruption live' : 'Simulate'}</span>
          <ChevronDown size={13} aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="px-2.5 pt-1 pb-1.5 text-[12px] font-semibold text-muted">Disruptions for SHP-2611-0482</div>
          {(Object.keys(DISRUPTIONS) as DisruptionKind[]).map((k) => {
            const d = DISRUPTIONS[k];
            const why = reason(k);
            return (
              <MenuItem
                key={k}
                tone="danger"
                icon={DISRUPTION_ICON[k]}
                label={d.title}
                hint={why ?? `${d.where} · $${d.ratePerDay.toLocaleString()}/day demurrage exposure`}
                disabled={!!why}
                onSelect={() => {
                  trigger(k);
                  close();
                }}
              />
            );
          })}
        </>
      )}
    </Popover>
  );
}

/* --- Overflow ------------------------------------------------------------------------ */

function OverflowMenu({ phone }: { phone: boolean }) {
  const setXray = useShipment((s) => s.setXray);
  const startDive = useShipment((s) => s.startDive);
  const setPhone = useShipment((s) => s.setPhone);
  const enterLive = useShipment((s) => s.enterLive);
  const reset = useShipment((s) => s.reset);
  const setFocusMode = useShipment((s) => s.setFocusMode);
  const realSun = useShipment((s) => s.realSun);
  const setRealSun = useShipment((s) => s.setRealSun);
  const twinOk = useShipment((s) => FLEET[s.selected].twin);
  const role = useShipment((s) => s.role);
  const setRole = useShipment((s) => s.setRole);

  return (
    <Popover
      label="More"
      kind="menu"
      align="end"
      className="w-[300px]"
      trigger={(p) => (
        <button {...p} aria-label="More options" title="More options" className="hud-hover grid h-10 w-10 place-items-center rounded-xl text-muted transition-colors hover:text-ink">
          <MoreHorizontal size={18} />
        </button>
      )}
    >
      {(close) => (
        <>
          {phone && (
            <>
              <div className="px-2.5 pt-1 pb-1 text-[12px] font-semibold text-muted">Acting as</div>
              {ROLE_ORDER.map((r, i) => (
                <MenuItem
                  key={r}
                  icon={<RoleAvatar role={r} size={20} />}
                  label={ROLES[r].label}
                  checked={r === role}
                  kbd={String(i + 1)}
                  onSelect={() => {
                    setRole(r);
                    close();
                  }}
                />
              ))}
              <MenuSeparator />
              <SimulateItems onDone={close} />
              <MenuSeparator />
            </>
          )}
          <MenuItem
            icon={<FileSearch size={14} />}
            label="Document X-Ray"
            hint="Compare the invoice, packing list and e-BL"
            onSelect={() => {
              close();
              setXray(true);
            }}
          />
          <MenuItem
            icon={<Box size={14} />}
            label="3D cargo twin"
            hint={twinOk ? 'Dive from orbit into the container' : 'Air freight flies in ULDs, not containers'}
            disabled={!twinOk}
            onSelect={() => {
              close();
              startDive();
            }}
          />
          <MenuItem
            icon={<Video size={14} />}
            label="Live view · JNPT terminal"
            hint="Street level: the vessel, cranes and yard working your box"
            onSelect={() => {
              close();
              enterLive('jnpt');
            }}
          />
          <MenuItem
            icon={<Video size={14} />}
            label="Live view · Expressway"
            hint="Your truck on the Mumbai–Pune Expressway, with driver reports"
            onSelect={() => {
              close();
              enterLive('expressway');
            }}
          />
          <MenuItem
            icon={<Smartphone size={14} />}
            label="Driver phone"
            hint="The transporter's magic-link app"
            onSelect={() => {
              close();
              setPhone(true);
            }}
          />
          <MenuSeparator />
          {DARK_STAGE && (
            <MenuItem icon={<Sun size={14} />} label="Real sun" hint="Day and night follow the timeline's hour" checked={realSun} onSelect={() => setRealSun(!realSun)} />
          )}
          <MenuItem icon={<Maximize2 size={14} />} label="Focus mode" hint="Globe only, for presenting" kbd="F" onSelect={() => { close(); setFocusMode(true); }} />
          <MenuSeparator />
          <MenuItem
            icon={<RotateCcw size={14} />}
            label="Reset demo"
            hint="Every workflow and dashboard back to the seeded state"
            onSelect={() => {
              close();
              reset();
            }}
          />
        </>
      )}
    </Popover>
  );
}

/** The simulator's choices as overflow items, for phones where Simulate has no room of its own. */
function SimulateItems({ onDone }: { onDone: () => void }) {
  const trigger = useShipment((s) => s.triggerDisruption);
  const active = useShipment((s) => s.disruption);
  return (
    <>
      <div className="px-2.5 pt-1 pb-1 text-[12px] font-semibold text-muted">Simulate</div>
      {(Object.keys(DISRUPTIONS) as DisruptionKind[]).map((k) => (
        <MenuItem
          key={k}
          tone="danger"
          icon={DISRUPTION_ICON[k]}
          label={DISRUPTIONS[k].title}
          disabled={!!active}
          hint={active ? 'Resolve the active disruption first' : DISRUPTIONS[k].where}
          onSelect={() => {
            trigger(k);
            onDone();
          }}
        />
      ))}
    </>
  );
}
