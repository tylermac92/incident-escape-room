import type { Go } from "../App";
import { api } from "../api";
import { strings } from "../strings";

export function Welcome({ go }: { go: Go }) {
  const start = async () => {
    await api.createSession();
    await api.prepareRound();
    go({ name: "briefing" });
  };
  return (
    <section className="screen">
      <h1>{strings.welcome.heading}</h1>
      <button className="primary" onClick={start}>{strings.welcome.start}</button>
    </section>
  );
}
