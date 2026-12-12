/**
 * A small least-recently-used cache for the expensive, deterministic parts of a live view:
 * terrain height fields and painted ground maps, tree scatters, the road and port builds.
 *
 * Every one of them depends only on the view, so building them once per page is enough.
 * Reopening a view, or changing its graphics level (which rebuilds the canvas), then costs
 * nothing instead of seconds of noise evaluation on the main thread.
 *
 * Plain module, no three.js.
 */
const store = new Map<string, unknown>();
const LIMIT = 48;

export function cached<T>(key: string, build: () => T): T {
  if (store.has(key)) {
    const v = store.get(key) as T;
    // Refresh its place: most recently used last.
    store.delete(key);
    store.set(key, v);
    return v;
  }
  const v = build();
  store.set(key, v);
  while (store.size > LIMIT) store.delete(store.keys().next().value as string);
  return v;
}

/** Whether a key is already built, so a caller can skip a loading step it would not need. */
export function isCached(key: string) {
  return store.has(key);
}
