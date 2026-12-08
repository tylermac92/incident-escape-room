// Pure helpers for the metric charts (UI-06): the time window, the y range, and SVG paths.
export type Range = "5m" | "15m" | "alert";

export function timeWindow(range: Range, tEnd: number, t0: number | null): [number, number] {
  if (range === "alert" && t0 !== null) return [Math.min(t0, tEnd - 1000), tEnd];
  return [tEnd - (range === "5m" ? 300_000 : 900_000), tEnd];
}

// The top of the y axis: the data, or the nearest threshold if the data sits below it, with headroom.
// Higher thresholds are left off the chart rather than squash the data (e.g. 1000 ms over 100 ms).
export function yTop(values: number[], thresholds: number[]): number {
  const data = Math.max(0, ...values);
  const near = thresholds.filter((t) => t > data).sort((a, b) => a - b)[0];
  return Math.max(data, near ?? 0, 1e-9) * 1.15;
}

// "M x y L x y …" for each run of samples with a value; a missing value (no requests) breaks the line.
export function paths(points: { t: number; v: number | null }[], x: (t: number) => number, y: (v: number) => number): string {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (p.v === null) { pen = false; continue; }
    d += `${pen ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`;
    pen = true;
  }
  return d;
}

// Index of the sample closest to t, in a list sorted by t.
export function nearest(ts: number[], t: number): number {
  let lo = 0;
  let hi = ts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ts[mid] < t) lo = mid + 1; else hi = mid;
  }
  return lo > 0 && t - ts[lo - 1] < ts[lo] - t ? lo - 1 : lo;
}
