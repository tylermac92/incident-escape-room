// Status and health (UI-05, §9.2, §9.3, §6.4): process status chips, the ten health checks as
// evidence, pending changes on their targets, and the one-time stability nudge. No countdown.
import { useState } from "react";
import type { Action, Snapshot } from "../api";
import { describeCheck } from "../lib/checks";
import { fill, strings } from "../strings";

const H = strings.health;
export const SERVICES = ["api", "worker", "ledger"] as const;
const CHIP = { Up: "✓", Restarting: "↻", "Crash-looping": "⚠" } as const;

// Which service row a pending change shows on; restart_all (no target) shows on every row.
const ROW: Record<string, string> = { api: "api", worker: "worker", ledger: "ledger", jobs: "worker",
                                      receipt_export: "api", checkout_banner: "api" };

export function StatusChip({ status }: { status: keyof typeof CHIP }) {
  return (
    <span className={`chip chip-${status.toLowerCase()}`}>
      <span aria-hidden="true">{CHIP[status]} </span>{H.status[status]}
    </span>
  );
}

export function Pending({ actions, row, tMs }: { actions: Action[]; row: string; tMs: number | null }) {
  const here = actions.filter((a) => a.status === "pending" && (a.target === null || ROW[a.target] === row));
  return here.map((a) => (
    <div key={a.id} className="pending">
      <span className="spinner" aria-hidden="true" />
      {fill(H.pending, { target: a.target ?? H.everything,
                         seconds: Math.max(0, Math.ceil((a.effective_at_ms - (tMs ?? a.submitted_at_ms)) / 1000)) })}
    </div>
  ));
}

export function HealthPanel({ snapshot }: { snapshot: Snapshot }) {
  const [dismissed, setDismissed] = useState(false);
  return (
    <>
      <h2>{H.servicesHeading}</h2>
      <ul className="services">
        {SERVICES.map((name) => (
          <li key={name}>
            <StatusChip status={snapshot.services[name].status} /> <code>{name}</code>
            <Pending actions={snapshot.actions} row={name} tMs={snapshot.t_ms} />
          </li>
        ))}
      </ul>
      {snapshot.nudged && !dismissed && (
        <div className="nudge" role="status">
          {H.nudge} <button onClick={() => setDismissed(true)}>{H.dismiss}</button>
        </div>
      )}
      <h2>{H.checksHeading}</h2>
      <ul className="checks">
        {snapshot.health_checks.map((c) => (
          <li key={c.id} className={c.passing ? "check pass" : "check fail"}>
            <span className="check-icon" aria-hidden="true">{c.passing ? "✓" : "✕"}</span>
            <span>
              <strong>{H.checks[c.id as keyof typeof H.checks] ?? c.id}</strong>{" "}
              <span className="check-state">{c.passing ? H.passing : H.failing}</span>
              <br />
              <span className="small">{describeCheck(c, H.values)}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
