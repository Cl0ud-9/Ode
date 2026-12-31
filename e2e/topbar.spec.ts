import { test, expect, open } from "./fixtures";

// A busy page (a first visit, a tab opened in the background) is told "the hero left the screen" and "it is back" in one go.
// Only the newest of the two is true: reading the oldest left the song in the top bar of a page that had not been scrolled.
test("keeps the song out of the top bar when an old report arrives with a new one", async ({ page, site }) => {
  await page.addInitScript(() => {
    const Real = window.IntersectionObserver;
    window.IntersectionObserver = class extends Real {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        const top = options?.rootMargin === "-96px 0px 0px 0px";
        // The top bar's watch of the hero: every report comes with a stale "gone" ahead of it.
        super(top ? (entries, self) => callback([{ target: entries[0]!.target, isIntersecting: false } as IntersectionObserverEntry, ...entries], self) : callback, options);
      }
    };
  });
  await open(page, site);
  await expect(page.locator("#now-chip-text")).not.toBeEmpty();
  // The report that carries the song's name: scrolled a little, and back to the top.
  await page.evaluate(() => window.scrollTo({ top: 2000, behavior: "instant" }));
  await expect(page.locator("#now-chip")).toHaveClass(/show/);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(page.locator("#now-chip")).not.toHaveClass(/show/);
});
