// The incident console (UI-04, §9.9 screen 3): the top bar, then status and health (left), the metric
// grid (centre), customer impact (right), and the tool drawer. It runs off the 1 Hz round stream.
import { useEffect, useRef, useState } from "react";
import type { Go } from "../App";
import { api, type Alert, type RoundView, type Snapshot } from "../api";
import { clock, crossed } from "../lib/timer";
import { HealthPanel } from "./HealthPanel";
import { MetricGrid } from "./MetricGrid";
import { useRoundStream } from "../stream";
import { fill, strings } from "../strings";

const S = strings.console;

export function Console({ roundId, go }: { roundId: string; go: Go }) {
  const feed = useRoundStream(roundId);
  const snapshot = feed.snapshot;
  useEffect(() => {
    if (snapshot?.state === "DEBRIEF") go({ name: "debrief", roundId });
  }, [snapshot?.state, roundId, go]);

  if (snapshot === null) return <p className="notice" role="status">{S.connecting}</p>;
  return (
    <div className="console">
      <TopBar snapshot={snapshot} apply={feed.patch} go={go} />
      {!feed.connected && <p className="notice game" role="status">{S.reconnecting}</p>}
      {feed.notice && snapshot.state !== "ABORTED" && <p className="notice game" role="status">{feed.notice.message}</p>}
      {snapshot.state === "ABORTED" && <Aborted round={snapshot} go={go} />}
      <div className="regions">
        <section className="region region-left" aria-label={S.regions.health}>
          <HealthPanel snapshot={snapshot} />
        </section>
        <section className="region region-center" aria-label={S.regions.metrics}>
          <MetricGrid snapshot={snapshot} samples={feed.samples} />
        </section>
        <section className="region region-right" aria-label={S.regions.impact} />
      </div>
      <Drawer />
    </div>
  );
}

function TopBar({ snapshot, apply, go }: { snapshot: Snapshot; apply: (v: Partial<Snapshot>) => void; go: Go }) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (call: () => Promise<RoundView>) => {
    setBusy(true);
    setMessage(null);
    try {
      const view = await call();
      apply(view);
      if (view.state === "DEBRIEF") go({ name: "debrief", roundId: view.id });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : strings.errors.unreachable); // e.g. "Not yet — …" (§12.3)
    }
    setBusy(false);
  };
  const { id, state } = snapshot;
  return (
    <header className="topbar">
      <div className="sim-label">{strings.app.simulationLabel}</div>
      <AlertBanner alerts={snapshot.alerts} />
      <Timer snapshot={snapshot} />
      <Budget remaining={snapshot.budget_remaining} total={snapshot.budget_total} />
      <div className="topbar-buttons">
        {state === "PAUSED" ? (
          <button disabled={busy} onClick={() => run(() => api.lifecycle(id, "resume"))}>{S.resume}</button>
        ) : (
          <button disabled={busy || state !== "ACTIVE"} onClick={() => run(() => api.lifecycle(id, "pause"))}>{S.pause}</button>
        )}
        <button className="primary" disabled={busy || state !== "ACTIVE"} onClick={() => run(() => api.declare(id))}>
          {S.declare}
        </button>
      </div>
      {state === "PAUSED" && <p className="topbar-message" role="status">{S.paused}</p>}
      {message && <p className="topbar-message" role="alert">{message}</p>}
    </header>
  );
}

function AlertBanner({ alerts }: { alerts: Alert[] }) {
  const page = alerts.find((a) => a.is_page);
  const others = alerts.filter((a) => !a.is_page && a.state === "FIRING");
  if (!page) return <div className="alert-banner">{S.alert.none}</div>;
  const firing = page.state === "FIRING";
  return (
    <div className={firing ? "alert-banner firing" : "alert-banner cleared"}>
      {/* Assertive: the page is the one thing a player must hear (§9.6). */}
      <div aria-live="assertive">
        <span aria-hidden="true">{firing ? "▲ " : "○ "}</span>
        <strong>{S.alert.page}: {page.text}</strong> · {firing ? S.alert.firing : S.alert.cleared}
      </div>
      {!firing && <div>{S.alert.clearedHint}</div>}
      {others.length > 0 && <div className="secondary">{S.alert.secondary}: {others.map((a) => a.text).join("; ")}</div>}
    </div>
  );
}

function Timer({ snapshot }: { snapshot: Snapshot }) {
  const practice = snapshot.timer_remaining_s === null; // D-02: practice counts up
  const seconds = practice ? snapshot.timer_elapsed_s : snapshot.timer_remaining_s!;
  const previous = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    if (practice) return;
    const at = crossed(previous.current, seconds);
    if (at !== null) setAnnouncement(fill(S.timer.announce, { time: clock(at) }));
    previous.current = seconds;
  }, [seconds, practice]);
  const fraction = practice ? 1 : seconds / snapshot.time_limit_s;
  const r = 16;
  const circumference = 2 * Math.PI * r;
  return (
    <div className="timer">
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
        <circle cx="20" cy="20" r={r} className="ring-track" />
        <circle cx="20" cy="20" r={r} className="ring" strokeDasharray={`${fraction * circumference} ${circumference}`}
                transform="rotate(-90 20 20)" />
      </svg>
      <div>
        <div className="small">{practice ? S.timer.elapsedLabel : S.timer.label}</div>
        <div className="timer-text">{clock(seconds)}</div>
      </div>
      <span className="sr-only" aria-live="polite">{announcement}</span>
    </div>
  );
}

function Budget({ remaining, total }: { remaining: number; total: number }) {
  const label = fill(S.budget.left, { remaining, total });
  return (
    <div className="budget">
      <div className="small" id="budget-label">{S.budget.label}</div>
      <meter min={0} max={total} value={remaining} aria-labelledby="budget-label" aria-valuetext={label} />
      <div>{label}</div>
    </div>
  );
}

function Aborted({ round, go }: { round: Snapshot; go: Go }) {
  const reason = (round.abort_reason ?? "sim_unavailable") as keyof typeof S.aborted;
  const restart = async () => {
    await api.lifecycle(round.id, "restart").then(() => go({ name: "briefing" }), () => undefined);
  };
  return (
    <div className="notice game" role="alert">
      <p><span aria-hidden="true">⚙ </span>{S.aborted[reason]} {reason !== "player_restart" && S.aborted.gameProblem}</p>
      {reason !== "isolation_check_failed" && <button onClick={restart}>{S.aborted.restart}</button>}
    </div>
  );
}

const TABS = ["actions", "changes", "config", "log"] as const;

function Drawer() {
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
        <p className="muted">{S.drawer.empty}</p>
      </div>
    </section>
  );
}
