// The panels that open over the worksheet.

import { useState } from "react";
import { MAYDAY_FIELDS, ORDERS, PLACES } from "../core/constants.js";
import {
  cardOfUnit,
  cardWords,
  crewTimer,
  crewsOnTask,
  isRunning,
  missingCrews,
  openTasks,
  parCrews,
  parStatus,
  parSummary,
  unitsWith,
} from "../core/incident.js";
import { newId } from "../core/store.js";
import { formatClock, formatTimer } from "../core/time.js";
import { useTicking } from "../platform/ticker.js";
import { MaydaySteps, Orders, Since } from "./Board.jsx";
import { Choices, CrewForm, Field, Sheet, Stepper, TwoTaps } from "./common.jsx";
import { LogList, LogTools, ShareButtons } from "./Log.jsx";
import { SettingsForm } from "./Settings.jsx";

export function Sheets(props) {
  const { sheet, s } = props;
  const close = () => props.setSheet(null);
  const p = { ...props, close };
  switch (sheet.kind) {
    case "card":
      return s.cards[sheet.cardId] ? <CardSheet {...p} card={s.cards[sheet.cardId]} /> : null;
    case "crew": {
      const unit = s.units[sheet.unitId];
      if (!unit) return null;
      const card = cardOfUnit(s, unit.id);
      return card ? <CardSheet {...p} card={card} /> : <CrewSheet {...p} unit={unit} />;
    }
    case "task":
      return s.tasks[sheet.taskId] ? <TaskSheet {...p} task={s.tasks[sheet.taskId]} /> : null;
    case "addCrew":
      return <AddCrewSheet {...p} />;
    case "addTask":
      return <AddTaskSheet {...p} />;
    case "par":
      return <ParSheet {...p} />;
    case "mayday": {
      const mayday = s.maydays.find((m) => m.id === sheet.maydayId);
      return mayday ? <MaydaySheet {...p} mayday={mayday} /> : null;
    }
    case "details":
      return (
        <Sheet title="Incident" onClose={close}>
          <Field label="Name" value={s.name} onSave={(name) => p.store.log("info", { name })} />
          <Field label="Address" value={s.address} onSave={(address) => p.store.log("info", { address })} />
        </Sheet>
      );
    case "settings":
      return (
        <Sheet title="Settings" onClose={close}>
          <SettingsForm store={p.store} view={p.view} settings={s.settings} />
        </Sheet>
      );
    case "log":
      return (
        <Sheet title="Log" onClose={close}>
          <LogTools {...p} />
          <LogList s={s} />
        </Sheet>
      );
    case "share":
      return (
        <Sheet title="Share the log" onClose={close}>
          <ShareButtons s={s} store={p.store} />
        </Sheet>
      );
    case "orders":
      return (
        <Sheet title="Order crews out" onClose={close}>
          <p>Give the order by radio. This writes it in the log and asks for a PAR.</p>
          <ul className="plain">
            {ORDERS.map((o) => (
              <li key={o.key}>
                <b>{o.label}:</b> {o.detail.toLowerCase()}.
              </li>
            ))}
          </ul>
          <div className="tools">
            <Orders store={p.store} onDone={close} />
          </div>
        </Sheet>
      );
    case "end":
      return <EndSheet {...p} />;
    default:
      return null;
  }
}

function CrewChoices({ s, crews, onPick, empty = "No crews here." }) {
  if (!crews.length) return <p className="hint">{empty}</p>;
  return (
    <div className="chips big">
      {crews.map((u) => {
        const words = cardWords(s, cardOfUnit(s, u.id));
        return (
          <button key={u.id} type="button" className="chip crew" onClick={() => onPick(u)}>
            {u.name}
            <small>{words || (u.people ? u.people : "")}</small>
          </button>
        );
      })}
    </div>
  );
}

function TaskChoices({ s, current, onPick }) {
  return (
    <div className="chips big">
      {openTasks(s).map((task) => {
        const crews = crewsOnTask(s, task.id);
        return (
          <button
            key={task.id}
            type="button"
            className={`chip task ${task.group}`}
            aria-pressed={task.id === current}
            onClick={() => onPick(task)}
          >
            {task.name}
            {crews.length > 0 && <small>{crews.join(", ")}</small>}
          </button>
        );
      })}
    </div>
  );
}

// Crews in the order a commander would pick from: waiting, on the way, resting,
// then the ones already at work.
function CrewPicker({ s, store, onPick, skip }) {
  const [adding, setAdding] = useState(false);
  const groups = [
    ["Ready For Assignment", unitsWith(s, "ready")],
    ["Enroute", unitsWith(s, "enroute")],
    ["Rehab", unitsWith(s, "rehab")],
    ["Already assigned", unitsWith(s, "assigned").filter((u) => u.id !== skip)],
  ].filter(([, crews]) => crews.length);
  return (
    <>
      {groups.map(([title, crews]) => (
        <div key={title}>
          <h3>{title}</h3>
          <CrewChoices s={s} crews={crews} onPick={onPick} />
        </div>
      ))}
      {adding || !groups.length ? (
        <CrewForm
          taken={s.unitOrder.map((id) => s.units[id].name)}
          onAdd={(crew) => {
            const unit = addCrew(store, crew, "ready");
            onPick(unit);
          }}
        />
      ) : (
        <button type="button" className="btn" onClick={() => setAdding(true)}>
          + Add crew
        </button>
      )}
    </>
  );
}

// A new crew goes on the incident and on this phone's crew list for next time.
function addCrew(store, crew, status) {
  const unit = { id: newId(), ...crew };
  store.log("unitAdd", { unit, status });
  const { roster } = store.getView();
  if (!roster.some((r) => r.name.toLowerCase() === crew.name.toLowerCase())) {
    store.changeRoster([...roster, { id: newId(), ...crew }]);
  }
  return unit;
}

function BigTimer({ s, unit, ticker, store }) {
  const text = useTicking(ticker, (now) => {
    const t = crewTimer(s, unit, now);
    return `${t.state}|${formatTimer(t.ms)}`;
  });
  const [state, read] = text.split("|");
  const on = state !== "off" && state !== "stopped";
  return (
    <div className={`big-timer ${state}`}>
      <div>
        <strong>{read}</strong>
        <span>
          {on
            ? `Since ${formatClock(unit.timer.startedAt)}`
            : state === "stopped"
              ? `Out at ${formatClock(unit.timer.stoppedAt)}`
              : "Timer not started"}
        </span>
      </div>
      {on ? (
        <>
          <button type="button" className="btn go" onClick={() => store.log("timerStop", { unitId: unit.id })}>
            Crew is out: stop
          </button>
          <button type="button" className="btn" onClick={() => store.log("timerStart", { unitId: unit.id })}>
            New air: start again at 0
          </button>
        </>
      ) : (
        <button type="button" className="btn go" onClick={() => store.log("timerStart", { unitId: unit.id })}>
          Start timer
        </button>
      )}
    </div>
  );
}

function CardSheet({ s, store, ticker, card, actions, close }) {
  const unit = s.units[card.unitId];
  const task = s.tasks[card.taskId];
  const [change, setChange] = useState(null);
  const title = [unit?.name, task?.name].filter(Boolean).join(": ") || "Assign a crew";
  const finish = (to, done) => {
    store.log("clearCard", { cardId: card.id, to, done });
    close();
  };

  const pickCrew = (
    <CrewPicker
      s={s}
      store={store}
      skip={card.unitId}
      onPick={(u) => {
        actions.assign({ cardId: card.id, unitId: u.id });
        setChange(null);
      }}
    />
  );
  const pickTask = (
    <TaskChoices
      s={s}
      current={card.taskId}
      onPick={(t) => {
        actions.assign({ cardId: card.id, taskId: t.id });
        setChange(null);
      }}
    />
  );

  return (
    <Sheet title={title} onClose={close}>
      {unit && <BigTimer {...{ s, unit, ticker, store }} />}
      {!task && (
        <>
          <h3>What will {unit ? unit.name : "they"} do?</h3>
          {pickTask}
        </>
      )}
      {!unit && task && (
        <>
          <h3>Which crew?</h3>
          {pickCrew}
        </>
      )}
      {(unit || task) && (
        <>
          <Choices
            label="Where"
            value={card.place}
            options={PLACES.map((p) => ({ value: p, label: p }))}
            onChange={(p) => actions.assign({ cardId: card.id, place: p === card.place ? "" : p })}
          />
          <Field
            label="Or write where"
            value={card.place}
            onSave={(place) => actions.assign({ cardId: card.id, place })}
          />
        </>
      )}
      {unit && (
        <Stepper
          label="People"
          value={unit.people}
          onChange={(people) => store.log("unitEdit", { unitId: unit.id, people })}
        />
      )}
      {(unit || task) && (
        <div className="tools">
          {unit && (
            <>
              <button type="button" className="btn" onClick={() => finish("ready", true)}>
                Done, crew ready
              </button>
              <button type="button" className="btn" onClick={() => finish("rehab", true)}>
                Done, crew to rehab
              </button>
              <button type="button" className="btn" onClick={() => finish("ready", false)}>
                Pull crew, not done
              </button>
            </>
          )}
          {!unit && (
            <button type="button" className="btn" onClick={() => finish("ready", false)}>
              Clear this card
            </button>
          )}
        </div>
      )}
      {unit && isRunning(unit) && <p className="hint">Any of these stops the crew's timer, because the crew is out.</p>}
      {unit && task && (
        <div className="tools">
          <button type="button" className="btn" aria-expanded={change === "task"} onClick={() => setChange(change === "task" ? null : "task")}>
            Change assignment
          </button>
          <button type="button" className="btn" aria-expanded={change === "crew"} onClick={() => setChange(change === "crew" ? null : "crew")}>
            Change crew
          </button>
          <button type="button" className="btn stop" onClick={() => actions.startMayday(unit.id)}>
            MAYDAY from {unit.name}
          </button>
        </div>
      )}
      {change === "task" && pickTask}
      {change === "crew" && pickCrew}
      {!unit && !task && (
        <>
          <h3>Or pick the crew first</h3>
          {pickCrew}
        </>
      )}
    </Sheet>
  );
}

function CrewSheet({ s, store, ticker, unit, actions, setSheet, close }) {
  const move = (to) => {
    store.log("unitMove", { unitId: unit.id, to });
    close();
  };
  return (
    <Sheet title={unit.name} onClose={close}>
      {isRunning(unit) && <BigTimer {...{ s, unit, ticker, store }} />}
      <h3>Assign to</h3>
      <TaskChoices
        s={s}
        onPick={(task) => setSheet({ kind: "card", cardId: actions.assign({ unitId: unit.id, taskId: task.id }) })}
      />
      <h3>Or move to</h3>
      <div className="tools">
        {unit.status !== "ready" && (
          <button type="button" className="btn go" onClick={() => move("ready")}>
            On scene, ready
          </button>
        )}
        {unit.status !== "enroute" && (
          <button type="button" className="btn" onClick={() => move("enroute")}>
            Enroute
          </button>
        )}
        {unit.status !== "rehab" && (
          <button type="button" className="btn" onClick={() => move("rehab")}>
            Rehab
          </button>
        )}
        <button type="button" className="btn" onClick={() => move("released")}>
          Released, leaving
        </button>
      </div>
      <Stepper label="People" value={unit.people} onChange={(people) => store.log("unitEdit", { unitId: unit.id, people })} />
      <Field label="Crew name" value={unit.name} onSave={(name) => name && store.log("unitEdit", { unitId: unit.id, name })} maxLength={20} />
    </Sheet>
  );
}

function TaskSheet({ s, store, task, actions, setSheet, close }) {
  const crews = crewsOnTask(s, task.id);
  const mark = (done) => {
    store.log("taskDone", { taskId: task.id, done });
    close();
  };
  return (
    <Sheet title={task.name} onClose={close}>
      {crews.length > 0 && <p>On it now: {crews.join(", ")}</p>}
      <h3>{crews.length ? "Add another crew" : "Which crew?"}</h3>
      <CrewPicker
        s={s}
        store={store}
        onPick={(u) => setSheet({ kind: "card", cardId: actions.assign({ unitId: u.id, taskId: task.id }) })}
      />
      <div className="tools">
        {task.doneAt ? (
          <button type="button" className="btn" onClick={() => mark(false)}>
            Put back on the list
          </button>
        ) : (
          !crews.length && (
            <button type="button" className="btn" onClick={() => mark(true)}>
              Mark done without a crew
            </button>
          )
        )}
      </div>
    </Sheet>
  );
}

function AddCrewSheet({ s, store, view, close }) {
  const names = s.unitOrder.map((id) => s.units[id].name);
  const here = new Set(names.map((n) => n.toLowerCase()));
  const saved = view.roster.filter((r) => !here.has(r.name.toLowerCase()));
  const [status, setStatus] = useState("enroute");
  const released = unitsWith(s, "released");
  return (
    <Sheet title="Add crew" onClose={close}>
      <Choices
        label="They are"
        value={status}
        options={[
          { value: "enroute", label: "Enroute" },
          { value: "ready", label: "On scene, ready" },
        ]}
        onChange={setStatus}
      />
      {saved.length > 0 && (
        <>
          <h3>From this phone's crew list</h3>
          <div className="chips big">
            {saved.map((r) => (
              <button key={r.id} type="button" className="chip crew" onClick={() => addCrew(store, { name: r.name, people: r.people }, status)}>
                {r.name}
                <small>{r.people}</small>
              </button>
            ))}
          </div>
        </>
      )}
      {released.length > 0 && (
        <>
          <h3>Released earlier</h3>
          <CrewChoices s={s} crews={released} onPick={(u) => store.log("unitMove", { unitId: u.id, to: status })} />
        </>
      )}
      <h3>New crew</h3>
      <CrewForm taken={names} onAdd={(crew) => addCrew(store, crew, status)} />
    </Sheet>
  );
}

function AddTaskSheet({ store, close, setSheet }) {
  const [name, setName] = useState("");
  return (
    <Sheet title="Other assignment" onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const task = { id: newId(), name: name.trim() };
          store.log("taskAdd", { task });
          setSheet({ kind: "task", taskId: task.id });
        }}
      >
        <label className="field">
          <span>Assignment</span>
          <input type="text" value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" className="btn go" disabled={!name.trim()}>
          Add
        </button>
      </form>
      <p className="hint">This adds it to this incident only. Change the list for every incident in Settings.</p>
    </Sheet>
  );
}

function ParSheet({ s, store, ticker, close, actions, setSheet }) {
  // Read once per change of the board, and again each second for the wait.
  useTicking(ticker, (now) => Math.floor(now / 1000));
  const { open, due, nextAt } = parStatus(s, ticker.time);
  if (!open) {
    const crews = parCrews(s);
    return (
      <Sheet title="PAR" onClose={close}>
        <p>
          {due ? `Due now: ${due.reason}.` : nextAt ? `Next one is due at ${formatClock(nextAt)}.` : "The clock reminder is off."}{" "}
          {crews.length ? `${crews.length} ${crews.length === 1 ? "crew" : "crews"} to call.` : "No crew has an assignment yet."}
        </p>
        <StillMissing s={s} />
        <button type="button" className="btn go wide" onClick={() => actions.startPar(due?.reason ?? "")}>
          Start PAR
        </button>
        <LastPars s={s} />
      </Sheet>
    );
  }
  const sum = parSummary(s, open);
  const answer = (unitId, ok) => store.log("parCrew", { parId: open.id, unitId, ok });
  return (
    <Sheet
      title={`PAR${open.reason ? `: ${open.reason}` : ""}`}
      tone={sum.missing.length ? "bad" : ""}
      onClose={close}
      foot={
        <>
          <button
            type="button"
            className="btn"
            onClick={() => {
              store.log("parCancel", { parId: open.id });
              close();
            }}
          >
            Stop, not finished
          </button>
          <button
            type="button"
            className={`btn ${sum.waiting || sum.missing.length ? "" : "go"}`}
            onClick={() => {
              store.log("parFinish", { parId: open.id });
              close();
            }}
          >
            {sum.waiting ? `Finish with ${sum.waiting} not called` : "Finish PAR"}
          </button>
        </>
      }
    >
      <p className="par-total">
        <strong>
          {sum.ok} of {sum.total}
        </strong>{" "}
        crews, <strong>{sum.people}</strong> people, <Since from={open.startedAt} ticker={ticker} />
      </p>
      {!sum.total && <p className="hint">No crew has an assignment. Finish to log that everyone is accounted for.</p>}
      <ul className="par-list">
        {sum.crews.map((c) => {
          const ok = c.answer?.ok;
          return (
            <li key={c.id} className={c.answer ? (ok ? "ok" : "missing") : ""}>
              <div>
                <b>{c.name}</b>
                <span>{cardWords(s, cardOfUnit(s, c.id)) || (isRunning(c) ? "Timer still running" : "")}</span>
                {s.missing[c.id] && <span className="no-par">No PAR since {formatClock(s.missing[c.id].since)}</span>}
              </div>
              <button type="button" className="btn no" aria-pressed={ok === false} onClick={() => answer(c.id, ok === false ? null : false)}>
                No answer
              </button>
              <button type="button" className="btn yes" aria-pressed={ok === true} onClick={() => answer(c.id, ok ? null : true)}>
                PAR {c.people || ""}
              </button>
            </li>
          );
        })}
      </ul>
      {sum.missing.map((c) => (
        <button key={c.id} type="button" className="btn stop wide" onClick={() => {
          actions.startMayday(c.id);
        }}>
          Start a MAYDAY for {c.name}
        </button>
      ))}
      <button type="button" className="btn" onClick={() => setSheet({ kind: "addCrew" })}>
        + Add a crew that isn't listed
      </button>
    </Sheet>
  );
}

function StillMissing({ s }) {
  const crews = missingCrews(s);
  if (!crews.length) return null;
  return (
    <p className="warn">
      <b>Not accounted for: {crews.map((c) => `${c.name} (since ${formatClock(c.since)})`).join(", ")}.</b>
    </p>
  );
}

function LastPars({ s }) {
  const done = s.pars.filter((p) => p.finishedAt).reverse();
  if (!done.length) return null;
  return (
    <>
      <h3>Finished</h3>
      <ul className="plain">
        {done.map((p) => {
          const sum = parSummary(s, p);
          return (
            <li key={p.id}>
              {formatClock(p.finishedAt)}: {sum.ok} of {sum.total} crews, {sum.people} people
              {p.reason ? ` (${p.reason})` : ""}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function MaydaySheet({ s, store, ticker, mayday, actions, setSheet, close }) {
  const over = mayday.clearedAt || mayday.cancelledAt;
  const log = (type, data) => store.log(type, { maydayId: mayday.id, ...data });
  const assigned = s.unitOrder.map((id) => s.units[id]).filter((u) => u.status === "assigned" || isRunning(u) || s.missing[u.id]);
  if (over) {
    return (
      <Sheet title="MAYDAY" onClose={close}>
        <p>{mayday.clearedAt ? `Cleared at ${formatClock(mayday.clearedAt)}.` : "Opened by mistake."}</p>
      </Sheet>
    );
  }
  return (
    <Sheet
      title="MAYDAY"
      tone="mayday"
      onClose={close}
      foot={
        <>
          <TwoTaps
            again="Tap again: mistake"
            onConfirm={() => {
              log("maydayCancel");
              close();
            }}
          >
            Opened by mistake
          </TwoTaps>
          <TwoTaps
            again="Tap again: cleared"
            onConfirm={() => {
              log("maydayClear");
              close();
            }}
          >
            MAYDAY cleared
          </TwoTaps>
        </>
      }
    >
      <p className="mayday-clock">
        <strong>
          <Since from={mayday.startedAt} ticker={ticker} />
        </strong>
        <span>Called at {formatClock(mayday.startedAt, { seconds: true })}</span>
      </p>
      {assigned.length > 0 && (
        <Choices
          label="Which crew"
          value={mayday.unitId}
          options={assigned.map((u) => ({
            value: u.id,
            label: [u.name, cardWords(s, cardOfUnit(s, u.id))].filter(Boolean).join(": "),
          }))}
          onChange={(unitId) => log("maydayUnit", { unitId: unitId === mayday.unitId ? null : unitId })}
        />
      )}
      <MaydaySteps list={mayday.list} mayday={mayday} store={store} />
      <button type="button" className="btn go wide" onClick={() => actions.startPar("MAYDAY")}>
        Start PAR on all crews
      </button>
      <div className="fields">
        {MAYDAY_FIELDS.map(([field, label]) => (
          <Field key={field} label={label} value={mayday.text[field]} onSave={(text) => log("maydayText", { field, text })} />
        ))}
      </div>
      <button type="button" className="btn" onClick={() => actions.startMayday()}>
        A second MAYDAY
      </button>
      <OtherMaydays {...{ s, mayday, ticker, setSheet }} />
    </Sheet>
  );
}

function OtherMaydays({ s, mayday, ticker, setSheet }) {
  const others = s.maydays.filter((m) => m.id !== mayday.id && !m.clearedAt && !m.cancelledAt);
  return others.map((m) => (
    <button key={m.id} type="button" className="btn stop wide" onClick={() => setSheet({ kind: "mayday", maydayId: m.id })}>
      Also on: {(m.unitId && s.units[m.unitId]?.name) || m.text.who || "MAYDAY"}, <Since from={m.startedAt} ticker={ticker} />
    </button>
  ));
}

function EndSheet({ s, store, close }) {
  const still = s.unitOrder.map((id) => s.units[id]).filter(isRunning);
  return (
    <Sheet title="End this incident?" onClose={close}>
      <StillMissing s={s} />
      {still.length > 0 && (
        <p className="warn">
          <b>Timers are still running for {still.map((u) => u.name).join(", ")}.</b>
        </p>
      )}
      <p>The reminders stop. The log is kept on this device, and you can open the incident again.</p>
      <div className="tools">
        <button type="button" className="btn" onClick={close}>
          Keep going
        </button>
        <button
          type="button"
          className="btn stop"
          onClick={() => {
            store.log("end");
            close();
          }}
        >
          End incident
        </button>
      </div>
    </Sheet>
  );
}
