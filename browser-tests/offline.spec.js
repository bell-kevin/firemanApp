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
  const server = createServer(async (req, res) => {
    hits += 1;
    const path = new URL(req.url, "http://x").pathname.replace("/firemanApp/", "") || "index.html";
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

test("a newer version never takes over during an incident", async ({ page }) => {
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
  // Not even when it is closed and opened again.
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
