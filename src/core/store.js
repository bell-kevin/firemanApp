// Keeps the incidents: saves every entry the moment it is made, reads them back
// after a restart, and tells the screen when something changed.
//
// `storage` is where entries are saved (see storage.js). It must offer
//   load()              every saved entry, as { [incident]: entry[] }
//   append(incident, e) save one entry, throwing if it could not be saved
//   remove(incident)    forget one incident
//   get(key), set(key, value)   the crew list, the settings and the two lists
//   onChange(callback)  optional: entries saved by another tab
//   broken              optional: true when nothing could be saved at the start

import { DEFAULT_SETTINGS, DEFAULT_TASKS, MAYDAY_STEPS } from "./constants.js";
import { replay } from "./incident.js";
import { createClock } from "./time.js";

let lastId = 0;
export function newId() {
  lastId += 1;
  const random = Math.floor(Math.random() * 36 ** 6).toString(36);
  return `${Date.now().toString(36)}-${lastId.toString(36)}-${random}`;
}

export function createStore({ storage, clock = createClock() }) {
  const incidents = new Map(); // id -> { events, state }
  const unsaved = []; // [incident, event] that storage refused
  const listeners = new Set();
  let currentId = null;
  let count = 0;
  let settings = { ...DEFAULT_SETTINGS };
  let tasks = DEFAULT_TASKS;
  let maydaySteps = MAYDAY_STEPS;
  let roster = [];
  let view = null;

  function refresh() {
    const past = [...incidents.values()]
      .map((x) => x.state)
      .filter((s) => s.startedAt && s.id !== currentId)
      .sort((a, b) => b.startedAt - a.startedAt);
    view = {
      incident: currentId ? incidents.get(currentId).state : null,
      past,
      settings,
      tasks,
      maydaySteps,
      roster,
      // Known at once when nothing could be saved, and gone once an entry is.
      saveProblem: unsaved.length > 0 || Boolean(storage.broken),
    };
    for (const listener of listeners) listener();
  }

  function put(id, event) {
    const entry = incidents.get(id) ?? { events: [], state: null };
    if (entry.events.some((e) => e.id === event.id)) return false;
    entry.events.push(event);
    entry.state = replay(entry.events);
    incidents.set(id, entry);
    count = Math.max(count, (event.n ?? 0) + 1);
    return true;
  }

  function trySave() {
    while (unsaved.length) {
      try {
        storage.append(...unsaved[0]);
      } catch {
        return;
      }
      storage.broken = false;
      unsaved.shift();
    }
  }

  function record(id, type, data) {
    const event = { ...data, id: newId(), n: count, t: clock.now(), type };
    put(id, event);
    unsaved.push([id, event]);
    trySave();
    refresh();
    return event;
  }

  function saveSetting(key, value) {
    try {
      storage.set(key, value);
    } catch {
      // The board matters more than a preference. It still applies until the
      // app is closed.
    }
  }

  // Load everything. An incident that was never ended is opened again.
  for (const [id, events] of Object.entries(storage.load())) {
    const state = replay(events);
    if (!state.startedAt) continue;
    incidents.set(id, { events: [...events], state });
    for (const e of events) count = Math.max(count, (e.n ?? 0) + 1);
  }
  settings = { ...settings, ...storage.get("settings") };
  tasks = storage.get("tasks") ?? tasks;
  maydaySteps = storage.get("mayday") ?? maydaySteps;
  roster = storage.get("roster") ?? roster;

  const lastTime = (id) => Math.max(...incidents.get(id).events.map((e) => e.t));
  function open(id) {
    currentId = id;
    clock.reset();
    // A new entry must never come out before the ones already there.
    clock.notBefore(lastTime(id));
  }
  const unfinished = [...incidents.keys()].filter((id) => !incidents.get(id).state.endedAt);
  if (unfinished.length) open(unfinished.sort((a, b) => lastTime(b) - lastTime(a))[0]);

  storage.onChange?.((id, event) => {
    if (put(id, event)) refresh();
  });

  refresh();

  return {
    now: clock.now,
    getView: () => view,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    start({ name = "", address = "", units = [] } = {}) {
      clock.reset();
      const id = newId();
      currentId = id;
      record(id, "start", { incident: id, name, address, units, settings, tasks });
      return id;
    },
    // Add an entry to the incident on screen.
    log(type, data = {}) {
      if (!currentId) return null;
      return record(currentId, type, data);
    },
    undo() {
      const target = currentId && incidents.get(currentId).state.canUndo;
      if (target) record(currentId, "undo", { target: target.id });
    },
    open(id) {
      if (!incidents.has(id)) return;
      open(id);
      refresh();
    },
    close() {
      currentId = null;
      clock.reset();
      refresh();
    },
    remove(id) {
      if (id === currentId || !incidents.has(id)) return;
      storage.remove(id);
      incidents.delete(id);
      refresh();
    },
    // Called every second: try again to save anything that wasn't, and note in
    // the log when the phone's clock was set back.
    tick() {
      if (unsaved.length) {
        trySave();
        if (!unsaved.length) refresh();
      }
      clock.now();
      if (clock.takeSetBack() && currentId && !incidents.get(currentId).state.endedAt) {
        record(currentId, "clock", {});
      }
    },

    // Preferences for this phone. During an incident they also apply to it, and
    // the change is logged.
    changeSettings(patch) {
      settings = { ...settings, ...patch };
      saveSetting("settings", settings);
      const running = currentId && !incidents.get(currentId).state.endedAt;
      if (running) record(currentId, "settings", { patch });
      else refresh();
    },
    changeTasks(next) {
      tasks = next;
      saveSetting("tasks", tasks);
      refresh();
    },
    // For the next MAYDAY. One that was called keeps the list it was called with.
    changeMaydaySteps(next) {
      maydaySteps = next;
      saveSetting("mayday", maydaySteps);
      refresh();
    },
    changeRoster(next) {
      roster = next;
      saveSetting("roster", roster);
      refresh();
    },
  };
}
