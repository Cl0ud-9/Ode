import type { Page } from "@playwright/test";
import { expect, NEW_SONG, open, searches, test } from "./fixtures";

/** Safari's engine as built for Windows has no Web Audio; on a real iPhone, and on macOS, these run. */
const needsSound = async (page: Page) => test.skip(await page.evaluate(() => !("AudioContext" in window || "webkitAudioContext" in window)), "this browser build has no sound");

test("says there is no sound where the browser has none", async ({ page, site }) => {
  await page.addInitScript(() => { for (const name of ["AudioContext", "webkitAudioContext"]) Object.defineProperty(window, name, { value: undefined }); });
  await open(page, site);
  await page.locator(".player-play").click();
  await expect(page.locator(".player-play")).toHaveText("No sound in this browser!");
});

test("plays the song on the card, and stops it", async ({ page, site }) => {
  await page.goto(site.url);
  await needsSound(page);
  await open(page, site);
  const play = page.locator(".player-play");
  await play.click();
  await expect(page.locator("#listen")).toHaveClass(/\bplaying\b/);
  await expect(play).toHaveText("Shh! Stop it");
  await play.click();
  await expect(page.locator("#listen")).not.toHaveClass(/\bplaying\b/);
});

test("says so when a song has no preview, and keeps its words on screen", async ({ page, site }) => {
  site.set({ title: "Riptide", artist: "The Chainsmokers" });
  await open(page, site);
  await needsSound(page);
  const play = page.locator(".player-play");
  await play.click();
  await expect(play).toHaveText("Aw, no preview for this one!");
  await expect(page.locator("#listen")).toHaveClass(/\bsorry\b/);
  await expect(page.locator("#listen")).not.toHaveClass(/\b(playing|loading)\b/);
  await expect(page.locator(".player-link")).toBeHidden();
  await expect(play).toBeInViewport({ ratio: 1 });
  // Asked again, it answers again without searching again.
  const before = (await searches(page)).length;
  await play.click();
  await expect(play).toHaveText("Aw, no preview for this one!");
  expect((await searches(page)).length).toBe(before);
});

test("recovers when Apple Music could not be reached", async ({ page, site }) => {
  await page.addInitScript(() => ((window as unknown as { __appleDown: boolean }).__appleDown = true));
  await open(page, site);
  await needsSound(page);
  const play = page.locator(".player-play");
  await play.click();
  await expect(play).toHaveText("Apple Music unreachable!");
  await page.evaluate(() => ((window as unknown as { __appleDown: boolean }).__appleDown = false));
  await play.click();
  await expect(play).toHaveText("Shh! Stop it");
});

test("copes with taps faster than it can load", async ({ page, site }) => {
  await page.goto(site.url);
  await needsSound(page);
  await open(page, site);
  await page.locator(".player-play").evaluate((b: HTMLButtonElement) => { for (let i = 0; i < 6; i++) b.click(); });
  await expect(page.locator("#listen")).not.toHaveClass(/\b(playing|loading)\b/);
});

test("stops the preview when the song on the card changes", async ({ page, site }) => {
  test.slow();
  await page.goto(site.url);
  await needsSound(page);
  await open(page, site);
  await page.locator(".player-play").click();
  await expect(page.locator("#listen")).toHaveClass(/\bplaying\b/);
  site.set({ title: "Newer", artist: "Somebody", key: "b" });
  await expect(page.locator("#live-song")).toHaveText("Newer · Somebody", { timeout: NEW_SONG });
  await expect(page.locator("#listen")).not.toHaveClass(/\bplaying\b/);
});

test("opens large, offers Apple Music clear of the cassette, and closes", async ({ page, site }) => {
  await page.goto(site.url);
  await needsSound(page);
  await open(page, site);
  await page.locator(".dock-size").dispatchEvent("click");
  await expect(page.locator("#listen")).toHaveClass(/\bbig\b/);
  await page.locator(".player-play").click();
  const link = page.locator(".player-link");
  await expect(link).toBeVisible();
  await expect(link).toBeInViewport({ ratio: 1 });
  // The cassette's shell is the middle 57% of its box (see SHELL in preview.js); the bubble keeps above it.
  await expect.poll(async () => {
    const bubble = (await link.boundingBox())!, box = (await page.locator(".dock.big .player").boundingBox())!;
    return box.y + box.height * 0.2 - (bubble.y + bubble.height);
  }).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("#listen")).not.toHaveClass(/\bbig\b/);
});
