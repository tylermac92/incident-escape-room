import type { Go } from "../App";
import { strings } from "../strings";

export function Briefing(_: { go: Go }) {
  return <section className="screen"><h1>{strings.briefing.heading}</h1></section>;
}
