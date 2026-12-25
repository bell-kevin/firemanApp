import { useState } from "react";
import { DEFAULT_TASKS, SETTING_CHOICES } from "../core/constants.js";
import { newId } from "../core/store.js";
import { playAlarm, unlockSound } from "../platform/alarm.js";
import { Choices } from "./common.jsx";

const minutes = (list) => list.map((m) => ({ value: m, label: m ? `${m} min` : "Off" }));

export function SettingsForm({ store, view, settings }) {
  const change = (patch) => store.changeSettings(patch);
  return (
    <div className="settings">
      <p className="hint">
        Set these to your department's rules. The app can't know them. They are kept on this device.
      </p>
      <Choices
        label="PAR reminder every"
        value={settings.parEvery}
        options={minutes(SETTING_CHOICES.parEvery)}
        onChange={(parEvery) => change({ parEvery })}
      />
      <Choices
        label="Crew timer alert at"
        value={settings.crewAlert}
        options={minutes(SETTING_CHOICES.crewAlert)}
        onChange={(crewAlert) => change({ crewAlert })}
      />
      <p className="hint">
        The timer counts time since you started it. It doesn't know how much air a crew has left.
      </p>
      <Choices
        label="Elapsed time marks every"
        value={settings.elapsedEvery}
        options={minutes(SETTING_CHOICES.elapsedEvery)}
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
