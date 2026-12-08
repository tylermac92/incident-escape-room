// The app shell (UI-01): screen routing, the session resume on load, and the version footer.
import { useEffect, useState } from "react";
import { version } from "../package.json";
import { api, type Session } from "./api";
import { Briefing } from "./screens/Briefing";
import { Console } from "./screens/Console";
import { Debrief } from "./screens/Debrief";
import { Summary } from "./screens/Summary";
import { Welcome } from "./screens/Welcome";
import { fill, strings } from "./strings";

export type Screen =
  | { name: "welcome" }
  | { name: "briefing" }
  | { name: "console"; roundId: string }
  | { name: "debrief"; roundId: string }
  | { name: "summary" };
export type Go = (screen: Screen) => void;

// Where a reload lands: the round keeps running while the tab is closed (§6.5).
export function resume(session: Session): Screen {
  const round = session.current_round;
  if (session.status !== "in_progress" || round === null) return { name: "welcome" };
  switch (round.state) {
    case "PREPARING":
    case "BRIEFING":
      return { name: "briefing" };
    case "DEBRIEF":
      return { name: "debrief", roundId: round.id };
    default:
      return { name: "console", roundId: round.id };
  }
}

export function App() {
  const [screen, setScreen] = useState<Screen | null>(null);
  useEffect(() => {
    api.session().then((s) => setScreen(resume(s)), () => setScreen({ name: "welcome" }));
  }, []);
  return (
    <div className="app">
      {import.meta.env.DEV && <div className="dev-ribbon" role="note">{strings.app.devRibbon}</div>}
      <main>{screen === null ? <p>{strings.app.loading}</p> : <Route screen={screen} go={setScreen} />}</main>
      <Footer />
    </div>
  );
}

function Route({ screen, go }: { screen: Screen; go: Go }) {
  switch (screen.name) {
    case "welcome":
      return <Welcome go={go} />;
    case "briefing":
      return <Briefing go={go} />;
    case "console":
      return <Console key={screen.roundId} roundId={screen.roundId} go={go} />;
    case "debrief":
      return <Debrief roundId={screen.roundId} go={go} />;
    case "summary":
      return <Summary go={go} />;
  }
}

function Footer() {
  const [pack, setPack] = useState<string | null>(null);
  useEffect(() => {
    if (pack !== null) return;
    const poll = () => api.live().then((l) => setPack(l.pack_version), () => undefined);
    void poll();
    const timer = window.setInterval(poll, 5000); // until sim's first heartbeat delivers it
    return () => window.clearInterval(timer);
  }, [pack]);
  return (
    <footer className="footer">
      <span>{fill(strings.footer.build, { version })}</span>
      <span>{pack === null ? strings.footer.packUnknown : fill(strings.footer.pack, { version: pack })}</span>
    </footer>
  );
}
