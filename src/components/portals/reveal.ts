/**
 * Ref callback for a block that appears with the partner's reply: scrolls it into view
 * inside the portal, so the reply is seen without anyone scrolling. Give the block a
 * scroll-mb-* class so it clears the portal's sticky action bar.
 */
export function reveal(el: HTMLElement | null) {
  if (!el) return;
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  setTimeout(() => el.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' }), 120);
}
