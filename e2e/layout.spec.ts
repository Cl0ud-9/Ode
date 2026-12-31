import type { Page } from "@playwright/test";
import { expect, open, test } from "./fixtures";

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Down the whole page a screen at a time, so that everything which waits to be seen is built. */
async function walk(page: Page, check: () => Promise<void>) {
  const steps = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight / innerHeight));
  for (let i = 0; i <= steps; i++) {
    await page.evaluate((n) => scrollTo({ top: n * innerHeight, behavior: "instant" }), i);
    await page.waitForTimeout(150);
    await check();
  }
}

test("never scrolls sideways, from top to foot", async ({ page, site }) => {
  await open(page, site);
  await walk(page, async () => expect(await overflow(page)).toBeLessThanOrEqual(0));
});

test("never scrolls sideways on the narrowest phones", async ({ page, site }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, site);
  await walk(page, async () => expect(await overflow(page)).toBeLessThanOrEqual(0));
});

test("keeps every speech bubble on the screen at the top of the page", async ({ page, site }) => {
  await open(page, site);
  await page.waitForTimeout(1500); // the cassette springs in from beyond the edge
  for (const bubble of await page.locator("#listen .say:visible, #share:visible").all()) await expect(bubble).toBeInViewport({ ratio: 0.99 });
});
