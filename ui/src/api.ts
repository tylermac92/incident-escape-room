// The controller's REST API (TDD §12.2). Every error is the §12.4 envelope; anything else
// (a 502 page from nginx, a dropped connection) becomes the code "unreachable" (UI-15).
import { strings } from "./strings";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export type RoundState =
  | "PREPARING" | "BRIEFING" | "ACTIVE" | "PAUSED" | "RESOLVED" | "TIMED_OUT" | "ENDED" | "ABORTED" | "DEBRIEF";

export type Live = { status: "live"; pack_version: string | null };
export type Ready = { status: "ready"; isolation: "pass"; sim_link: "up" };

export type RoundSummary = { id: string; attempt: number; state: RoundState; outcome: string | null; abort_reason: string | null };
export type Session = {
  id: string; mode: "standard" | "practice"; status: string; rounds_total: number; rounds_debriefed: number;
  current_round: RoundSummary | null;
};

export type Pool = { used: number; max: number };
export type Service = {
  status: "Up" | "Restarting" | "Crash-looping";
  latency_p50_ms: number | null;
  latency_p95_ms: number | null;
  error_rate_pct: number | null;
  errors_pct_by_reason: Record<string, number>;
  throughput_rps: Record<string, number>;
  queue_depth?: Record<string, number>;
  pool_in_use: Record<string, Pool>;
};
export type Services = { api: Service; worker: Service; ledger: Service };
export type Sample = { t_ms: number; services: Services };

type CheckValue = number | string | { depth: number; slope: number };
export type Check = { id: string; passing: boolean; value: CheckValue; threshold: CheckValue };
export type Alert = { rule_id: string; state: "FIRING" | "CLEARED"; is_page: boolean; text: string; fired_at_ms: number };
export type Action = {
  id: string; type: string; target: string | null; params: Record<string, unknown>; cost: number | null;
  status: "rejected" | "pending" | "completed" | "refunded"; reject_reason: string | null;
  submitted_at_ms: number; effective_at_ms: number;
};

export type FeedItem = {
  id: string; t_ms: number; kind: string; text: string; customer: { name: string; city: string } | null; pre_alert: boolean;
};
export type CatalogEntry = {
  type: string; label: string; targets: (string | null)[]; params: Record<string, (boolean | string)[]>;
  delay_s: number; description: string; side_effects: string; cost: number; sandbox: string;
};
export type ActionRequest = {
  client_request_id: string; type: string; target: string | null; params: Record<string, boolean | string>;
};
export type RoundView = {
  id: string; attempt: number; mode: "standard" | "practice"; state: RoundState; t0_ms: number | null;
  time_limit_s: number; budget_total: number; budget_remaining: number; outcome: string | null;
  abort_reason: string | null; t_ms: number | null; timer_elapsed_s: number; timer_remaining_s: number | null;
  health_checks: Check[]; alerts: Alert[]; actions: Action[]; statuses: Record<string, string>; nudged: boolean;
  alert_thresholds: Record<string, number> | null;
  impact: { customers_affected_5m: number; open_tickets: number } | null; feed: FeedItem[];
};
export type Config = {
  flags: Record<string, boolean>; retry_policy: Record<string, string>; timeout_ms: Record<string, number>;
  pool_size: Record<string, number>; queue_cap: Record<string, number>;
};
export type Snapshot = RoundView & {
  seq: number; services: Services; config: Config; recent_changes: { t_ms: number; text: string }[];
};

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "unreachable", strings.errors.unreachable);
  }
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;
  const error = data?.error;
  if (error && typeof error.code === "string") {
    throw new ApiError(response.status, error.code, error.message, error.details ?? {});
  }
  throw new ApiError(response.status, "unreachable", strings.errors.unreachable);
}

export const api = {
  live: () => call<Live>("GET", "/health/live"),
  ready: () => call<Ready>("GET", "/health/ready"),
  createSession: (mode: "standard" | "practice" = "standard") => call<Session>("POST", "/sessions", { mode }),
  session: () => call<Session>("GET", "/sessions/current"),
  prepareRound: () => call<RoundView>("POST", "/sessions/current/rounds"),
  completeSession: () => call<Session>("POST", "/sessions/current/complete"),
  round: (id: string) => call<RoundView>("GET", `/rounds/${id}`),
  lifecycle: (id: string, verb: "start" | "pause" | "resume" | "restart" | "end") =>
    call<RoundView>("POST", `/rounds/${id}/${verb}`),
  declare: (id: string) => call<RoundView>("POST", `/rounds/${id}/declare-resolved`),
  catalog: () => call<{ actions: CatalogEntry[] }>("GET", "/actions/catalog"),
  act: (id: string, body: ActionRequest) =>
    call<{ action: Action; budget_remaining: number; sandbox_target: string }>("POST", `/rounds/${id}/actions`, body),
  metrics: (id: string, sinceMs: number) => call<{ samples: Sample[] }>("GET", `/rounds/${id}/metrics?since_ms=${sinceMs}`),
};
