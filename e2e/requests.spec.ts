// The page asks the Worker for what it needs and no more. A new request on any of these paths has to be put here on purpose.

import { expect, NEW_SONG, open, searches, test } from "./fixtures";

const plain = (site: { hits: (p: string) => { query: string }[] }, path: string) => site.hits(path).filter((h) => !h.query.includes("scheme="));

test("opening the page asks for each thing once", async ({ page, site, browserName }) => {
  await open(page, site);
  await page.waitForTimeout(3500); // past the share button's look-ahead and the cassette's build
  expect(plain(site, "/api/theme").map((h) => h.query)).toHaveLength(1);
  expect(site.hits("/api/week")).toHaveLength(1);
  // The cassette copies the cover off the card the page already has. Safari keeps pictures apart from everything else it
  // has downloaded, so there (and only there) the card on the first page is asked for a second time.
  expect(plain(site, "/api/now").length, "the cassette must read the card from the browser's cache").toBeLessThanOrEqual(browserName === "webkit" ? 2 : 1);
  // The share button and the cassette want the same song: one search between them.
  await page.locator(".player-play").hover();
  await page.locator(".player-play").click();
  await expect(page.locator(".player-play")).not.toHaveText("Click me to play!");
  expect((await searches(page)).filter((t) => t.startsWith("Saajna"))).toHaveLength(1);
});

test("a new song costs one look at the colours and one of each card", async ({ page, site }) => {
  test.slow();
  await open(page, site);
  await page.waitForTimeout(3000);
  site.clearHits();
  site.set({ title: "Newer", artist: "Somebody", key: "b" });
  // However slowly the machine draws, no effect may hold the new song back for good.
  await expect(page.locator("#live-song")).toHaveText("Newer · Somebody", { timeout: NEW_SONG });
  await page.waitForTimeout(3000);
  expect(plain(site, "/api/theme")).toHaveLength(1);
  const cards = plain(site, "/api/now").map((h) => h.query);
  expect(cards).toHaveLength(new Set(cards).size);
  expect(site.hits("/api/week")).toHaveLength(0);
});

test("asks what is playing every four seconds, and not at all while out of sight", async ({ page, site }) => {
  await open(page, site);
  site.clearHits();
  await page.waitForTimeout(9000);
  expect(site.hits("/api/key").length).toBeGreaterThanOrEqual(1);
  expect(site.hits("/api/key").length).toBeLessThanOrEqual(3);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(500);
  site.clearHits();
  await page.waitForTimeout(9000);
  expect(site.hits("/api/key")).toHaveLength(0);
});

test("turns only the ribbon discs that are in view", async ({ page, site }) => {
  await open(page, site);
  await page.locator(".ribbons").scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator(".marquee-track span.offstage").count()).toBeGreaterThan(0);
  expect(await page.locator(".marquee-track span:not(.offstage)").count()).toBeGreaterThan(0);
});
