import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BadgeCheck, ChevronDown, ChevronUp, CircleDot, Lock, Pause, Play, ShieldX, Timer } from 'lucide-react';
import clsx from 'clsx';

import { FLEET } from '@/data/fleet';
import { ROLES, T } from '@/data/shipment';
import { formatOffset, formatStamp } from '@/lib/format';
import { PALETTE, type Tone } from '@/lib/palette';
import { escrowStatus, milestoneStatuses, type EscrowStatus, type MilestoneStatus } from '@/lib/schedule';
import { useSelectedSchedule, useShipment, useViewHour } from '@/store/shipment';
import { ESCROW_H, GAP, SHEET_PEEK, TIMELINE_H, useHudLayout } from '@/components/shell/hudLayout';
import { toneText } from './tone';
import { RoleAvatar } from './ui';

const MIN = T.scrubMin;
const MAX = T.scrubMax;
const SNAP = 1.25;

const STATUS_HEX: Record<MilestoneStatus, string> = {
  done: PALETTE.emerald,
  forecast: '#6ee7b7',
  active: PALETTE.cobalt,
  blocked: PALETTE.crimson,
  risk: PALETTE.amber,
  pending: 'var(--color-subtle)',
};

const ESCROW_TONE: Record<EscrowStatus, Tone> = { released: 'emerald', scheduled: 'cobalt', blocked: 'crimson', locked: 'slate' };
const ESCROW_LABEL: Record<EscrowStatus, string> = { released: 'Released', scheduled: 'Releases on forecast', blocked: 'Blocked', locked: 'Locked in escrow' };

const pct = (h: number) => ((h - MIN) / (MAX - MIN)) * 100;

/**
 * The 4D timeline: one 56px strip (LIVE, play, the scrubber with milestones and escrow
 * ticks) that expands to show the escrow pipeline. Sits below the globe, left of the panel.
 */
export function Timeline() {
  const layout = useHudLayout();
  const open = useShipment((s) => s.timelineOpen);
  const toggle = useShipment((s) => s.toggleTimeline);
  const focusMode = useShipment((s) => s.focusMode);
  const expanded = open && !focusMode && !layout.phone;
  const right = !layout.sheet && layout.panelShown ? layout.panelW + GAP * 2 : GAP;
  const bottom = layout.navBottom + GAP + (layout.sheet && !focusMode ? SHEET_PEEK + GAP : 0);

  return (
    <motion.section
      aria-label="Shipment timeline"
      className="glass pointer-events-auto absolute z-20 flex flex-col justify-end rounded-2xl"
      style={{ left: layout.rail + GAP, right, bottom }}
      initial={false}
      animate={{ height: layout.timelineH }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* The scrubber stays anchored at the bottom; the escrow row opens above it. */}
      <Scrubber expandable={!layout.phone && !focusMode} expanded={expanded} onToggle={toggle} />
      <AnimatePresence initial={false}>{expanded && <EscrowBar key="escrow" />}</AnimatePresence>
    </motion.section>
  );
}

function Scrubber({ expandable, expanded, onToggle }: { expandable: boolean; expanded: boolean; onToggle: () => void }) {
  const schedule = useSelectedSchedule();
  const nowH = useShipment((s) => s.nowH);
  const viewH = useShipment((s) => s.viewH);
  const scrub = useShipment((s) => s.scrub);
  const selected = useShipment((s) => s.selected);
  const h = useViewHour();
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const live = viewH === null;
  const statuses = milestoneStatuses(schedule, h, nowH);

  const hourAt = useCallback(
    (clientX: number) => {
      const r = track.current!.getBoundingClientRect();
      const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      const v = MIN + t * (MAX - MIN);
      return Math.abs(v - nowH) < SNAP ? null : v;
    },
    [nowH],
  );

  // Forecast playback: sweep from the current view to +96h over ~14 seconds.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (t: number) => {
      const dt = (t - last) / 1000;
      last = t;
      const s = useShipment.getState();
      const cur = s.viewH ?? s.nowH;
      const next = Math.min(MAX, cur + dt * 7);
      s.scrub(next);
      if (next >= MAX) setPlaying(false);
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 6 : 1;
    if (e.key === 'ArrowRight') scrub(Math.min(MAX, h + step));
    else if (e.key === 'ArrowLeft') scrub(Math.max(MIN, h - step));
    else if (e.key === 'Home') scrub(MIN);
    else if (e.key === 'End') scrub(MAX);
    else if (e.key.toLowerCase() === 'l') scrub(null);
    else return;
    e.preventDefault();
  };

  const visible = useMemo(
    () =>
      schedule.milestones.filter((m) => {
        const t = m.actualH ?? m.plannedH;
        return t >= MIN && t <= MAX;
      }),
    [schedule],
  );

  // Escrow payouts as currency ticks above the track, at their trigger milestone.
  const escrowTicks = FLEET[selected].escrow
    .map((e) => {
      const m = schedule.byId[e.trigger];
      const t = m ? (m.actualH ?? m.plannedH) : null;
      return t === null || t < MIN || t > MAX ? null : { e, t, st: escrowStatus(statuses[e.trigger]) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const ticks = [-24, 24, 48, 72];
  const offset = live ? 'Live' : formatOffset(h - nowH);

  return (
    <div className="flex shrink-0 items-center gap-3 px-3" style={{ height: TIMELINE_H }}>
      {/* Where the view is: LIVE, or how far from it. */}
      <button
        onClick={() => {
          setPlaying(false);
          scrub(null);
        }}
        disabled={live}
        title={live ? 'Following live' : 'Back to live (L)'}
        className="flex w-[92px] shrink-0 flex-col items-start leading-tight disabled:cursor-default max-sm:w-[64px]"
      >
        <span className="num flex items-center gap-1.5 text-[12.5px] font-semibold" style={{ color: toneText(live ? 'emerald' : h > nowH ? 'cobalt' : 'slate') }}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'currentColor' }} />
          {offset}
        </span>
        <span className="num text-[11px] text-muted max-sm:hidden">{live ? formatStamp(h).slice(4, 16) : 'Go live ↵'}</span>
      </button>

      <button
        onClick={() => setPlaying((p) => !p)}
        aria-label={playing ? 'Pause forecast playback' : 'Play forecast'}
        title={playing ? 'Pause' : 'Play forecast'}
        className="hud-raised hud-hover grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink transition-colors"
      >
        {playing ? <Pause size={13} /> : <Play size={13} />}
      </button>

      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Shipment timeline"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={Math.round(h - nowH)}
        aria-valuetext={live ? 'Live' : `${formatOffset(h - nowH)}, ${formatStamp(h)} IST`}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          setDragging(true);
          setPlaying(false);
          scrub(hourAt(e.clientX));
        }}
        onPointerMove={(e) => dragging && scrub(hourAt(e.clientX))}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className="relative h-10 min-w-0 flex-1 cursor-ew-resize touch-none select-none"
      >
        {/* Rail: replay solid, forecast lighter. */}
        <div className="absolute top-[17px] right-0 left-0 h-[6px] overflow-hidden rounded-full bg-[var(--hud-track)]">
          <div className="absolute inset-y-0 left-0" style={{ width: `${pct(Math.min(h, nowH))}%`, background: 'color-mix(in oklab, var(--color-emerald) 45%, transparent)' }} />
          {h > nowH && <div className="absolute inset-y-0" style={{ left: `${pct(nowH)}%`, width: `${pct(h) - pct(nowH)}%`, background: 'color-mix(in oklab, var(--color-cobalt) 35%, transparent)' }} />}
        </div>

        {/* Day ticks. */}
        {ticks.map((t) => (
          <div key={t} className="num absolute top-[26px] -translate-x-1/2 text-[10.5px] text-muted max-sm:hidden" style={{ left: `${pct(t)}%` }}>
            {t > 0 ? '+' : ''}
            {t}h
          </div>
        ))}

        {/* Vessel cutoff. */}
        {schedule.cutoffH !== null && schedule.cutoffH >= MIN && schedule.cutoffH <= MAX && (
          <div className="absolute top-[12px] h-[16px] w-px" style={{ left: `${pct(schedule.cutoffH)}%`, background: PALETTE.amber }} title="Vessel cutoff">
            <Timer size={10} className="absolute -top-3 -left-[5px]" style={{ color: toneText('amber') }} aria-hidden />
          </div>
        )}

        {/* Escrow payouts: currency ticks above the track. */}
        {escrowTicks.map(({ e, t, st }) => (
          <div
            key={e.id}
            className="absolute top-[1px] z-10 -translate-x-1/2"
            style={{ left: `${pct(t)}%` }}
            onPointerEnter={() => setHover(`escrow:${e.id}`)}
            onPointerLeave={() => setHover((x) => (x === `escrow:${e.id}` ? null : x))}
          >
            <span className="num block text-[10.5px] leading-none font-bold" style={{ color: toneText(ESCROW_TONE[st]) }} aria-hidden>
              {e.amount.startsWith('₹') ? '₹' : '$'}
            </span>
            <AnimatePresence>
              {hover === `escrow:${e.id}` && !dragging && (
                <Tip>
                  <div className="flex items-center gap-1.5">
                    <RoleAvatar role={e.id} size={16} />
                    <span className="num text-[12px] font-semibold text-ink">{e.amount}</span>
                    <span className="text-[11.5px] text-muted">{e.triggerLabel}</span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] font-medium" style={{ color: toneText(ESCROW_TONE[st]) }}>
                    {ESCROW_LABEL[st]} · to {ROLES[e.id].label.toLowerCase()}
                  </div>
                </Tip>
              )}
            </AnimatePresence>
          </div>
        ))}

        {/* LIVE marker. */}
        <div className="absolute top-[10px] h-[20px] w-[2px] -translate-x-1/2 rounded-full" style={{ left: `${pct(nowH)}%`, background: PALETTE.emerald }} aria-hidden />

        {/* Milestones. */}
        {visible.map((m) => {
          const t = m.actualH ?? m.plannedH;
          const st = statuses[m.id];
          return (
            <div
              key={m.id}
              className="absolute top-[14px] z-10"
              style={{ left: `${pct(t)}%` }}
              onPointerEnter={() => setHover(m.id)}
              onPointerLeave={() => setHover((x) => (x === m.id ? null : x))}
            >
              <motion.div
                className="h-[11px] w-[11px] -translate-x-1/2 rotate-45 rounded-[2.5px] border-[1.5px] border-[var(--hud-thumb)]"
                animate={{ scale: st === 'active' || st === 'blocked' ? 1.18 : 1 }}
                transition={{ duration: 0.3 }}
                style={{ background: STATUS_HEX[st], boxShadow: st === 'blocked' ? `0 0 0 3px ${PALETTE.crimson}33` : '0 1px 3px rgb(0 0 0 / 0.2)' }}
              />
              <AnimatePresence>
                {hover === m.id && !dragging && (
                  <Tip>
                    <div className="flex items-center gap-1.5">
                      <RoleAvatar role={m.meta.owner} size={16} />
                      <span className="text-[12px] font-semibold text-ink">{m.label}</span>
                    </div>
                    <div className="num mt-0.5 text-[11.5px] text-muted">
                      {formatStamp(t)} · <span style={{ color: st === 'pending' ? undefined : toneText(st === 'done' || st === 'forecast' ? 'emerald' : st === 'active' ? 'cobalt' : st === 'blocked' ? 'crimson' : 'amber') }}>{statusLabel(st, m.blocked ?? m.atRisk)}</span>
                    </div>
                  </Tip>
                )}
              </AnimatePresence>
            </div>
          );
        })}

        {/* Thumb. */}
        <motion.div className="pointer-events-none absolute top-[10px] z-20" animate={{ left: `${pct(h)}%` }} transition={dragging ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 40 }}>
          <div
            className="h-5 w-5 -translate-x-1/2 rounded-full border-[3px] bg-[var(--hud-thumb)] shadow-[0_3px_10px_rgb(0_0_0/0.25)]"
            style={{ borderColor: live ? PALETTE.emerald : h > nowH ? PALETTE.cobalt : 'var(--color-muted)' }}
          />
        </motion.div>
      </div>

      {expandable && (
        <button
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={expanded ? 'Hide milestone escrow' : 'Show milestone escrow'}
          title={expanded ? 'Hide escrow' : 'Milestone escrow'}
          className="hud-hover grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:text-ink"
        >
          {expanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      )}
    </div>
  );
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      className="glass-strong pointer-events-none absolute bottom-[calc(100%+8px)] left-0 z-50 -translate-x-1/2 rounded-xl px-2.5 py-1.5 whitespace-nowrap"
    >
      {children}
    </motion.div>
  );
}

function statusLabel(st: MilestoneStatus, note?: string) {
  if (note && (st === 'blocked' || st === 'risk')) return note;
  return { done: 'Completed', forecast: 'Forecast', active: 'Next up', blocked: 'Blocked', risk: 'At risk', pending: 'Pending' }[st];
}

/* --- Milestone escrow ---------------------------------------------------------------- */

function EscrowBar() {
  const schedule = useSelectedSchedule();
  const nowH = useShipment((s) => s.nowH);
  const h = useViewHour();
  const statuses = milestoneStatuses(schedule, h, nowH);
  const escrow = FLEET[useShipment((s) => s.selected)].escrow;
  const released = escrow.filter((e) => escrowStatus(statuses[e.trigger]) === 'released').length;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="hairline order-first shrink-0 border-b px-3 pt-2.5" style={{ height: ESCROW_H }}>
      <div className="mb-1.5 flex items-baseline justify-between">
        <h2 className="text-[12.5px] font-semibold text-ink">Milestone escrow</h2>
        <span className="num text-[11.5px] text-muted">
          {released} of {escrow.length} released · each payout releases on its milestone proof
        </span>
      </div>
      <ul className="grid grid-cols-4 gap-1.5">
        {escrow.map((e) => {
          const st = escrowStatus(statuses[e.trigger]);
          const tone = ESCROW_TONE[st];
          return (
            <li key={e.id} className={clsx('hud-raised flex items-center gap-2 rounded-xl px-2 py-1.5')}>
              <RoleAvatar role={e.id} size={22} />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-baseline gap-1">
                  <span className="num text-[12.5px] font-semibold text-ink">{e.amount}</span>
                  <span className="truncate text-[11px] text-muted">{e.triggerLabel}</span>
                </div>
                <div className="flex items-center gap-1 text-[11.5px] font-medium" style={{ color: toneText(tone) }}>
                  {st === 'released' ? <BadgeCheck size={11} /> : st === 'blocked' ? <ShieldX size={11} /> : st === 'scheduled' ? <CircleDot size={11} /> : <Lock size={10} />}
                  <span className="truncate">{ESCROW_LABEL[st]}</span>
                </div>
              </div>
              <span className="sr-only">{ROLES[e.id].label}</span>
            </li>
          );
        })}
      </ul>
    </motion.div>
  );
}
