import { defineConfig } from "@playwright/test";

// The sizes the worksheet has to work at. `wide` means the whole sheet shows at
// once; the others split it over tabs.
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const small = { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true };
const sideways = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
const tablet = { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true };
const desktop = { viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: "browser-tests",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  timeout: 20_000,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    screenshot: "only-on-failure",
    timezoneId: "America/Denver",
    locale: "en-US",
  },
  webServer: { command: "npm run build && npm run preview", url: "http://localhost:4173" },
  projects: [
    { name: "phone", use: { browserName: "chromium", ...phone } },
    { name: "small-phone", use: { browserName: "chromium", ...small } },
    { name: "phone-sideways", use: { browserName: "chromium", ...sideways } },
    { name: "tablet", use: { browserName: "chromium", ...tablet } },
    { name: "desktop", use: { browserName: "chromium", ...desktop } },
    { name: "iphone", use: { browserName: "webkit", ...phone } },
    { name: "ipad", use: { browserName: "webkit", ...tablet } },
  ],
});
