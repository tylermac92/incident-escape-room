// The Actions tab (UI-10, §10.1, §9.9 screen 4): the catalog with enumerated targets and params only
// (SR-7), a confirmation for costly actions, and rejections shown inline with the server's message.
import { useRef, useState } from "react";
import { api, ApiError, type CatalogEntry, type Snapshot } from "../api";
import { needsConfirm, readConfirmAll, requestId, writeConfirmAll } from "../lib/actions";
import { fill, strings } from "../strings";
import { ConfirmDialog } from "./ConfirmDialog";

const A = strings.actions;
const storage = () => window.localStorage;
export const valueText = (v: boolean | string) => A.values[String(v) as keyof typeof A.values] ?? String(v);
export const targetText = (t: string | null) => (t === null ? A.everything : t);
const costText = (cost: number) => fill(cost === 1 ? A.cost : A.costs, { cost });

export function ActionsPanel({ snapshot, catalog, patch }: {
  snapshot: Snapshot; catalog: CatalogEntry[] | null; patch: (v: Partial<Snapshot>) => void;
}) {
  const [confirmAll, setConfirmAll] = useState(() => readConfirmAll(storage));
  if (catalog === null) return <p className="muted">{A.loading}</p>;
  return (
    <>
      <label className="confirm-all">
        <input type="checkbox" checked={confirmAll}
               onChange={(e) => { setConfirmAll(e.target.checked); writeConfirmAll(e.target.checked, storage); }} />
        {" "}{A.confirmAll} <span className="muted">— {A.confirmAllHint}</span>
      </label>
      {snapshot.state !== "ACTIVE" && <p className="muted">{A.onlyActive}</p>}
      <ul className="actions">
        {catalog.map((entry) => (
          <ActionCard key={entry.type} entry={entry} snapshot={snapshot} confirmAll={confirmAll} patch={patch} />
        ))}
      </ul>
    </>
  );
}

function ActionCard({ entry, snapshot, confirmAll, patch }: {
  entry: CatalogEntry; snapshot: Snapshot; confirmAll: boolean; patch: (v: Partial<Snapshot>) => void;
}) {
  const [target, setTarget] = useState(entry.targets[0]);
  const [params, setParams] = useState(() => Object.fromEntries(Object.entries(entry.params).map(([k, vs]) => [k, vs[0]])));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id per intended action: a double click or a retry after a lost response sends it again, so
  // the controller answers once and charges once (§12.4). A server answer or a new choice ends it.
  const pendingId = useRef<string | null>(null);
  const choose = (apply: () => void) => { pendingId.current = null; setError(null); apply(); };

  const send = async () => {
    setConfirming(false);
    setBusy(true);
    setError(null);
    pendingId.current ??= requestId();
    try {
      const { action, budget_remaining } = await api.act(snapshot.id, {
        client_request_id: pendingId.current, type: entry.type, target, params });
      pendingId.current = null;
      if (!snapshot.actions.some((a) => a.id === action.id)) patch({ budget_remaining, actions: [...snapshot.actions, action] });
    } catch (e) {
      if (e instanceof ApiError && e.status !== 0 && e.code !== "unreachable") pendingId.current = null;
      setError(e instanceof Error ? e.message : strings.errors.unreachable);
    }
    setBusy(false);
  };
  const run = () => (needsConfirm(entry.cost, confirmAll) ? setConfirming(true) : void send());
  const id = `action-${entry.type}`;
  const after = snapshot.budget_remaining - entry.cost;
  return (
    <li className="action-card" aria-labelledby={`${id}-label`}>
      <div className="action-head">
        <strong id={`${id}-label`}>{entry.label}</strong>
        <span className="action-cost">{costText(entry.cost)}</span>
      </div>
      <p className="small">{entry.description} ({fill(A.delay, { delay: entry.delay_s })})</p>
      <div className="action-controls">
        {entry.targets.length > 1 && (
          <label>
            {A.target}{" "}
            <select value={target ?? ""} onChange={(e) => choose(() => setTarget(e.target.value))}>
              {entry.targets.map((t) => <option key={t} value={t ?? ""}>{targetText(t)}</option>)}
            </select>
          </label>
        )}
        {Object.entries(entry.params).map(([name, values]) => (
          <label key={name}>
            {A.params[name as keyof typeof A.params] ?? name}{" "}
            <select value={String(params[name])}
                    onChange={(e) => choose(() => setParams({ ...params, [name]: values.find((v) => String(v) === e.target.value)! }))}>
              {values.map((v) => <option key={String(v)} value={String(v)}>{valueText(v)}</option>)}
            </select>
          </label>
        ))}
        <button type="button" disabled={busy || snapshot.state !== "ACTIVE"} onClick={run} aria-describedby={error ? `${id}-error` : undefined}>
          {busy ? A.running : A.run}
        </button>
      </div>
      {error && <p className="inline-error" id={`${id}-error`} role="alert">{error}</p>}
      {confirming && (
        <ConfirmDialog title={entry.label} confirmLabel={A.dialog.confirm} cancelLabel={A.dialog.cancel}
                       onConfirm={send} onCancel={() => setConfirming(false)}>
          <dl className="confirm-facts">
            <div><dt>{A.dialog.target}</dt><dd><code>{target === null ? "sim" : `sim/${target}`}</code>
              {target === null && ` (${A.everything})`}{Object.values(params).map((v) => ` · ${valueText(v)}`)}</dd></div>
            <div><dt>{A.dialog.cost}</dt><dd>{costText(entry.cost)}</dd></div>
            <div><dt>{A.dialog.delay}</dt><dd>{fill(A.dialog.seconds, { delay: entry.delay_s })}</dd></div>
            <div><dt>{A.dialog.sideEffects}</dt><dd>{entry.side_effects}</dd></div>
            <div><dt>{A.dialog.budgetAfter}</dt>
              <dd>{fill(A.dialog.budgetAfterValue, { remaining: after, total: snapshot.budget_total })}</dd></div>
          </dl>
          {entry.type === "restart_all" && <p><strong>{A.dialog.jobsLost}</strong></p>}
          <p className="sandbox-note">{A.dialog.sandbox}</p>
        </ConfirmDialog>
      )}
    </li>
  );
}
