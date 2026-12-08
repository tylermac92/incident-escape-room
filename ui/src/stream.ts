// The round stream (CTL-18, §12.3): one WebSocket per round, reconnecting with backoff. The
// controller sends a full snapshot on every connect; the metric history since the last sample we
// hold is fetched alongside it, so a reconnect (or a refresh, §6.5) loses nothing.
import { useEffect, useState } from "react";
import { api, type Alert, type Action, type Sample, type Snapshot } from "./api";
import { backoffMs, mergeSamples } from "./lib/samples";

export type Notice = { code: string; message: string };
export type StreamMessage =
  | ({ type: "snapshot" } & Snapshot)
  | { type: "state_change"; seq: number; from: string | null; to: Snapshot["state"]; abort_reason?: string }
  | { type: "system_notice"; seq: number; code: string; message: string }
  | ({ type: "alert"; seq: number } & Alert)
  | { type: "action_update"; seq: number; action: Action }
  | { type: "impact_event"; seq: number; [key: string]: unknown };

export function openStream(roundId: string, onMessage: (m: StreamMessage) => void,
                           onConnected: (up: boolean) => void): () => void {
  let ws: WebSocket | null = null;
  let attempt = 0;
  let timer: number | undefined;
  let stopped = false;
  const connect = () => {
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${scheme}://${location.host}/api/rounds/${roundId}/stream`);
    ws.onopen = () => { attempt = 0; onConnected(true); };
    ws.onmessage = (event) => onMessage(JSON.parse(event.data));
    ws.onclose = () => {
      onConnected(false);
      if (!stopped) timer = window.setTimeout(connect, backoffMs(attempt++));
    };
  };
  connect();
  return () => { stopped = true; window.clearTimeout(timer); ws?.close(); };
}

export type RoundFeed = { snapshot: Snapshot | null; samples: Sample[]; connected: boolean; notice: Notice | null };

export function useRoundStream(roundId: string): RoundFeed & { patch: (view: Partial<Snapshot>) => void } {
  const [feed, setFeed] = useState<RoundFeed>({ snapshot: null, samples: [], connected: false, notice: null });
  useEffect(() => {
    let lastT = -1;
    const history = () =>
      api.metrics(roundId, lastT).then(
        ({ samples }) => setFeed((f) => ({ ...f, samples: mergeSamples(f.samples, samples) })),
        () => undefined, // the next reconnect tries again
      );
    const onMessage = (m: StreamMessage) => {
      if (m.type === "snapshot") {
        if (m.t_ms !== null) lastT = Math.max(lastT, m.t_ms);
        setFeed((f) => ({
          ...f, snapshot: m,
          samples: m.t_ms === null ? f.samples : mergeSamples(f.samples, [{ t_ms: m.t_ms, services: m.services }]),
        }));
      } else if (m.type === "state_change") {
        setFeed((f) => f.snapshot ? { ...f, snapshot: { ...f.snapshot, state: m.to, abort_reason: m.abort_reason ?? null } } : f);
      } else if (m.type === "system_notice") {
        setFeed((f) => ({ ...f, notice: { code: m.code, message: m.message } }));
      }
    };
    return openStream(roundId, onMessage, (up) => {
      setFeed((f) => ({ ...f, connected: up }));
      if (up) void history();
    });
  }, [roundId]);
  const patch = (view: Partial<Snapshot>) => setFeed((f) => f.snapshot ? { ...f, snapshot: { ...f.snapshot, ...view } } : f);
  return { ...feed, patch };
}
