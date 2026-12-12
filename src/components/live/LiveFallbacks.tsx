/**
 * What a live view shows while it loads or when it cannot draw. Imported by the app shell,
 * so it stays free of three.js: the loading screen is up the moment a view is opened,
 * before its code has even arrived.
 */
import { Component, useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Gauge, RotateCcw, TriangleAlert } from 'lucide-react';

import { LIVE_BY_ID } from '@/data/liveViews';
import { useShipment } from '@/store/shipment';
import { gpuName, QUALITY, useLiveGfx } from './gfx';

export type LivePhase = 'code' | 'scene' | 'shaders' | 'first' | 'ready';

const STEPS: { phase: LivePhase; label: (road: boolean) => string }[] = [
  { phase: 'code', label: () => 'Loading the scene' },
  { phase: 'scene', label: (road) => (road ? 'Building the road, traffic and terrain' : 'Building the terminal, ship and cranes') },
  { phase: 'shaders', label: () => 'Compiling shaders for this GPU' },
  { phase: 'first', label: () => 'Drawing the first frame' },
];
const ORDER: LivePhase[] = ['code', 'scene', 'shaders', 'first', 'ready'];

const FRAME = 'fixed inset-y-0 right-0 left-[var(--rail)] z-[61] transition-[left] duration-300';

/** Full-screen loading card over the live view's area, with the steps it is on. */
export function LiveLoading({ phase = 'code' }: { phase?: LivePhase }) {
  const id = useShipment((s) => s.live);
  const exit = useShipment((s) => s.exitLive);
  const quality = useLiveGfx((s) => s.quality);
  const pick = useLiveGfx((s) => s.pick);
  const view = id ? LIVE_BY_ID[id] : null;
  // After a while, offer the lighter graphics level in case this GPU is struggling.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 15000);
    return () => window.clearTimeout(t);
  }, []);
  if (!view) return null;
  const at = ORDER.indexOf(phase);
  const road = view.kind === 'road';
  return (
    <div className={`${FRAME} flex items-center justify-center bg-[radial-gradient(120%_90%_at_50%_0%,#13213b_0%,#070b15_60%)]`} role="status" aria-live="polite">
      <button
        onClick={exit}
        className="absolute top-4 left-4 flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-[rgb(10_14_26/0.78)] px-3 text-[13px] font-semibold text-white transition-colors hover:bg-[rgb(20_26_42/0.9)]"
      >
        <ArrowLeft size={15} aria-hidden /> Back <kbd className="ml-1 rounded-md bg-white/10 px-1.5 py-px font-mono text-[10.5px] text-white/60">Esc</kbd>
      </button>
      <div className="w-[380px] max-w-[calc(100%-32px)]">
        <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-[#e8b54a] uppercase">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#e8b54a]" /> Opening live view {view.code && <span className="text-white/45">· {view.code}</span>}
        </div>
        <div className="mt-1 text-[22px] leading-tight font-semibold text-white">{view.name}</div>
        <div className="text-[13px] text-white/55">{view.sub}</div>
        <ol className="mt-5 space-y-2.5">
          {STEPS.map((s, i) => {
            const state = i < at ? 'done' : i === at ? 'now' : 'todo';
            return (
              <li key={s.phase} className={`flex items-center gap-2.5 text-[13px] ${state === 'todo' ? 'text-white/35' : 'text-white/85'}`}>
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    state === 'done' ? 'border-[#e8b54a] bg-[#e8b54a]' : state === 'now' ? 'animate-spin border-[#e8b54a] border-t-transparent' : 'border-white/20'
                  }`}
                  aria-hidden
                >
                  {state === 'done' && <span className="h-1.5 w-1.5 rounded-full bg-[#1a1406]" />}
                </span>
                {s.label(road)}
              </li>
            );
          })}
        </ol>
        <div className="mt-5 h-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-[#e8b54a] transition-[width] duration-500" style={{ width: `${Math.max(8, (at / (ORDER.length - 1)) * 100)}%` }} />
        </div>
        <p className="mt-3 font-mono text-[10.5px] text-white/40">
          {QUALITY[quality].label} graphics{gpuName() && ` · ${gpuName()}`}
        </p>
        {slow && quality !== 'fast' && (
          <button
            onClick={() => pick('fast')}
            className="mt-3 flex h-8 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-[12px] font-semibold text-white/85 transition-colors hover:bg-white/10"
          >
            <Gauge size={13} aria-hidden /> Taking a while? Use Fast graphics
          </button>
        )}
      </div>
    </div>
  );
}

/** The card shown when a live view cannot draw: what happened, and a way on. */
export function LiveFailure({ title, body, detail, onRetry, retryLabel = 'Try again' }: { title: string; body: string; detail?: string; onRetry: () => void; retryLabel?: string }) {
  const exit = useShipment((s) => s.exitLive);
  return (
    <div className={`${FRAME} flex items-center justify-center bg-[#070b15]`}>
      <div role="alert" className="w-[420px] max-w-[calc(100%-32px)] rounded-2xl border border-white/10 bg-[rgb(14_20_36/0.95)] p-5">
        <div className="flex items-center gap-2 text-[15px] font-semibold text-white">
          <TriangleAlert size={17} className="text-[#fbbf24]" aria-hidden /> {title}
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-white/70">{body}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            onClick={onRetry}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-[#e8b54a] px-3.5 text-[12.5px] font-semibold text-[#1a1406] transition-transform active:scale-[0.98]"
          >
            <RotateCcw size={13} aria-hidden /> {retryLabel}
          </button>
          <button onClick={exit} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-white/80 hover:bg-white/10">
            <ArrowLeft size={13} aria-hidden /> Back
          </button>
        </div>
        <p className="mt-4 font-mono text-[10.5px] break-words text-white/40">
          {detail}
          {gpuName() && ` · ${gpuName()}`}
        </p>
      </div>
    </div>
  );
}

function isChunkError(msg: string) {
  return /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically|ChunkLoadError/i.test(msg);
}

/**
 * Around the live view: an error anywhere inside it (its code failing to download, the
 * browser refusing another WebGL context, a scene that throws) becomes a card with a way
 * on, instead of taking the whole app down to a blank page.
 */
export class LiveBoundary extends Component<{ children: ReactNode; resetKey: string | null }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message || error.name : String(error) };
  }
  componentDidCatch(error: unknown) {
    console.error('Live view failed:', error);
  }
  componentDidUpdate(prev: { resetKey: string | null }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!this.props.resetKey) return null;
    const chunk = isChunkError(error);
    const noGl = /webgl|context/i.test(error);
    return (
      <LiveFailure
        title={chunk ? 'The live view did not download' : noGl ? 'This browser could not start the 3D view' : 'The live view hit an error'}
        body={
          chunk
            ? 'Its code did not arrive, usually because the dev server restarted or the connection dropped. Reloading the page fetches it again.'
            : noGl
              ? 'WebGL 2 is off or out of contexts. Turn on hardware acceleration in the browser settings, close other 3D tabs, then try again.'
              : 'Trying again starts it on the lightest graphics level, which works on most machines.'
        }
        detail={error.slice(0, 220)}
        retryLabel={chunk ? 'Reload page' : 'Try again'}
        onRetry={() => {
          if (chunk) {
            window.location.reload();
            return;
          }
          const g = useLiveGfx.getState();
          if (!g.stepDown('The view hit an error.', 'fast')) g.retry();
          this.setState({ error: null });
        }}
      />
    );
  }
}
