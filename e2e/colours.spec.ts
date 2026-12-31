import { expect, NEW_SONG, open, test } from "./fixtures";

// A new song's colours drift in (the page cross-fades, and the cassette fades from its old paint to its new) and leave
// nothing behind: no still lying over the cassette, no fade switched on.
test("a new song's colours fade in, and the fade is cleared away", async ({ page, site }) => {
  test.slow(); // a whole-page fade is heavy work for a machine with no graphics chip, such as the one CI runs on
  await page.addInitScript(() => {
    const seen: string[] = ((window as unknown as { __fades: string[] }).__fades = []);
    const start = document.startViewTransition?.bind(document);
    if (start) document.startViewTransition = ((change: () => void) => { seen.push(document.documentElement.className); return start(change); }) as typeof document.startViewTransition;
  });
  await open(page, site);
  await page.waitForTimeout(2000);
  const scheme = { primary: "#00d0ff", surface: "#001018", primaryContainer: "#004c66", tertiaryContainer: "#203000" };
  site.set({ title: "Newer", artist: "Somebody", key: "b", palette: { light: scheme, dark: scheme } });
  await expect(page.locator("#live-song")).toHaveText("Newer · Somebody", { timeout: NEW_SONG });
  const fades = await page.evaluate(() => (window as unknown as { __fades: string[] }).__fades);
  if (await page.evaluate(() => "startViewTransition" in document)) expect(fades.at(-1)).toContain("song-fade");
  await expect(page.locator("html")).not.toHaveClass(/\bfading\b|\bsong-fade\b/, { timeout: 30_000 });
  await expect(page.locator(".player-stage canvas")).toHaveCount(1, { timeout: 30_000 });
});

/** For the two tests that need a song to stay on: a slow machine takes longer over them than a preview lasts. */
const longPreview = () => { (window as unknown as { __previewSeconds: number }).__previewSeconds = 300; };
// Drawn one dot to a pixel: nothing here is about sharpness, and a phone's screen is several times the work without a graphics chip.
test.use({ deviceScaleFactor: 1 });

// The cassette goes on playing while it changes colour: reels and waves must not stop to let it.
test("the cassette keeps moving while its colours change under a playing song", async ({ page, site, browserName }) => {
  test.skip(browserName === "webkit", "needs sound, which this engine lacks here");
  test.slow();
  await page.addInitScript(longPreview);
  // How many shapes have been drawn so far: it rises with every redraw of the model.
  await page.addInitScript(() => {
    const w = window as unknown as { __draws: number };
    w.__draws = 0;
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...args) { w.__draws++; return draw.apply(this, args); };
  });
  const scheme = (primary: string) => ({ primary, surface: "#101010", primaryContainer: "#303030", tertiaryContainer: "#202020" });
  site.set({ palette: { light: scheme("#b388ff"), dark: scheme("#b388ff") } });
  await open(page, site);
  await page.locator(".player-play").click();
  await expect(page.locator("#listen")).toHaveClass(/\bplaying\b/);
  await page.waitForTimeout(1500);
  site.set({ palette: { light: scheme("#e0e0e0"), dark: scheme("#e0e0e0") } });
  await page.locator('#style-group [data-style="mono"]').evaluate((chip: HTMLElement) => chip.click()); // without scrolling to it
  const draws = () => page.evaluate(() => (window as unknown as { __draws: number }).__draws);
  // Right through the change it is drawn again and again. (A still laid over it would leave the count standing.)
  let before = await draws();
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(500);
    const after = await draws();
    expect(after, `stopped at step ${i}`).toBeGreaterThan(before);
    before = after;
  }
  await expect(page.locator("#listen")).toHaveClass(/\bplaying\b/);
});

// A song played before wears its own cover's colours, and the colour style chosen on the page applies to those too.
test("the colour style reaches the cassette of a song played before", async ({ page, site, browserName }) => {
  test.skip(browserName === "webkit", "needs sound, which this engine lacks here");
  test.slow();
  await page.addInitScript(longPreview);
  // A plain blue cover, so what each style should make of it is known.
  await page.addInitScript(() => {
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    c.width = c.height = 24;
    g.fillStyle = "#2060e0";
    g.fillRect(0, 0, 24, 24);
    (window as unknown as { __cover: string }).__cover = c.toDataURL();
  });
  await open(page, site);
  await page.locator(".player-tracks button").first().evaluate((b: HTMLElement) => b.click());
  await expect(page.locator("#listen")).toHaveClass(/\bplaying\b/);
  const worn = () => page.locator(".dock-box").evaluate((box: HTMLElement) => box.style.getPropertyValue("--md-primary"));
  await expect.poll(worn).toMatch(/^hsl\(22\d, /);
  const style = (name: string) => page.locator(`#style-group [data-style="${name}"]`).evaluate((chip: HTMLElement) => chip.click());
  // The page's own colours change with the style; the older song's must change with them, not give way to them.
  for (const [name, colour] of [["mono", /^hsl\(22\d, 0%/], ["vibrant", /^hsl\(22\d, 100%/], ["expressive", /^hsl\(10\d, /], ["tonal", /^hsl\(22\d, 32%/]] as const) {
    const scheme = { primary: `#${name.length}0a0a0`, surface: "#101010", primaryContainer: "#303030", tertiaryContainer: "#202020" };
    site.set({ palette: { light: scheme, dark: scheme } });
    await style(name);
    await expect.poll(worn, { message: name, timeout: NEW_SONG }).toMatch(colour);
  }
});
