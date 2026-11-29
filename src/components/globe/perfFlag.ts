/** `?perf=1` shows frame rate and renderer.info, to check the 55 fps target on a real GPU. */
export const PERF = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('perf') === '1';
