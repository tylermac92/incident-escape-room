// Action helpers (UI-10, §9.9 screen 4, §10.1, D-14).
export const CONFIRM_FROM_COST = 3; // these always confirm; cheaper ones only with "Confirm all actions"
const KEY = "escape.confirmAllActions";

export function needsConfirm(cost: number, confirmAll: boolean): boolean {
  return cost >= CONFIRM_FROM_COST || confirmAll;
}

// D-14: per browser, never sent to the server. Storage can be missing or throw (private mode,
// blocked cookies): then the default, off, applies.
export function readConfirmAll(storage: () => Storage | null): boolean {
  try {
    return storage()?.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function writeConfirmAll(value: boolean, storage: () => Storage | null): void {
  try {
    storage()?.setItem(KEY, value ? "1" : "0");
  } catch {
    // not remembered; the setting still applies for this page
  }
}

// A client_request_id: 24 hex digits. getRandomValues works without a secure context.
export function requestId(): string {
  return `c-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
