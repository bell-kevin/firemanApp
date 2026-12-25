import { worksheetTitle } from "../core/constants.js";
import { formatClock, formatDate, formatElapsed } from "../core/time.js";
import { LogList, ShareButtons } from "./Log.jsx";

export function Ended({ s, store }) {
  return (
    <main className="start">
      <h1>{worksheetTitle(s.settings.department)}</h1>
      <section className="start-box" aria-label="Ended incident">
        <h2>{s.name || s.address || "Incident"}, ended</h2>
        <p>
          {formatDate(s.startedAt)}, {formatClock(s.startedAt)} to {formatClock(s.endedAt)}, {formatElapsed(s.endedAt - s.startedAt)}
        </p>
        <ShareButtons s={s} store={store} />
        <div className="tools">
          <button type="button" className="btn" onClick={() => store.log("reopen")}>
            Not over: open it again
          </button>
          <button type="button" className="btn go" onClick={() => store.close()}>
            Back to start
          </button>
        </div>
        <LogList s={s} />
      </section>
    </main>
  );
}
