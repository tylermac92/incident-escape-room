// Briefing (UI-03, §6.6, §9.9 screen 2). Shown from PREPARING; Go on call is enabled once the
// pre-roll has reached the page and the round is in BRIEFING.
import { useEffect, useState } from "react";
import type { Go } from "../App";
import { api, type RoundView, type Session } from "../api";
import { fill, strings } from "../strings";

const POLL_MS = 1000;

// "**bold**" in a string becomes <strong>.
function rich(text: string) {
  return text.split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

export function Briefing({ go }: { go: Go }) {
  const [session, setSession] = useState<Session | null>(null);
  const [round, setRound] = useState<RoundView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stop = false;
    // The current round, not a fixed id: a pre-roll with no page is retried as a new attempt (CTL-05).
    const poll = async () => {
      try {
        const s = await api.session();
        const r = s.current_round && (await api.round(s.current_round.id));
        if (stop) return;
        setSession(s);
        setRound(r);
        if (r?.state === "PREPARING") window.setTimeout(poll, POLL_MS);
      } catch (e) {
        if (stop) return;
        setError(e instanceof Error ? e.message : strings.errors.unreachable);
        window.setTimeout(poll, POLL_MS);
      }
    };
    void poll();
    return () => { stop = true; };
  }, [busy]);

  const act = async (call: () => Promise<RoundView>, after?: (r: RoundView) => void) => {
    setBusy(true);
    setError(null);
    try {
      const r = await call();
      setRound(r);
      after?.(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : strings.errors.unreachable);
    }
    setBusy(false);
  };

  const state = round?.state;
  const minutes = round ? Math.round(round.time_limit_s / 60) : 12;
  const budget = round?.budget_total ?? 12;
  return (
    <section className="screen briefing">
      <p className="eyebrow">
        {session && fill(strings.briefing.round, { n: session.rounds_debriefed + 1, total: session.rounds_total })}
      </p>
      <h1>{strings.briefing.heading}</h1>
      <p className="safety" role="note">{strings.welcome.safety}</p>
      <ol className="rules">
        {strings.briefing.rules.map((rule, i) => <li key={i}>{rich(fill(rule, { minutes, budget }))}</li>)}
      </ol>
      <SystemMap />
      <p aria-live="polite" className={state === "ABORTED" ? "notice" : undefined}>
        {state === "ABORTED" ? strings.briefing.aborted : state === "BRIEFING" ? strings.briefing.ready : strings.briefing.preparing}
      </p>
      {state === "ABORTED" ? (
        <button disabled={busy} onClick={() => act(() => api.lifecycle(round!.id, "restart"))}>{strings.briefing.retry}</button>
      ) : (
        <button className="primary" disabled={state !== "BRIEFING" || busy}
                onClick={() => act(() => api.lifecycle(round!.id, "start"), (r) => go({ name: "console", roundId: r.id }))}>
          {strings.briefing.goOnCall}
        </button>
      )}
      {error && <p className="notice" role="alert">{error}</p>}
    </section>
  );
}

// api -> jobs -> worker -> ledger, and api -> ledger for reads (§9.9).
function SystemMap() {
  const box = (x: number, label: string) => (
    <g key={label}>
      <rect x={x} y={50} width={110} height={44} rx={6} className="map-box" />
      <text x={x + 55} y={77} textAnchor="middle">{label}</text>
    </g>
  );
  const arrow = (x1: number, x2: number) => <line x1={x1} y1={72} x2={x2} y2={72} className="map-arrow" markerEnd="url(#head)" />;
  return (
    <figure className="system-map">
      <figcaption>{strings.briefing.mapHeading}</figcaption>
      <svg viewBox="0 0 620 110" role="img" aria-label={strings.briefing.mapDescription}>
        <defs>
          <marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" className="map-head" />
          </marker>
        </defs>
        {["api", "jobs", "worker", "ledger"].map((name, i) => box(10 + i * 160, name))}
        {arrow(120, 168)}
        {arrow(280, 328)}
        {arrow(440, 488)}
        <path d="M65,50 C65,16 545,16 545,46" className="map-arrow" markerEnd="url(#head)" fill="none" />
        <text x={305} y={14} textAnchor="middle" className="map-note">{strings.briefing.mapReads}</text>
      </svg>
    </figure>
  );
}
