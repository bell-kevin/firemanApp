import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MINUTE } from "../core/constants.js";
import { activeMaydays, dueAlerts, lastElapsedMark } from "../core/incident.js";
import { onSoundChange, playAlarm, soundReady } from "../platform/alarm.js";
import { awakeState, onAwakeChange } from "../platform/awake.js";
import { useTicking } from "../platform/ticker.js";
import { TwoTaps } from "./common.jsx";

// An alert that nobody has answered sounds again after this long.
const REPEAT = 30_000;

export function AlertBar({ s, ticker, store, actions, setSheet, saveProblem }) {
  // Only re-render when the alerts themselves change, or a minute goes by.
  const key = useTicking(ticker, (now) =>
    dueAlerts(s, now)
      .map((a) => `${a.key}/${a.quiet ? "quiet" : Math.floor((now - a.at) / MINUTE)}`)
      .join(" ")
  );
  const now = ticker.time;
  const alerts = key ? dueAlerts(s, now) : [];
  useSounds(s, ticker);
  const ready = useSyncExternalStore(onSoundChange, soundReady);
  const awake = useSyncExternalStore(onAwakeChange, awakeState);
  const [told, setTold] = useState(false);

  return (
    <div className="alerts" role="alert" aria-live="assertive">
      {saveProblem && (
        <div className="alert bad">
          <p>
            <b>This phone is not saving the log.</b> Keep the app open and share the log before you close it.
          </p>
          <button type="button" className="btn" onClick={() => setSheet({ kind: "share" })}>
            Share log
          </button>
        </div>
      )}
      {alerts.map((a) => {
        const late = Math.floor((now - a.at) / MINUTE);
        return (
          <div className={`alert ${a.kind}`} key={a.kind === "missing" ? `missing:${a.unitId}` : a.key}>
            <p>
              <b>{a.title}</b>
              {a.detail ? `: ${a.detail}` : ""}
              {a.kind === "par" && late > 0 ? `, ${late} min ago` : ""}
            </p>
            {a.kind === "missing" ? (
              <>
                {!a.quiet && (
                  <button type="button" className="btn" onClick={() => store.log("ack", { key: a.key, label: a.title })}>
                    Quiet 5 min
                  </button>
                )}
                <TwoTaps again="Tap again: found" onConfirm={() => store.log("accounted", { unitId: a.unitId })}>
                  Accounted for
                </TwoTaps>
                <button type="button" className="btn go" onClick={() => actions.startMayday(a.unitId)}>
                  MAYDAY
                </button>
              </>
            ) : a.kind === "crew" ? (
              <>
                <button type="button" className="btn" onClick={() => store.log("ack", { key: a.key, label: a.title })}>
                  Seen
                </button>
                <button
                  type="button"
                  className="btn go"
                  onClick={() => {
                    const card = s.cardOrder.find((id) => s.cards[id].unitId === a.unitId);
                    setSheet(card ? { kind: "card", cardId: card } : { kind: "crew", unitId: a.unitId });
                  }}
                >
                  Open
                </button>
              </>
            ) : a.key.startsWith("par-late") ? (
              <button type="button" className="btn go" onClick={() => setSheet({ kind: "par" })}>
                Open PAR
              </button>
            ) : (
              <>
                <button type="button" className="btn" onClick={() => store.log("parSkip", { reason: a.detail })}>
                  Skip
                </button>
                <button type="button" className="btn go" onClick={() => actions.startPar(a.detail)}>
                  Start PAR
                </button>
              </>
            )}
          </div>
        );
      })}
      {s.settings.sound && !ready && (
        <button type="button" className="alert quiet">
          Sound is off until you tap. Tap here to turn it on.
        </button>
      )}
      {awake === "refused" && !told && (
        <div className="alert quiet">
          <p>This screen may turn off by itself. Reminders can't sound while it is off.</p>
          <button type="button" className="btn small" onClick={() => setTold(true)}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}

function useSounds(s, ticker) {
  const latest = useRef(s);
  latest.current = s;
  useEffect(() => {
    const played = new Map(); // alert -> when it last sounded
    let mark = lastElapsedMark(latest.current, ticker.time)?.minute ?? 0;
    return ticker.subscribe(() => {
      const board = latest.current;
      const now = ticker.time;
      const alerts = dueAlerts(board, now).filter((a) => !a.quiet);
      for (const key of played.keys()) if (!alerts.some((a) => a.key === key)) played.delete(key);

      const minute = lastElapsedMark(board, now)?.minute ?? 0;
      const newMark = minute > mark;
      mark = minute;
      if (!board.settings.sound) return;

      // With a MAYDAY on, the radio comes first: each alert sounds once.
      const once = activeMaydays(board).length > 0;
      const due = alerts.find((a) => {
        const last = played.get(a.key);
        return last === undefined || (!once && now - last >= REPEAT);
      });
      if (due) {
        for (const a of alerts) played.set(a.key, now);
        playAlarm(due.kind === "par" ? "par" : "crew");
      } else if (newMark) {
        playAlarm("mark");
      }
    });
  }, [ticker]);
}
