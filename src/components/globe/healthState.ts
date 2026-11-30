/**
 * What went wrong with the globe's graphics, if anything (see GlobeHealth.tsx). A tiny
 * external store so the canvas, the post-processing guard and the notice can share it.
 */
export type FailureKind = 'unsupported' | 'lost' | 'shader' | 'black';
export interface Failure {
  kind: FailureKind;
  detail: string;
}

let failure: Failure | null = null;
let gpu = '';
const listeners = new Set<() => void>();

export const globeHealth = {
  failure: () => failure,
  gpu: () => gpu,
  setGpu(name: string) {
    gpu = name;
  },
  /** The first failure is the cause; later ones are usually its consequences. */
  report(f: Failure | null) {
    if (f && failure) return;
    failure = f;
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};
