import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, ArrowRight, Gauge, Layers, Leaf, Plane, Route, Ship, TrainFront, X } from 'lucide-react';
import clsx from 'clsx';

import { AMBIENT_ROUTES } from '@/data/fleet';
import { CO2_FACTOR, PORTS, ROLES, T, ULIP, type Role } from '@/data/shipment';
import { portReading } from '@/lib/congestion';
import { formatAgo, formatDuration, formatKg, formatUsd } from '@/lib/format';
import { AMBIENT_FULL, MODE_HEX, PALETTE, TONE_HEX, type AmbientMode } from '@/lib/palette';
import { getRoute } from '@/lib/route';
import { batonAt, carbonIntensity } from '@/lib/schedule';
import { STAGE } from '@/lib/stage';
import { usePlanFor, useSelectedSchedule, useShipment, ULIP_BY_ID, type LabelDensity, type Lens } from '@/store/shipment';
import { GAP, LENS_H, SHEET_PEEK, useHudLayout } from '@/components/shell/hudLayout';
import { DriverPhoneButton } from '@/components/phone/DriverPhone';
import { Popover } from './Popover';
import { toneText } from './tone';
import { RoleAvatar } from './ui';

const LENSES: { id: Lens; label: string; short: string; icon: ReactNode }[] = [
  { id: 'operations', label: 'Operations', short: 'Ops', icon: <Route size={15} /> },
  { id: 'risk', label: 'Risk and demurrage', short: 'Risk', icon: <Gauge size={15} /> },
  { id: 'carbon', label: 'Carbon (Scope 3)', short: 'CO₂e', icon: <Leaf size={15} /> },
  { id: 'ulip', label: 'ULIP and API pulse', short: 'ULIP', icon: <Activity size={15} /> },
];

/**
 * Bottom-left of the globe, above the timeline: the lens as a segmented control, the
 * Layers popover beside it, and the active lens's legend card above. On phones the lens
 * choice moves into Layers.
 */
export function LensControl() {
  const layout = useHudLayout();
  const focusMode = useShipment((s) => s.focusMode);
  if (focusMode) return null;
  const bottom = layout.navBottom + GAP + (layout.sheet ? SHEET_PEEK + GAP : 0) + layout.timelineH + GAP / 2;
  return (
    <div className="pointer-events-none absolute z-20 flex flex-col items-start gap-2" style={{ left: layout.rail + GAP, bottom }}>
      <LegendCard />
      <div className="pointer-events-auto flex items-center gap-1.5">
        {!layout.phone && <LensPicker />}
        <LayersPopover phone={layout.phone} />
        <DriverPhoneButton />
      </div>
    </div>
  );
}

function LensPicker() {
  const lens = useShipment((s) => s.lens);
  const setLens = useShipment((s) => s.setLens);
  const legendOpen = useShipment((s) => s.legendOpen);
  const setLegend = useShipment((s) => s.setLegend);
  return (
    <div role="radiogroup" aria-label="Globe lens" className="glass flex items-center gap-0.5 rounded-xl p-1" style={{ height: LENS_H + 4 }}>
      {LENSES.map((l) => {
        const active = l.id === lens;
        return (
          <button
            key={l.id}
            role="radio"
            aria-checked={active}
            // Choosing the active lens again shows or hides its legend.
            onClick={() => (active ? setLegend(!legendOpen) : setLens(l.id))}
            title={active ? `${l.label}: ${legendOpen ? 'hide' : 'show'} legend` : l.label}
            className={clsx('relative flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold transition-colors', active ? 'text-ink' : 'text-muted hover:text-ink')}
          >
            {active && <motion.span layoutId="lens-pill" className="absolute inset-0 rounded-lg bg-[var(--hud-raised-hover)] shadow-[0_1px_2px_rgb(0_0_0/0.1)]" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className="relative" style={active ? { color: toneText('cobalt') } : undefined}>
              {l.icon}
            </span>
            <span className="relative">{l.short}</span>
          </button>
        );
      })}
    </div>
  );
}

/* --- Legend card ---------------------------------------------------------------------- */

function LegendCard() {
  const lens = useShipment((s) => s.lens);
  const open = useShipment((s) => s.legendOpen);
  const setLegend = useShipment((s) => s.setLegend);
  const meta = LENSES.find((l) => l.id === lens)!;
  return (
    <AnimatePresence mode="wait">
      {open && (
        <motion.section
          key={lens}
          aria-labelledby="legend-title"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="glass pointer-events-auto max-h-[46vh] w-[280px] overflow-y-auto rounded-2xl p-3.5 scroll-quiet"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <h2 id="legend-title" className="text-[13px] font-semibold text-ink">
              {meta.label}
            </h2>
            <button onClick={() => setLegend(false)} aria-label="Hide legend" className="hud-hover grid h-7 w-7 place-items-center rounded-lg text-muted transition-colors hover:text-ink">
              <X size={14} />
            </button>
          </div>
          {lens === 'operations' && <OpsLegend />}
          {lens === 'risk' && <RiskLegend />}
          {lens === 'carbon' && <CarbonLegend />}
          {lens === 'ulip' && <UlipLegend />}
        </motion.section>
      )}
    </AnimatePresence>
  );
}

function OpsLegend() {
  const schedule = useSelectedSchedule();
  const nowH = useShipment((s) => s.nowH);
  const baton = batonAt(schedule, nowH, nowH);
  const chain: Role[] = ['transporter', 'broker', 'forwarder', 'exporter'];
  const idx = chain.indexOf(baton.role);
  const arc = STAGE === 'dark' ? AMBIENT_FULL.dark : { sea: MODE_HEX.sea, air: MODE_HEX.air, rail: MODE_HEX.rail };
  return (
    <div className="space-y-3">
      <div>
        <h3 className="mb-1.5 text-[12px] font-medium text-muted">Baton relay</h3>
        <ol className="flex items-center justify-between">
          {chain.map((r, i) => (
            <li key={r} className="flex items-center">
              <span className={clsx('flex flex-col items-center gap-1', i > idx && 'opacity-45')}>
                <RoleAvatar role={r} size={26} ring={i === idx} />
                <span className="text-[11px] font-semibold text-muted">{ROLES[r].short}</span>
              </span>
              {i < chain.length - 1 && <ArrowRight size={12} className="mx-1 mb-4 text-subtle" />}
            </li>
          ))}
        </ol>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px] text-ink">
        <Swatch color={arc.rail} label="Road / rail" />
        <Swatch color={arc.sea} label="Sea" />
        <Swatch color={arc.air} label="Air" />
        <Swatch color={PALETTE.emerald} label="Travelled" />
        <Swatch color={PALETTE.crimson} label="Hold / delay" />
      </ul>
      <p className="text-[12px] leading-snug text-muted">Click the cargo marker to dive into the container. Drag the timeline to replay or forecast.</p>
    </div>
  );
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span className="h-[4px] w-5 rounded-full" style={{ background: color }} />
      {label}
    </li>
  );
}

function RiskLegend() {
  const customs = useShipment((s) => s.customs);
  const redSea = useShipment((s) => s.redSea);
  const hold0494 = useShipment((s) => s.hold0494);
  const nowH = useShipment((s) => s.nowH);
  const resolved = useShipment((s) => s.resolved);
  const schedule = useSelectedSchedule();
  const cutoff = (schedule.cutoffH ?? T.cutoff) - nowH;
  const exposure = resolved.reduce((a, r) => a + r.accruedUsd, 0);
  return (
    <div className="space-y-3">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="text-[11px] text-muted">
            <th className="pb-1 text-left font-medium">Hub</th>
            <th className="pb-1 text-right font-medium">Dwell</th>
            <th className="pb-1 text-right font-medium">Yard</th>
          </tr>
        </thead>
        <tbody>
          {PORTS.map((p) => {
            const r = portReading(p, { customs, redSea, hold0494 }, nowH * 3600);
            return (
              <tr key={p.id} className="border-t border-[var(--color-hairline)]">
                <td className="py-1.5">
                  <span className="flex items-center gap-1.5 font-semibold text-ink">
                    <span className="h-2 w-2 rounded-full" style={{ background: TONE_HEX[r.tone] }} />
                    {p.name}
                  </span>
                </td>
                <td className="num py-1.5 text-right font-semibold" style={{ color: r.tone === 'emerald' ? undefined : toneText(r.tone) }}>
                  {r.dwell.toFixed(1)}d
                </td>
                <td className="num py-1.5 text-right text-muted">{Math.round(r.util * 100)}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="grid grid-cols-2 gap-1.5">
        <Metric label="Vessel cutoff" value={schedule.rolled ? 'Missed' : formatDuration(Math.max(0, cutoff))} tone={schedule.rolled ? 'crimson' : cutoff < 6 ? 'amber' : undefined} />
        <Metric label="Exposure contained" value={formatUsd(exposure)} tone={exposure > 0 ? 'emerald' : undefined} />
      </dl>
      <p className="text-[12px] leading-snug text-muted">Column height is container dwell; colour is congestion. Amber bands mark chokepoints and the ghat.</p>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'amber' | 'crimson' | 'emerald' }) {
  return (
    <div className="hud-raised rounded-xl px-2.5 py-2">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="num text-[13px] font-semibold text-ink" style={tone ? { color: toneText(tone) } : undefined}>
        {value}
      </dd>
    </div>
  );
}

function CarbonLegend() {
  const selected = useShipment((s) => s.selected);
  const schedule = useSelectedSchedule();
  const plan = usePlanFor(selected);
  const max = Math.max(...schedule.legs.map((l) => l.co2Kg));
  const delta = schedule.co2Kg / plan.co2Kg - 1;
  return (
    <div className="space-y-3">
      <div>
        <div className="num text-[24px] leading-none font-semibold tracking-tight text-ink">{formatKg(schedule.co2Kg)}</div>
        <div className="mt-1 text-[12px] text-muted">
          CO₂e well-to-wheel · Scope 3, category 4
          {Math.abs(delta) > 0.02 && (
            <span className="font-semibold" style={{ color: toneText(delta > 1 ? 'crimson' : delta > 0 ? 'amber' : 'emerald') }}>
              {' '}
              · {delta > 1 ? `×${(delta + 1).toFixed(1)}` : `${delta > 0 ? '+' : ''}${Math.round(delta * 100)}%`} vs plan
            </span>
          )}
        </div>
      </div>
      <ul className="space-y-2">
        {schedule.legs.map((l) => (
          <li key={`${l.id}-${l.routeId}`}>
            <div className="flex items-baseline justify-between gap-2 text-[12px]">
              <span className="truncate font-semibold text-ink">{getRoute(l.routeId).label}</span>
              <span className="num shrink-0 text-muted">{formatKg(l.co2Kg)}</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--hud-track)]">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: mixHex(PALETTE.emerald, PALETTE.amber, carbonIntensity(l.mode)) }}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(3, (l.co2Kg / max) * 100)}%` }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
              <span className="num w-[64px] shrink-0 text-right text-[11px] text-muted">{Math.round(CO2_FACTOR[l.mode] * 1000)} g/tkm</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2 text-[11.5px] text-muted">
        <span className="h-1.5 w-14 rounded-full" style={{ background: `linear-gradient(90deg, ${PALETTE.emerald}, ${PALETTE.amber})` }} />
        Low to high emission intensity
      </div>
    </div>
  );
}

function mixHex(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
}

function UlipLegend() {
  const log = useShipment((s) => s.ulipLog);
  const nowH = useShipment((s) => s.nowH);
  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-2 gap-1.5">
        {ULIP.map((c) => {
          const last = log.find((e) => e.connector === c.id);
          const fresh = !!last && (nowH - last.h) * 3600 < 3;
          return (
            <li key={c.id} className="hud-raised rounded-xl px-2.5 py-2 transition-shadow" style={fresh ? { boxShadow: `inset 0 0 0 1.5px ${PALETTE.sky}` } : undefined}>
              <div className="text-[12px] font-semibold text-ink">{c.name}</div>
              <div className="truncate text-[11px] text-muted">{c.system}</div>
              <div className="num mt-0.5 text-[11px] text-muted">{c.latencyMs}ms · 200 OK</div>
            </li>
          );
        })}
      </ul>
      <div>
        <h3 className="mb-1.5 text-[12px] font-medium text-muted">Milestones fed automatically</h3>
        <ol className="space-y-1.5">
          <AnimatePresence initial={false}>
            {log.slice(0, 4).map((e) => (
              <motion.li key={e.id} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-start gap-2 text-[12px] leading-snug">
                <span className="num w-[58px] shrink-0 font-semibold" style={{ color: toneText('sky') }}>
                  {ULIP_BY_ID[e.connector].name}
                </span>
                <span className="min-w-0 flex-1 text-muted">{e.text}</span>
                <span className="num shrink-0 text-[11px] text-muted">{formatAgo(nowH - e.h)}</span>
              </motion.li>
            ))}
          </AnimatePresence>
          {log.length === 0 && <li className="text-[12px] text-muted">Waiting for the next connector event…</li>}
        </ol>
      </div>
    </div>
  );
}

/* --- Layers --------------------------------------------------------------------------- */

const MODE_GROUPS: { mode: AmbientMode; label: string; icon: ReactNode }[] = [
  { mode: 'sea', label: 'Sea', icon: <Ship size={14} /> },
  { mode: 'air', label: 'Air', icon: <Plane size={14} /> },
  { mode: 'rail', label: 'Rail', icon: <TrainFront size={14} /> },
];

const DENSITIES: { id: LabelDensity; label: string }[] = [
  { id: 'quiet', label: 'Quiet' },
  { id: 'normal', label: 'Normal' },
  { id: 'dense', label: 'Dense' },
];

function LayersPopover({ phone }: { phone: boolean }) {
  const showNetwork = useShipment((s) => s.showNetwork);
  const toggleNetwork = useShipment((s) => s.toggleNetwork);
  const modes = useShipment((s) => s.networkModes);
  const toggleMode = useShipment((s) => s.toggleNetworkMode);
  const layers = useShipment((s) => s.layers);
  const setLayer = useShipment((s) => s.setLayer);
  const motionPaused = useShipment((s) => s.motionPaused);
  const setMotionPaused = useShipment((s) => s.setMotionPaused);
  const realSun = useShipment((s) => s.realSun);
  const setRealSun = useShipment((s) => s.setRealSun);
  const lens = useShipment((s) => s.lens);
  const setLens = useShipment((s) => s.setLens);
  const [expanded, setExpanded] = useState<AmbientMode | null>(null);

  return (
    <Popover
      label="Globe layers"
      kind="dialog"
      side="top"
      className="max-h-[min(70vh,560px)] w-[min(320px,calc(100vw-32px))] overflow-y-auto scroll-quiet"
      trigger={(p) => (
        <button {...p} className="glass flex items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-semibold text-ink transition-colors" style={{ height: LENS_H + 4 }}>
          <Layers size={15} className="text-muted" /> Layers
        </button>
      )}
    >
      {() => (
        <div className="space-y-3 p-1.5">
          {phone && (
            <section>
              <h2 className="mb-1.5 text-[12.5px] font-semibold text-ink">Lens</h2>
              <div role="radiogroup" aria-label="Globe lens" className="grid grid-cols-2 gap-1">
                {LENSES.map((l) => (
                  <button
                    key={l.id}
                    role="radio"
                    aria-checked={lens === l.id}
                    onClick={() => setLens(l.id)}
                    className={clsx('flex h-9 items-center gap-2 rounded-lg px-2.5 text-[12.5px] font-semibold', lens === l.id ? 'bg-[var(--hud-raised-hover)] text-ink shadow-[inset_0_0_0_1.5px_rgb(37_99_235/0.55)]' : 'hud-raised text-muted')}
                  >
                    {l.icon} {l.short}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="mb-1.5 flex items-center justify-between">
              <h2 className="text-[12.5px] font-semibold text-ink">Trade network</h2>
              <Switch checked={showNetwork} onChange={toggleNetwork} label="Show the trade network" />
            </div>
            <ul className="hud-raised divide-y divide-[var(--color-hairline)] rounded-xl">
              {MODE_GROUPS.map((g) => {
                const lanes = AMBIENT_ROUTES.filter((r) => r.mode === g.mode);
                const on = showNetwork && modes[g.mode];
                return (
                  <li key={g.mode}>
                    <div className="flex items-center gap-2 px-2.5 py-2">
                      <span style={{ color: AMBIENT_FULL[STAGE][g.mode] }}>{g.icon}</span>
                      <button
                        onClick={() => setExpanded((e) => (e === g.mode ? null : g.mode))}
                        aria-expanded={expanded === g.mode}
                        className="min-w-0 flex-1 text-left text-[12.5px] font-semibold text-ink"
                      >
                        {g.label} <span className="num font-medium text-muted">{lanes.length}</span>
                      </button>
                      <Switch checked={on} onChange={() => toggleMode(g.mode)} label={`Show ${g.label.toLowerCase()} lanes`} />
                    </div>
                    {expanded === g.mode && (
                      <ul className={clsx('space-y-1 px-2.5 pb-2.5 pl-8', !on && 'opacity-55')}>
                        {lanes.map((r) => (
                          <li key={r.routeId} className="text-[12px] leading-snug">
                            <span className="text-ink">{r.label}</span>
                            <span className="num block text-[11px] text-muted">{r.codes}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className="mb-1.5 text-[12.5px] font-semibold text-ink">Labels</h2>
            <div role="radiogroup" aria-label="Label density" className="hud-sunken grid grid-cols-3 gap-0.5 rounded-xl p-1">
              {DENSITIES.map((d) => (
                <button
                  key={d.id}
                  role="radio"
                  aria-checked={layers.labelDensity === d.id}
                  onClick={() => setLayer('labelDensity', d.id)}
                  className={clsx('h-8 rounded-lg text-[12.5px] font-semibold transition-colors', layers.labelDensity === d.id ? 'bg-[var(--hud-raised-hover)] text-ink shadow-[0_1px_2px_rgb(0_0_0/0.1)]' : 'text-muted hover:text-ink')}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </section>

          <section className="hud-raised divide-y divide-[var(--color-hairline)] rounded-xl">
            {STAGE === 'dark' && (
              <ToggleRow label="Real sun" hint="Day and night follow the timeline's hour" checked={realSun} onChange={() => setRealSun(!realSun)} />
            )}
            <ToggleRow label="Latitude and longitude grid" checked={layers.grid} onChange={() => setLayer('grid', !layers.grid)} />
            <ToggleRow label="Land dot matrix" checked={layers.landDots} onChange={() => setLayer('landDots', !layers.landDots)} />
            <ToggleRow label="Pause globe motion" hint="Stops comets, pulses and drift" checked={motionPaused} onChange={() => setMotionPaused(!motionPaused)} />
          </section>
        </div>
      )}
    </Popover>
  );
}

function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: () => void }) {
  return (
    <div className="flex items-center gap-3 px-2.5 py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-semibold text-ink">{label}</span>
        {hint && <span className="block text-[11.5px] text-muted">{hint}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={clsx('relative h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-cobalt' : 'bg-[var(--hud-track)]')}
    >
      <span className={clsx('absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform', checked && 'translate-x-4')} />
    </button>
  );
}
