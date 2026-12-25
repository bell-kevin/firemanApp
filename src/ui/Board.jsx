// The worksheet itself. On a tablet or a computer all of it shows at once, laid
// out like the paper. On a phone it is split over three tabs.

import { useRef, useState } from "react";
import { BENCHMARKS, ORDERS, SIZE_UP, worksheetTitle } from "../core/constants.js";
import {
  activeMaydays,
  cardFor,
  crewTimer,
  crewsOnTask,
  doneTasks,
  elapsedMarks,
  missingCrews,
  openTasks,
  parStatus,
  parSummary,
  unitsWith,
} from "../core/incident.js";
import { newId } from "../core/store.js";
import { formatClock, formatDate, formatElapsed, formatTimer } from "../core/time.js";
import { useTicking } from "../platform/ticker.js";
import { AlertBar } from "./Alerts.jsx";
import { Field, TwoTaps, useWide } from "./common.jsx";
import { useDragging } from "./drag.js";
import { LogPanel } from "./Log.jsx";
import { Sheets } from "./Sheets.jsx";
import { Toast } from "./Toast.jsx";

const TABS = [
  ["board", "Board"],
  ["sizeup", "Size-Up"],
  ["log", "Log"],
];

export function Board({ store, ticker, view }) {
  const s = view.incident;
  const [tab, setTab] = useState("board");
  const [sheet, setSheet] = useState(null);
  const root = useRef(null);
  const actions = boardActions(store, setSheet);
  useDragging(root, (what, where) => actions.dropped(what, where));

  const wide = useWide();
  const mayday = activeMaydays(s)[0];
  return (
    <div className={`board ${mayday ? "in-mayday" : ""}`} data-tab={wide ? "all" : tab} ref={root}>
      <Header s={s} ticker={ticker} actions={actions} setSheet={setSheet} />
      <AlertBar s={s} ticker={ticker} store={store} actions={actions} setSheet={setSheet} saveProblem={view.saveProblem} />
      <main className="panels">
        <div className="band top">
          <SizeUp s={s} store={store} />
          <Column
            title="Enroute"
            className="enroute"
            drop="crews:enroute"
            crews={unitsWith(s, "enroute")}
            {...{ s, ticker, setSheet }}
            foot={
              <button type="button" className="btn" onClick={() => setSheet({ kind: "addCrew" })}>
                + Add crew
              </button>
            }
          />
          <Column
            title="Ready For Assignment"
            className="ready"
            drop="crews:ready"
            crews={unitsWith(s, "ready")}
            {...{ s, ticker, setSheet }}
          >
            <RehabList s={s} ticker={ticker} setSheet={setSheet} />
          </Column>
          <MaydayPanel s={s} ticker={ticker} store={store} steps={view.maydaySteps} actions={actions} setSheet={setSheet} />
        </div>
        <div className="band bottom">
          <TaskList s={s} setSheet={setSheet} />
          <section className="work" aria-label="Crews at work">
            <Marks s={s} ticker={ticker} store={store} orders={!wide} />
            <div className="cards">
              {s.cardOrder.map((id) => (
                <CrewCard key={id} card={s.cards[id]} {...{ s, ticker, actions, setSheet }} />
              ))}
              <button type="button" className="card add-card" onClick={() => actions.newCard()}>
                + Assign a crew
              </button>
            </div>
          </section>
        </div>
        {!wide && <LogPanel s={s} store={store} setSheet={setSheet} />}
      </main>
      <nav className="tabs" aria-label="Parts of the worksheet">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>
      <Toast s={s} store={store} ticker={ticker} />
      {sheet && (
        <Sheets sheet={sheet} setSheet={setSheet} {...{ s, store, ticker, view, actions }} />
      )}
    </div>
  );
}

// Everything a tap or a drop can do, in one place.
export function boardActions(store, setSheet) {
  const board = () => store.getView().incident;
  function assign({ unitId, taskId, cardId, place, from }) {
    let card = cardId;
    if (!card) {
      card = cardFor(board(), taskId)?.id;
      if (!card) {
        card = `card-${newId()}`;
        store.log("cardAdd", { cardId: card });
      }
    }
    store.log("assign", {
      cardId: card,
      ...(unitId && { unitId }),
      ...(taskId && { taskId }),
      ...(place !== undefined && { place }),
      ...(from && { from }),
    });
    return card;
  }
  return {
    assign,
    startTimer: (unitId) => store.log("timerStart", { unitId }),
    newCard() {
      let card = cardFor(board())?.id;
      if (!card) {
        card = `card-${newId()}`;
        store.log("cardAdd", { cardId: card });
      }
      setSheet({ kind: "card", cardId: card });
    },
    startPar(reason) {
      const s = board();
      const { open } = parStatus(s, store.now());
      if (!open) store.log("parStart", { parId: newId(), reason, unitIds: [] });
      setSheet({ kind: "par" });
    },
    startMayday(unitId) {
      const already = unitId && activeMaydays(board()).find((m) => m.unitId === unitId);
      if (already) return setSheet({ kind: "mayday", maydayId: already.id });
      const maydayId = newId();
      store.log("maydayStart", { maydayId, steps: store.getView().maydaySteps });
      if (unitId) store.log("maydayUnit", { maydayId, unitId });
      return setSheet({ kind: "mayday", maydayId });
    },
    dropped(what, where) {
      const [kind, id, from] = what.split(":");
      const [place, target] = where.split(":");
      if (kind === "crew") {
        if (place === "card") assign({ cardId: target, unitId: id });
        else if (place === "crews") {
          if (board().units[id]?.status !== target) store.log("unitMove", { unitId: id, to: target });
        } else if (place === "task") assign({ unitId: id, taskId: target });
        else if (place === "done") {
          const card = board().cardOrder.find((c) => board().cards[c].unitId === id);
          if (card) store.log("clearCard", { cardId: card, done: true, to: "ready" });
        }
      } else if (kind === "task") {
        if (place === "card") {
          if (from !== target) assign({ cardId: target, taskId: id, from });
        } else if (place === "crew") {
          const card = board().cardOrder.find((c) => board().cards[c].unitId === target);
          assign({ unitId: target, taskId: id, cardId: card, from });
        } else if (place === "done" || place === "todo") {
          const done = place === "done";
          if (from) store.log("taskOff", { cardId: from, done });
          else if (Boolean(board().tasks[id]?.doneAt) !== done) store.log("taskDone", { taskId: id, done });
        }
      }
    },
  };
}

function Header({ s, ticker, actions, setSheet }) {
  const mayday = activeMaydays(s)[0];
  return (
    <header className="head">
      <h1>{worksheetTitle(s.settings.department)}</h1>
      <div className="head-row">
        <button type="button" className="clock" onClick={() => setSheet({ kind: "details" })} aria-label="Incident details">
          <strong>
            <Elapsed s={s} ticker={ticker} />
          </strong>
          <span>
            <i className="date">{formatDate(s.startedAt)} </i>
            {formatClock(s.startedAt)}
            {s.name || s.address ? ` · ${s.name || s.address}` : ""}
          </span>
        </button>
        <ParButton s={s} ticker={ticker} actions={actions} setSheet={setSheet} />
        {mayday ? (
          <button type="button" className="mayday-button on" onClick={() => setSheet({ kind: "mayday", maydayId: mayday.id })}>
            <strong>MAYDAY</strong>
            <Since from={mayday.startedAt} ticker={ticker} />
          </button>
        ) : (
          <button type="button" className="mayday-button" onClick={() => actions.startMayday()}>
            <strong>MAYDAY</strong>
          </button>
        )}
        <div className="head-more">
          <button type="button" className="btn out" onClick={() => setSheet({ kind: "orders" })}>
            Crews out
          </button>
          <button type="button" className="btn" onClick={() => setSheet({ kind: "log" })}>
            Log
          </button>
          <button type="button" className="btn" onClick={() => setSheet({ kind: "settings" })}>
            Settings
          </button>
        </div>
      </div>
    </header>
  );
}

const Elapsed = ({ s, ticker }) =>
  useTicking(ticker, (now) => formatElapsed((s.endedAt ?? now) - s.startedAt));

export const Since = ({ from, ticker }) => useTicking(ticker, (now) => formatTimer(now - from));

function ParButton({ s, ticker, actions, setSheet }) {
  const text = useTicking(ticker, (now) => {
    const { open, due, nextAt } = parStatus(s, now);
    if (open) {
      const sum = parSummary(s, open);
      return `open|${sum.total - sum.waiting} of ${sum.total}`;
    }
    if (due) return `due|${due.reason}`;
    const missing = missingCrews(s).length;
    if (missing) return `missing|${missing} no PAR`;
    return nextAt ? `wait|in ${formatTimer(nextAt - now + 999)}` : "wait|start one";
  });
  const [state, words] = text.split("|");
  return (
    <button
      type="button"
      className={`par-button ${state}`}
      onClick={() => (state === "wait" || state === "missing" ? setSheet({ kind: "par" }) : actions.startPar(state === "due" ? words : ""))}
    >
      <strong>{state === "due" ? "PAR due" : "PAR"}</strong>
      <span>{words}</span>
    </button>
  );
}

function SizeUp({ s, store }) {
  const [open, setOpen] = useState(null);
  return (
    <section className="panel sizeup" aria-label="Initial Size-Up">
      <h2>Initial Size-Up:</h2>
      {SIZE_UP.map((line) => {
        const done = Boolean(s.sizeUp.done[line.key]);
        const typed = (line.fields ?? []).filter(([f]) => s.sizeUp.text[f]);
        return (
          <div className="line" key={line.key}>
            <div className="line-head">
              <button
                type="button"
                className="tick"
                role="checkbox"
                aria-checked={done}
                onClick={() => store.log("sizeUpDone", { key: line.key, done: !done })}
              >
                <i aria-hidden="true" />
                <b>{line.label}</b>
              </button>
              {line.fields && (
                <button
                  type="button"
                  className="btn small"
                  aria-expanded={open === line.key}
                  aria-label={`Write down ${line.label}`}
                  onClick={() => setOpen(open === line.key ? null : line.key)}
                >
                  {open === line.key ? "Done" : "Write"}
                </button>
              )}
            </div>
            {line.choices && (
              <div className="picks" role="group" aria-label={line.label}>
                {line.choices.map((choice) => {
                  const on = s.sizeUp.choice[line.key] === choice;
                  return (
                    <button
                      key={choice}
                      type="button"
                      className="pick"
                      aria-pressed={on}
                      onClick={() => store.log("sizeUpChoice", { key: line.key, choice: on ? null : choice })}
                    >
                      <i aria-hidden="true" />
                      {choice}
                    </button>
                  );
                })}
              </div>
            )}
            {line.fields && open !== line.key && (
              <p className="written">
                {typed.length
                  ? typed.map(([f, label]) => `${label}: ${s.sizeUp.text[f]}`).join(" / ")
                  : line.fields.map(([, label]) => label).join(" / ")}
              </p>
            )}
            {open === line.key && (
              <div className="fields">
                {line.fields.map(([f, label]) => (
                  <Field
                    key={f}
                    label={label}
                    value={s.sizeUp.text[f]}
                    onSave={(text) => store.log("sizeUpText", { field: f, text })}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Column({ title, className, drop, crews, s, ticker, setSheet, foot, children }) {
  return (
    <section className={`panel column ${className}`} data-drop={drop} aria-label={title}>
      <h2>{title}</h2>
      <div className="chips">
        {crews.map((u) => (
          <CrewChip key={u.id} unit={u} {...{ s, ticker, setSheet }} />
        ))}
        {!crews.length && <p className="none">None</p>}
      </div>
      {children}
      {foot}
    </section>
  );
}

function RehabList({ s, ticker, setSheet }) {
  const rehab = unitsWith(s, "rehab");
  if (!rehab.length) return null;
  return (
    <div className="rehab" data-drop="crews:rehab">
      <h3>Rehab</h3>
      <div className="chips">
        {rehab.map((u) => (
          <CrewChip key={u.id} unit={u} {...{ s, ticker, setSheet }} />
        ))}
      </div>
    </div>
  );
}

// A crew that isn't on a card. If its timer is still running, that shows here.
function CrewChip({ unit, s, ticker, setSheet }) {
  const timer = useTicking(ticker, (now) => {
    const t = crewTimer(s, unit, now);
    return t.state === "off" || t.state === "stopped" ? "" : `${t.state}|${formatTimer(t.ms)}`;
  });
  const [state, read] = timer.split("|");
  return (
    <button
      type="button"
      className={`chip crew ${state} ${s.missing[unit.id] ? "lost" : ""}`}
      data-drag={`crew:${unit.id}`}
      data-drop={`crew:${unit.id}`}
      onClick={() => setSheet({ kind: "crew", unitId: unit.id })}
    >
      {unit.name}
      {unit.people ? <small>{unit.people}</small> : null}
      {read && <em>{read}</em>}
      {s.missing[unit.id] && <b className="no-par">No PAR</b>}
    </button>
  );
}

// Lets a name such as Support/Backup Lines wrap after the slash.
const breakable = (name) =>
  name.split("/").flatMap((part, i) => (i ? ["/", <wbr key={i} />, part] : [part]));

function TaskList({ s, setSheet }) {
  const done = doneTasks(s);
  const chip = (task) => {
    const crews = crewsOnTask(s, task.id);
    return (
      <button
        key={task.id}
        type="button"
        className={`chip task ${task.group} ${crews.length ? "given" : ""}`}
        data-drag={`task:${task.id}`}
        data-drop={`task:${task.id}`}
        onClick={() => setSheet({ kind: "task", taskId: task.id })}
      >
        <span>{breakable(task.name)}</span>
        {crews.length > 0 && <small>{crews.join(", ")}</small>}
      </button>
    );
  };
  return (
    <>
      <section className="panel column todo" data-drop="todo:" aria-label="Assignments">
        <h2>Assignments</h2>
        <div className="chips">
          {openTasks(s).map(chip)}
          <button type="button" className="chip add" onClick={() => setSheet({ kind: "addTask" })}>
            + Other
          </button>
        </div>
      </section>
      <section className="panel column done" data-drop="done:" aria-label="Done">
        <h2>Done</h2>
        <div className="chips">
          {done.map(chip)}
          {!done.length && <p className="none">None yet</p>}
        </div>
      </section>
    </>
  );
}

// Orders for crews to come out. The app doesn't tell the crews: the radio does.
export function Orders({ store, onDone }) {
  return ORDERS.map((o) => (
    <TwoTaps
      key={o.key}
      className="out"
      again={`Tap again: ${o.label}`}
      onConfirm={() => {
        store.log("order", { key: o.key });
        onDone?.();
      }}
    >
      {o.label}
    </TwoTaps>
  ));
}

function Marks({ s, ticker, store, orders }) {
  const strip = useTicking(ticker, (now) =>
    elapsedMarks(s, now)
      .map((m) => `${m.minute}${m.passed ? "x" : ""}${m.par ? "p" : ""}`)
      .join(" ")
  );
  return (
    <div className="marks">
      <b>Benchmarks:</b>
      <div className="benchmarks" role="group" aria-label="Benchmarks">
        {BENCHMARKS.map((b) => (
          <button
            key={b.key}
            type="button"
            className="pick"
            aria-pressed={Boolean(s.benchmarks[b.key])}
            onClick={() => store.log("benchmark", { key: b.key, on: !s.benchmarks[b.key] })}
          >
            <i aria-hidden="true" />
            <span>
              {b.label}
              <small>{s.benchmarks[b.key] ? formatClock(s.benchmarks[b.key]) : "PAR"}</small>
            </span>
          </button>
        ))}
      </div>
      {strip && (
        <div className="strip" role="img" aria-label="Elapsed time marks">
          {strip.split(" ").map((m) => {
            const minute = parseInt(m, 10);
            return (
              <span key={minute} className={`${m.includes("x") ? "passed" : ""} ${m.includes("p") ? "par" : ""}`}>
                {minute}
                {m.includes("p") && <small>PAR</small>}
              </span>
            );
          })}
        </div>
      )}
      {orders && (
        <div className="orders" role="group" aria-label="Order crews out">
          <b>Crews out:</b>
          <Orders store={store} />
        </div>
      )}
    </div>
  );
}

function CrewCard({ card, s, ticker, actions, setSheet }) {
  const unit = s.units[card.unitId];
  const task = s.tasks[card.taskId];
  const state = useTicking(ticker, (now) => crewTimer(s, unit, now).state);
  const open = () => setSheet({ kind: "card", cardId: card.id });
  const empty = !unit && !task;
  const down = unit && activeMaydays(s).some((m) => m.unitId === unit.id);
  const lost = unit && s.missing[unit.id];
  return (
    <div className={`card ${empty ? "empty" : ""} ${state} ${lost ? "lost" : ""} ${down ? "down" : ""}`} data-drop={`card:${card.id}`}>
      <button
        type="button"
        className={`half task ${task?.group ?? ""}`}
        {...(task && { "data-drag": `task:${task.id}:${card.id}` })}
        onClick={open}
        aria-label={task ? undefined : "Pick an assignment"}
      >
        <span>{task ? breakable(task.name) : ""}</span>
        {card.place && <small>{card.place}</small>}
      </button>
      <button
        type="button"
        className="half crew"
        {...(unit && { "data-drag": `crew:${unit.id}` })}
        onClick={open}
        aria-label={unit ? undefined : "Pick a crew"}
      >
        {unit ? unit.name : task ? <span className="need">No crew yet</span> : ""}
        {unit?.people ? <small>{unit.people}</small> : null}
      </button>
      <CardTimer {...{ unit, s, ticker, actions, open }} />
    </div>
  );
}

function CardTimer({ unit, s, ticker, actions, open }) {
  const text = useTicking(ticker, (now) => {
    const t = crewTimer(s, unit, now);
    return `${t.state}|${formatTimer(t.ms)}`;
  });
  const [state, read] = text.split("|");
  const on = state !== "off" && state !== "stopped";
  return (
    <div className="card-foot">
      {unit && s.missing[unit.id] ? (
        <b className="no-par">No PAR</b>
      ) : (
        <span className="since">{unit?.timer ? formatClock(unit.timer.startedAt) : ""}</span>
      )}
      <button
        type="button"
        className={`timer ${state}`}
        disabled={!unit}
        aria-label={!unit ? "Timer" : on ? `${unit.name}, ${read}` : `Start ${unit.name}'s timer`}
        onClick={() => (on ? open() : actions.startTimer(unit.id))}
      >
        {on || state === "stopped" ? read : "Start"}
      </button>
    </div>
  );
}

function MaydayPanel({ s, ticker, store, steps, actions, setSheet }) {
  const mayday = activeMaydays(s)[0];
  return (
    <section className="panel maydays" aria-label="MAYDAY">
      <button
        type="button"
        className="maydays-head"
        onClick={() => (mayday ? setSheet({ kind: "mayday", maydayId: mayday.id }) : actions.startMayday())}
      >
        "MAYDAY" Lost or Trapped Firefighters
        {mayday && (
          <strong>
            <Since from={mayday.startedAt} ticker={ticker} />
          </strong>
        )}
      </button>
      <MaydaySteps list={mayday?.list ?? steps} mayday={mayday} store={store} />
    </section>
  );
}

// The checklist. The first letters spell a reminder, such as ERUPT-T-T.
export function MaydaySteps({ list, mayday, store }) {
  return (
    <ul className="steps">
      {list.map((step) => {
        const at = mayday?.steps[step.key];
        const label = (
          <span>
            <b>{step.label[0]}</b>
            {step.label.slice(1)}
          </span>
        );
        return (
          <li key={step.key}>
            {mayday ? (
              <button
                type="button"
                role="checkbox"
                aria-checked={Boolean(at)}
                disabled={step.key === "time"}
                onClick={() => store.log("maydayStep", { maydayId: mayday.id, key: step.key, on: !at })}
              >
                <i aria-hidden="true" />
                {label}
                {at && <time>{formatClock(at, { seconds: step.key === "time" })}</time>}
              </button>
            ) : (
              label
            )}
          </li>
        );
      })}
    </ul>
  );
}
