import type { ReactNode } from 'react';

import type { FleetShipment } from '@/data/fleet';
import type { DocMeta, Role } from '@/data/shipment';
import { formatDelta, formatKg, formatStamp } from '@/lib/format';
import type { Tone } from '@/lib/palette';
import type { Schedule } from '@/lib/schedule';

/**
 * What the context panel shows for one shipment and one role. The flagship and the two
 * fleet shipments each build one of these; the panel renders them all the same way:
 * a Next step card (baton, top alert, one primary action), then Overview, Documents and
 * Activity tabs.
 */
export interface ActionSpec {
  id: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  /** Why it can't be done yet. */
  disabled?: string | false;
  primary?: boolean;
  /** Shown instead of the button once the step is complete. */
  done?: string | false;
}

export interface Kpi {
  /** Stable key, so the shipment details can skip facts a KPI already shows. */
  key: string;
  label: string;
  value: string;
  /** Exceptions only; normal values stay neutral. */
  tone?: Tone;
  mono?: boolean;
}

export interface Detail {
  key: string;
  label: string;
  value: string;
  sub?: string;
  subTone?: Tone;
  mono?: boolean;
}

export interface PanelAlert {
  id: string;
  tone: Tone;
  title: string;
  detail?: ReactNode;
  action?: ActionSpec;
}

export interface PanelModel {
  baton: { role: Role; task: string; mine: boolean };
  /** What this role does next while someone else holds the baton. */
  next: string;
  alerts: PanelAlert[];
  actions: ActionSpec[];
  kpis: Kpi[];
  details: Detail[];
  /** A neutral status line, such as the cold chain reading. */
  note?: ReactNode;
  docs: DocMeta[];
  /** Documents carrying the seeded mismatch: the one place it is flagged in the list. */
  mismatchDocs: string[];
  /** Document rows open the X-Ray studio. */
  xray: boolean;
}

/** The first actionable primary step: what the Next step card's one button does. */
export function primaryAction(m: PanelModel): ActionSpec | null {
  const p = m.actions.find((a) => a.primary && !a.disabled && !a.done);
  if (p) return p;
  const fromAlert = m.alerts.find((a) => a.action)?.action;
  return fromAlert ?? null;
}

function modeMix(modes: string[]) {
  const label: Record<string, string> = { road: 'Road', rail: 'Rail', sea: 'Sea', air: 'Air' };
  return [...new Set(modes)].map((m) => label[m]).join(' · ');
}

/**
 * The shipment summary (unit, HS code, gross, ETA, legs, CO₂e) plus any extra facts,
 * minus whatever the role's KPIs already show.
 */
export function shipmentDetails(def: FleetShipment, schedule: Schedule, plan: Schedule, kpis: Kpi[], extra: Detail[] = []): Detail[] {
  const delta = schedule.deliveredH - plan.deliveredH;
  const co2Up = schedule.co2Kg > plan.co2Kg * 1.05;
  const all: Detail[] = [
    { key: 'unit', label: def.unit.label, value: def.unit.ref, mono: true },
    { key: 'hs', label: 'HS code', value: def.hsCode, mono: true },
    { key: 'gross', label: 'Gross weight', value: `${def.grossKg.toLocaleString('en-US')} kg`, mono: true },
    {
      key: 'eta',
      label: `ETA ${def.destination}`,
      value: formatStamp(schedule.deliveredH, def.destTz).slice(0, 16),
      sub: Math.abs(delta) < 0.25 ? 'On plan' : formatDelta(delta),
      subTone: Math.abs(delta) < 0.25 ? undefined : delta > 0 ? 'amber' : 'emerald',
      mono: true,
    },
    { key: 'legs', label: 'Legs', value: `${schedule.legs.length} · ${modeMix(schedule.legs.map((l) => l.mode))}` },
    {
      key: 'co2',
      label: 'CO₂e (Scope 3)',
      value: formatKg(schedule.co2Kg),
      sub: co2Up ? (schedule.co2Kg > plan.co2Kg * 2 ? `×${(schedule.co2Kg / plan.co2Kg).toFixed(1)} vs plan` : `+${Math.round((schedule.co2Kg / plan.co2Kg - 1) * 100)}% vs plan`) : 'GLEC',
      subTone: co2Up ? 'amber' : undefined,
      mono: true,
    },
    ...extra,
  ];
  const shown = new Set(kpis.map((k) => k.key));
  const seen = new Set<string>();
  return all.filter((d) => !shown.has(d.key) && !seen.has(d.key) && seen.add(d.key));
}
