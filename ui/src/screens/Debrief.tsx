// A placeholder until UI-11 builds the debrief: it moves the session on.
import type { Go } from "../App";
import { api } from "../api";
import { strings } from "../strings";

export function Debrief({ go }: { roundId: string; go: Go }) {
  const next = async () => {
    const session = await api.session();
    if (session.rounds_debriefed >= session.rounds_total) {
      await api.completeSession();
      go({ name: "summary" });
    } else {
      await api.prepareRound();
      go({ name: "briefing" });
    }
  };
  return (
    <section className="screen">
      <h1>{strings.debrief.heading}</h1>
      <button className="primary" onClick={next}>{strings.debrief.nextRound}</button>
    </section>
  );
}
