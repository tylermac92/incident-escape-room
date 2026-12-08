// Health-check values as text (§9.3). Templates come in from the strings file, so this stays pure.
type Value = number | string | { depth: number; slope: number };
export type CheckLike = { id: string; value: Value; threshold: Value };
export type Templates = Record<"pct" | "ms" | "status" | "share" | "count" | "backlog", string>;

const KIND: Record<string, keyof Templates> = {
  api_errors: "pct", worker_errors: "pct", ledger_errors: "pct", api_latency: "ms", ledger_latency: "ms",
  worker_status: "status", ledger_pool: "share", ledger_retry_share: "share", ledger_requests: "count",
  jobs_backlog: "backlog",
};

const fmt = (n: number) => String(Math.round(n * 10) / 10);

export function describeCheck(check: CheckLike, t: Templates): string {
  const kind = KIND[check.id];
  const fill = (template: string, values: Record<string, string>) =>
    template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");
  if (kind === "backlog") {
    const v = check.value as { depth: number; slope: number };
    const limit = check.threshold as { depth: number; slope: number };
    return fill(t.backlog, { depth: String(v.depth), slope: `${v.slope > 0 ? "+" : ""}${fmt(v.slope)}`,
                             threshold: String(limit.depth) });
  }
  const scale = kind === "share" ? 100 : 1; // shares arrive as fractions
  const show = (x: Value) => (typeof x === "number" ? fmt(x * scale) : String(x));
  return fill(t[kind ?? "status"], { value: show(check.value), threshold: show(check.threshold) });
}
