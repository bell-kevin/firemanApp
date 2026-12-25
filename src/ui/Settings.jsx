import { useState } from "react";
import { DEFAULT_TASKS, MAYDAY_STEPS, SETTING_CHOICES, worksheetTitle } from "../core/constants.js";
import { newId } from "../core/store.js";
import { parseMinutes } from "../core/time.js";
import { playAlarm, unlockSound } from "../platform/alarm.js";
import { Choices, Field } from "./common.jsx";

const tidy = (text) => text.trim().replace(/\s+/g, " ");

// Common numbers of minutes as buttons, and a box for any other. A number that
// was typed becomes a button too, so what is set is always the black one.
function Minutes({ label, value, common, onChange }) {
  const [wrong, setWrong] = useState(false);
  const all = [...new Set([...common, value])].sort((a, b) => a - b);
  return (
    <div className="minutes">
      <Choices
        label={label}
        value={value}
        options={all.map((m) => ({ value: m, label: m ? `${m} min` : "Off" }))}
        onChange={(m) => {
          setWrong(false);
          onChange(m);
        }}
      />
      <Field
        label="Or type the minutes"
        aria-label={`${label}, type the minutes`}
        value=""
        inputMode="numeric"
        maxLength={3}
        onSave={(text) => {
          const m = parseMinutes(text);
          setWrong(m === null);
          if (m !== null && m !== value) onChange(m);
        }}
      />
      {wrong && (
        <p className="warn" role="alert">
          That isn't a whole number of minutes, so nothing changed.
        </p>
      )}
    </div>
  );
}

export function SettingsForm({ store, view, settings }) {
  const change = (patch) => store.changeSettings(patch);
  return (
    <div className="settings">
      <p className="hint">
        Set these to your department's rules. The app can't know them. They are kept on this device.
      </p>
      <Field
        label="Your department's name (optional)"
        value={settings.department}
        maxLength={40}
        placeholder="Your City Fire"
        onSave={(text) => change({ department: tidy(text) })}
      />
      <p className="hint">It goes at the top of the worksheet and of the logs you share: {worksheetTitle(settings.department)}</p>
      <Minutes
        label="PAR reminder every"
        value={settings.parEvery}
        common={SETTING_CHOICES.parEvery}
        onChange={(parEvery) => change({ parEvery })}
      />
      <Minutes
        label="Crew timer alert at"
        value={settings.crewAlert}
        common={SETTING_CHOICES.crewAlert}
        onChange={(crewAlert) => change({ crewAlert })}
      />
      <p className="hint">
        The timer counts time since you started it. It doesn't know how much air a crew has left.
      </p>
      <Minutes
        label="Elapsed time marks every"
        value={settings.elapsedEvery}
        common={SETTING_CHOICES.elapsedEvery}
        onChange={(elapsedEvery) => change({ elapsedEvery })}
      />
      <Choices
        label="Sound"
        value={settings.sound}
        options={[
          { value: true, label: "On" },
          { value: false, label: "Off" },
        ]}
        onChange={(sound) => change({ sound })}
      />
      <button
        type="button"
        className="btn"
        onClick={() => {
          unlockSound();
          setTimeout(() => playAlarm("par"), 100);
        }}
      >
        Try the PAR sound
      </button>
      <p className="hint">
        Reminders sound only while this app is open and in front. They can't sound while the phone is locked. On an iPhone, check that silent mode is off.
      </p>
      <TaskSettings store={store} tasks={view.tasks} />
      <MaydaySettings store={store} steps={view.maydaySteps} />
    </div>
  );
}

function TaskSettings({ store, tasks }) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState("fire");
  const same = tasks.length === DEFAULT_TASKS.length && tasks.every((t, i) => t.id === DEFAULT_TASKS[i].id);
  return (
    <details>
      <summary>Assignment list ({tasks.length})</summary>
      <p className="hint">Changes apply to incidents you start from now on.</p>
      <ul className="edit-list">
        {tasks.map((task) => (
          <li key={task.id}>
            <span className={`dot ${task.group}`} aria-hidden="true" />
            <span>{task.name}</span>
            <button
              type="button"
              className="btn small"
              aria-label={`Remove ${task.name}`}
              onClick={() => store.changeTasks(tasks.filter((t) => t.id !== task.id))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          store.changeTasks([...tasks, { id: newId(), name: name.trim(), group }]);
          setName("");
        }}
      >
        <label className="field">
          <span>New assignment</span>
          <input type="text" value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        <Choices
          label="Color"
          value={group}
          options={[
            { value: "fire", label: "Red, fireground" },
            { value: "outside", label: "Yellow, outside help" },
          ]}
          onChange={setGroup}
        />
        <button type="submit" className="btn" disabled={!name.trim()}>
          Add to the list
        </button>
      </form>
      {!same && (
        <button type="button" className="btn" onClick={() => store.changeTasks(DEFAULT_TASKS)}>
          Put the original list back
        </button>
      )}
    </details>
  );
}

function MaydaySettings({ store, steps }) {
  const [label, setLabel] = useState("");
  const same = JSON.stringify(steps) === JSON.stringify(MAYDAY_STEPS);
  return (
    <details>
      <summary>MAYDAY checklist ({steps.length})</summary>
      <p className="hint">Changes apply to the next MAYDAY. One that was already called, and older logs, keep their own list.</p>
      <ol className="edit-list steps-list">
        {steps.map((step, i) => (
          <li key={step.key}>
            <Field
              label={`Step ${i + 1}`}
              value={step.label}
              maxLength={60}
              onSave={(text) => {
                const next = tidy(text);
                if (next) store.changeMaydaySteps(steps.map((x) => (x.key === step.key ? { ...x, label: next } : x)));
              }}
            />
            <button
              type="button"
              className="btn small"
              aria-label={`Move up ${step.label}`}
              disabled={i === 0}
              onClick={() => store.changeMaydaySteps([...steps.slice(0, i - 1), step, steps[i - 1], ...steps.slice(i + 1)])}
            >
              Up
            </button>
            <button
              type="button"
              className="btn small"
              aria-label={`Remove ${step.label}`}
              onClick={() => store.changeMaydaySteps(steps.filter((x) => x.key !== step.key))}
            >
              Remove
            </button>
          </li>
        ))}
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!tidy(label)) return;
          store.changeMaydaySteps([...steps, { key: newId(), label: tidy(label) }]);
          setLabel("");
        }}
      >
        <label className="field">
          <span>New step</span>
          <input type="text" value={label} maxLength={60} autoComplete="off" onChange={(e) => setLabel(e.target.value)} />
        </label>
        <button type="submit" className="btn" disabled={!tidy(label)}>
          Add to the checklist
        </button>
      </form>
      {!same && (
        <button type="button" className="btn" onClick={() => store.changeMaydaySteps(MAYDAY_STEPS)}>
          Put the original checklist back
        </button>
      )}
    </details>
  );
}
