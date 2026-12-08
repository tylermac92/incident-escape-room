// A placeholder until the session summary ticket builds it.
import type { Go } from "../App";
import { strings } from "../strings";

export function Summary({ go }: { go: Go }) {
  return (
    <section className="screen">
      <h1>{strings.summary.heading}</h1>
      <button onClick={() => go({ name: "welcome" })}>{strings.summary.newSession}</button>
    </section>
  );
}
