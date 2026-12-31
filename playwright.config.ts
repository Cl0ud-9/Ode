// Browser tests of the website (e2e/). Three kinds of screen: a laptop, an Android phone, and an iPhone on Safari's engine.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1500, height: 800 } } },
    { name: "android", use: { ...devices["Pixel 7"] } },
    // Safari's engine outside macOS draws 3D in software, a couple of frames a second: it is given far longer.
    { name: "iphone", use: { ...devices["iPhone 13"] }, timeout: 150_000, expect: { timeout: 30_000 } },
  ],
});
