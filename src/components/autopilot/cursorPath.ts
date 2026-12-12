/** Points along a quadratic Bézier from a to b, bowed to one side, for the ghost cursor's move. */
export function bezierPath(a: { x: number; y: number }, b: { x: number; y: number }, n = 14) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bow = Math.min(120, len * 0.22);
  // Control point: the midpoint pushed perpendicular to the line.
  const cx = (a.x + b.x) / 2 - (dy / len) * bow;
  const cy = (a.y + b.y) / 2 + (dx / len) * bow;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    xs.push(u * u * a.x + 2 * u * t * cx + t * t * b.x);
    ys.push(u * u * a.y + 2 * u * t * cy + t * t * b.y);
  }
  return { xs, ys };
}
