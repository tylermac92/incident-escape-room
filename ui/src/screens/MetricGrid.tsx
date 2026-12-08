// The metric grid (UI-06, §9.1, §9.2, §9.5): one row per service, one column per metric family,
// with a shared time cursor, a time range, legend toggles for breakdowns, and threshold lines.
// The layout is the same in every round (§9.7); an error breakdown lists the reasons that occurred.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Sample, Service, Services, Snapshot } from "../api";
import { nearest, paths, timeWindow, yTop, type Range } from "../lib/charts";
import { describeSeries } from "../lib/summary";
import { fromAlert } from "../lib/timer";
import { fill, strings } from "../strings";
import { SERVICES, StatusChip } from "./HealthPanel";

const M = strings.metrics;
type Family = keyof typeof M.families;
type Unit = keyof typeof M.units;
type SeriesDef = { id: string; label: string; get: (s: Services) => number | null; on: boolean; reason?: true };
type Line = { kind: keyof typeof M.lines; value: number };
type ChartDef = { service: (typeof SERVICES)[number]; family: Family; unit: Unit; series: SeriesDef[];
                  lines: (snapshot: Snapshot, latest: Services) => Line[] } | { service: string; family: Family; dash: string };

const FAMILIES: Family[] = ["latency", "errors", "throughput", "queue", "pool"];
const REASONS = ["timeout", "pool_timeout", "queue_full", "downstream_timeout", "crash", "unavailable"] as const;
const COLORS = ["--oi-blue", "--oi-orange", "--oi-green", "--oi-vermillion", "--oi-sky", "--oi-purple", "--oi-yellow", "--oi-black"];

const series = (id: string, label: string, get: SeriesDef["get"], on = true): SeriesDef => ({ id, label, get, on });
const errors = (svc: keyof Services): SeriesDef[] => [
  series("total", M.series.total, (s) => s[svc].error_rate_pct),
  ...REASONS.map((r): SeriesDef => ({ ...series(r, M.series[r], (s) => (s[svc].error_rate_pct === null ? null : s[svc].errors_pct_by_reason[r] ?? 0)), reason: true })),
];
const check = (snap: Snapshot, id: string) => {
  const c = snap.health_checks.find((h) => h.id === id);
  return typeof c?.threshold === "number" ? [{ kind: "check" as const, value: c.threshold }] : [];
};
const alert = (snap: Snapshot, key: string) =>
  snap.alert_thresholds?.[key] === undefined ? [] : [{ kind: "alert" as const, value: snap.alert_thresholds[key] }];
const pool = (svc: keyof Services, name: string): SeriesDef[] => [series(name, M.series.inUse, (s) => s[svc].pool_in_use[name]?.used ?? null)];
const poolSize = (svc: keyof Services, name: string) => (_: Snapshot, latest: Services) =>
  [{ kind: "size" as const, value: latest[svc].pool_in_use[name]?.max ?? 0 }];
const queue = (svc: Service, key: string) => svc.queue_depth?.[key] ?? null;

export const CHARTS: ChartDef[] = [
  { service: "api", family: "latency", unit: "ms",
    series: [series("p50", M.series.p50, (s) => s.api.latency_p50_ms), series("p95", M.series.p95, (s) => s.api.latency_p95_ms)],
    lines: (snap) => [...check(snap, "api_latency"), ...alert(snap, "api_latency_p95_ms")] },
  { service: "api", family: "errors", unit: "pct", series: errors("api"),
    lines: (snap) => [...check(snap, "api_errors"), ...alert(snap, "api_error_rate_pct")] },
  { service: "api", family: "throughput", unit: "rps",
    series: (["read", "receipt_export", "order"] as const).map((f) => series(f, M.series[f], (s) => s.api.throughput_rps[f] ?? null)),
    lines: () => [] },
  { service: "api", family: "queue", dash: M.dash.apiQueue },
  { service: "api", family: "pool", unit: "conns", series: pool("api", "api.ledger_client"), lines: poolSize("api", "api.ledger_client") },

  { service: "worker", family: "latency", unit: "ms", series: [series("p95", M.series.attemptP95, (s) => s.worker.latency_p95_ms)],
    lines: () => [] },
  { service: "worker", family: "errors", unit: "pct", series: errors("worker"), lines: (snap) => check(snap, "worker_errors") },
  { service: "worker", family: "throughput", unit: "rps",
    series: (["attempts", "completed"] as const).map((k) => series(k, M.series[k], (s) => s.worker.throughput_rps[k] ?? null)),
    lines: () => [] },
  { service: "worker", family: "queue", unit: "msgs",
    series: [series("jobs", M.series.jobs, (s) => queue(s.worker, "jobs")),
             series("head", M.series.headAttempts, (s) => queue(s.worker, "jobs.head_attempts"), false),
             series("dlq", M.series.dlq, (s) => queue(s.worker, "jobs.dlq"), false)],
    lines: (snap) => {
      const backlog = snap.health_checks.find((h) => h.id === "jobs_backlog")?.threshold;
      return [...(typeof backlog === "object" ? [{ kind: "check" as const, value: backlog.depth }] : []), ...alert(snap, "orders_backlog")];
    } },
  { service: "worker", family: "pool", unit: "conns", series: pool("worker", "worker.ledger_client"),
    lines: poolSize("worker", "worker.ledger_client") },

  { service: "ledger", family: "latency", unit: "ms",
    series: [series("p50", M.series.p50, (s) => s.ledger.latency_p50_ms), series("p95", M.series.p95, (s) => s.ledger.latency_p95_ms)],
    lines: (snap) => check(snap, "ledger_latency") },
  { service: "ledger", family: "errors", unit: "pct", series: errors("ledger"), lines: (snap) => check(snap, "ledger_errors") },
  { service: "ledger", family: "throughput", unit: "rps",
    series: (["api.first", "api.retry", "worker.first", "worker.retry"] as const)
      .map((k) => series(k, M.series[k], (s) => s.ledger.throughput_rps[k] ?? null)),
    lines: () => [] },
  { service: "ledger", family: "queue", unit: "msgs", series: [series("requests", M.series.ledgerRequests, (s) => queue(s.ledger, "ledger.requests"))],
    lines: (snap) => [...check(snap, "ledger_requests"), { kind: "cap", value: 300 }] }, // the queue's fixed cap (§9.1)
  { service: "ledger", family: "pool", unit: "conns", series: pool("ledger", "ledger.db"),
    lines: (snap, latest) => {
      const max = latest.ledger.pool_in_use["ledger.db"]?.max ?? 0;
      const share = snap.health_checks.find((h) => h.id === "ledger_pool")?.threshold;
      return [...(typeof share === "number" ? [{ kind: "check" as const, value: share * max }] : []), { kind: "size", value: max }];
    } },
];

const show = (v: number | null) => (v === null ? "—" : String(Math.round(v * 10) / 10));
type Drawn = Extract<ChartDef, { series: SeriesDef[] }>;
const titleOf = (def: Drawn) => fill(M.chart, { service: def.service, family: M.families[def.family] });

// One sentence per series, from the samples in view (UI-07). Reasons count only once they occur.
function summaryOf(def: Drawn, series: SeriesDef[], samples: Sample[], minutes: number): string {
  return series.map((s) => describeSeries(`${titleOf(def)}, ${s.label}`, M.units[def.unit],
                                          samples.map((x) => s.get(x.services)), minutes, M.summary)).join(" ");
}
const withData = (def: Drawn, samples: Sample[]) =>
  def.series.filter((s) => !s.reason || samples.some((x) => (s.get(x.services) ?? 0) > 0));

export function MetricGrid({ snapshot, samples }: { snapshot: Snapshot; samples: Sample[] }) {
  const [range, setRange] = useState<Range>("15m");
  const [cursor, setCursor] = useState<number | null>(null);
  const [detail, setDetail] = useState<Drawn | null>(null);
  const tEnd = samples.length ? samples[samples.length - 1].t_ms : 0;
  const [from, to] = timeWindow(range, tEnd, snapshot.t0_ms);
  const visible = useMemo(() => samples.filter((s) => s.t_ms >= from), [samples, from]);
  const latest = samples.length ? samples[samples.length - 1].services : snapshot.services;
  return (
    <div className="metric-grid">
      <fieldset className="range">
        <legend>{M.range}</legend>
        {(Object.keys(M.ranges) as Range[]).map((r) => (
          <label key={r}>
            <input type="radio" name="range" checked={range === r} onChange={() => setRange(r)} /> {M.ranges[r]}
          </label>
        ))}
      </fieldset>
      <table className="grid">
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">service</span></th>
            {FAMILIES.map((f) => <th key={f} scope="col"><abbr title={M.glossary[f]}>{M.families[f]}</abbr></th>)}
          </tr>
        </thead>
        <tbody>
          {SERVICES.map((svc) => (
            <tr key={svc}>
              <th scope="row"><code>{svc}</code><br /><StatusChip status={latest[svc].status} /></th>
              {CHARTS.filter((c) => c.service === svc).map((c) => (
                <td key={c.family}>
                  {"dash" in c ? (
                    <span className="dash" title={c.dash} aria-label={c.dash}>—</span>
                  ) : (
                    <Chart def={c} samples={visible} from={from} to={to} cursor={cursor} setCursor={setCursor}
                           lines={c.lines(snapshot, latest)} open={detail === c}
                           onTable={() => setDetail(detail === c ? null : c)} />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {detail && <ChartTable def={detail} samples={visible} t0={snapshot.t0_ms} minutes={Math.round((to - from) / 60000)}
                             close={() => setDetail(null)} />}
    </div>
  );
}

// View as table (UI-07): the chart's series over the selected range, newest first, with its summary.
function ChartTable({ def, samples, t0, minutes, close }: {
  def: Drawn; samples: Sample[]; t0: number | null; minutes: number; close: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [def]);
  const series = withData(def, samples);
  return (
    <section className="chart-table" id="chart-table" aria-labelledby="chart-table-heading">
      <h3 id="chart-table-heading" ref={heading} tabIndex={-1}>{titleOf(def)} ({M.units[def.unit]})</h3>
      <p>{summaryOf(def, series, samples, minutes)}</p>
      <div className="table-scroll" tabIndex={0} aria-label={titleOf(def)}>
        <table>
          <thead>
            <tr><th scope="col">{M.detail.time}</th>{series.map((s) => <th key={s.id} scope="col">{s.label}</th>)}</tr>
          </thead>
          <tbody>
            {[...samples].reverse().map((x) => (
              <tr key={x.t_ms}>
                <th scope="row">{fromAlert(x.t_ms, t0)}</th>
                {series.map((s) => <td key={s.id}>{show(s.get(x.services))}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={close}>{M.detail.close}</button>
    </section>
  );
}

const W = 160;
const H = 96;

function Chart({ def, samples, from, to, cursor, setCursor, lines, open, onTable }: {
  def: Drawn; samples: Sample[]; from: number; to: number;
  cursor: number | null; setCursor: (t: number | null) => void; lines: Line[]; open: boolean; onTable: () => void;
}) {
  const [on, setOn] = useState(() => Object.fromEntries(def.series.map((s) => [s.id, s.on])));
  const [byReason, setByReason] = useState(false);
  const base = def.series.filter((s) => !s.reason);
  const reasons = byReason ? def.series.filter((s) => s.reason && samples.some((x) => (s.get(x.services) ?? 0) > 0)) : [];
  const shown = [...base.filter((s) => on[s.id]), ...reasons];
  const values = shown.flatMap((s) => samples.map((x) => s.get(x.services)).filter((v): v is number => v !== null));
  const top = yTop(values, lines.map((l) => l.value));
  const at = samples.length ? samples[nearest(samples.map((s) => s.t_ms), cursor ?? to)] : null;
  const { x, y } = scales(from, to, top);
  const title = titleOf(def);
  const summaryId = `summary-${def.service}-${def.family}`;
  const swatch = (s: SeriesDef) => {
    const i = def.series.indexOf(s);
    return (
      <svg width="14" height="8" aria-hidden="true">
        <line x1="0" x2="14" y1="4" y2="4" style={{ stroke: `var(${COLORS[i % COLORS.length]})` }} strokeWidth="2.5"
              strokeDasharray={i % 2 ? "4 2" : undefined} />
      </svg>
    );
  };
  const value = (s: SeriesDef) => <span className="legend-value">{at ? show(s.get(at.services)) : "—"}</span>;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} aria-describedby={summaryId}
           onMouseMove={(e) => {
             const box = e.currentTarget.getBoundingClientRect();
             setCursor(from + ((e.clientX - box.left) / box.width) * (to - from));
           }}
           onMouseLeave={() => setCursor(null)}>
        <rect width={W} height={H} className="chart-bg" />
        {lines.filter((l) => l.value <= top).map((l) => (
          <line key={l.kind} x1={0} x2={W} y1={y(l.value)} y2={y(l.value)} className={`threshold threshold-${l.kind}`} />
        ))}
        <Lines def={def} shown={shown} samples={samples} from={from} to={to} top={top} />
        {cursor !== null && at && <line x1={x(at.t_ms)} x2={x(at.t_ms)} y1={0} y2={H} className="cursor" />}
      </svg>
      <figcaption className="legend">
        {base.map((s) => (
          <button key={s.id} type="button" aria-pressed={on[s.id]} className="legend-item"
                  title={fill(strings.metrics.toggle, { series: s.label })}
                  onClick={() => setOn({ ...on, [s.id]: !on[s.id] })}>
            {swatch(s)}{s.label} {value(s)}
          </button>
        ))}
        {def.series.some((s) => s.reason) && (
          <button type="button" aria-pressed={byReason} className="legend-item group-toggle" onClick={() => setByReason(!byReason)}>
            <span aria-hidden="true">{byReason ? "− " : "+ "}</span>{strings.metrics.byReason}
          </button>
        )}
        {reasons.map((s) => <span key={s.id} className="legend-item">{swatch(s)}{s.label} {value(s)}</span>)}
        {lines.map((l) => (
          <span key={l.kind} className="legend-item line-key">
            <svg width="14" height="8" aria-hidden="true"><line x1="0" x2="14" y1="4" y2="4" className={`threshold threshold-${l.kind}`} /></svg>
            {strings.metrics.lines[l.kind]} {show(l.value)}
          </span>
        ))}
        <span className="unit">{strings.metrics.units[def.unit]}</span>
        <button type="button" className="legend-item table-toggle" aria-expanded={open} aria-controls="chart-table"
                onClick={onTable}>
          {M.table}
        </button>
      </figcaption>
      <p id={summaryId} className="sr-only">{summaryOf(def, shown, samples, Math.round((to - from) / 60000))}</p>
    </figure>
  );
}

function scales(from: number, to: number, top: number) {
  return { x: (t: number) => ((t - from) / Math.max(1, to - from)) * W, y: (v: number) => H - (v / top) * H };
}

// The series paths change once a second, not with the cursor: memoized so hovering stays cheap.
const Lines = memo(function Lines({ def, shown, samples, from, to, top }: {
  def: Drawn; shown: SeriesDef[]; samples: Sample[]; from: number; to: number; top: number;
}) {
  const { x, y } = scales(from, to, top);
  return shown.map((s) => {
    const i = def.series.indexOf(s);
    const d = paths(samples.map((p) => ({ t: p.t_ms, v: s.get(p.services) })), x, y);
    return <path key={s.id} d={d} className="series" style={{ stroke: `var(${COLORS[i % COLORS.length]})` }}
                 strokeDasharray={i % 2 ? "4 2" : undefined} />;
  });
}, (a, b) => a.samples === b.samples && a.from === b.from && a.to === b.to && a.top === b.top
           && a.shown.length === b.shown.length && a.shown.every((s, i) => s === b.shown[i]));
