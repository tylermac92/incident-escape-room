// All player-facing copy lives in en.json (TDD §17: strings externalized).
import en from "./en.json";

export const strings = en;

// "{name}" placeholders in a string, filled from `values`.
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));
}
