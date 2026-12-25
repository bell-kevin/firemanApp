import { useState } from "react";
import { buildReport, NOT_OFFICIAL, reportFileName } from "../core/report.js";
import { formatClock, formatElapsed } from "../core/time.js";
import { canShare, copyText, saveFile, shareText } from "../platform/share.js";

export function LogList({ s }) {
  return (
    <ol className="log" aria-label="Incident log, newest first" reversed>
      {[...s.log].reverse().map((e) => (
        <li key={e.id} className={`${e.type.startsWith("mayday") ? "is-mayday" : ""} ${e.undone ? "undone" : ""}`}>
          <time>{formatClock(e.t, { seconds: true })}</time>
          <span className="at">{formatElapsed(e.t - s.startedAt)}</span>
          <span>{e.text}</span>
        </li>
      ))}
    </ol>
  );
}

export function NoteForm({ store }) {
  const [text, setText] = useState("");
  return (
    <form
      className="note-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        store.log("note", { text: text.trim() });
        setText("");
      }}
    >
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Write a note"
        aria-label="Note"
        autoComplete="off"
        enterKeyHint="done"
      />
      <button type="submit" className="btn" disabled={!text.trim()}>
        Add
      </button>
    </form>
  );
}

export function ShareButtons({ s, store }) {
  const [said, setSaid] = useState("");
  const text = () => buildReport(s, store.now());
  const title = s.name || s.address || "Fire incident log";
  return (
    <div className="share">
      {canShare() && (
        <button
          type="button"
          className="btn go"
          onClick={async () => {
            const result = await shareText(title, text());
            setSaid(result === "failed" ? "Sharing didn't work. Save it as a file instead." : "");
          }}
        >
          Share
        </button>
      )}
      <button
        type="button"
        className="btn"
        onClick={() => {
          saveFile(reportFileName(s), text());
          setSaid("Saved to this device's downloads.");
        }}
      >
        Save as a file
      </button>
      <button
        type="button"
        className="btn"
        onClick={async () => setSaid((await copyText(text())) ? "Copied." : "Copying didn't work. Save it as a file instead.")}
      >
        Copy
      </button>
      <p className="hint" role="status">
        {said || "The log stays on this device until you share it. It can name people, so choose who gets it."}
      </p>
    </div>
  );
}

// The third tab on a phone.
export function LogPanel({ s, store, setSheet }) {
  return (
    <section className="panel logpanel" aria-label="Log">
      <LogTools {...{ s, store, setSheet }} />
      <LogList s={s} />
      <p className="hint">{NOT_OFFICIAL}</p>
    </section>
  );
}

export function LogTools({ s, store, setSheet }) {
  return (
    <>
      <NoteForm store={store} />
      <div className="tools">
        <button type="button" className="btn" disabled={!s.canUndo} onClick={() => store.undo()}>
          Undo last
        </button>
        <button type="button" className="btn" onClick={() => setSheet({ kind: "share" })}>
          Share log
        </button>
        <button type="button" className="btn" onClick={() => setSheet({ kind: "settings" })}>
          Settings
        </button>
        <button type="button" className="btn stop" onClick={() => setSheet({ kind: "end" })}>
          End incident
        </button>
      </div>
      {s.canUndo && <p className="hint">Undo takes back: {s.canUndo.text}</p>}
    </>
  );
}
