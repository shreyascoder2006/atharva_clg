import { Component, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import { RotateCcw, TriangleAlert } from 'lucide-react';

/**
 * Keeps a graphics failure from looking like an empty screen.
 *
 * WebGL can fail in three ways the rest of the app never sees: the browser cannot create a
 * context at all, the driver resets and takes the context with it (laptops switching GPUs,
 * waking from sleep, a GPU timeout), or a shader will not compile on that driver. Each one
 * used to leave a blank stage with the HUD floating over it. Now the stage says what
 * happened and offers to start the globe again.
 */
type Failure = { kind: 'unsupported' | 'lost' | 'shader'; detail: string };

let failure: Failure | null = null;
let gpu = '';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

function report(f: Failure | null) {
  // The first failure is the cause; later ones are usually its consequences.
  if (f && failure) return;
  failure = f;
  emit();
}

function useFailure() {
  return useSyncExternalStore(subscribe, () => failure);
}

/** Inside the Canvas: watches the context and the shader compiler. */
export function GlobeHealthProbe() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const ctx = gl.getContext();
    gpu = String(ctx.getParameter(ctx.RENDERER) ?? '');
    const canvas = gl.domElement;
    const onLost = (e: Event) => {
      // Ask the browser to restore the context rather than abandon it.
      e.preventDefault();
      report({
        kind: 'lost',
        detail: 'The graphics driver reset the 3D context.',
      });
    };
    const onRestored = () => {
      if (failure?.kind === 'lost') report(null);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    gl.debug.onShaderError = (g, program, vs, fs) => {
      const log = [g.getProgramInfoLog(program), g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)].filter(Boolean).join('\n').trim();
      console.error('Globe shader failed to compile on this GPU:', log);
      report({
        kind: 'shader',
        detail: log.split('\n')[0]?.slice(0, 160) || 'A shader failed to compile.',
      });
    };
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      gl.debug.onShaderError = null;
    };
  }, [gl]);
  return null;
}

/** Around the Canvas: a context that cannot be created no longer takes the app down. */
export class GlobeBoundary extends Component<{ children: ReactNode; resetKey: number }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    report({ kind: 'unsupported', detail: msg.slice(0, 160) });
  }
  componentDidUpdate(prev: { resetKey: number }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const COPY: Record<Failure['kind'], { title: string; body: string }> = {
  lost: {
    title: 'The globe stopped drawing',
    body: 'Your graphics driver reset. This happens on some laptops with two GPUs, or after the computer wakes from sleep. Everything else on the page still works.',
  },
  shader: {
    title: 'The globe could not draw on this GPU',
    body: 'One of its shaders did not compile on this graphics driver. Reloading usually fixes it; if it does not, try the classic globe.',
  },
  unsupported: {
    title: 'This browser cannot draw the 3D globe',
    body: 'WebGL 2 is turned off or unavailable here. Turn on hardware acceleration in the browser settings, or open the page in a current Chrome, Edge, Safari or Firefox.',
  },
};

/** Over the stage: what happened and a way back. */
export function GlobeNotice({ onReload }: { onReload: () => void }) {
  const f = useFailure();
  if (!f) return null;
  const copy = COPY[f.kind];
  const classic = new URLSearchParams(window.location.search).get('globe') === 'classic';
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center p-6">
      <div role="alert" className="glass-strong pointer-events-auto w-[380px] max-w-full rounded-2xl p-4">
        <div className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
          <TriangleAlert size={16} className="text-amber" aria-hidden />
          {copy.title}
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{copy.body}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              report(null);
              onReload();
            }}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-cobalt px-3 text-[12px] font-semibold text-white transition-transform active:scale-[0.98]"
          >
            <RotateCcw size={13} aria-hidden /> Reload globe
          </button>
          {!classic && f.kind !== 'unsupported' && (
            <a href="?globe=classic" className="flex h-8 items-center rounded-lg px-3 text-[12px] font-semibold text-cobalt hover:bg-cobalt/10">
              Use the classic globe
            </a>
          )}
        </div>
        <p className="num mt-3 text-[10.5px] break-words text-muted">
          {f.detail}
          {gpu && ` · ${gpu}`}
        </p>
      </div>
    </div>
  );
}
