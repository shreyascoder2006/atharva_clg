/**
 * Which Control Tower stage is rendered.
 *
 * - `dark`: the photoreal orbital stage (deep-space backdrop, day/night Earth, dark glass HUD).
 * - `light`: the classic porcelain studio globe the platform shipped with.
 *
 * `?globe=classic` always renders the light stage, so before and after can be compared
 * live. `?globe=orbital` forces the dark stage. The six dashboards are light either way.
 */
export type Stage = 'dark' | 'light';

/** The photoreal orbital stage is the default; `?globe=classic` brings back the porcelain globe. */
const DEFAULT_STAGE: Stage = 'dark';

function readStage(): Stage {
  if (typeof window === 'undefined') return DEFAULT_STAGE;
  const g = new URLSearchParams(window.location.search).get('globe');
  if (g === 'classic') return 'light';
  if (g === 'orbital') return 'dark';
  return DEFAULT_STAGE;
}

/** Read once at load: the stage never changes while the app is running. */
export const STAGE: Stage = readStage();
export const DARK_STAGE = STAGE === 'dark';
