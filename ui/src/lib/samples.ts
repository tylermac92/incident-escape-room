// Metric history for the charts: 1 s samples in time order, one per t_ms, at most 15 minutes (§8.5).
export const MAX_SAMPLES = 900;

export function mergeSamples<T extends { t_ms: number }>(have: T[], incoming: T[], max = MAX_SAMPLES): T[] {
  const byTime = new Map<number, T>();
  for (const sample of [...have, ...incoming]) byTime.set(sample.t_ms, sample);
  return [...byTime.values()].sort((a, b) => a.t_ms - b.t_ms).slice(-max);
}

// Reconnect delays for the stream: 0.5 s doubling to 8 s (UI-01, UI-15).
export function backoffMs(attempt: number): number {
  return Math.min(500 * 2 ** attempt, 8000);
}
