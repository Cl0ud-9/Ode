import { expect, open, test } from "./fixtures";

// A new song's colours drift in (the page cross-fades, and the cassette fades from its old paint to its new) and leave
// nothing behind: no still lying over the cassette, no fade switched on.
test("a new song's colours fade in, and the fade is cleared away", async ({ page, site }) => {
  await page.addInitScript(() => {
    const seen: string[] = ((window as unknown as { __fades: string[] }).__fades = []);
    const start = document.startViewTransition?.bind(document);
    if (start) document.startViewTransition = ((change: () => void) => { seen.push(document.documentElement.className); return start(change); }) as typeof document.startViewTransition;
  });
  await open(page, site);
  await page.waitForTimeout(2000);
  const scheme = { primary: "#00d0ff", surface: "#001018", primaryContainer: "#004c66", tertiaryContainer: "#203000" };
  site.set({ title: "Newer", artist: "Somebody", key: "b", palette: { light: scheme, dark: scheme } });
  await expect(page.locator("#live-song")).toHaveText("Newer · Somebody", { timeout: 15_000 });
  const fades = await page.evaluate(() => (window as unknown as { __fades: string[] }).__fades);
  if (await page.evaluate(() => "startViewTransition" in document)) expect(fades.at(-1)).toContain("song-fade");
  await expect(page.locator("html")).not.toHaveClass(/\bfading\b|\bsong-fade\b/, { timeout: 10_000 });
  await expect(page.locator(".player-stage canvas")).toHaveCount(1, { timeout: 10_000 });
});
