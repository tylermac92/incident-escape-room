// Live-region pacing (§9.10, AR-3): at most one announcement every 10 s. Items that arrive in
// between are not queued; the next announcement reads the newest one.
export const ANNOUNCE_EVERY_MS = 10_000;

export function shouldAnnounce(newestId: string | null, lastId: string | null, lastAt: number | null, now: number): boolean {
  return newestId !== null && newestId !== lastId && (lastAt === null || now - lastAt >= ANNOUNCE_EVERY_MS);
}
