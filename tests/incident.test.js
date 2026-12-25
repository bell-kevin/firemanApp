import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_TASKS } from "../src/core/constants.js";
import {
  cardOfUnit,
  crewTimer,
  crewsOnTask,
  doneTasks,
  dueAlerts,
  elapsedMarks,
  missingCrews,
  parCrews,
  parStatus,
  parSummary,
  replay,
} from "../src/core/incident.js";
import { MIN, putToWork, startedApp, unit } from "./helpers.js";

const lastLine = (s) => s.log.at(-1).text;
const kinds = (app) => dueAlerts(app.getView().incident, app.now()).map((a) => a.kind);

test("the worksheet starts with every assignment, twelve cards and the crews enroute", () => {
  const { board } = startedApp();
  const s = board();
  assert.equal(s.taskOrder.length, 32);
  assert.equal(DEFAULT_TASKS.length, 32);
  assert.equal(s.cardOrder.length, 12);
  assert.deepEqual(s.unitOrder.map((id) => s.units[id].status), ["enroute", "enroute"]);
  assert.match(s.log[0].text, /House fire at 1000 W 2000 S\. Enroute: E31, T31/);
});

test("a crew and an assignment go on a card in one entry", () => {
  const { app, board } = startedApp();
  app.log("assign", { cardId: "card-1", unitId: "E31", taskId: "fire-attack", place: "Side A" });
  const s = board();
  assert.equal(cardOfUnit(s, "E31").id, "card-1");
  assert.equal(s.units.E31.status, "assigned");
  assert.equal(lastLine(s), "E31 (4) assigned: Fire Attack, Side A");
});

test("two crews can have the same assignment, and it is done only when both are", () => {
  const { app, board } = startedApp();
  app.log("assign", { cardId: "card-1", unitId: "E31", taskId: "search" });
  app.log("assign", { cardId: "card-2", unitId: "T31", taskId: "search" });
  assert.deepEqual(crewsOnTask(board(), "search"), ["E31", "T31"]);
  app.log("clearCard", { cardId: "card-1", done: true });
  assert.equal(doneTasks(board()).length, 0);
  app.log("clearCard", { cardId: "card-2", done: true });
  assert.deepEqual(doneTasks(board()).map((t) => t.id), ["search"]);
});

test("replacing a card's assignment marks the old one done, as the worksheet always did", () => {
  const { app, board } = startedApp();
  app.log("assign", { cardId: "card-1", unitId: "E31", taskId: "fire-attack" });
  app.log("assign", { cardId: "card-1", taskId: "overhaul" });
  assert.deepEqual(doneTasks(board()).map((t) => t.id), ["fire-attack"]);
  assert.equal(lastLine(board()), "E31: Overhaul. Fire Attack marked done");
});

test("an assignment dragged from one card to another leaves the first", () => {
  const { app, board } = startedApp();
  app.log("assign", { cardId: "card-1", unitId: "E31", taskId: "fire-attack" });
  app.log("assign", { cardId: "card-2", unitId: "T31" });
  app.log("assign", { cardId: "card-2", taskId: "fire-attack", from: "card-1" });
  assert.equal(board().cards["card-1"].taskId, null);
  assert.equal(board().cards["card-2"].taskId, "fire-attack");
  app.log("taskOff", { cardId: "card-2", done: true });
  assert.equal(board().units.T31.status, "assigned");
  assert.deepEqual(doneTasks(board()).map((t) => t.id), ["fire-attack"]);
});

test("a crew's timer goes with it to another card", () => {
  const { app, board, phone } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(8 * MIN);
  app.log("assign", { cardId: "card-2", unitId: "E31", taskId: "search" });
  phone.pass(2 * MIN);
  assert.equal(crewTimer(board(), board().units.E31, app.now()).ms, 10 * MIN);
  assert.equal(board().cards["card-1"].unitId, null);
  assert.match(lastLine(board()), /moved from Fire Attack/);
});

test("a crew bumped off a card keeps its timer, because nobody said it is out", () => {
  const { app, board, phone } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(5 * MIN);
  app.log("assign", { cardId: "card-1", unitId: "T31" });
  const s = board();
  assert.equal(s.units.E31.status, "ready");
  assert.equal(crewTimer(s, s.units.E31, app.now()).state, "running");
  assert.match(lastLine(s), /E31 back to Ready For Assignment with its timer still running/);
  assert.deepEqual(parCrews(s).map((u) => u.id), ["E31", "T31"]);
});

test("moving a crew to rehab stops its timer and says what it read", () => {
  const { app, board, phone } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(14 * MIN + 20_000);
  app.log("unitMove", { unitId: "E31", to: "rehab" });
  assert.equal(lastLine(board()), "E31: Rehab, from Fire Attack. Timer stopped at 14:20");
  phone.pass(MIN);
  assert.equal(crewTimer(board(), board().units.E31, app.now()).ms, 14 * MIN + 20_000);
});

test("a crew's card turns amber, then red, and the alert comes back until the crew is out", () => {
  const { app, board, phone } = startedApp();
  app.changeSettings({ parEvery: 0 });
  putToWork(app, "E31", "fire-attack", "card-1");
  const state = () => crewTimer(board(), board().units.E31, app.now()).state;
  phone.pass(15 * MIN - 1000);
  assert.equal(state(), "running");
  phone.pass(1000);
  assert.equal(state(), "soon");
  assert.deepEqual(kinds(app), []);
  phone.pass(5 * MIN);
  assert.equal(state(), "over");
  const [alert] = dueAlerts(board(), app.now());
  assert.equal(alert.title, "E31 has been on the timer 20 minutes");
  app.log("ack", { key: alert.key, label: alert.title });
  assert.deepEqual(kinds(app), []);
  phone.pass(5 * MIN);
  assert.deepEqual(kinds(app), ["crew"]);
  app.log("timerStop", { unitId: "E31" });
  assert.deepEqual(kinds(app), []);
});

test("a new bottle restarts the timer and its alert", () => {
  const { app, board, phone } = startedApp();
  app.changeSettings({ parEvery: 0 });
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(22 * MIN);
  app.log("timerStart", { unitId: "E31" });
  assert.equal(lastLine(board()), "E31: timer restarted, it read 22:00");
  assert.deepEqual(kinds(app), []);
  phone.pass(20 * MIN);
  assert.deepEqual(kinds(app), ["crew"]);
});

test("a PAR comes due every 20 minutes until one is finished", () => {
  const { app, board, phone } = startedApp();
  app.log("assign", { cardId: "card-1", unitId: "E31", taskId: "fire-attack" });
  phone.pass(20 * MIN - 1);
  assert.equal(parStatus(board(), app.now()).due, null);
  assert.equal(parStatus(board(), app.now()).nextAt, board().startedAt + 20 * MIN);
  phone.pass(1);
  assert.equal(parStatus(board(), app.now()).due.reason, "20 minutes");

  app.log("parStart", { parId: "p1", reason: "20 minutes", unitIds: ["E31"] });
  assert.deepEqual(kinds(app), []); // under way
  app.log("parCrew", { parId: "p1", unitId: "E31", ok: true });
  app.log("parFinish", { parId: "p1" });
  assert.equal(lastLine(board()), "PAR finished: 1 of 1 crews, 4 people");
  assert.equal(parStatus(board(), app.now()).due, null);
  phone.pass(20 * MIN);
  assert.equal(parStatus(board(), app.now()).due.reason, "40 minutes");
});

test("a PAR that is left unfinished asks for attention and names who is missing", () => {
  const { app, board, phone } = startedApp();
  app.log("assign", { cardId: "card-1", unitId: "E31", taskId: "fire-attack" });
  app.log("assign", { cardId: "card-2", unitId: "T31", taskId: "ventilation" });
  app.log("parStart", { parId: "p1", unitIds: ["E31", "T31"] });
  app.log("parCrew", { parId: "p1", unitId: "E31", ok: true });
  phone.pass(5 * MIN);
  const [alert] = dueAlerts(board(), app.now());
  assert.equal(alert.title, "PAR not finished");
  assert.equal(alert.detail, "Waiting on T31");
});

test("a crew that doesn't answer is named in the log, not counted", () => {
  const { app, board } = startedApp();
  app.log("assign", { cardId: "card-1", unitId: "E31", taskId: "fire-attack" });
  app.log("assign", { cardId: "card-2", unitId: "T31", taskId: "ventilation" });
  app.log("parStart", { parId: "p1", unitIds: ["E31"] });
  assert.equal(parSummary(board(), board().pars[0]).total, 2); // T31 was assigned too
  app.log("parCrew", { parId: "p1", unitId: "E31", ok: true });
  app.log("parCrew", { parId: "p1", unitId: "T31", ok: false });
  app.log("parFinish", { parId: "p1" });
  assert.equal(lastLine(board()), "PAR finished: 1 of 2 crews, 4 people. NOT accounted for: T31");
});

// Runs a PAR in which only the crews in `ok` answer.
function runPar(app, parId, ok, no = []) {
  app.log("parStart", { parId, unitIds: [] });
  for (const unitId of ok) app.log("parCrew", { parId, unitId, ok: true });
  for (const unitId of no) app.log("parCrew", { parId, unitId, ok: false });
  app.log("parFinish", { parId });
}
const missingNow = (app) => missingCrews(app.getView().incident).map((c) => c.id);

function twoCrewsInside() {
  const x = startedApp();
  x.app.changeSettings({ crewAlert: 0 });
  putToWork(x.app, "E31", "fire-attack", "card-1");
  putToWork(x.app, "T31", "ventilation", "card-2");
  return x;
}

test("a finished PAR leaves an alert for each crew that didn't answer or wasn't called", () => {
  const { app, board, phone } = twoCrewsInside();
  app.log("unitAdd", { unit: unit("E51"), status: "ready" });
  app.log("assign", { cardId: "card-3", unitId: "E51", taskId: "search" });
  phone.pass(20 * MIN);
  runPar(app, "p1", ["E31"], ["T31"]); // nobody called E51
  assert.equal(parStatus(board(), app.now()).due, null);
  const alerts = dueAlerts(board(), app.now());
  assert.deepEqual(alerts.map((a) => a.title), ["T31 is not accounted for", "E51 is not accounted for"]);
  assert.equal(alerts[0].detail, "since 2:25 PM");
  // The finished PAR still counts the crew that nobody called.
  assert.equal(parSummary(board(), board().pars[0]).total, 3);
  assert.deepEqual(parSummary(board(), board().pars[0]).crews.filter((c) => !c.answer?.ok).map((c) => c.id).sort(), ["E51", "T31"]);
});

test("the alert for a missing crew stays up, and sounds again every 5 minutes", () => {
  const { app, board, phone } = twoCrewsInside();
  runPar(app, "p1", ["E31"]);
  const alert = () => dueAlerts(board(), app.now()).find((a) => a.kind === "missing");
  assert.equal(alert().quiet, false);
  app.log("ack", { key: alert().key, label: alert().title });
  assert.equal(alert().quiet, true); // still there, only quiet
  phone.pass(5 * MIN - 1);
  assert.equal(alert().quiet, true);
  phone.pass(1);
  assert.equal(alert().quiet, false);
  phone.sleep(3 * 60 * MIN);
  assert.equal(alert().title, "T31 is not accounted for");
});

test("two PARs in a row: found by the second, or missing since the first", () => {
  const found = twoCrewsInside();
  runPar(found.app, "p1", ["E31"]);
  found.phone.pass(2 * MIN);
  runPar(found.app, "p2", ["E31", "T31"]);
  assert.deepEqual(missingNow(found.app), []);

  const still = twoCrewsInside();
  const since = still.app.now();
  runPar(still.app, "p1", ["E31"]);
  still.phone.pass(20 * MIN);
  runPar(still.app, "p2", [], ["T31"]); // and now E31 wasn't called
  const crews = missingCrews(still.board());
  assert.deepEqual(crews.map((c) => c.id), ["T31", "E31"]);
  assert.equal(crews[0].since, since);
  assert.equal(crews[1].since, since + 20 * MIN);
});

test("an answer in an unfinished PAR finds a crew, and taking it back loses it again", () => {
  const { app, board, phone } = twoCrewsInside();
  const since = app.now();
  runPar(app, "p1", ["E31"]);
  phone.pass(MIN);
  app.log("parStart", { parId: "p2", unitIds: [] });
  app.log("parCrew", { parId: "p2", unitId: "T31", ok: true });
  assert.deepEqual(missingNow(app), []);
  app.log("parCrew", { parId: "p2", unitId: "T31", ok: null });
  assert.equal(missingCrews(board())[0].since, since);
  app.undo();
  assert.deepEqual(missingNow(app), []);
  // Stopping a PAR half way finds nobody and loses nobody.
  app.log("parCancel", { parId: "p2" });
  assert.deepEqual(missingNow(app), []);
});

test("a missing crew is found by the commander's word or by coming out, and by nothing else", () => {
  const ways = [
    [["accounted", { unitId: "T31" }], true],
    [["unitMove", { unitId: "T31", to: "rehab" }], true],
    [["unitMove", { unitId: "T31", to: "ready" }], true],
    [["unitMove", { unitId: "T31", to: "released" }], true],
    [["clearCard", { cardId: "card-2", to: "rehab", done: true }], true],
    [["assign", { cardId: "card-5", unitId: "T31", taskId: "search" }], false], // another card
    [["assign", { cardId: "card-2", unitId: "E31" }], false], // bumped off its card
    [["timerStop", { unitId: "T31" }], false],
    [["parSkip", {}], false],
    [["maydayStart", { maydayId: "m1" }], false],
  ];
  for (const [[type, data], found] of ways) {
    const { app } = twoCrewsInside();
    runPar(app, "p1", ["E31"]);
    app.log(type, data);
    assert.deepEqual(missingNow(app), found ? [] : ["T31"], `${type} ${JSON.stringify(data)}`);
  }
});

test("a missing crew is first on the next PAR's list, even with no card and no timer", () => {
  const { app, board } = twoCrewsInside();
  runPar(app, "p1", ["E31"]);
  app.log("assign", { cardId: "card-2", unitId: "E31" }); // bumps T31
  app.log("timerStop", { unitId: "T31" });
  assert.deepEqual(parCrews(board()).map((u) => u.id), ["T31", "E31"]);
});

test("taking back a benchmark takes back the PAR it asked for, and no other", () => {
  const { app, board, phone } = startedApp();
  app.log("benchmark", { key: "allClear", on: true });
  app.log("benchmark", { key: "allClear", on: false });
  assert.equal(parStatus(board(), app.now()).due, null);
  app.log("benchmark", { key: "underControl", on: true });
  phone.pass(MIN);
  app.log("benchmark", { key: "allClear", on: true });
  app.log("benchmark", { key: "allClear", on: false });
  assert.equal(parStatus(board(), app.now()).due.reason, "Fire Under Control");
});

test("benchmarks, a new strategy, an order to come out and a MAYDAY each ask for a PAR", () => {
  const ask = [
    ["benchmark", { key: "allClear", on: true }, /All Clear/],
    ["order", { key: "abandon" }, /Abandon ordered/],
    ["maydayStart", { maydayId: "m1" }, /MAYDAY/],
  ];
  for (const [type, data, reason] of ask) {
    const { app, board, phone } = startedApp();
    phone.pass(MIN);
    app.log(type, data);
    assert.match(parStatus(board(), app.now()).due.reason, reason);
  }
  const { app, board } = startedApp();
  app.log("sizeUpChoice", { key: "strategy", choice: "Offensive" });
  assert.equal(parStatus(board(), app.now()).due, null);
  app.log("sizeUpChoice", { key: "strategy", choice: "Defensive" });
  assert.match(parStatus(board(), app.now()).due.reason, /Defensive/);
});

test("a PAR that began before the MAYDAY doesn't count for it", () => {
  const { app, board, phone } = startedApp();
  app.log("parStart", { parId: "p1", unitIds: [] });
  phone.pass(MIN);
  app.log("maydayStart", { maydayId: "m1" });
  app.log("parFinish", { parId: "p1" });
  assert.match(parStatus(board(), app.now()).due.reason, /MAYDAY/);
  assert.equal(board().maydays[0].steps.par, undefined);
  phone.pass(MIN);
  app.log("parStart", { parId: "p2", unitIds: [] });
  app.log("parFinish", { parId: "p2" });
  assert.equal(parStatus(board(), app.now()).due, null);
  assert.ok(board().maydays[0].steps.par);
});

test("a MAYDAY opened by mistake asks for nothing and stays in the log", () => {
  const { app, board } = startedApp();
  app.log("maydayStart", { maydayId: "m1" });
  app.log("maydayCancel", { maydayId: "m1" });
  assert.equal(parStatus(board(), app.now()).due, null);
  assert.deepEqual(board().log.slice(-2).map((l) => l.text), ["MAYDAY called", "MAYDAY was opened by mistake"]);
});

test("the time strip strikes passed marks and moves on after an hour", () => {
  const { app, board, phone } = startedApp();
  phone.pass(25 * MIN);
  const marks = elapsedMarks(board(), app.now());
  assert.deepEqual(marks.map((m) => m.minute), [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
  assert.deepEqual(marks.filter((m) => m.passed).map((m) => m.minute), [5, 10, 15, 20, 25]);
  assert.deepEqual(marks.filter((m) => m.par).map((m) => m.minute), [20, 40, 60]);
  phone.pass(40 * MIN);
  assert.deepEqual(elapsedMarks(board(), app.now()).slice(0, 2), [
    { minute: 65, passed: true, par: false },
    { minute: 70, passed: false, par: false },
  ]);
});

test("the time strip fits, and has every PAR on it, for any number of minutes", () => {
  const { app, phone } = startedApp();
  const minutes = (elapsedEvery, parEvery, at) => {
    const s = { ...app.getView().incident, settings: { elapsedEvery, parEvery } };
    return elapsedMarks(s, s.startedAt + at * MIN);
  };
  phone.pass(MIN);
  for (const every of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 45, 60, 90, 240, 999]) {
    for (const par of [0, 1, 4, 7, 10, 11, 12, 13, 15, 17, 20, 45, 90, 999]) {
      for (const at of [0, 1, 59, 60, 61, 63, 119, 125, 600]) {
        const marks = minutes(every, par, at);
        const what = `marks ${every}, PAR ${par}, minute ${at}`;
        assert.ok(marks.length <= 12, what);
        assert.ok(marks.every((m) => m.par === Boolean(par && m.minute % par === 0)), what);
        assert.ok(marks.every((m) => m.passed === m.minute <= at), what);
        const [first, last] = [marks[0]?.minute, marks.at(-1)?.minute];
        for (let m = first; m <= last; m++) {
          assert.equal(marks.some((x) => x.minute === m), m % every === 0 || Boolean(par && m % par === 0), `${what}: ${m}`);
        }
      }
    }
  }
  assert.deepEqual(minutes(5, 12, 0).filter((m) => m.par).map((m) => m.minute), [12, 24]);
  assert.deepEqual(minutes(90, 0, 100).map((m) => m.minute), [90]);
});

test("reminders and crew timers follow any number of minutes", () => {
  const { app, board, phone } = startedApp();
  app.changeSettings({ parEvery: 7, crewAlert: 4, elapsedEvery: 3 });
  putToWork(app, "E31", "fire-attack", "card-1");
  const state = () => crewTimer(board(), board().units.E31, app.now()).state;
  assert.equal(state(), "running"); // not amber from the first second
  phone.pass(2 * MIN);
  assert.equal(state(), "soon");
  phone.pass(2 * MIN);
  assert.equal(state(), "over");
  assert.equal(parStatus(board(), app.now()).due, null);
  phone.pass(3 * MIN);
  assert.equal(parStatus(board(), app.now()).due.reason, "7 minutes");
  // 0 still turns each one off.
  app.changeSettings({ parEvery: 0, crewAlert: 0, elapsedEvery: 0 });
  assert.deepEqual(dueAlerts(board(), app.now()), []);
  assert.equal(state(), "running");
  assert.deepEqual(elapsedMarks(board(), app.now()), []);
});

test("filling in a size-up line ticks it", () => {
  const { app, board } = startedApp();
  app.log("sizeUpChoice", { key: "workingFire", choice: "2nd alarm" });
  app.log("sizeUpText", { field: "building", text: "Two story house" });
  assert.equal(board().sizeUp.done.workingFire, true);
  assert.equal(board().sizeUp.done.onScene, true);
});

test("undo takes back the last thing, keeps it in the log and can be repeated", () => {
  const { app, board, phone } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(7 * MIN);
  app.log("timerStop", { unitId: "E31" });
  app.undo();
  phone.pass(MIN);
  assert.equal(crewTimer(board(), board().units.E31, app.now()).ms, 8 * MIN);
  assert.equal(crewTimer(board(), board().units.E31, app.now()).state, "running");
  const undone = board().log.filter((l) => l.undone);
  assert.equal(undone.length, 1);
  assert.match(lastLine(board()), /^Undone: E31: out/);
  app.undo();
  app.undo();
  assert.equal(board().units.E31.status, "enroute");
  app.undo();
  assert.equal(board().startedAt !== null, true); // the start can't be undone
});

test("ending by mistake costs no crew its time", () => {
  const { app, board, phone } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(10 * MIN);
  app.log("end");
  assert.match(lastLine(board()), /Timers stopped for E31/);
  assert.deepEqual(kinds(app), []);
  phone.pass(2 * MIN);
  app.log("reopen");
  assert.equal(crewTimer(board(), board().units.E31, app.now()).ms, 12 * MIN);
  assert.equal(crewTimer(board(), board().units.E31, app.now()).state, "running");
});

test("entries from a newer version are skipped instead of breaking the board", () => {
  const { board } = startedApp();
  const s = replay([
    { id: "a", n: 0, t: 1, type: "start", units: [unit("E31")] },
    { id: "b", n: 1, t: 2, type: "somethingNew" },
    { id: "c", n: 2, t: 3, type: "timerStart", unitId: "E31" },
  ]);
  assert.equal(s.units.E31.timer.startedAt, 3);
  assert.ok(board());
});

test("an entry with parts missing is reported, and the rest still shows", () => {
  const { app } = startedApp();
  const types = [
    "start", "info", "settings", "sizeUpDone", "sizeUpChoice", "sizeUpText", "unitAdd", "unitEdit", "unitMove",
    "assign", "taskOff", "clearCard", "cardAdd", "taskAdd", "taskDone", "timerStart", "timerStop", "benchmark",
    "order", "parStart", "parCrew", "parFinish", "accounted", "parCancel", "parSkip", "maydayStart", "maydayUnit", "maydayText",
    "maydayStep", "maydayClear", "maydayCancel", "ack", "note", "clock", "undo",
  ];
  const start = { id: "a", n: 0, t: 1000, type: "start", name: "Fire", units: [unit("E31")] };
  const timer = { id: "z", n: 9, t: 9000, type: "timerStart", unitId: "E31" };
  for (const type of types.slice(1)) {
    const s = replay([start, { id: "b", n: 1, t: 2000, type }, timer]);
    assert.equal(s.units.E31.timer.startedAt, 9000, type);
    dueAlerts(s, 9000 + 60 * MIN);
  }
  assert.ok(app);
});

// A few thousand random button presses. Whatever the order, the board has to
// stay consistent, and undo has to give back exactly the board from before.
test("random use never breaks the board", () => {
  let seed = 12345;
  const rnd = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const pick = (list) => list[rnd(list.length)];
  const bare = ({ log, canUndo, ...rest }) => JSON.stringify(rest);

  for (let round = 0; round < 25; round++) {
    const { app, board, phone } = startedApp([unit("E31"), unit("E32"), unit("T31", 3), unit("A31", 2)]);
    const units = ["E31", "E32", "T31", "A31", "nobody"];
    const cards = ["card-1", "card-2", "card-3", "no-card"];
    const tasks = ["fire-attack", "search", "ventilation", "rit", "no-task"];
    let par = 0;
    let mayday = 0;
    const press = [
      () => app.log("assign", { cardId: pick(cards), unitId: pick(units), taskId: pick(tasks) }),
      () => app.log("assign", { cardId: pick(cards), unitId: pick(units) }),
      () => app.log("assign", { cardId: pick(cards), taskId: pick(tasks), place: pick(["Side A", "Roof", ""]) }),
      () => app.log("assign", { cardId: pick(cards), taskId: pick(tasks), from: pick(cards) }),
      () => app.log("taskOff", { cardId: pick(cards), done: rnd(2) === 0 }),
      () => app.log("clearCard", { cardId: pick(cards), done: rnd(2) === 0, to: pick(["ready", "rehab"]) }),
      () => app.log("unitMove", { unitId: pick(units), to: pick(["enroute", "ready", "rehab", "released"]) }),
      () => app.log("timerStart", { unitId: pick(units) }),
      () => app.log("timerStop", { unitId: pick(units) }),
      () => app.log("taskDone", { taskId: pick(tasks), done: rnd(2) === 0 }),
      () => app.log("benchmark", { key: pick(["allClear", "underControl"]), on: rnd(3) > 0 }),
      () => app.log("parStart", { parId: `p${++par}`, unitIds: parCrews(board()).map((u) => u.id) }),
      () => app.log("parCrew", { parId: `p${par}`, unitId: pick(units), ok: pick([true, false, null]) }),
      () => app.log("parFinish", { parId: `p${par}` }),
      () => app.log("accounted", { unitId: pick(units) }),
      () => app.log("maydayStart", { maydayId: `m${++mayday}` }),
      () => app.log("maydayStep", { maydayId: `m${mayday}`, key: "rit", on: true }),
      () => app.log("maydayClear", { maydayId: `m${mayday}` }),
    ];
    for (let i = 0; i < 120; i++) {
      phone.pass(rnd(90_000));
      const before = bare(board());
      const undoable = board().canUndo?.id;
      pick(press)();
      const s = board();
      const onCards = s.cardOrder.map((id) => s.cards[id].unitId).filter(Boolean);
      assert.equal(new Set(onCards).size, onCards.length, "a crew is on two cards");
      for (const id of s.unitOrder) {
        assert.equal(s.units[id].status === "assigned", onCards.includes(id), `${id} status`);
      }
      dueAlerts(s, app.now());
      parStatus(s, app.now());
      if (rnd(4) === 0 && s.canUndo && s.canUndo.id !== undoable) {
        app.undo();
        assert.equal(bare(board()), before, "undo gave back a different board");
      }
    }
  }
});
