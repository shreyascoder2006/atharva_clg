/**
 * Sailings for the ocean lane, shown above the forwarders and shipping lines: the
 * carrier's published schedule from Maersk's API when the server holds a key, otherwise
 * sample sailings that say so on every row. Read-only: it informs the RFQ, it books
 * nothing. During a replay the engine fetches them; browsing by hand, the card does.
 */
import { useEffect } from 'react';
import { motion } from 'motion/react';
import { CalendarClock, Loader2, RefreshCw, Ship } from 'lucide-react';
import clsx from 'clsx';

import { loadSailings } from '@/autopilot/integrations/clients';
import { LOCODE_CITY, sailingDay, type Sailing } from '@/autopilot/integrations/sailings';
import { useAutopilotTarget } from '@/autopilot/registry';
import { useAutopilot } from '@/autopilot/store';
import { T } from '@/autopilot/targets';

/** "Nhava Sheva (JNPT) (INNSA)" → "INNSA". */
const locodeIn = (s: string) => s.match(/\(([A-Z]{5})\)\s*$/)?.[1] ?? null;

const RUNNING = new Set(['running', 'paused', 'awaitingApproval']);

async function fetchInto(from: string, to: string) {
  const s = useAutopilot.getState();
  s.setWs({ sailingsLoading: true });
  const result = await loadSailings(from, to);
  useAutopilot.getState().setWs({ sailings: result, sailingsLoading: false });
}

export function SailingsCard() {
  const intent = useAutopilot((s) => s.brief.intent);
  const typedFrom = useAutopilot((s) => s.ws.from);
  const typedTo = useAutopilot((s) => s.ws.to);
  const result = useAutopilot((s) => s.ws.sailings);
  const loading = useAutopilot((s) => s.ws.sailingsLoading);
  const status = useAutopilot((s) => s.status);
  const ref = useAutopilotTarget<HTMLElement>(T.partners.sailings, {});

  const from = locodeIn(typedFrom) ?? intent?.exportPort?.locode ?? null;
  const to = locodeIn(typedTo) ?? intent?.importPort?.locode ?? null;
  const stale = !!result && (result.from !== from || result.to !== to);

  // Browsing by hand: fetch once for the lane. A replay fetches through the engine instead.
  useEffect(() => {
    if (!from || !to || loading || RUNNING.has(status)) return;
    if (!result || stale) void fetchInto(from, to);
  }, [from, to, result, stale, loading, status]);

  if (!from || !to) return null;
  const live = result?.source === 'live';
  const city = (c: string) => LOCODE_CITY[c]?.city ?? c;

  return (
    <section ref={ref} data-testid="sailings-card" data-source={result?.source ?? 'loading'} aria-busy={loading} className="glass mt-3 rounded-[20px] p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-cobalt/10 text-cobalt">
          <Ship size={16} />
        </span>
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-semibold text-ink">
            Sailings · {city(from)} ({from}) → {city(to)} ({to})
          </h3>
          <p className="text-[11px] text-subtle">{result ? `Carrier schedule · ${result.carrier} · fetched ${new Date(result.asOf).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Looking up the carrier schedule…'}</p>
        </div>
        <span className="ml-auto flex items-center gap-2">
          {result && (
            <span
              className={clsx('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', live ? 'bg-emerald/12 text-emerald' : 'bg-amber/15 text-amber')}
              title={live ? 'From the Maersk schedules API' : (result.note ?? 'Sample data')}
            >
              {live ? 'Live · Source: Maersk' : 'Sample data'}
            </span>
          )}
          <button
            onClick={() => void fetchInto(from, to)}
            disabled={loading || RUNNING.has(status)}
            aria-label="Refresh sailings"
            className="grid h-7 w-7 place-items-center rounded-lg text-subtle shadow-[inset_0_0_0_1px_var(--hud-ring)] hover:text-ink disabled:opacity-40"
          >
            {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          </button>
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2.5 max-md:grid-cols-1">
        {result && !stale
          ? result.sailings.slice(0, 3).map((s, i) => <SailingTile key={`${s.vessel}-${s.etd}`} s={s} i={i} sample={!live} />)
          : [0, 1, 2].map((i) => <div key={i} className="h-[86px] animate-pulse rounded-2xl bg-slate-900/[0.05]" />)}
        {result && !stale && !result.sailings.length && <p className="col-span-full text-[12px] text-muted">No sailings published for this lane in the next weeks.</p>}
      </div>

      {result && (
        <p className="mt-2.5 text-[11px] text-subtle">
          {live
            ? 'From Maersk’s published schedules, shown for this lane only. Booking still goes through the request below.'
            : `${result.note ?? 'Sample sailings'}. These are not real vessels or dates; add a Maersk key on the server for live schedules.`}
        </p>
      )}
    </section>
  );
}

function SailingTile({ s, i, sample }: { s: Sailing; i: number; sample: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.08 }}
      className={clsx('rounded-2xl bg-paper px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--hud-ring)]', i === 0 && 'shadow-[inset_0_0_0_1.5px_var(--color-cobalt)]')}
    >
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
        <span className="min-w-0 truncate" title={s.vessel}>
          {s.vessel}
        </span>
        {s.voyage && <span className="font-mono text-[11px] font-normal text-subtle">{s.voyage}</span>}
        {i === 0 && <span className="ml-auto shrink-0 rounded-full bg-cobalt/10 px-1.5 text-[10px] font-semibold text-cobalt">Next</span>}
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-ink">
        <CalendarClock size={12} className="shrink-0 text-subtle" />
        {sailingDay(s.etd)} → {sailingDay(s.eta)}
        <span className="num ml-auto font-semibold">{s.transitDays} d</span>
      </div>
      <div className="mt-0.5 truncate text-[11px] text-subtle">
        {s.transshipments.length ? `Via ${s.transshipments.join(', ')}` : 'Direct'}
        {s.service ? ` · ${s.service}` : ''}
        {sample ? ' · sample' : ''}
      </div>
    </motion.div>
  );
}
