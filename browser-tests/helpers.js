import { expect } from "@playwright/test";

export const START = new Date("2026-12-24T14:05:00-07:00");

export const isWide = (page) => page.viewportSize().width >= 1000;

// Opens the app with a clock the test can move, and with two crews saved.
export async function openApp(page) {
  await page.clock.install({ time: START });
  await page.goto("/");
}

export async function addCrews(page, crews = [["Engine 31", 4], ["Truck 31", 3]]) {
  await page.getByRole("button", { name: /Add your crews|Edit crew list/ }).click();
  for (const [name, people] of crews) {
    await page.getByLabel("Crew name").fill(name);
    for (let n = 3; n < people; n++) await page.getByRole("button", { name: "People, one more" }).click();
    for (let n = 3; n > people; n--) await page.getByRole("button", { name: "People, one less" }).click();
    await page.getByRole("button", { name: "Add crew", exact: true }).click();
  }
  await page.getByRole("button", { name: "Close" }).click();
}

export async function startIncident(page, crews) {
  await openApp(page);
  await addCrews(page, crews);
  await page.getByLabel("Name (optional)").fill("House fire");
  await page.getByLabel("Address (optional)").fill("1000 W 2000 S");
  await page.getByRole("button", { name: "Start incident" }).click();
  await expect(page.getByRole("region", { name: "Enroute" })).toBeVisible();
}

export const closeSheet = (page) => page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

// Two taps on the board, then one to start the timer.
export async function putToWork(page, crew, task) {
  await page.getByRole("button", { name: new RegExp(`^${crew}`) }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: task, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start timer" }).click();
  await closeSheet(page);
}

export const tab = async (page, name) => {
  if (!isWide(page)) await page.getByRole("navigation").getByRole("button", { name }).click();
};

export async function openLog(page) {
  if (isWide(page)) await page.getByRole("button", { name: "Log", exact: true }).click();
  else await tab(page, "Log");
}

export async function shoot(page, info, name) {
  await page.screenshot({ path: `test-results/shots/${info.project.name}-${name}.png` });
}
