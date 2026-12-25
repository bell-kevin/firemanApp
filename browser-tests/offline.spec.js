import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { expect, test } from "@playwright/test";
import { addCrews } from "./helpers.js";

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

// Serves the built app from a folder, as GitHub Pages does, and can pretend that
// a newer version was published.
async function site() {
  let version = "";
  let hits = 0;
  let trouble = null; // "missing" or "stuck": one file of the copy doesn't arrive
  const held = [];
  const server = createServer(async (req, res) => {
    hits += 1;
    const path = new URL(req.url, "http://x").pathname.replace("/firemanApp/", "") || "index.html";
    if (path === "icon-512.png" && trouble === "missing") return res.writeHead(503).end();
    if (path === "icon-512.png" && trouble === "stuck") await new Promise((r) => held.push(r));
    try {
      let body = await readFile(`dist/${path}`);
      if (path === "sw.js") body = body.toString().replace(/const VERSION = "(\w+)"/, `const VERSION = "$1${version}"`);
      if (path === "index.html") body = body.toString().replace("</body>", `<!-- ${version} --></body>`);
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/plain" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(0, r));
  return {
    url: `http://localhost:${server.address().port}/firemanApp/`,
    publish: (v) => (version = v),
    hits: () => hits,
    trouble(kind) {
      trouble = kind;
      if (!kind) held.splice(0).forEach((go) => go());
    },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

const served = (page) => page.evaluate(() => fetch("./index.html").then((r) => r.text()).then((t) => t.match(/<!-- (.*) -->/)[1]));

test("with no signal the app opens, runs an incident and keeps it", async ({ page }) => {
  const s = await site();
  await page.goto(s.url);
  await expect(page.getByText("it opens with no signal")).toBeVisible();
  s.close(); // from here on there is no site to reach

  await page.reload();
  await addCrews(page);
  await page.getByRole("button", { name: "Start incident" }).click();
  await page.getByRole("button", { name: /^Engine 31/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Fire Attack", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start timer" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Engine 31, 00:/ })).toBeVisible();
});

const canSave = "it opens with no signal";
const notSaved = "The app is not saved, so it won't open without a signal.";

test("a copy that fails says so, and can be tried again", async ({ page }) => {
  const s = await site();
  s.trouble("missing");
  await page.goto(s.url);
  await expect(page.getByText(notSaved)).toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Try again" }).click(); // still broken
  await expect(page.getByText(notSaved)).toBeVisible();
  s.trouble(null);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(canSave)).toBeVisible();
  await expect(page.getByText(notSaved)).toHaveCount(0);
  s.close();
  await page.reload();
  await expect(page.getByRole("button", { name: "Start incident" })).toBeVisible();
});

test("a copy that gets stuck says so, and still counts when it arrives", async ({ page }) => {
  await page.clock.install();
  const s = await site();
  s.trouble("stuck");
  await page.goto(s.url);
  await expect(page.getByText("Saving the app on this device.")).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(page.getByText(notSaved)).toBeVisible();
  s.trouble(null);
  await expect(page.getByText(canSave)).toBeVisible();
  s.close();
});

test("a browser that can't keep the app says so at once", async ({ page }) => {
  await page.addInitScript(() => delete Navigator.prototype.serviceWorker);
  await page.goto("/");
  await expect(page.getByText("This browser can't save the app, so it won't open without a signal.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(page.getByText("Crews and logs are kept only in this browser.")).toBeVisible();
});

test("a browser that refuses to keep the app doesn't ask anyone to wait", async ({ page }) => {
  await page.addInitScript(() => {
    ServiceWorkerContainer.prototype.register = () => Promise.reject(new DOMException("Not allowed", "SecurityError"));
  });
  await page.goto("/");
  await expect(page.getByText(notSaved)).toBeVisible();
});

test("a browser that can't save crews and logs says so before a fire", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Not allowed", "SecurityError");
    };
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("This browser is not saving your crews or logs.");
  await page.getByRole("button", { name: "Start incident" }).click();
  await expect(page.getByRole("alert")).toContainText("This phone is not saving the log.");
});

test("the app never reloads under somebody's hands", async ({ page }) => {
  const s = await site();
  await page.goto(s.url);
  await page.evaluate(() => (window.sameVisit = true));
  await expect(page.getByText("it opens with no signal")).toBeVisible();
  // A newer version turns up seconds after the first visit, while typing.
  s.publish("next");
  await page.getByLabel("Name (optional)").fill("House fire");
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
  await expect(page.getByRole("button", { name: "Use the newer version" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.sameVisit)).toBe(true);
  await expect(page.getByLabel("Name (optional)")).toHaveValue("House fire");
  await page.getByRole("button", { name: "Use the newer version" }).click();
  await expect.poll(() => served(page).catch(() => "loading")).toBe("next");
  s.close();
});

test("a newer version never takes over while an incident is open", async ({ page }) => {
  const s = await site();
  await page.goto(s.url);
  await expect(page.getByText("it opens with no signal")).toBeVisible();
  await addCrews(page);
  await page.getByRole("button", { name: "Start incident" }).click();
  await expect(page.getByRole("region", { name: "Enroute" })).toBeVisible();

  s.publish("next");
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r.waiting)));
  await page.waitForTimeout(1000);
  await expect(page.getByRole("region", { name: "Enroute" })).toBeVisible();
  expect(await served(page)).toBe("");
  // Not even when the page is loaded again.
  await page.reload();
  await page.waitForTimeout(1000);
  expect(await served(page)).toBe("");

  // Once the incident is over, it does.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.includes("|log|"));
    const [, , incident] = key.split("|");
    const t = Date.now() + 1000;
    localStorage.setItem(`fit1|log|${incident}|end`, JSON.stringify({ id: "end", n: 9999, t, type: "end" }));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Start incident" })).toBeVisible();
  await expect.poll(() => served(page).catch(() => "loading")).toBe("next");
  s.close();
});

test("closed completely in the middle of an incident, the app may open newer, with the incident still on", async ({ page, context }) => {
  const s = await site();
  await page.goto(s.url);
  await expect(page.getByText(canSave)).toBeVisible();
  await addCrews(page);
  await page.getByRole("button", { name: "Start incident" }).click();
  await page.getByRole("button", { name: /^Engine 31/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Fire Attack", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start timer" }).click();
  s.publish("next");
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
  await page.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r.waiting)));
  // Another page of the same site, outside the app, sees when the browser lets it in.
  const beside = await context.newPage();
  await beside.goto(new URL("/elsewhere.html", s.url).href);
  await page.close();
  await beside.waitForFunction(() =>
    navigator.serviceWorker.getRegistration("/firemanApp/").then((r) => !r.waiting && r.active?.state === "activated")
  );

  const again = await context.newPage();
  await again.goto(s.url);
  await expect(again.getByRole("button", { name: /^Engine 31, 00:/ })).toBeVisible();
  expect(await served(again)).toBe("next");
  s.close();
});
