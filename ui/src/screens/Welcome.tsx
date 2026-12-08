// Welcome and environment (UI-02, §9.9 screen 1, §5.4): the safety notice, the sandbox status, and
// Start session, enabled only while /api/health/ready is green.
import { useEffect, useState } from "react";
import type { Go } from "../App";
import { api, ApiError } from "../api";
import { strings } from "../strings";

type Env = "checking" | "ready" | "locked" | "problem";
const POLL_MS = 2000;

export function readiness(error: unknown): Env {
  if (!(error instanceof ApiError)) return "problem";
  if (error.code === "locked") return "locked";
  return error.code === "sim_unavailable" ? "checking" : "problem"; // sim may still be starting
}

export function Welcome({ go }: { go: Go }) {
  const [env, setEnv] = useState<Env>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const check = () => api.ready().then(() => setEnv("ready"), (e) => setEnv(readiness(e)));
    void check();
    const timer = window.setInterval(check, POLL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.createSession();
      await api.prepareRound();
      go({ name: "briefing" });
    } catch (e) {
      setError(e instanceof Error ? e.message : strings.errors.unreachable);
      setBusy(false);
    }
  };

  const status = { checking: strings.welcome.starting, ready: strings.welcome.ready,
                   locked: strings.welcome.locked, problem: strings.welcome.problem }[env];
  return (
    <section className="screen welcome">
      <h1>{strings.welcome.heading}</h1>
      <p>{strings.welcome.intro}</p>
      <p className="safety" role="note">{strings.welcome.safety}</p>
      <p className={env === "ready" ? "env env-ready" : "env notice"} aria-live="polite">
        <span aria-hidden="true">{env === "ready" ? "✓ " : "⚙ "}</span>
        <strong>{strings.welcome.statusLabel}:</strong> {status}
      </p>
      <button className="primary" disabled={env !== "ready" || busy} onClick={start}>
        {busy ? strings.welcome.starting_session : strings.welcome.start}
      </button>
      {error && <p className="notice" role="alert">{error}</p>}
    </section>
  );
}
