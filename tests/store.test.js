import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MAYDAY_STEPS } from "../src/core/constants.js";
import { crewTimer, dueAlerts } from "../src/core/incident.js";
import { buildReport, reportFileName } from "../src/core/report.js";
import { createStorage, openStorage } from "../src/core/storage.js";
import { createStore } from "../src/core/store.js";
import { MIN, T0, fakeArea, fakePhone, putToWork, startedApp, unit } from "./helpers.js";

test("closing the app and opening it later loses nothing, and the timers are right", () => {
  const { app, phone, board } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(3 * MIN);
  const before = board();
  phone.sleep(9 * MIN); // the app is closed for nine minutes

  const again = phone.openApp();
  const s = again.getView().incident;
  assert.deepEqual(s, before);
  assert.equal(crewTimer(s, s.units.E31, again.now()).ms, 12 * MIN);
  assert.equal(again.now() - s.startedAt, 12 * MIN);
});

test("alerts that came up while the phone was asleep are waiting", () => {
  const { app, phone, board } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.sleep(23 * MIN);
  const alerts = dueAlerts(board(), app.now());
  assert.deepEqual(alerts.map((a) => a.kind), ["crew", "par"]);
  assert.equal(app.now() - alerts[1].at, 3 * MIN);
});

test("a crew that a PAR missed is still missing after a restart", () => {
  const { app, phone } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  putToWork(app, "T31", "ventilation", "card-2");
  phone.pass(4 * MIN);
  app.log("parStart", { parId: "p1", unitIds: [] });
  app.log("parCrew", { parId: "p1", unitId: "E31", ok: true });
  app.log("parFinish", { parId: "p1" });
  const since = app.now();
  phone.sleep(3 * MIN);
  const again = phone.openApp();
  const alerts = dueAlerts(again.getView().incident, again.now());
  assert.deepEqual(alerts.map((a) => [a.kind, a.unitId, a.at, a.quiet]), [["missing", "T31", since, false]]);
  // It is in the shared log too, and a second PAR after the restart finds it.
  assert.match(buildReport(again.getView().incident, again.now()), /NOT ACCOUNTED FOR\nT31, since 2:09:00 PM/);
  again.log("parStart", { parId: "p2", unitIds: [] });
  again.log("parCrew", { parId: "p2", unitId: "E31", ok: true });
  again.log("parCrew", { parId: "p2", unitId: "T31", ok: true });
  again.log("parFinish", { parId: "p2" });
  assert.deepEqual(dueAlerts(phone.openApp().getView().incident, again.now()), []);
});

test("setting the phone back an hour changes no timer, open or closed", () => {
  const { app, phone, board } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(10 * MIN);
  app.tick();
  phone.setClock(-60 * MIN);
  phone.pass(MIN);
  app.tick();
  assert.equal(crewTimer(board(), board().units.E31, app.now()).ms, 11 * MIN);
  assert.match(board().log.at(-1).text, /clock was set back/);

  // Closed and opened with the clock still wrong: no entry may come out earlier
  // than the ones before it.
  const again = phone.openApp();
  again.log("note", { text: "After" });
  const log = again.getView().incident.log;
  assert.equal(log.at(-1).text, "After");
  for (let i = 1; i < log.length; i++) assert.ok(log[i].t >= log[i - 1].t);
});

test("every entry is saved on its own and earlier ones are never rewritten", () => {
  const { app, phone } = startedApp();
  const written = [];
  const set = phone.area.setItem.bind(phone.area);
  phone.area.setItem = (k, v) => {
    written.push(k);
    set(k, v);
  };
  app.log("note", { text: "one" });
  app.log("note", { text: "two" });
  assert.equal(written.length, 2);
  assert.notEqual(written[0], written[1]);
});

test("one damaged entry doesn't take the incident with it", () => {
  const { app, phone } = startedApp();
  app.log("note", { text: "first" });
  app.log("note", { text: "second" });
  const key = [...phone.area.data.keys()].find((k) => phone.area.data.get(k).includes("first"));
  phone.area.data.set(key, '{"id":"x","t":17');
  const s = phone.openApp().getView().incident;
  assert.equal(s.name, "House fire");
  assert.equal(s.log.at(-1).text, "second");
});

test("a phone that can't save says so, keeps the board, and saves later", () => {
  const { app, phone, board } = startedApp();
  phone.area.full = true;
  app.log("note", { text: "while full" });
  app.log("timerStart", { unitId: "E31" });
  assert.equal(app.getView().saveProblem, true);
  assert.equal(board().log.at(-2).text, "while full");
  app.tick();
  assert.equal(app.getView().saveProblem, true);
  phone.area.full = false;
  app.tick();
  assert.equal(app.getView().saveProblem, false);
  const s = phone.openApp().getView().incident;
  assert.equal(s.log.at(-2).text, "while full");
  assert.ok(s.units.E31.timer);
});

test("a browser that can't save says so before an incident starts", () => {
  const blocked = createStore({
    storage: openStorage(() => {
      throw new Error("SecurityError"); // what a browser with storage turned off does
    }, {}),
  });
  assert.equal(blocked.getView().saveProblem, true);
  blocked.start({ units: [] });
  assert.ok(blocked.getView().incident); // the worksheet still works
  assert.equal(blocked.getView().saveProblem, true);

  const fine = createStore({ storage: openStorage(() => fakeArea(), {}) });
  assert.equal(fine.getView().saveProblem, false);
});

test("a full phone still shows the incident that is on it, and saves again when it can", () => {
  const { app, phone } = startedApp();
  app.log("note", { text: "before it was full" });
  phone.area.full = true;
  const again = createStore({ storage: openStorage(() => phone.area, {}) });
  assert.equal(again.getView().saveProblem, true);
  assert.equal(again.getView().incident.log.at(-1).text, "before it was full");
  phone.area.full = false;
  again.log("note", { text: "after" });
  assert.equal(again.getView().saveProblem, false);
  assert.equal(phone.openApp().getView().incident.log.at(-1).text, "after");
});

test("an incident open in two tabs stays one incident", () => {
  const area = fakeArea();
  const tabs = [];
  const openTab = () => {
    const phone = fakePhone(area);
    const tab = { heard: null };
    const storage = createStorage(area, { addEventListener: (_, fn) => (tab.heard = fn) });
    const append = storage.append;
    storage.append = (id, e) => {
      append(id, e);
      const key = [...area.data.keys()].at(-1);
      for (const other of tabs) if (other !== tab) other.heard({ key, newValue: area.data.get(key) });
    };
    return { phone, tab, storage };
  };
  const a = openTab();
  tabs.push(a.tab);
  return Promise.all([import("../src/core/store.js"), import("../src/core/time.js")]).then(
    ([{ createStore }, { createClock }]) => {
      const make = (x) =>
        createStore({
          storage: x.storage,
          clock: createClock({ wall: () => x.phone.wall, steady: () => x.phone.steady }),
        });
      const one = make(a);
      one.start({ name: "Shared", units: [unit("E31")] });
      const b = openTab();
      tabs.push(b.tab);
      const two = make(b);
      two.log("note", { text: "from two" });
      one.log("note", { text: "from one" });
      const texts = (x) => x.getView().incident.log.map((l) => l.text).sort();
      assert.deepEqual(texts(one), texts(two));
      assert.equal(texts(one).length, 3);
    }
  );
});

test("ended incidents are kept, and an unfinished one opens by itself", () => {
  const { app, phone } = startedApp();
  app.log("end");
  app.close();
  phone.pass(MIN);
  let again = phone.openApp();
  assert.equal(again.getView().incident, null);
  assert.equal(again.getView().past.length, 1);
  phone.pass(MIN);
  again.start({ name: "Second" });
  again = phone.openApp();
  assert.equal(again.getView().incident.name, "Second");
  const id = again.getView().past[0].id;
  again.remove(again.getView().incident.id); // the one on screen can't be removed
  assert.equal(again.getView().incident.name, "Second");
  again.remove(id);
  assert.equal(phone.openApp().getView().past.length, 0);
});

test("reopening works even after the phone's clock was set back", () => {
  const { app, phone, board } = startedApp();
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(10 * MIN);
  app.log("end");
  const id = board().id;
  app.close();
  phone.setClock(-60 * MIN);
  const again = phone.openApp();
  again.open(id);
  again.log("reopen");
  assert.equal(again.getView().incident.endedAt, null);
  assert.equal(crewTimer(again.getView().incident, again.getView().incident.units.E31, again.now()).state, "running");
});

// A sample of everything the first published version saved on a phone: settings,
// crews, an assignment list, an incident that is over and one in a MAYDAY.
const old = JSON.parse(readFileSync(new URL("./fixtures/saved-by-first-version.json", import.meta.url)));
const openOld = () => {
  const phone = fakePhone(fakeArea(new Map(Object.entries(old.storage))));
  phone.wall = old.savedAt + 2 * MIN;
  return { phone, app: phone.openApp() };
};
const texts = (s) => s.log.map((e) => e.text);

test("everything saved by the first published version still opens", () => {
  const { phone, app } = openOld();
  const view = app.getView();
  assert.deepEqual(
    [view.settings.parEvery, view.settings.crewAlert, view.settings.elapsedEvery, view.settings.sound, view.settings.department],
    [10, 18, 5, true, ""]
  );
  assert.deepEqual(view.roster.map((r) => [r.name, r.people]), [["Engine 31", 4], ["Truck 31", 3], ["Engine 51", 3]]);
  assert.equal(view.tasks.at(-1).name, "Hydrant");
  assert.equal(view.tasks.length, 32);

  // The incident that was on is still on, with its timers and its MAYDAY.
  const now = view.incident;
  assert.equal(now.name, "Barn fire");
  assert.deepEqual(texts(now), old.logs["Barn fire"]);
  assert.equal(crewTimer(now, now.units["Engine 31"], app.now()).ms, 6 * MIN);
  assert.equal(now.cards["card-2"].taskId, "hydrant");
  assert.deepEqual(now.maydays[0].list, MAYDAY_STEPS);
  assert.ok(now.maydays[0].steps.rit);
  app.log("maydayStep", { maydayId: "m2", key: "upgrade", on: true });
  assert.equal(app.getView().incident.log.at(-1).text, "MAYDAY, Upgrade the assignment: done");

  // The one that was over reads word for word as it did.
  const [past] = view.past;
  assert.deepEqual(texts(past), old.logs["House fire"]);
  assert.match(buildReport(past, app.now()), /^Fire Incident Tactical Worksheet\n[^]*NOT ACCOUNTED FOR WHEN THE INCIDENT ENDED\nEngine 31/);
  assert.ok(phone.openApp().getView().incident);
});

const OWN = [
  { key: "locate", label: "Locate the crew" },
  { key: "rit", label: "Send the rescue team" },
  { key: "time", label: "Time it was called" },
];

test("a department's own checklist is remembered, and used by the next MAYDAY", () => {
  const { app, phone } = startedApp();
  app.changeMaydaySteps(OWN);
  const again = phone.openApp();
  assert.deepEqual(again.getView().maydaySteps, OWN);
  again.log("maydayStart", { maydayId: "m1", steps: again.getView().maydaySteps });
  again.log("maydayStep", { maydayId: "m1", key: "locate", on: true });
  const s = again.getView().incident;
  assert.deepEqual(s.maydays[0].list, OWN);
  assert.ok(s.maydays[0].steps.time);
  assert.equal(s.log.at(-1).text, "MAYDAY, Locate the crew: done");
});

test("changing the checklist changes no MAYDAY that was already called", () => {
  const { app, phone, board } = startedApp();
  app.log("maydayStart", { maydayId: "m1", steps: app.getView().maydaySteps });
  app.log("maydayStep", { maydayId: "m1", key: "rit", on: true });
  // In the middle of it, somebody rewords one step and removes the rest.
  app.changeMaydaySteps(OWN);
  assert.deepEqual(board().maydays[0].list, MAYDAY_STEPS);
  app.log("maydayStep", { maydayId: "m1", key: "tools", on: true });
  app.log("maydayStep", { maydayId: "m1", key: "rit", on: false });
  const said = ["MAYDAY, RIT Deployed: done", "MAYDAY, Tools needed: done", "MAYDAY, RIT Deployed: not done"];
  assert.deepEqual(texts(board()).slice(-3), said);
  app.log("maydayClear", { maydayId: "m1" });
  app.log("end");
  const later = phone.openApp();
  assert.deepEqual(texts(later.getView().past[0]).slice(-5, -2), said);
  // Nor one from before the list could be edited.
  const { app: first } = openOld();
  first.changeMaydaySteps(OWN);
  assert.deepEqual(texts(first.getView().past[0]), old.logs["House fire"]);
  assert.deepEqual(first.getView().incident.maydays[0].list, MAYDAY_STEPS);
});

test("a department's name is on its worksheet and its logs, and not on older ones", () => {
  const { app, board, phone } = startedApp();
  app.log("end");
  app.close();
  app.changeSettings({ department: "Layton City Fire" });
  app.start({ units: [] });
  assert.match(buildReport(board(), app.now()), /^Layton City Fire Incident Tactical Worksheet\n/);
  assert.match(buildReport(app.getView().past[0], app.now()), /^Fire Incident Tactical Worksheet\n/);
  app.changeSettings({ department: "" });
  assert.equal(board().log.at(-1).text, "Settings changed: department name removed");
  assert.equal(phone.openApp().getView().settings.department, "");
});

test("settings, the crew list and the assignment list are remembered", () => {
  const phone = fakePhone();
  const app = phone.openApp();
  app.changeSettings({ parEvery: 10 });
  app.changeRoster([unit("E31")]);
  app.changeTasks([{ id: "x", name: "Fire Attack", group: "fire" }]);
  const again = phone.openApp();
  again.start({ units: again.getView().roster });
  const s = again.getView().incident;
  assert.equal(s.settings.parEvery, 10);
  assert.equal(s.settings.crewAlert, 20);
  assert.deepEqual(s.taskOrder, ["x"]);
  assert.deepEqual(s.unitOrder, ["E31"]);
});

test("the shared report has the times, the PARs, the MAYDAY and every entry", () => {
  const { app, phone, board } = startedApp();
  app.log("sizeUpText", { field: "building", text: "Two story house" });
  putToWork(app, "E31", "fire-attack", "card-1");
  phone.pass(12 * MIN);
  app.log("maydayStart", { maydayId: "m1" });
  app.log("maydayUnit", { maydayId: "m1", unitId: "E31" });
  app.log("maydayText", { maydayId: "m1", field: "where", text: "Floor 2, Side C" });
  app.log("parStart", { parId: "p1", reason: "MAYDAY", unitIds: ["E31"] });
  app.log("parCrew", { parId: "p1", unitId: "E31", ok: false });
  phone.pass(3 * MIN);
  app.log("parFinish", { parId: "p1" });
  app.log("maydayClear", { maydayId: "m1" });
  app.log("benchmark", { key: "allClear", on: true });
  app.log("note", { text: "Wrong" });
  app.undo();
  phone.pass(MIN);
  app.log("end");
  const text = buildReport(board(), app.now());
  for (const part of [
    "Fire Incident Tactical Worksheet",
    "Started: 12/24/2026 2:05:00 PM",
    "Ended: 12/24/2026 2:21:00 PM",
    "Length: 00:16:00",
    "On Scene Report: Building Type: Two story house",
    '"All Clear" Complete: 2:20:00 PM (00:15:00)',
    "E31: 4 people",
    "2:17:00 PM to 2:20:00 PM (MAYDAY): 0 of 1 crews, 0 people. NOT accounted for: E31",
    "2:17:00 PM: E31; Floor 2, Side C. Cleared 2:20:00 PM, after 03:00",
    "2:05:00 PM  00:00:00  E31: timer started, Fire Attack",
    "Wrong  [undone]",
    "It does not replace the department's accountability system",
  ]) {
    assert.ok(text.includes(part), `missing: ${part}\n${text}`);
  }
  assert.equal(new Date(T0).getFullYear(), 2026);
  assert.equal(reportFileName(board()), "2026-12-24-house-fire.txt");
});
