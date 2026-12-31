import type { Page } from "@playwright/test";
import { expect, open, test } from "./fixtures";

const covers = (page: Page) => page.locator(".week-art");
async function toWeek(page: Page) {
  await page.locator("#week").scrollIntoViewIfNeeded();
  await expect(covers(page).first()).toHaveClass(/\bplayable\b/);
}

test("shows the three songs and the streak", async ({ page, site }) => {
  await open(page, site);
  await toWeek(page);
  await expect(covers(page)).toHaveCount(3);
  await expect(page.locator(".week-streak")).toHaveText("57 day streak!");
  await expect(covers(page).nth(2)).toBeDisabled(); // Apple has no preview of it: a picture only
});

test("a tap plays, another cover takes over, the same one stops", async ({ page, site }) => {
  await open(page, site);
  await toWeek(page);
  test.skip(await page.evaluate(() => !("AudioContext" in window || "webkitAudioContext" in window)), "this browser build has no sound");
  const [first, second] = [covers(page).nth(0), covers(page).nth(1)];
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".week-loop")).toHaveText("Now spinning!");
  await expect(page.locator(".week-flying")).toHaveCount(0); // the note has landed and is gone
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".week-loop")).toHaveText("Tap one to play!");
});

for (const [name, changes] of [["cannot be read", { weekStatus: 503 }], ["is empty", { week: { songs: [], covers: [] } }]] as const) {
  test(`stays out of sight when the week ${name}`, async ({ page, site, errors }) => {
    site.set(changes);
    await open(page, site);
    await page.waitForTimeout(500);
    await expect(page.locator("#week")).toBeHidden();
    // The browser reports the refused request itself; nothing else may go wrong.
    errors.splice(0, errors.length, ...errors.filter((e) => !e.includes("503")));
  });
}

test("shows song names as words, never as markup", async ({ page, site }) => {
  const title = '<img src=x onerror="window.__pwned=1">';
  site.set({ week: { songs: [{ title, artist: "A" }], covers: [] } });
  await open(page, site);
  await expect(page.locator(".week-title")).toHaveText(title);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
});
