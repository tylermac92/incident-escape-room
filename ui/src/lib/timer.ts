// The round timer's text and its screen-reader announcements (§9.10).
export const ANNOUNCE_AT_S = [300, 60, 15];

export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// The announcement point the countdown passed between two readings, if any.
export function crossed(before: number | null, now: number): number | null {
  if (before === null) return null; // the first reading after opening the console is not a crossing
  return ANNOUNCE_AT_S.find((t) => before > t && now <= t) ?? null;
}

// A sim time as an offset from the alert (T0): "−4:10" before it, "+2:05" after. Unknown T0: "".
export function fromAlert(tMs: number, t0Ms: number | null): string {
  if (t0Ms === null) return "";
  const s = Math.round((tMs - t0Ms) / 1000);
  return `${s < 0 ? "−" : "+"}${clock(Math.abs(s))}`;
}
