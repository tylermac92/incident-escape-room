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
