// The tool drawer (UI-04): Actions, Recent changes, Config and the Action log. Looking is free:
// the evidence tabs only read the snapshot (§10.1).
import { useState } from "react";
import type { CatalogEntry, Config, Snapshot } from "../api";
import { fromAlert } from "../lib/timer";
import { fill, strings } from "../strings";
import { ActionsPanel, targetText, valueText } from "./ActionsPanel";

const S = strings.console;
const TABS = ["actions", "changes", "config", "log"] as const;

export function Drawer({ snapshot, catalog, patch }: {
  snapshot: Snapshot; catalog: CatalogEntry[] | null; patch: (v: Partial<Snapshot>) => void;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("actions");
  return (
    <section className="drawer" aria-label={S.drawer.label}>
      <div role="tablist" aria-label={S.drawer.label}>
        {TABS.map((t) => (
          <button key={t} role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls={`panel-${t}`}
                  onClick={() => setTab(t)}>
            {S.drawer[t]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="drawer-panel">
        {tab === "actions" ? <ActionsPanel snapshot={snapshot} catalog={catalog} patch={patch} />
          : tab === "changes" ? <RecentChanges snapshot={snapshot} />
          : tab === "config" ? <ConfigPanel config={snapshot.config} />
          : <ActionLog snapshot={snapshot} catalog={catalog} />}
      </div>
    </section>
  );
}

// Recent changes (UI-08, §9.4, SCN-07): what changed lately, timed from the alert. Never a cause.
function RecentChanges({ snapshot }: { snapshot: Snapshot }) {
  const C = strings.changes;
  if (snapshot.recent_changes.length === 0) return <p className="muted">{C.none}</p>;
  return (
    <table className="plain">
      <thead><tr><th scope="col">{C.time}</th><th scope="col">{C.change}</th></tr></thead>
      <tbody>
        {snapshot.recent_changes.map((c) => (
          <tr key={`${c.t_ms}-${c.text}`}>
            <td>{c.t_ms < 0 ? C.yesterday : fromAlert(c.t_ms, snapshot.t0_ms)}</td>
            <td>{c.text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Config (UI-08, §9.4): the settings actions can change, read-only. It follows the snapshot, so it
// updates when an action takes effect.
function ConfigPanel({ config }: { config: Config }) {
  const C = strings.config;
  const group = (title: string, values: Record<string, unknown>, text: (v: unknown) => string) => (
    <div className="config-group">
      <h3>{title}</h3>
      <dl>
        {Object.entries(values).map(([k, v]) => (
          <div key={k}><dt><code>{k}</code></dt><dd>{text(v)}</dd></div>
        ))}
      </dl>
    </div>
  );
  return (
    <>
      <p className="muted">{C.note}</p>
      <div className="config">
        {group(C.flags, config.flags, (v) => (v ? C.on : C.off))}
        {group(C.retry, config.retry_policy, String)}
        {group(C.timeouts, config.timeout_ms, (v) => fill(C.ms, { value: String(v) }))}
        {group(C.pools, config.pool_size, (v) => fill(C.conns, { value: String(v) }))}
        {group(C.caps, config.queue_cap, (v) => fill(C.msgs, { value: String(v) }))}
      </div>
    </>
  );
}

// The Action log (UI-10): every action and rejected attempt, oldest first.
function ActionLog({ snapshot, catalog }: { snapshot: Snapshot; catalog: CatalogEntry[] | null }) {
  const L = strings.actions.log;
  if (snapshot.actions.length === 0) return <p className="muted">{L.none}</p>;
  const label = (type: string) => catalog?.find((c) => c.type === type)?.label ?? type;
  return (
    <table className="plain">
      <thead>
        <tr>{[L.time, L.action, L.target, L.cost, L.status].map((h) => <th key={h} scope="col">{h}</th>)}</tr>
      </thead>
      <tbody>
        {snapshot.actions.map((a) => (
          <tr key={a.id}>
            <td>{fromAlert(a.submitted_at_ms, snapshot.t0_ms)}</td>
            <td>{label(a.type)}</td>
            <td><code>{targetText(a.target)}</code>{Object.values(a.params).map((v) => ` · ${valueText(v as boolean | string)}`)}</td>
            <td>{a.cost ?? "—"}</td>
            <td>{a.status === "rejected" ? fill(L.rejectedBecause, { reason: a.reject_reason ?? "" }) : L.statuses[a.status]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
