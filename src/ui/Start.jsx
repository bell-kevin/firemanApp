import { useState, useSyncExternalStore } from "react";
import { worksheetTitle } from "../core/constants.js";
import { newId } from "../core/store.js";
import { formatClock, formatDate, formatElapsed } from "../core/time.js";
import { isApple, isInstalled, offlineState, onOfflineChange } from "../platform/offline.js";
import { CrewForm, Sheet } from "./common.jsx";
import { SettingsForm } from "./Settings.jsx";

// Whether the app will open at a fire with no signal, and how to install it.
function Ready({ canSave }) {
  const { copy, retry, update, install } = useSyncExternalStore(onOfflineChange, offlineState);
  const other = `another browser, such as ${isApple() ? "Safari" : "Chrome"}`;
  const words = {
    saving: "Saving the app on this device. Keep it open with a signal for a moment.",
    saved: "✓ Saved on this device: it opens with no signal.",
    failed: `The app is not saved, so it won't open without a signal. Check your signal and try again. If that doesn't help, use ${other}.`,
    never: `This browser can't save the app, so it won't open without a signal. Use ${other}.`,
  };
  return (
    <div className="ready-line">
      {!canSave && (
        <p className="notice bad" role="alert">
          <b>This browser is not saving your crews or logs.</b> They are lost when you close the app. Use {other}.
        </p>
      )}
      <p className={copy === "failed" || copy === "never" ? "notice bad" : ""} aria-live="polite">
        {words[copy]}
      </p>
      {retry && (
        <button type="button" className="btn small go" onClick={retry}>
          Try again
        </button>
      )}
      {install && !isInstalled() && (
        <button type="button" className="btn small" onClick={install}>
          Install
        </button>
      )}
      {update && (
        <button type="button" className="btn small go" onClick={update}>
          Use the newer version
        </button>
      )}
      {isApple() && !isInstalled() && (
        <p>To install it, tap Share, then Add to Home Screen. Do that before you add your crews, because the installed app starts empty.</p>
      )}
      {canSave && (
        <p className="hint">
          Crews and logs are kept only in this browser. A private window, or clearing the browser's data, erases them.
        </p>
      )}
    </div>
  );
}

export function Start({ store, view }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [coming, setComing] = useState([]);
  const [sheet, setSheet] = useState(null);
  const { roster, settings, past } = view;
  const toggle = (id) => setComing((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <main className="start">
      <h1>{worksheetTitle(settings.department)}</h1>
      <p className="notice">
        <b>This is an aid, not an accountability system.</b> Keep using your department's own tags, boards and radio
        procedures. A phone can break, lock or run out of battery.
      </p>

      <Ready canSave={!view.saveProblem} />

      <section className="start-box" aria-label="New incident">
        <h2>New incident</h2>
        <div className="fields">
          <label className="field">
            <span>Name (optional)</span>
            <input type="text" value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span>Address (optional)</span>
            <input type="text" value={address} autoComplete="off" onChange={(e) => setAddress(e.target.value)} />
          </label>
        </div>
        <h3>Crews responding</h3>
        <div className="chips big">
          {roster.map((r) => (
            <button key={r.id} type="button" className="chip crew" aria-pressed={coming.includes(r.id)} onClick={() => toggle(r.id)}>
              {r.name}
              <small>{r.people}</small>
            </button>
          ))}
          <button type="button" className="chip add" onClick={() => setSheet("crews")}>
            {roster.length ? "Edit crew list" : "+ Add your crews"}
          </button>
        </div>
        <p className="hint">Tap the ones on the way. You can add more at any time.</p>
        <button
          type="button"
          className="btn stop wide start-button"
          onClick={() =>
            store.start({
              name: name.trim(),
              address: address.trim(),
              units: roster.filter((r) => coming.includes(r.id)).map((r) => ({ id: newId(), name: r.name, people: r.people })),
            })
          }
        >
          Start incident
        </button>
        <p className="rules">
          {settings.parEvery ? `PAR every ${settings.parEvery} min` : "PAR reminder off"}
          {" · "}
          {settings.crewAlert ? `Crew alert at ${settings.crewAlert} min` : "Crew alert off"}
          {settings.sound ? "" : " · Sound off"}{" "}
          <button type="button" className="btn small" onClick={() => setSheet("settings")}>
            Change
          </button>
        </p>
        <p className="hint">
          Set these to your department's rules. Reminders can't sound while the phone is locked, so the app keeps the screen
          on.
        </p>
      </section>

      {past.length > 0 && (
        <section className="start-box" aria-label="Earlier incidents">
          <h2>Earlier incidents</h2>
          <ul className="past">
            {past.map((p) => (
              <li key={p.id}>
                <button type="button" className="past-open" onClick={() => store.open(p.id)}>
                  <b>{p.name || p.address || "Incident"}</b>
                  <span>
                    {formatDate(p.startedAt)} {formatClock(p.startedAt)}
                    {p.endedAt ? `, ${formatElapsed(p.endedAt - p.startedAt)}` : ", not ended"}
                  </span>
                </button>
                <button type="button" className="btn small" onClick={() => setSheet({ remove: p })}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sheet === "settings" && (
        <Sheet title="Settings" onClose={() => setSheet(null)}>
          <SettingsForm store={store} view={view} settings={settings} />
        </Sheet>
      )}
      {sheet === "crews" && (
        <Sheet title="Your crews" onClose={() => setSheet(null)}>
          {roster.length > 0 && (
            <ul className="edit-list">
              {roster.map((r) => (
                <li key={r.id}>
                  <span>
                    {r.name}, {r.people}
                  </span>
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`Remove ${r.name}`}
                    onClick={() => {
                      store.changeRoster(roster.filter((x) => x.id !== r.id));
                      setComing((c) => c.filter((x) => x !== r.id));
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <CrewForm
            taken={roster.map((r) => r.name)}
            onAdd={(crew) => {
              const id = newId();
              store.changeRoster([...roster, { id, ...crew }]);
              setComing((c) => [...c, id]);
            }}
          />
        </Sheet>
      )}
      {sheet?.remove && (
        <Sheet title="Delete this log for good?" onClose={() => setSheet(null)}>
          <p>
            {sheet.remove.name || sheet.remove.address || "Incident"}, {formatDate(sheet.remove.startedAt)}. It can't be brought back.
          </p>
          <div className="tools">
            <button type="button" className="btn" onClick={() => setSheet(null)}>
              Keep it
            </button>
            <button
              type="button"
              className="btn stop"
              onClick={() => {
                store.remove(sheet.remove.id);
                setSheet(null);
              }}
            >
              Delete
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
