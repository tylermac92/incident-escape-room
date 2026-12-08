// Customer impact (UI-09, §9.8): the two counters and the feed, newest first. Items from before the
// alert sit under a divider and are never announced (D-09); live ones go to a polite live region,
// at most one every 10 s (AR-3).
import { useEffect, useRef, useState } from "react";
import type { FeedItem, Snapshot } from "../api";
import { shouldAnnounce } from "../lib/announce";
import { fromAlert } from "../lib/timer";
import { fill, strings } from "../strings";

const I = strings.impact;

export function ImpactPanel({ snapshot }: { snapshot: Snapshot }) {
  const live = snapshot.feed.filter((f) => !f.pre_alert).reverse();
  const before = snapshot.feed.filter((f) => f.pre_alert).reverse();
  const newest = live[0]?.id ?? null;
  const last = useRef<{ id: string | null; at: number | null }>({ id: newest, at: null }); // what was there on opening is old news
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    const now = Date.now();
    if (shouldAnnounce(newest, last.current.id, last.current.at, now)) {
      setAnnouncement(fill(I.announce, { text: live[0].text }));
      last.current = { id: newest, at: now };
    }
  }, [newest]); // live[0] is the item `newest` names

  const counters = snapshot.impact;
  return (
    <>
      <dl className="counters">
        <div><dt>{I.affected}</dt><dd>{counters?.customers_affected_5m.toLocaleString() ?? "—"}</dd></div>
        <div><dt>{I.tickets}</dt><dd>{counters?.open_tickets.toLocaleString() ?? "—"}</dd></div>
      </dl>
      <h2>{I.feed}</h2>
      <span className="sr-only" aria-live="polite">{announcement}</span>
      {snapshot.feed.length === 0 && <p className="muted">{I.none}</p>}
      <ul className="feed">{live.map((f) => <Item key={f.id} item={f} t0={snapshot.t0_ms} />)}</ul>
      {before.length > 0 && (
        <>
          <h3 className="divider">{I.beforeAlert}</h3>
          <ul className="feed">{before.map((f) => <Item key={f.id} item={f} t0={snapshot.t0_ms} />)}</ul>
        </>
      )}
    </>
  );
}

function Item({ item, t0 }: { item: FeedItem; t0: number | null }) {
  return (
    <li className={`feed-item feed-${item.kind}`}>
      <q>{item.text}</q>
      <div className="small">
        {item.customer && fill(I.from, item.customer)} · {fromAlert(item.t_ms, t0)}
      </div>
    </li>
  );
}
