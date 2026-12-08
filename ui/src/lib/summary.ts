// Text alternatives for the charts (UI-07, §9.5): built only from the values the chart shows.
export type SummaryTemplates = { series: string; none: string; rising: string; falling: string; steady: string };

const round = (n: number) => String(Math.round(n * 10) / 10);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

// Compare the first and last fifth of the window: a change of 20% or more is a trend.
export function trend(values: number[]): "rising" | "falling" | "steady" {
  if (values.length < 5) return "steady";
  const k = Math.floor(values.length / 5);
  const head = mean(values.slice(0, k));
  const tail = mean(values.slice(-k));
  if (Math.abs(tail - head) < 0.2 * Math.max(Math.abs(head), Math.abs(tail)) || tail === head) return "steady";
  return tail > head ? "rising" : "falling";
}

export function describeSeries(name: string, unit: string, values: (number | null)[], minutes: number,
                               t: SummaryTemplates): string {
  const xs = values.filter((v): v is number => v !== null);
  const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");
  if (xs.length === 0) return fill(t.none, { name, minutes: String(minutes) });
  return fill(t.series, {
    name, unit, minutes: String(minutes), now: round(xs[xs.length - 1]),
    low: round(Math.min(...xs)), high: round(Math.max(...xs)), trend: t[trend(xs)],
  });
}
