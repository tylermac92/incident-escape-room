import type { Go } from "../App";
import { strings } from "../strings";

export function Console(_: { roundId: string; go: Go }) {
  return <section><h1>{strings.console.heading}</h1></section>;
}
