import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Loader2, Sparkles, TriangleAlert } from 'lucide-react';

import { DISRUPTIONS, type RecoveryOption } from '@/data/shipment';
import { formatDelta, formatKg, formatUsd } from '@/lib/format';
import { PALETTE, type Tone } from '@/lib/palette';
import { buildSchedule } from '@/lib/schedule';
import { demurrageUsd, inputsOf, inputsWithRecovery, planOf, useShipment, type ActiveDisruption } from '@/store/shipment';
import { toneText } from './tone';

/** Ticks straight from the clock with requestAnimationFrame, outside React state. */
function DemurrageCounter({ rate, startedMs }: { rate: number; startedMs: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const usd = demurrageUsd(rate, (performance.now() - startedMs) / 1000);
      if (ref.current) ref.current.textContent = formatUsd(usd, true);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [rate, startedMs]);

  return (
    <div className="relative overflow-hidden rounded-2xl bg-crimson/[0.07] p-3 shadow-[inset_0_0_0_1px_rgb(220_38_38/0.2)]">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold" style={{ color: toneText('crimson') }}>Projected demurrage and detention</span>
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-crimson opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-crimson" />
        </span>
      </div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <span ref={ref} className="num text-[28px] leading-none font-semibold tracking-tight" style={{ color: toneText('crimson') }}>
          $0.00
        </span>
        <span className="num pb-0.5 text-right text-[12px] font-semibold" style={{ color: toneText('crimson') }}>
          {formatUsd(rate)}/day
          <span className="block text-[11px] font-medium text-muted">demo clock · 1s = 1h</span>
        </span>
      </div>
    </div>
  );
}

interface Evaluated {
  option: RecoveryOption;
  etaDeltaH: number;
  co2DeltaKg: number;
  co2Ratio: number;
  makesCutoff: boolean;
}

/** The recovery Co-Pilot, in the context panel's top slot while a disruption is live. */
export function CoPilot() {
  const disruption = useShipment((s) => s.disruption);
  return (
    <AnimatePresence>
      {disruption && (
        <motion.div
          key={disruption.kind}
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* Passed as a prop: AnimatePresence keeps these props for the exit animation,
              after the store has already cleared the disruption. */}
          <CoPilotCard disruption={disruption} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function CoPilotCard({ disruption }: { disruption: ActiveDisruption }) {
  const execute = useShipment((s) => s.executeRecovery);
  const def = DISRUPTIONS[disruption.kind];
  const [choice, setChoice] = useState(def.options.find((o) => o.recommended)?.id ?? def.options[0].id);
  const [running, setRunning] = useState<number | null>(null);

  // Each option is run through the same schedule engine the globe uses, so the
  // trade-offs on the card are exactly what the arc will show after execution.
  const evaluated = useMemo<Evaluated[]>(() => {
    const s = useShipment.getState();
    const inputs = inputsOf(s);
    const plan = planOf(inputs);
    return def.options.map((option) => {
      const after = buildSchedule(inputsWithRecovery(inputs, disruption.kind, option.id));
      return {
        option,
        etaDeltaH: after.deliveredH - plan.deliveredH,
        co2DeltaKg: after.co2Kg - plan.co2Kg,
        co2Ratio: after.co2Kg / plan.co2Kg,
        makesCutoff: !after.rolled,
      };
    });
  }, [def, disruption.kind]);

  const selected = evaluated.find((e) => e.option.id === choice)!;

  const run = () => {
    if (running !== null) return;
    setRunning(0);
    const steps = selected.option.steps.length;
    for (let i = 1; i <= steps; i++) setTimeout(() => setRunning(i), i * 420);
    setTimeout(() => execute(choice), steps * 420 + 260);
  };

  return (
    <section aria-labelledby="copilot-title" className="hud-raised flex flex-col overflow-hidden rounded-2xl">
      <div className="shrink-0 px-3.5 pt-3.5 pb-3">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-cobalt text-white">
            <Sparkles size={14} />
          </span>
          <div className="leading-tight">
            <h2 id="copilot-title" className="text-[14px] font-semibold text-ink">
              Recovery Co-Pilot
            </h2>
            <div className="text-[12px] text-muted">{def.options.length} plans simulated against the live schedule</div>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" style={{ color: toneText('crimson') }} />
          <div className="text-[12px] leading-snug">
            <div className="font-semibold text-ink">
              {def.title} <span className="font-medium text-muted">· {def.where}</span>
            </div>
            <div className="mt-0.5 line-clamp-3 text-muted" title={def.detail}>
              {def.detail}
            </div>
          </div>
        </div>

        <div className="mt-2.5">
          <DemurrageCounter rate={def.ratePerDay} startedMs={disruption.startedMs} />
        </div>
      </div>

      <div className="space-y-2 px-3.5 pb-3" role="radiogroup" aria-label="Recovery options">
        {evaluated.map((e) => (
          <OptionCard
            key={e.option.id}
            e={e}
            showCutoff={disruption.kind !== 'red_sea'}
            selected={e.option.id === choice}
            onSelect={() => running === null && setChoice(e.option.id)}
          />
        ))}
      </div>

      <div className="hairline shrink-0 border-t px-3.5 py-3">
        <AnimatePresence initial={false}>
          {running !== null && (
            <motion.ol initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} className="mb-2.5 space-y-1 overflow-hidden">
              {selected.option.steps.map((step, i) => (
                <li key={step} className="flex items-center gap-2 text-[12px]">
                  {running > i ? (
                    <Check size={12} style={{ color: toneText('emerald') }} />
                  ) : (
                    <Loader2 size={12} className="animate-spin" style={{ color: toneText('cobalt') }} />
                  )}
                  <span className={running > i ? 'text-ink' : 'text-muted'}>{step}</span>
                </li>
              ))}
            </motion.ol>
          )}
        </AnimatePresence>
        <button
          onClick={run}
          disabled={running !== null}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gold text-[13px] font-semibold text-gold-ink shadow-[0_10px_24px_-10px_rgb(232_181_74/0.5),inset_0_1px_0_rgb(255_255_255/0.2)] transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-80"
        >
          {running === null ? (
            <>
              <Sparkles size={14} /> Execute recovery plan
            </>
          ) : (
            <>
              <Loader2 size={14} className="animate-spin" /> Executing & broadcasting…
            </>
          )}
        </button>
      </div>
    </section>
  );
}

function OptionCard({ e, selected, onSelect, showCutoff }: { e: Evaluated; selected: boolean; onSelect: () => void; showCutoff: boolean }) {
  const co2Tone: Tone = e.co2Ratio > 2 ? 'crimson' : e.co2Ratio > 1.03 ? 'amber' : 'slate';
  const co2Label =
    e.co2Ratio > 2 ? `×${e.co2Ratio.toFixed(1)}` : Math.abs(e.co2DeltaKg) < 1 ? '±0' : `${e.co2DeltaKg > 0 ? '+' : '−'}${formatKg(Math.abs(e.co2DeltaKg))}`;
  const etaTone: Tone = e.etaDeltaH < -0.25 ? 'emerald' : e.etaDeltaH > 48 ? 'amber' : 'slate';

  return (
    <button
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className="block w-full rounded-xl p-3 text-left transition-all"
      style={{
        background: selected ? 'var(--hud-raised-hover)' : 'var(--hud-sunken)',
        boxShadow: selected ? `inset 0 0 0 1.5px ${PALETTE.cobalt}` : 'inset 0 0 0 1px var(--hud-ring)',
      }}
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border-[1.5px]" style={{ borderColor: selected ? PALETTE.cobalt : 'var(--color-subtle)' }}>
          {selected && <span className="h-2 w-2 rounded-full bg-cobalt" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-[13px] font-semibold text-ink">{e.option.title}</span>
            {e.option.recommended && (
              <span className="text-[11.5px] font-semibold" style={{ color: toneText('cobalt') }}>
                Recommended
              </span>
            )}
          </div>
          <div className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted" title={e.option.summary}>
            {e.option.summary}
          </div>
        </div>
      </div>
      <dl className="num mt-2 grid grid-cols-3 gap-x-2 pl-6 text-[12px]">
        <div>
          <dt className="font-sans text-[11px] text-muted">ETA</dt>
          <dd className="font-semibold" style={{ color: toneText(etaTone) }}>
            {formatDelta(e.etaDeltaH)}
          </dd>
        </div>
        <div>
          <dt className="font-sans text-[11px] text-muted">Cost</dt>
          <dd className="font-semibold text-ink">${e.option.costUsd.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="font-sans text-[11px] text-muted">CO₂e</dt>
          <dd className="font-semibold" style={{ color: toneText(co2Tone) }}>
            {co2Label}
          </dd>
        </div>
      </dl>
      <div className="mt-2 flex items-center gap-2 pl-6 text-[11.5px]">
        {showCutoff && (
          <span className="font-medium" style={{ color: toneText(e.makesCutoff ? 'emerald' : 'amber') }}>
            {e.makesCutoff ? 'Makes the cutoff' : 'Rolls the vessel'}
          </span>
        )}
        <span className="num ml-auto text-muted">{Math.round(e.option.confidence * 100)}% confidence</span>
      </div>
    </button>
  );
}
