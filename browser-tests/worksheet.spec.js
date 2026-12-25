import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { addCrews, closeSheet, isWide, openApp, openLog, putToWork, shoot, startIncident, tab } from "./helpers.js";

const MIN = 60_000;

test("a crew is assigned with taps, and its timer runs", async ({ page }, info) => {
  await openApp(page);
  await shoot(page, info, "1-start");
  await startIncident(page);
  await putToWork(page, "Engine 31", "Fire Attack");
  const timer = page.getByRole("button", { name: /^Engine 31, \d/ });
  await expect(timer).toBeVisible();
  await page.clock.fastForward(12 * MIN);
  await expect(timer).toHaveText(/^12:0\d$/);
  await shoot(page, info, "2-board");
});

test("closing the app in the middle of a fire loses nothing", async ({ page }) => {
  await startIncident(page);
  await putToWork(page, "Engine 31", "Fire Attack");
  await page.clock.fastForward(7 * MIN);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Engine 31, 07:/ })).toBeVisible();
  await openLog(page);
  await expect(page.getByText("Engine 31 (4) assigned: Fire Attack")).toBeVisible();
  await expect(page.getByText("Incident started: House fire at 1000 W 2000 S. Enroute: Engine 31, Truck 31")).toBeVisible();
});

test("a PAR comes due at 20 minutes and is answered crew by crew", async ({ page }, info) => {
  await startIncident(page);
  await putToWork(page, "Engine 31", "Fire Attack");
  await putToWork(page, "Truck 31", "Ventilation");
  await page.clock.fastForward(21 * MIN);
  const alerts = page.getByRole("alert");
  await expect(alerts).toContainText("PAR due: 20 minutes");
  await expect(alerts).toContainText("Engine 31 has been on the timer 2");
  await shoot(page, info, "3-alerts");
  await alerts.getByRole("button", { name: "Start PAR" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("listitem").filter({ hasText: "Engine 31" }).getByRole("button", { name: "PAR 4" }).click();
  await expect(sheet).toContainText("1 of 2 crews, 4 people");
  await sheet.getByRole("listitem").filter({ hasText: "Truck 31" }).getByRole("button", { name: "No answer" }).click();
  await expect(sheet.getByRole("button", { name: "Start a MAYDAY for Truck 31" })).toBeVisible();
  await shoot(page, info, "4-par");
  await sheet.getByRole("listitem").filter({ hasText: "Truck 31" }).getByRole("button", { name: "PAR 3" }).click();
  await sheet.getByRole("button", { name: "Finish PAR" }).click();
  await expect(page.locator(".toast")).toContainText("PAR finished: 2 of 2 crews, 7 people");
  await expect(alerts).not.toContainText("PAR due");
});

test("a crew that a PAR missed stays on screen until it is found", async ({ page }) => {
  await startIncident(page, [["Engine 31", 4], ["Truck 31", 3], ["Engine 51", 3]]);
  await putToWork(page, "Engine 31", "Fire Attack");
  await putToWork(page, "Truck 31", "Ventilation");
  await putToWork(page, "Engine 51", "Search/Rescue");
  const header = page.getByRole("banner");
  const alerts = page.getByRole("alert");
  const sheet = page.getByRole("dialog");
  const inPar = (crew) => sheet.getByRole("listitem").filter({ hasText: crew });
  await header.getByRole("button", { name: /^PAR/ }).click();
  await sheet.getByRole("button", { name: "Start PAR" }).click();
  await inPar("Engine 31").getByRole("button", { name: "PAR 4" }).click();
  await inPar("Truck 31").getByRole("button", { name: "No answer" }).click();
  await sheet.getByRole("button", { name: "Finish with 1 not called" }).click(); // Engine 51

  const truck = alerts.locator(".alert.missing").filter({ hasText: "Truck 31 is not accounted for: since 2:05 PM" });
  const engine = alerts.locator(".alert.missing").filter({ hasText: "Engine 51 is not accounted for" });
  await expect(truck).toBeVisible();
  await expect(engine).toBeVisible();
  await expect(header.getByRole("button", { name: /^PAR/ })).toContainText("2 no PAR");
  await expect(page.locator(".card.lost")).toHaveCount(2);
  const cut = await alerts.locator(".alert.missing :is(p, .btn)").evaluateAll((all) =>
    all.filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth || el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent)
  );
  expect(cut).toEqual([]);

  // Quieting it doesn't take it away, and neither does closing the app.
  await truck.getByRole("button", { name: "Quiet 5 min" }).click();
  await expect(truck.getByRole("button", { name: "Quiet 5 min" })).toHaveCount(0);
  await page.reload();
  await expect(truck).toBeVisible();
  await expect(truck.getByRole("button", { name: "Quiet 5 min" })).toHaveCount(0);
  await page.clock.fastForward(5 * MIN);
  await expect(truck.getByRole("button", { name: "Quiet 5 min" })).toBeVisible();

  // Finding it takes two taps.
  await truck.getByRole("button", { name: "Accounted for" }).click();
  await expect(truck).toBeVisible();
  await truck.getByRole("button", { name: "Tap again: found" }).click();
  await expect(truck).toHaveCount(0);

  // Its MAYDAY button names the crew, and the alert is still there afterwards.
  await engine.getByRole("button", { name: "MAYDAY" }).click();
  await expect(sheet.getByRole("button", { name: "Engine 51: Search/Rescue" })).toHaveAttribute("aria-pressed", "true");
  await closeSheet(page);
  await expect(engine).toBeVisible();

  // The next PAR lists it first, and its answer clears the alert.
  await header.getByRole("button", { name: /^PAR/ }).click();
  await expect(sheet.getByRole("listitem").first()).toContainText("No PAR since 2:05 PM");
  for (const [crew, people] of [["Engine 51", 3], ["Engine 31", 4], ["Truck 31", 3]]) {
    await inPar(crew).getByRole("button", { name: `PAR ${people}` }).click();
  }
  await sheet.getByRole("button", { name: "Finish PAR" }).click();
  await expect(alerts.locator(".alert.missing")).toHaveCount(0);
  await expect(page.locator(".card.lost")).toHaveCount(0);
});

test("the MAYDAY button starts a clock at once", async ({ page }, info) => {
  await startIncident(page);
  await putToWork(page, "Engine 31", "Fire Attack");
  await page.getByRole("banner").getByRole("button", { name: "MAYDAY" }).click();
  const sheet = page.getByRole("dialog", { name: "MAYDAY" });
  await page.clock.fastForward(65_000);
  await expect(sheet.locator(".mayday-clock")).toContainText(/01:0\d/);
  await sheet.getByRole("button", { name: "Engine 31: Fire Attack" }).click();
  await sheet.getByRole("checkbox", { name: /RIT Deployed/ }).click();
  await expect(sheet.getByRole("checkbox", { name: /RIT Deployed/ })).toBeChecked();
  await sheet.getByLabel("Where").fill("Floor 2, Side C");
  await shoot(page, info, "5-mayday");
  await closeSheet(page);
  await shoot(page, info, "6-mayday-board");
  await page.reload();
  await page.getByRole("banner").getByRole("button", { name: /^MAYDAY/ }).click();
  await expect(sheet.getByLabel("Where")).toHaveValue("Floor 2, Side C");
  await sheet.getByRole("button", { name: "MAYDAY cleared" }).click();
  await expect(sheet).toBeVisible(); // one tap isn't enough
  await sheet.getByRole("button", { name: "Tap again: cleared" }).click();
  await openLog(page);
  await expect(page.getByRole("list", { name: /Incident log/ })).toContainText(/MAYDAY cleared after 01:/);
});

test("ordering crews out takes two taps and asks for a PAR", async ({ page }) => {
  await startIncident(page);
  await putToWork(page, "Engine 31", "Fire Attack");
  if (isWide(page)) await page.getByRole("button", { name: "Crews out" }).click();
  await page.getByRole("button", { name: "Abandon", exact: true }).click();
  await expect(page.getByRole("alert")).not.toContainText("PAR due");
  await page.getByRole("button", { name: "Tap again: Abandon" }).click();
  await expect(page.getByRole("alert")).toContainText("PAR due: Abandon ordered");
});

test("a damaged entry in the saved log doesn't stop the app from opening", async ({ page }) => {
  await startIncident(page);
  await putToWork(page, "Engine 31", "Fire Attack");
  await page.evaluate(() => {
    const incident = Object.keys(localStorage).find((k) => k.includes("|log|")).split("|")[2];
    localStorage.setItem(`fit1|log|${incident}|bad1`, "{not json");
    localStorage.setItem(`fit1|log|${incident}|bad2`, JSON.stringify({ id: "bad2", n: 50, t: Date.now(), type: "unitAdd" }));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: /^Engine 31, 00:/ })).toBeVisible();
});

test("the last tap can be undone from the message it shows", async ({ page }) => {
  await startIncident(page);
  await putToWork(page, "Engine 31", "Fire Attack");
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Start Engine 31's timer" })).toBeVisible();
});

test("a department makes the worksheet its own", async ({ page }, info) => {
  await openApp(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fire Incident Tactical Worksheet");
  await page.getByRole("button", { name: "Change" }).click();
  const sheet = page.getByRole("dialog", { name: "Settings" });
  await sheet.getByLabel("Your department's name (optional)").fill("North Davis Fire District and Rescue");
  // Any number of minutes, and nothing changes for something that isn't one.
  const par = sheet.getByRole("textbox", { name: "PAR reminder every, type the minutes" });
  await par.fill("12");
  await par.press("Enter");
  const pars = sheet.getByRole("group", { name: "PAR reminder every" });
  await expect(pars.getByRole("button", { name: "12 min" })).toHaveAttribute("aria-pressed", "true");
  await par.fill("soon");
  await par.press("Enter");
  await expect(sheet.getByRole("alert")).toContainText("isn't a whole number of minutes");
  await expect(pars.getByRole("button", { name: "12 min" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("group", { name: "Crew timer alert at" }).getByRole("button", { name: "Off" }).click();

  // The checklist: reword one, move one, remove one, add one.
  await sheet.getByText("MAYDAY checklist (7)").click();
  await sheet.getByLabel("Step 2").fill("Rescue team in");
  await sheet.getByLabel("Step 2").press("Enter");
  await sheet.getByRole("button", { name: "Move up Rescue team in" }).click();
  await sheet.getByRole("button", { name: "Remove Tools needed" }).click();
  await sheet.getByLabel("New step").fill("Second alarm");
  await sheet.getByRole("button", { name: "Add to the checklist" }).click();
  const own = [
    "Rescue team in", "Emergency Traffic Declared", "Upgrade the assignment", "PAR on ALL crews in the hazard zone",
    "Tactical Channel assigned for the specific fire", "Time the MAYDAY was called", "Second alarm",
  ];
  await expect.poll(() => sheet.locator(".steps-list input").evaluateAll((all) => all.map((x) => x.value))).toEqual(own);
  const wide = await sheet.locator("button, input").evaluateAll((all) =>
    all.filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth || (el.offsetWidth && el.getBoundingClientRect().height < 39.5)).map((el) => el.getAttribute("aria-label") || el.textContent)
  );
  expect(wide).toEqual([]);
  await shoot(page, info, "10-checklist");
  await sheet.getByLabel("Your department's name (optional)").scrollIntoViewIfNeeded();
  await shoot(page, info, "11-settings");
  await closeSheet(page);

  // All of it is still there after a restart, and in use.
  await page.reload();
  const title = "North Davis Fire District and Rescue Incident Tactical Worksheet";
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(page.getByText("PAR every 12 min · Crew alert off")).toBeVisible();
  await addCrews(page);
  await page.getByRole("button", { name: "Start incident" }).click();
  // A phone on its side gives the title's room to the board.
  if (page.viewportSize().height > 480) await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await putToWork(page, "Engine 31", "Fire Attack");
  await page.clock.fastForward(13 * MIN);
  await expect(page.getByRole("alert")).toContainText("PAR due: 12 minutes");
  await shoot(page, info, "12-own-name");
  await page.getByRole("banner").getByRole("button", { name: "MAYDAY" }).click();
  const mayday = page.getByRole("dialog", { name: "MAYDAY" });
  const steps = () => mayday.getByRole("checkbox").evaluateAll((all) => all.map((x) => x.querySelector("span").textContent));
  await expect.poll(steps).toEqual(own);
  await mayday.getByRole("checkbox", { name: "Rescue team in" }).click();
  await closeSheet(page);

  // Putting the original back in the middle of it leaves this MAYDAY alone.
  await tab(page, "Log");
  await page.getByRole("button", { name: "Settings" }).click();
  await sheet.getByText("MAYDAY checklist (7)").click();
  await sheet.getByRole("button", { name: "Put the original checklist back" }).click();
  await expect(sheet.getByLabel("Step 1")).toHaveValue("Emergency Traffic Declared");
  await closeSheet(page);
  await page.getByRole("banner").getByRole("button", { name: /^MAYDAY/ }).click();
  await expect.poll(steps).toEqual(own);
  await expect(mayday.getByRole("checkbox", { name: "Rescue team in" })).toBeChecked();
});

test("what the first published version saved still opens", async ({ page }) => {
  const old = JSON.parse(await readFile("tests/fixtures/saved-by-first-version.json", "utf8"));
  await page.clock.install({ time: old.savedAt + 2 * MIN });
  await page.addInitScript((storage) => {
    if (localStorage.length) return;
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
  }, old.storage);
  await page.goto("/");
  // The incident that was on, with its timers and its MAYDAY.
  await expect(page.getByRole("button", { name: /^Engine 31, 06:/ })).toBeVisible();
  await page.getByRole("banner").getByRole("button", { name: /^MAYDAY/ }).click();
  const mayday = page.getByRole("dialog", { name: "MAYDAY" });
  await expect(mayday.getByRole("checkbox")).toHaveCount(7);
  await expect(mayday.getByRole("checkbox", { name: /RIT Deployed/ })).toBeChecked();
  await mayday.getByRole("button", { name: "MAYDAY cleared" }).click();
  await mayday.getByRole("button", { name: "Tap again: cleared" }).click();
  await openLog(page);
  await expect(page.getByText("Power company called")).toBeVisible();
  await page.getByRole("button", { name: "End incident" }).click();
  await page.getByRole("dialog", { name: "End this incident?" }).getByRole("button", { name: "End incident" }).click();
  await page.getByRole("button", { name: "Back to start" }).click();
  // Its crews and settings, and the incident that was over.
  await expect(page.getByRole("button", { name: /^Truck 31/ })).toBeVisible();
  await expect(page.getByText("PAR every 10 min · Crew alert at 18 min")).toBeVisible();
  await page.getByRole("button", { name: /^House fire/ }).click();
  await expect(page.getByText("MAYDAY, Tools needed: not done")).toBeVisible();
});

test("the size-up, the log and the shared report", async ({ page, browserName }, info) => {
  await startIncident(page);
  await tab(page, "Size-Up");
  await page.getByRole("button", { name: "2nd alarm" }).click();
  await page.getByRole("button", { name: "Offensive" }).click();
  await page.getByRole("button", { name: "Write down On Scene Report" }).click();
  await page.getByLabel("Building Type").fill("Two story house");
  await shoot(page, info, "7-sizeup");
  await page.getByRole("button", { name: "Write down On Scene Report" }).click();
  await expect(page.getByText("Building Type: Two story house").first()).toBeVisible();
  await openLog(page);
  await page.getByLabel("Note", { exact: true }).fill("Power company called");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await shoot(page, info, "8-log");
  await page.getByRole("button", { name: "Share log" }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Save as a file" }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("2026-12-24-house-fire.txt");
  const text = await readFile(await file.path(), "utf8");
  expect(text).toContain("Power company called");
  expect(text).toContain("Declare Strategy: Offensive");
  expect(text).toContain("Started: 12/24/2026 2:05:");
  expect(browserName).toBeTruthy();
});

test("an incident ends, is kept, and can be opened again", async ({ page }) => {
  await startIncident(page);
  await putToWork(page, "Engine 31", "Fire Attack");
  await openLog(page);
  await page.getByRole("button", { name: "End incident" }).click();
  await expect(page.getByText("Timers are still running for Engine 31.")).toBeVisible();
  await page.getByRole("dialog", { name: "End this incident?" }).getByRole("button", { name: "End incident" }).click();
  await page.getByRole("button", { name: "Back to start" }).click();
  await page.reload();
  await page.getByRole("button", { name: /^House fire/ }).click();
  await page.getByRole("button", { name: "Not over: open it again" }).click();
  await expect(page.getByRole("button", { name: /^Engine 31, 00:/ })).toBeVisible();
});

test("a crew and an assignment can be dragged onto a card", async ({ page }) => {
  test.skip(!isWide(page), "The columns are on different parts of a phone's screen");
  await startIncident(page);
  const drag = async (from, to) => {
    await from.scrollIntoViewIfNeeded();
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 + 5, { steps: 3 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  const card = page.locator("[data-drop='card:card-2']");
  await drag(page.getByRole("button", { name: "Search/Rescue" }), card);
  await drag(page.getByRole("button", { name: /^Truck 31/ }), card);
  await expect(card).toContainText("Search/Rescue");
  await expect(card).toContainText("Truck 31");
  await expect(page.getByRole("dialog")).toHaveCount(0); // a drop is not a tap
  // Dropped on the empty part of a column, which the old app couldn't do.
  await drag(card.getByRole("button", { name: "Search/Rescue" }), page.getByRole("region", { name: "Done" }));
  await expect(page.getByRole("region", { name: "Done" })).toContainText("Search/Rescue");
  await drag(card.getByRole("button", { name: /^Truck 31/ }).first(), page.getByRole("region", { name: "Ready For Assignment" }));
  await expect(page.getByRole("region", { name: "Ready For Assignment" })).toContainText("Truck 31");
});

test("nothing is cut off, and everything is big enough to hit", async ({ page }) => {
  await startIncident(page, [["Engine 31", 4], ["Truck 31", 3], ["Battalion 31", 1], ["Ambulance 31", 2]]);
  await putToWork(page, "Engine 31", "Fire Attack");
  await putToWork(page, "Truck 31", "Assign Accountability Officer");
  await page.clock.runFor(9000); // until the message about the last tap is gone
  for (const name of ["Board", "Size-Up", "Log"]) {
    await tab(page, name);
    const found = await page.evaluate(() => {
      const bad = [];
      const width = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth > width) bad.push("the page scrolls sideways");
      for (const el of document.querySelectorAll("button, input, h1, h2, p")) {
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        const words = (el.getAttribute("aria-label") || el.textContent || el.placeholder || "").slice(0, 40);
        if (box.left < -1 || box.right > width + 1) bad.push(`off the side: ${words}`);
        if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow === "visible" && el.tagName !== "INPUT") {
          bad.push(`text spills out: ${words}`);
        }
        if (el.tagName === "BUTTON" && getComputedStyle(el).visibility !== "hidden" && (box.height < 39.5 || box.width < 39.5)) {
          bad.push(`too small (${Math.round(box.width)} x ${Math.round(box.height)}): ${words}`);
        }
      }
      return bad;
    });
    expect(found, `${name} at ${page.viewportSize().width} px`).toEqual([]);
  }
});

test("a busy board: eight crews, three states of the timer", async ({ page }, info) => {
  const crews = [
    ["Engine 31", 4, "Fire Attack"],
    ["Truck 31", 3, "Ventilation"],
    ["Engine 51", 3, "Search/Rescue"],
    ["Engine 41", 4, "RIT"],
    ["Ambulance 31", 2, "Medical"],
  ];
  await startIncident(page, [...crews.map(([n, p]) => [n, p]), ["Truck 51", 4], ["Battalion 31", 1], ["Engine 61", 3]]);
  await page.getByRole("button", { name: "OK" }).click({ timeout: 1000 }).catch(() => {});
  const waits = [6, 5, 4, 2, 0];
  for (const [i, [name, , task]] of crews.entries()) {
    await putToWork(page, name, task);
    await page.clock.fastForward(waits[i] * MIN);
  }
  await page.getByRole("button", { name: /^Truck 51/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "On scene, ready" }).click();
  await page.clock.runFor(9000);
  await expect(page.locator(".card.soon")).toHaveCount(1);
  await expect(page.locator(".card.running")).toHaveCount(4);
  const spilled = await page.locator(".half").evaluateAll((all) => all.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent));
  expect(spilled).toEqual([]);
  await shoot(page, info, "9-busy");
});

test("a swipe that starts on a crew scrolls the list, and a hold drags it", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium" || !test.info().project.use.hasTouch || isWide(page), "Touch is driven through Chromium");
  await startIncident(page);
  const touch = await page.context().newCDPSession(page);
  const send = (type, x, y) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await putToWork(page, "Engine 31", "Fire Attack");
  const card = page.locator(".card:not(.empty):not(.add-card)").first();
  const chip = page.getByRole("region", { name: "Enroute" }).getByRole("button", { name: /^Truck 31/ });
  await page.clock.runFor(9000);
  await card.scrollIntoViewIfNeeded();
  await chip.scrollIntoViewIfNeeded();
  const from = await chip.boundingBox();
  // Hold, then carry it onto the Ready column.
  const ready = await page.getByRole("region", { name: "Ready For Assignment" }).boundingBox();
  const x = from.x + 20;
  const y = from.y + from.height / 2;
  test.skip(y > page.viewportSize().height - 60 || ready.y + ready.height < 0, "Both don't fit on this screen at once");
  await send("touchStart", x, y);
  await page.clock.runFor(300);
  await send("touchMove", x + 5, y - 10);
  const target = { x: ready.x + ready.width / 2, y: ready.y + ready.height / 2 };
  for (let i = 1; i <= 5; i++) await send("touchMove", x + ((target.x - x) * i) / 5, y + ((target.y - y) * i) / 5);
  await send("touchEnd");
  await expect(page.getByRole("region", { name: "Ready For Assignment" })).toContainText("Truck 31");
});
