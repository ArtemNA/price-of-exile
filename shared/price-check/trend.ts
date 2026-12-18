/** A week's change as the price block shows it: which way, how much, and the small area chart. */
export interface TrendView {
  forecast: 'up' | 'down' | 'const';
  text: string;
  path: { line: string; area: string };
}

export function trendView(trend: { graph: Array<number | null>; change: number } | null | undefined): TrendView | null {
  if (!trend) return null;
  const rounded = Math.round(Math.abs(trend.change));
  const forecast = rounded === 0 ? 'const' : trend.change > 0 ? 'up' : 'down';
  return { forecast, text: `${rounded} %`, path: trendPaths(trend.graph) };
}

/** APT's 3 × 2 rem area chart: a smooth line, the fill below, a little air above and below. */
export function trendPaths(graph: Array<number | null>): { line: string; area: string } {
  const points = graph.filter((p): p is number => p != null);
  if (!points.length) return { line: '', area: '' };
  const mean = points.reduce((a, b) => a + b, 0) / points.length;
  const spread = Math.sqrt(points.map((x) => (x - mean) ** 2).reduce((a, b) => a + b, 0) / Math.max(1, points.length - 1));
  const lo = Math.min(...points) - (spread || 1);
  const hi = Math.max(...points) + (spread || 1);
  const W = 48;
  const H = 32;
  const xy = points.map((p, i) => [points.length > 1 ? (i / (points.length - 1)) * W : 0, H - ((p - lo) / (hi - lo)) * H]);
  const r = (n: number) => Math.round(n * 10) / 10;
  let line = `M${r(xy[0][0])},${r(xy[0][1])}`;
  for (let i = 1; i < xy.length; i++) {
    // Catmull-Rom → Bézier: the "smooth" curve of ApexCharts.
    const p0 = xy[Math.max(0, i - 2)];
    const p1 = xy[i - 1];
    const p2 = xy[i];
    const p3 = xy[Math.min(xy.length - 1, i + 1)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    line += ` C${r(c1[0])},${r(c1[1])} ${r(c2[0])},${r(c2[1])} ${r(p2[0])},${r(p2[1])}`;
  }
  return { line, area: `${line} L${W},${H} L0,${H} Z` };
}
