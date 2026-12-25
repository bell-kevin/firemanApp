// An incident is a list of things that happened, in order, each with the moment
// it happened. The board on screen is worked out from that list every time, and
// the list is also the log that gets shared afterwards. Nothing is ever edited
// or erased: taking something back adds an "undo" line of its own.

import {
  BENCHMARKS,
  CARD_COUNT,
  CREW_ALERT_REPEAT,
  CREW_WARN_BEFORE,
  DEFAULT_SETTINGS,
  DEFAULT_TASKS,
  MAYDAY_FIELDS,
  MAYDAY_STEPS,
  MINUTE,
  ORDERS,
  PAR_LATE,
  SIZE_UP,
  SIZE_UP_FIELDS,
  UNIT_STATUS,
} from "./constants.js";
import { formatClock, formatTimer } from "./time.js";

const labelOf = (list, key) => list.find((x) => x.key === key)?.label ?? key;
const people = (n) => (n > 0 ? ` (${n})` : "");

export function compareEvents(a, b) {
  return a.t - b.t || (a.n ?? 0) - (b.n ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function emptyState() {
  return {
    id: null,
    name: "",
    address: "",
    startedAt: null,
    endedAt: null,
    settings: { ...DEFAULT_SETTINGS },
    sizeUp: { done: {}, choice: {}, text: {} },
    units: {},
    unitOrder: [],
    tasks: {},
    taskOrder: [],
    cards: {},
    cardOrder: [],
    benchmarks: {},
    pars: [],
    parRequests: [],
    parSkips: [],
    // Crews that a finished PAR did not account for, and since when.
    missing: {},
    maydays: [],
    acks: {},
    log: [],
  };
}

const unitName = (s, id) => s.units[id]?.name ?? "A crew";
const taskName = (s, id) => s.tasks[id]?.name ?? "an assignment";
const running = (unit) => Boolean(unit?.timer && !unit.timer.stoppedAt);
const timerRead = (unit, t) =>
  unit?.timer ? formatTimer((unit.timer.stoppedAt ?? t) - unit.timer.startedAt) : "";

function cardOfUnit(s, unitId) {
  return s.cardOrder.map((id) => s.cards[id]).find((c) => c.unitId === unitId) ?? null;
}

function cardWords(s, card) {
  if (!card) return "";
  return [card.taskId && taskName(s, card.taskId), card.place].filter(Boolean).join(", ");
}

function stopTimer(unit, t) {
  if (running(unit)) unit.timer.stoppedAt = t;
}

function askForPar(s, t, reason) {
  s.parRequests.push({ at: t, reason });
}

// What each kind of event does to the board (`apply`) and how it reads in the
// log (`say`, which sees the board as it was just before). Both must cope with
// an event that points at something missing, because an entry can be undone.
const EVENTS = {
  start: {
    apply(s, e) {
      s.id = e.incident ?? e.id;
      s.name = e.name ?? "";
      s.address = e.address ?? "";
      s.startedAt = e.t;
      s.settings = { ...DEFAULT_SETTINGS, ...e.settings };
      for (const task of e.tasks ?? DEFAULT_TASKS) {
        s.tasks[task.id] = { ...task, doneAt: null };
        s.taskOrder.push(task.id);
      }
      for (let i = 0; i < CARD_COUNT; i++) addCard(s, `card-${i + 1}`);
      for (const unit of e.units ?? []) addUnit(s, unit, "enroute", e.t);
    },
    say: (s, e) =>
      `Incident started${e.name ? `: ${e.name}` : ""}${e.address ? ` at ${e.address}` : ""}` +
      (e.units?.length ? `. Enroute: ${e.units.map((u) => u.name).join(", ")}` : ""),
  },
  info: {
    apply(s, e) {
      if (e.name !== undefined) s.name = e.name;
      if (e.address !== undefined) s.address = e.address;
    },
    say: (s, e) => `Incident details: ${[e.name, e.address].filter(Boolean).join(", ") || "cleared"}`,
  },
  settings: {
    apply(s, e) {
      s.settings = { ...s.settings, ...e.patch };
    },
    say(s, e) {
      const words = {
        department: (v) => (v ? `department ${v}` : "department name removed"),
        parEvery: (v) => (v ? `PAR every ${v} min` : "PAR clock reminder off"),
        elapsedEvery: (v) => (v ? `elapsed time marks every ${v} min` : "elapsed time marks off"),
        crewAlert: (v) => (v ? `crew alert at ${v} min` : "crew alert off"),
        sound: (v) => (v ? "sound on" : "sound off"),
      };
      const said = Object.entries(e.patch ?? {}).map(([k, v]) => words[k]?.(v)).filter(Boolean);
      return said.length ? `Settings changed: ${said.join(", ")}` : null;
    },
  },

  // Size-up
  sizeUpDone: {
    apply(s, e) {
      s.sizeUp.done[e.key] = Boolean(e.done);
    },
    say: (s, e) => `${labelOf(SIZE_UP, e.key)}: ${e.done ? "done" : "not done"}`,
  },
  sizeUpChoice: {
    apply(s, e) {
      const before = s.sizeUp.choice[e.key];
      s.sizeUp.choice[e.key] = e.choice ?? null;
      if (e.choice) s.sizeUp.done[e.key] = true;
      if (e.key === "strategy" && before && e.choice && before !== e.choice) {
        askForPar(s, e.t, `Strategy changed to ${e.choice}`);
      }
    },
    say: (s, e) => `${labelOf(SIZE_UP, e.key)}: ${e.choice ?? "cleared"}`,
  },
  sizeUpText: {
    apply(s, e) {
      s.sizeUp.text[e.field] = e.text;
      const line = SIZE_UP.find((l) => l.fields?.some(([f]) => f === e.field));
      if (line && e.text) s.sizeUp.done[line.key] = true;
    },
    say: (s, e) => `${SIZE_UP_FIELDS[e.field] ?? e.field}: ${e.text || "cleared"}`,
  },

  // Crews
  unitAdd: {
    apply: (s, e) => addUnit(s, e.unit, e.status ?? "enroute", e.t),
    say: (s, e) =>
      `${e.unit.name}${people(e.unit.people)} added, ${UNIT_STATUS[e.status ?? "enroute"].toLowerCase()}`,
  },
  unitEdit: {
    apply(s, e) {
      const unit = s.units[e.unitId];
      if (!unit) return;
      if (e.name) unit.name = e.name;
      if (e.people !== undefined) unit.people = e.people;
    },
    say(s, e) {
      const unit = s.units[e.unitId];
      if (!unit) return null;
      const said = [];
      if (e.name && e.name !== unit.name) said.push(`${unit.name} is now ${e.name}`);
      if (e.people !== undefined && e.people !== unit.people) {
        said.push(`${e.name || unit.name} has ${e.people} ${e.people === 1 ? "person" : "people"}`);
      }
      return said.join(". ") || null;
    },
  },
  unitMove: {
    apply(s, e) {
      const unit = s.units[e.unitId];
      if (!unit) return;
      const card = cardOfUnit(s, e.unitId);
      if (card) card.unitId = null;
      stopTimer(unit, e.t);
      unit.status = e.to;
      unit.statusAt = e.t;
      seenOutside(s, unit.id, e.to);
    },
    say(s, e) {
      const unit = s.units[e.unitId];
      if (!unit) return null;
      const from = cardWords(s, cardOfUnit(s, e.unitId));
      return (
        `${unit.name}: ${UNIT_STATUS[e.to] ?? e.to}` +
        (from ? `, from ${from}` : "") +
        (running(unit) ? `. Timer stopped at ${timerRead(unit, e.t)}` : "")
      );
    },
  },

  // Assignment cards. The timer belongs to the crew and goes where the crew
  // goes. A crew that gets bumped off a card keeps its timer running, because
  // nobody has said that they are out.
  assign: {
    apply(s, e) {
      const card = s.cards[e.cardId];
      if (!card) return;
      const unit = s.units[e.unitId];
      if (unit && card.unitId !== unit.id) {
        const from = cardOfUnit(s, unit.id);
        if (from) from.unitId = null;
        const bumped = s.units[card.unitId];
        if (bumped) {
          bumped.status = "ready";
          bumped.statusAt = e.t;
        }
        card.unitId = unit.id;
        unit.status = "assigned";
        unit.statusAt = e.t;
      }
      const task = s.tasks[e.taskId];
      if (task && card.taskId !== task.id) {
        // Dragged here from another card.
        if (s.cards[e.from]?.taskId === task.id) s.cards[e.from].taskId = null;
        const before = card.taskId;
        card.taskId = task.id;
        task.doneAt = null;
        if (before && !isTaskOnBoard(s, before)) s.tasks[before].doneAt = e.t;
      }
      if (e.place !== undefined) card.place = e.place;
    },
    say(s, e) {
      const card = s.cards[e.cardId];
      if (!card) return null;
      const unit = s.units[e.unitId];
      const newUnit = unit && card.unitId !== unit.id ? unit : null;
      const newTask = s.tasks[e.taskId] && card.taskId !== e.taskId ? e.taskId : null;
      const newPlace = e.place !== undefined && e.place !== card.place;
      if (!newUnit && !newTask && !newPlace) return null;

      const after = { taskId: newTask ?? card.taskId, place: newPlace ? e.place : card.place };
      const words = cardWords(s, after);
      const more = [];
      if (newUnit) {
        const from = cardWords(s, cardOfUnit(s, newUnit.id));
        if (from) more.push(`moved from ${from}`);
      }
      const bumped = newUnit && s.units[card.unitId];
      if (bumped) {
        more.push(
          `${bumped.name} back to ${UNIT_STATUS.ready}` +
            (running(bumped) ? " with its timer still running" : "")
        );
      }
      if (newTask && card.taskId) {
        const elsewhere = s.cardOrder.some((id) => id !== card.id && s.cards[id].taskId === card.taskId);
        if (!elsewhere) more.push(`${taskName(s, card.taskId)} marked done`);
      }
      const who = newUnit ?? s.units[card.unitId];
      const first = !who
        ? `${words || "Card"}: no crew yet`
        : newUnit
          ? `${who.name}${people(who.people)} assigned${words ? `: ${words}` : ""}`
          : `${who.name}: ${words || "place cleared"}`;
      return [first, ...more].join(". ");
    },
  },
  // Takes the assignment off a card and leaves the crew on it.
  taskOff: {
    apply(s, e) {
      const card = s.cards[e.cardId];
      if (!card?.taskId) return;
      const task = s.tasks[card.taskId];
      card.taskId = null;
      if (task && !isTaskOnBoard(s, task.id)) task.doneAt = e.done ? e.t : null;
    },
    say(s, e) {
      const card = s.cards[e.cardId];
      if (!card?.taskId) return null;
      const who = card.unitId ? `${unitName(s, card.unitId)}: ` : "";
      return `${who}${taskName(s, card.taskId)} ${e.done ? "done" : "taken off"}`;
    },
  },
  clearCard: {
    apply(s, e) {
      const card = s.cards[e.cardId];
      if (!card) return;
      const unit = s.units[card.unitId];
      const task = card.taskId;
      card.unitId = null;
      card.taskId = null;
      card.place = "";
      if (unit) {
        stopTimer(unit, e.t);
        unit.status = e.to ?? "ready";
        unit.statusAt = e.t;
        seenOutside(s, unit.id, unit.status);
      }
      if (task && s.tasks[task] && !isTaskOnBoard(s, task)) {
        s.tasks[task].doneAt = e.done ? e.t : null;
      }
    },
    say(s, e) {
      const card = s.cards[e.cardId];
      if (!card || (!card.unitId && !card.taskId)) return null;
      const unit = s.units[card.unitId];
      const words = cardWords(s, card);
      return (
        (unit ? `${unit.name}: ${UNIT_STATUS[e.to ?? "ready"]}${words ? `, from ${words}` : ""}` : words) +
        (card.taskId ? (e.done ? ". Assignment done" : ". Assignment not finished") : "") +
        (running(unit) ? `. Timer stopped at ${timerRead(unit, e.t)}` : "")
      );
    },
  },
  cardAdd: {
    apply: (s, e) => addCard(s, e.cardId),
    say: () => null,
  },

  // Assignments
  taskAdd: {
    apply(s, e) {
      if (s.tasks[e.task.id]) return;
      s.tasks[e.task.id] = { group: "fire", ...e.task, doneAt: null };
      s.taskOrder.push(e.task.id);
    },
    say: (s, e) => `Assignment added to the list: ${e.task.name}`,
  },
  taskDone: {
    apply(s, e) {
      if (s.tasks[e.taskId]) s.tasks[e.taskId].doneAt = e.done ? e.t : null;
    },
    say: (s, e) =>
      s.tasks[e.taskId] ? `${taskName(s, e.taskId)}: ${e.done ? "done" : "back on the list"}` : null,
  },

  // Crew timers
  timerStart: {
    apply(s, e) {
      if (s.units[e.unitId]) s.units[e.unitId].timer = { startedAt: e.t, stoppedAt: null };
    },
    say(s, e) {
      const unit = s.units[e.unitId];
      if (!unit) return null;
      const words = cardWords(s, cardOfUnit(s, e.unitId));
      return running(unit)
        ? `${unit.name}: timer restarted, it read ${timerRead(unit, e.t)}`
        : `${unit.name}: timer started${words ? `, ${words}` : ""}`;
    },
  },
  timerStop: {
    apply: (s, e) => stopTimer(s.units[e.unitId], e.t),
    say(s, e) {
      const unit = s.units[e.unitId];
      return running(unit) ? `${unit.name}: out, timer stopped at ${timerRead(unit, e.t)}` : null;
    },
  },

  // Benchmarks and orders. Each one asks for a PAR.
  benchmark: {
    apply(s, e) {
      const label = labelOf(BENCHMARKS, e.key);
      const before = s.benchmarks[e.key];
      s.benchmarks[e.key] = e.on ? e.t : null;
      if (e.on) askForPar(s, e.t, label);
      // Taking one back also takes back the PAR it asked for.
      else s.parRequests = s.parRequests.filter((r) => !(r.reason === label && r.at === before));
    },
    say: (s, e) => `Benchmark: ${labelOf(BENCHMARKS, e.key)}${e.on ? "" : " taken back"}`,
  },
  order: {
    apply(s, e) {
      askForPar(s, e.t, `${labelOf(ORDERS, e.key)} ordered`);
    },
    say: (s, e) => `${labelOf(ORDERS, e.key).toUpperCase()} ordered`,
  },

  // PAR
  parStart: {
    apply(s, e) {
      s.pars.push({
        id: e.parId,
        reason: e.reason ?? "",
        startedAt: e.t,
        finishedAt: null,
        cancelledAt: null,
        unitIds: [...(e.unitIds ?? [])],
        answers: {},
        missingBefore: {},
      });
    },
    say: (s, e) => `PAR started${e.reason ? `: ${e.reason}` : ""}`,
  },
  parCrew: {
    apply(s, e) {
      const par = s.pars.find((p) => p.id === e.parId);
      if (!par) return;
      if (!par.unitIds.includes(e.unitId)) par.unitIds.push(e.unitId);
      if (e.ok === null) delete par.answers[e.unitId];
      else par.answers[e.unitId] = { ok: e.ok, people: s.units[e.unitId]?.people ?? 0, at: e.t };
      // A missing crew that answers is found. If the answer is taken back, it is
      // missing again, since the same moment as before.
      if (e.ok && s.missing[e.unitId]) {
        par.missingBefore[e.unitId] = s.missing[e.unitId];
        delete s.missing[e.unitId];
      } else if (!e.ok && par.missingBefore[e.unitId]) {
        s.missing[e.unitId] = par.missingBefore[e.unitId];
        delete par.missingBefore[e.unitId];
      }
    },
    say(s, e) {
      const unit = s.units[e.unitId];
      if (!unit) return null;
      if (e.ok === null) return `${unit.name}: PAR answer cleared`;
      return e.ok ? `${unit.name}: PAR${unit.people ? ` ${unit.people}` : ""}` : `${unit.name}: NO ANSWER to PAR`;
    },
  },
  parFinish: {
    apply(s, e) {
      const par = s.pars.find((p) => p.id === e.parId);
      if (!par || par.finishedAt) return;
      // Settle who this PAR was about, so that a crew nobody called is still on
      // its list afterwards.
      const { crews } = parSummary(s, par);
      par.unitIds = crews.map((c) => c.id);
      par.finishedAt = e.t;
      for (const crew of crews) {
        if (!crew.answer?.ok) s.missing[crew.id] ??= { since: e.t };
      }
      for (const m of s.maydays) {
        if (isActive(m) && par.startedAt >= m.startedAt && !m.steps.par) m.steps.par = e.t;
      }
    },
    say(s, e) {
      const par = s.pars.find((p) => p.id === e.parId);
      if (!par) return null;
      const sum = parSummary(s, par);
      const missing = sum.crews.filter((c) => !c.answer?.ok).map((c) => c.name);
      return (
        `PAR finished: ${sum.ok} of ${sum.total} crews, ${sum.people} people` +
        (missing.length ? `. NOT accounted for: ${missing.join(", ")}` : "")
      );
    },
  },
  // The commander has found out where a missing crew is.
  accounted: {
    apply(s, e) {
      delete s.missing[e.unitId];
    },
    say: (s, e) => (s.units[e.unitId] ? `${unitName(s, e.unitId)}: accounted for` : null),
  },
  parCancel: {
    apply(s, e) {
      const par = s.pars.find((p) => p.id === e.parId);
      if (par) par.cancelledAt = e.t;
    },
    say: () => "PAR stopped before it was finished",
  },
  parSkip: {
    apply: (s, e) => s.parSkips.push(e.t),
    say: (s, e) => `PAR skipped${e.reason ? `: ${e.reason}` : ""}`,
  },

  // MAYDAY
  maydayStart: {
    apply(s, e) {
      s.maydays.push({
        id: e.maydayId,
        startedAt: e.t,
        clearedAt: null,
        cancelledAt: null,
        unitId: null,
        text: {},
        // The checklist as it was when the MAYDAY was called, so that changing
        // it later never changes this one. Before a department could edit it,
        // the entry didn't carry a list.
        list: e.steps ?? MAYDAY_STEPS,
        // "Time the MAYDAY was called" is answered by pressing the button.
        steps: { time: e.t },
      });
      askForPar(s, e.t, "MAYDAY");
    },
    say: () => "MAYDAY called",
  },
  maydayUnit: {
    apply(s, e) {
      const m = s.maydays.find((x) => x.id === e.maydayId);
      if (m) m.unitId = e.unitId;
    },
    say: (s, e) => `MAYDAY: ${e.unitId ? unitName(s, e.unitId) : "crew cleared"}`,
  },
  maydayText: {
    apply(s, e) {
      const m = s.maydays.find((x) => x.id === e.maydayId);
      if (m) m.text[e.field] = e.text;
    },
    say: (s, e) =>
      `MAYDAY, ${(MAYDAY_FIELDS.find(([f]) => f === e.field)?.[1] ?? e.field).toLowerCase()}: ${e.text || "cleared"}`,
  },
  maydayStep: {
    apply(s, e) {
      const m = s.maydays.find((x) => x.id === e.maydayId);
      if (m) m.steps[e.key] = e.on ? e.t : null;
    },
    say(s, e) {
      const m = s.maydays.find((x) => x.id === e.maydayId);
      return `MAYDAY, ${labelOf(m?.list ?? MAYDAY_STEPS, e.key)}: ${e.on ? "done" : "not done"}`;
    },
  },
  maydayClear: {
    apply(s, e) {
      const m = s.maydays.find((x) => x.id === e.maydayId);
      if (m) m.clearedAt = e.t;
    },
    say(s, e) {
      const m = s.maydays.find((x) => x.id === e.maydayId);
      return m ? `MAYDAY cleared after ${formatTimer(e.t - m.startedAt)}` : null;
    },
  },
  maydayCancel: {
    apply(s, e) {
      const m = s.maydays.find((x) => x.id === e.maydayId);
      if (!m) return;
      m.cancelledAt = e.t;
      s.parRequests = s.parRequests.filter((r) => !(r.reason === "MAYDAY" && r.at === m.startedAt));
    },
    say: () => "MAYDAY was opened by mistake",
  },

  // Everything else
  ack: {
    apply(s, e) {
      s.acks[e.key] = e.t;
    },
    say: (s, e) => (e.label ? `Alert seen: ${e.label}` : null),
  },
  note: {
    apply() {},
    say: (s, e) => e.text,
  },
  clock: {
    apply() {},
    say: () => "The phone's clock was set back. The timers carried on.",
  },
  end: {
    apply(s, e) {
      s.endedAt = e.t;
      for (const unit of Object.values(s.units)) {
        if (!running(unit)) continue;
        stopTimer(unit, e.t);
        unit.timer.stoppedByEnd = true;
      }
    },
    say(s) {
      const still = s.unitOrder.map((id) => s.units[id]).filter(running).map((u) => u.name);
      return `Incident ended${still.length ? `. Timers stopped for ${still.join(", ")}` : ""}`;
    },
  },
  reopen: {
    // Ending by mistake must not cost a crew its time, so those timers go on
    // from when they were started.
    apply(s) {
      s.endedAt = null;
      for (const unit of Object.values(s.units)) {
        if (unit.timer?.stoppedByEnd) unit.timer = { startedAt: unit.timer.startedAt, stoppedAt: null };
      }
    },
    say: () => "Incident reopened",
  },
};

function addUnit(s, unit, status, t) {
  if (!unit?.id || s.units[unit.id]) return;
  s.units[unit.id] = {
    id: unit.id,
    name: unit.name,
    people: unit.people ?? 0,
    status,
    statusAt: t,
    timer: null,
  };
  s.unitOrder.push(unit.id);
}

function addCard(s, id) {
  if (s.cards[id]) return;
  s.cards[id] = { id, taskId: null, unitId: null, place: "" };
  s.cardOrder.push(id);
}

// Moving a crew here means that somebody has seen it outside. Being bumped off a
// card by another crew doesn't.
function seenOutside(s, unitId, status) {
  if (status === "ready" || status === "rehab" || status === "released") delete s.missing[unitId];
}

const isTaskOnBoard = (s, taskId) => s.cardOrder.some((id) => s.cards[id].taskId === taskId);

export const isActive = (mayday) => !mayday.clearedAt && !mayday.cancelledAt;

// Entries that "Undo" steps over: they changed nothing on the board that
// somebody would want back.
const NOT_UNDOABLE = new Set(["start", "undo", "ack", "clock", "cardAdd", "settings", "reopen", "end"]);

// Works out the board and the log from the list of events.
export function replay(events) {
  const sorted = [...events].sort(compareEvents);
  const undoneAt = new Map();
  for (const e of sorted) if (e.type === "undo") undoneAt.set(e.target, e.t);

  const s = emptyState();
  const said = new Map();
  let lastUndoable = null;

  for (const e of sorted) {
    if (e.type === "undo") {
      if (said.has(e.target)) s.log.push({ id: e.id, t: e.t, type: e.type, text: `Undone: ${said.get(e.target)}` });
      continue;
    }
    const kind = EVENTS[e.type];
    if (!kind) continue; // Written by a newer version of the app.
    // One entry that makes no sense must never keep the rest of the board from
    // showing.
    try {
      const text = kind.say(s, e);
      const undone = undoneAt.has(e.id);
      if (text) {
        said.set(e.id, text);
        s.log.push({ id: e.id, t: e.t, type: e.type, text, undone });
      }
      if (undone) continue;
      kind.apply(s, e);
      if (text && !NOT_UNDOABLE.has(e.type)) lastUndoable = { id: e.id, text, t: e.t };
    } catch {
      s.log.push({ id: `${e.id}-unread`, t: e.t, type: "unread", text: `An entry could not be read (${e.type})` });
    }
  }
  s.canUndo = s.endedAt ? null : lastUndoable;
  return s;
}

// ---------------------------------------------------------------------------
// Reading the board

export const isRunning = running;

export function unitsWith(s, status) {
  return s.unitOrder.map((id) => s.units[id]).filter((u) => u.status === status);
}

export { cardOfUnit, cardWords };

// Where a crew goes when it is given an assignment without a card being picked:
// a card that is already waiting for a crew on that assignment, or an empty one.
export function cardFor(s, taskId) {
  const cards = s.cardOrder.map((id) => s.cards[id]);
  return (
    (taskId && cards.find((c) => c.taskId === taskId && !c.unitId)) ??
    cards.find((c) => !c.unitId && !c.taskId) ??
    null
  );
}

export function openTasks(s) {
  return s.taskOrder.map((id) => s.tasks[id]).filter((task) => !task.doneAt);
}

export function doneTasks(s) {
  return s.taskOrder
    .map((id) => s.tasks[id])
    .filter((task) => task.doneAt)
    .sort((a, b) => a.doneAt - b.doneAt);
}

export function crewsOnTask(s, taskId) {
  return s.cardOrder
    .map((id) => s.cards[id])
    .filter((c) => c.taskId === taskId)
    .map((c) => (c.unitId ? unitName(s, c.unitId) : "no crew"));
}

export function crewTimer(s, unit, now) {
  if (!unit?.timer) return { state: "off", ms: 0 };
  const ms = (unit.timer.stoppedAt ?? now) - unit.timer.startedAt;
  if (unit.timer.stoppedAt) return { state: "stopped", ms };
  const limit = s.settings.crewAlert * MINUTE;
  if (limit && ms >= limit) return { state: "over", ms };
  if (limit && ms >= limit - Math.min(CREW_WARN_BEFORE, limit / 2)) return { state: "soon", ms };
  return { state: "running", ms };
}

// Crews that have to answer a PAR: any that the last one missed, everyone with an
// assignment, and anyone whose timer is still running wherever their name is.
export function parCrews(s) {
  const first = (u) => (s.missing[u.id] ? 2 : 0) + (running(u) ? 1 : 0);
  return s.unitOrder
    .map((id) => s.units[id])
    .filter((u) => u.status === "assigned" || running(u) || s.missing[u.id])
    .sort((a, b) => first(b) - first(a));
}

export function missingCrews(s) {
  return s.unitOrder
    .filter((id) => s.missing[id])
    .map((id) => ({ ...s.units[id], since: s.missing[id].since }))
    .sort((a, b) => a.since - b.since);
}

export function parSummary(s, par) {
  const ids = [...par.unitIds];
  if (!par.finishedAt && !par.cancelledAt) {
    for (const u of parCrews(s)) if (!ids.includes(u.id)) ids.push(u.id);
  }
  const crews = ids
    .filter((id) => s.units[id])
    .map((id) => ({ ...s.units[id], answer: par.answers[id] ?? null }));
  const ok = crews.filter((c) => c.answer?.ok);
  return {
    crews,
    total: crews.length,
    ok: ok.length,
    people: ok.reduce((sum, c) => sum + c.answer.people, 0),
    waiting: crews.filter((c) => !c.answer).length,
    missing: crews.filter((c) => c.answer && !c.answer.ok),
  };
}

export function parStatus(s, now) {
  const open = s.pars.find((p) => !p.finishedAt && !p.cancelledAt) ?? null;
  if (!s.startedAt || s.endedAt) return { open: null, due: null, nextAt: null };
  const finished = s.pars.filter((p) => p.finishedAt);
  const skippedSince = (t) => s.parSkips.some((at) => at >= t);

  const every = s.settings.parEvery * MINUTE;
  const reasons = [];
  let nextAt = null;
  if (every) {
    const mark = Math.floor((now - s.startedAt) / every);
    nextAt = s.startedAt + (mark + 1) * every;
    const markAt = s.startedAt + mark * every;
    if (mark > 0 && !finished.some((p) => p.finishedAt >= markAt) && !skippedSince(markAt)) {
      reasons.push({ at: markAt, reason: `${mark * s.settings.parEvery} minutes` });
    }
  }
  // After a benchmark, a change of strategy or a MAYDAY, only a PAR that began
  // afterwards counts. Crews that answered before it may have moved since.
  for (const r of s.parRequests) {
    if (!finished.some((p) => p.startedAt >= r.at) && !skippedSince(r.at)) reasons.push(r);
  }
  if (!reasons.length) return { open, due: null, nextAt };
  reasons.sort((a, b) => a.at - b.at);
  return {
    open,
    due: { at: reasons[0].at, reason: [...new Set(reasons.map((r) => r.reason))].join(", ") },
    nextAt,
  };
}

// The strip of marks: 5, 10, 15 ... 60, then 65 ... 120 in the second hour. The
// minutes of each PAR are on it too, also when they fall between two marks. With
// marks closer together the strip covers less than an hour, so that it still fits
// on a phone, and with marks more than an hour apart it covers more.
const STRIP_MARKS = 12;
export function elapsedMarks(s, now) {
  const every = s.settings.elapsedEvery;
  const par = s.settings.parEvery;
  if (!every || !s.startedAt) return [];
  const minutes = Math.floor(((s.endedAt ?? now) - s.startedAt) / MINUTE);
  const isPar = (m) => Boolean(par) && m % par === 0;
  const strip = (span) => {
    const from = Math.floor(minutes / span) * span;
    const marks = [];
    for (let m = from + 1; m <= from + span; m++) {
      if (m % every === 0 || isPar(m)) marks.push({ minute: m, passed: minutes >= m, par: isPar(m) });
    }
    return marks;
  };
  const spans = [Math.ceil(every / 60) * 60, 60, 30, 20, 15, 12];
  // The most numbers that any strip this long can have, wherever it starts.
  const most = (span) => Math.ceil(span / every) + (par && par % every ? Math.ceil(span / par) : 0);
  return strip(spans.find((span) => most(span) <= STRIP_MARKS) ?? STRIP_MARKS);
}

export function lastElapsedMark(s, now) {
  const every = s.settings.elapsedEvery * MINUTE;
  if (!every || !s.startedAt || s.endedAt) return null;
  const n = Math.floor((now - s.startedAt) / every);
  return n > 0 ? { minute: n * s.settings.elapsedEvery, at: s.startedAt + n * every } : null;
}

// What needs the commander's attention right now, most urgent first. Worked out
// from the clock each time, so an alert that came up while the phone was asleep
// is waiting when it wakes.
export function dueAlerts(s, now) {
  if (!s.startedAt || s.endedAt) return [];
  const alerts = [];
  // A crew that a PAR missed stays up until it is found. Seeing the alert only
  // quiets it for a while; it never takes it away.
  for (const crew of missingCrews(s)) {
    const round = Math.floor((now - crew.since) / CREW_ALERT_REPEAT);
    const key = `missing:${crew.id}:${crew.since}:${round}`;
    alerts.push({
      key,
      kind: "missing",
      unitId: crew.id,
      at: crew.since,
      quiet: Boolean(s.acks[key]),
      title: `${crew.name} is not accounted for`,
      detail: `since ${formatClock(crew.since)}`,
    });
  }
  const limit = s.settings.crewAlert * MINUTE;
  if (limit) {
    for (const id of s.unitOrder) {
      const unit = s.units[id];
      if (!running(unit)) continue;
      const over = now - unit.timer.startedAt - limit;
      if (over < 0) continue;
      const round = Math.floor(over / CREW_ALERT_REPEAT);
      const key = `crew:${id}:${unit.timer.startedAt}:${round}`;
      if (s.acks[key]) continue;
      alerts.push({
        key,
        kind: "crew",
        unitId: id,
        at: unit.timer.startedAt + limit + round * CREW_ALERT_REPEAT,
        title: `${unit.name} has been on the timer ${Math.floor((now - unit.timer.startedAt) / MINUTE)} minutes`,
      });
    }
  }
  const { open, due } = parStatus(s, now);
  if (due && !open) {
    alerts.push({ key: `par:${due.at}`, kind: "par", at: due.at, title: "PAR due", detail: due.reason });
  }
  if (open && now - open.startedAt >= PAR_LATE) {
    const waiting = parSummary(s, open).crews.filter((c) => !c.answer?.ok).map((c) => c.name);
    alerts.push({
      key: `par-late:${open.id}`,
      kind: "par",
      at: open.startedAt + PAR_LATE,
      title: "PAR not finished",
      detail: waiting.length ? `Waiting on ${waiting.join(", ")}` : "Every crew has answered",
    });
  }
  const urgency = ["missing", "crew", "par"];
  return alerts.sort((a, b) => urgency.indexOf(a.kind) - urgency.indexOf(b.kind) || a.at - b.at);
}

export function activeMaydays(s) {
  return s.maydays.filter(isActive);
}
