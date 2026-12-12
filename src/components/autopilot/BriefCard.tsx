/**
 * The brief: what the autopilot understood, every field editable. Assumed values have a
 * dotted underline and say why. Up to four follow-up chips, then Start.
 */
import { useState } from 'react';
import { Cpu, Play, WifiOff } from 'lucide-react';
import clsx from 'clsx';

import { startRun } from '@/autopilot/controller';
import { findPlaces, toPlace, toPort } from '@/autopilot/gazetteer';
import { applyAnswers } from '@/autopilot/localParser';
import { plan, questions } from '@/autopilot/planner';
import { useAutopilot } from '@/autopilot/store';
import { CARGO_CATEGORIES, type Answers, type Place, type Port, type ShipmentIntent } from '@/autopilot/types';
import { primaryBtn } from './fields';

const CATEGORY_LABEL: Record<(typeof CARGO_CATEGORIES)[number], string> = {
  general: 'General cargo',
  defence_military: 'Defence / military',
  explosives: 'Explosives',
  hazardous: 'Hazardous',
  perishable: 'Perishable',
  pharma: 'Pharma',
};
const MODE_LABEL: Record<NonNullable<ShipmentIntent['mainMode']>, string> = { sea: 'Sea', air: 'Air', road: 'Road', rail: 'Rail' };
const SERVICE_LABEL: Record<string, string> = {
  first_mile_transport: 'First-mile trucks',
  export_customs: 'Export customs',
  ocean_freight: 'Ocean freight',
  air_freight: 'Air freight',
  import_customs: 'Import customs',
  on_carriage: 'On-carriage',
  destination_warehousing: 'Warehousing',
};

export function BriefCard() {
  const brief = useAutopilot((s) => s.brief);
  const setBrief = useAutopilot((s) => s.setBrief);
  const { base, intent, answers } = brief;
  if (!base || !intent) return null;

  const edit = (patch: Partial<ShipmentIntent>) => {
    const next = { ...base, ...patch };
    setBrief({ base: next, intent: applyAnswers(next, answers) });
  };
  const answer = (a: Answers) => {
    const merged = { ...answers, ...a };
    setBrief({ answers: merged, intent: applyAnswers(base, merged) });
  };
  const qs = questions(base);
  const p = plan(intent, answers);
  const missing = intent.missing.filter((m) => ['commodity', 'quantity', 'origin', 'destination', 'mainMode'].includes(m));

  return (
    <div className="rounded-2xl bg-paper/80 p-3.5 shadow-[inset_0_0_0_1px_var(--hud-ring)]" data-testid="brief-card">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="eyebrow text-[10px] text-subtle">Your brief · edit anything</span>
        {brief.source === 'offline' ? (
          <span title={brief.reason ?? undefined} className="inline-flex items-center gap-1 rounded-full bg-slate-900/[0.06] px-2 py-0.5 text-[10.5px] font-semibold text-muted" data-testid="offline-badge">
            <WifiOff size={10} /> Offline parser
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-violet/10 px-2 py-0.5 text-[10.5px] font-semibold text-violet">
            <Cpu size={10} /> Parsed by Claude
          </span>
        )}
      </div>

      <dl className="grid grid-cols-[88px_1fr] items-center gap-x-2 gap-y-1.5 text-[12.5px]">
        <Row label="Cargo">
          <Text value={intent.commodity ?? ''} placeholder="What is it?" onCommit={(v) => v && edit({ commodity: v })} />
        </Row>
        <Row label="Category">
          <select value={intent.cargoCategory} onChange={(e) => edit({ cargoCategory: e.target.value as ShipmentIntent['cargoCategory'] })} className="w-full rounded-md bg-transparent py-0.5 text-ink outline-none hover:bg-slate-900/[0.04]">
            {CARGO_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Quantity">
          <span className="flex items-center gap-1">
            <Text value={intent.quantity ? String(intent.quantity.value) : ''} placeholder="Tonnes" mono onCommit={(v) => edit({ quantity: Number(v) > 0 ? { value: Number(v), unit: 't' } : null })} />
            <span className="text-subtle">t</span>
          </span>
        </Row>
        <Row label="From">
          <PlaceField place={intent.origin} onCommit={(pl) => edit({ origin: pl })} />
        </Row>
        <Row label="Export port">
          <PlaceField place={intent.exportPort} port onCommit={(pl) => edit({ exportPort: pl as Port | null })} />
        </Row>
        <Row label="Main leg">
          <select value={intent.mainMode ?? ''} onChange={(e) => edit({ mainMode: (e.target.value || null) as ShipmentIntent['mainMode'] })} className="w-full rounded-md bg-transparent py-0.5 text-ink outline-none hover:bg-slate-900/[0.04]">
            <option value="">Not given</option>
            {Object.entries(MODE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Import port">
          <PlaceField place={intent.importPort} port onCommit={(pl) => edit({ importPort: pl as Port | null })} />
        </Row>
        <Row label="To">
          <PlaceField place={intent.destination} onCommit={(pl) => edit({ destination: pl })} />
        </Row>
        {intent.warehousing && (
          <Row label="Storage">
            <span className="text-ink">
              {intent.warehousing.region}
              {intent.warehousing.nearFactory ? ', near the factory' : ''}
            </span>
          </Row>
        )}
        <Row label="Services">
          <span className="flex flex-wrap gap-1">
            {intent.services.map((s) => (
              <span key={s} className="rounded-md bg-slate-900/[0.05] px-1.5 py-0.5 text-[11px] text-muted">
                {SERVICE_LABEL[s] ?? s}
              </span>
            ))}
          </span>
        </Row>
      </dl>

      {intent.notes.length > 0 && (
        <ul className="mt-2.5 space-y-0.5 border-t border-hairline pt-2 text-[11.5px] text-subtle">
          {intent.notes.map((n) => (
            <li key={n}>· {n}</li>
          ))}
        </ul>
      )}

      {qs.length > 0 && (
        <div className="mt-3 space-y-2.5 border-t border-hairline pt-2.5">
          {qs.map((q) => (
            <div key={q.id}>
              <div className="mb-1 text-[12px] text-ink">{q.text}</div>
              <div className="flex flex-wrap gap-1.5">
                {q.chips.map((c) => {
                  const on = Object.entries(c.answer).every(([k, v]) => answers[k as keyof Answers] === v);
                  return (
                    <button
                      key={c.label}
                      title={c.hint}
                      aria-pressed={on}
                      onClick={() => answer(c.answer)}
                      className={clsx('rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors', on ? 'bg-ink text-paper' : 'text-muted shadow-[inset_0_0_0_1px_var(--hud-ring)] hover:text-ink')}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
              {q.chips.find((c) => Object.entries(c.answer).every(([k, v]) => answers[k as keyof Answers] === v))?.hint && (
                <div className="mt-1 text-[10.5px] text-subtle">{q.chips.find((c) => Object.entries(c.answer).every(([k, v]) => answers[k as keyof Answers] === v))?.hint}</div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 border-t border-hairline pt-3">
        <div className="mb-2 text-[11.5px] text-subtle">
          {p.stages.length} stages · {p.units.kind === 'container20' ? `${p.units.count} × 20ft` : p.units.kind === 'breakbulk' ? 'break-bulk' : ''} · {p.controlled ? 'controlled cargo: quotes only, no booking until licences clear' : 'quotes, then booking'}
        </div>
        <button className={clsx(primaryBtn, 'w-full')} disabled={missing.length > 0} onClick={() => startRun()} data-action="start">
          <Play size={14} /> Start autopilot
        </button>
        {missing.length > 0 && <div className="mt-1.5 text-[11px] text-crimson">Add {missing.join(', ')} to start.</div>}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-subtle">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

/** An inline text field that commits on blur or Enter. */
function Text({ value, placeholder, onCommit, mono, assumed, title }: { value: string; placeholder?: string; onCommit: (v: string) => void; mono?: boolean; assumed?: boolean; title?: string }) {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    setPrev(value);
    setV(value);
  }
  return (
    <input
      value={v}
      title={title}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className={clsx(
        'w-full min-w-0 rounded-md bg-transparent px-1 py-0.5 text-ink outline-none placeholder:text-crimson/70 hover:bg-slate-900/[0.04] focus:bg-slate-900/[0.05]',
        mono && 'num',
        assumed && 'underline decoration-subtle decoration-dotted underline-offset-4',
      )}
    />
  );
}

function PlaceField({ place, port, onCommit }: { place: Place | Port | null; port?: boolean; onCommit: (p: Place | Port | null) => void }) {
  const label = place ? `${place.name}${place.locode ? ` (${place.locode})` : ''}` : '';
  const commit = (text: string) => {
    if (!text) return onCommit(null);
    const hit = findPlaces(text)[0]?.place;
    if (hit) return onCommit(port ? toPort(hit, false) : toPlace(hit, place?.kind));
    const name = text.replace(/\s*\([A-Z]{5}\)\s*$/, '');
    const plain: Place = { name, region: null, country: place?.country ?? 'IN', kind: place?.kind ?? (port ? 'port' : 'city'), locode: null, assumed: false };
    onCommit(port ? { ...plain, alternatives: [] } : plain);
  };
  return <Text value={label} placeholder="Not given" assumed={place?.assumed} title={place?.assumed ? 'Assumed. Edit if this is wrong.' : undefined} onCommit={commit} />;
}
