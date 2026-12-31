// What every browser test starts from: its own stand-in backend, Apple and GitHub answered inside the page, and a
// failure for any error the page raises, whatever the test was looking at.

import { test as base, expect, type Page } from "@playwright/test";
import { startServer } from "./server.mjs";

type Backend = Awaited<ReturnType<typeof startServer>>;

export const test = base.extend<{ site: Backend; errors: string[] }, { backend: Backend }>({
  backend: [async ({}, use) => { const s = await startServer(); await use(s); await s.close(); }, { scope: "worker" }],
  site: async ({ backend }, use) => { backend.reset(); await use(backend); },
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.addInitScript(appleStandIn);
    await use(errors);
    expect(errors, "errors raised by the page").toEqual([]);
  }, { auto: true }],
});
export { expect };

/** How long a new song may take to show. CI has no graphics chip: the effects before it then run at a couple of frames a second. */
export const NEW_SONG = 45_000;

/** Runs in the page. Apple has no "Riptide"; `window.__cover` is the art it names; `window.__appleDown` makes every search fail. Each search is counted. */
function appleStandIn() {
  const w = window as unknown as { __searches: string[]; __appleDown?: boolean; __cover?: string; __previewSeconds?: number };
  w.__searches = [];
  const real = window.fetch.bind(window);
  /** Silence, thirty seconds like a real preview unless a test asks for longer, as a WAV file: something every browser can decode. */
  const silence = () => {
    const rate = 8000, n = rate * (w.__previewSeconds ?? 30), view = new DataView(new ArrayBuffer(44 + n * 2));
    const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF"); view.setUint32(4, 36 + n * 2, true); text(8, "WAVEfmt "); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, n * 2, true);
    return view.buffer;
  };
  const artists: Record<string, string> = { Saajna: "Gravero", Alfaaz: "Hamza Malik", Newer: "Somebody" };
  window.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.github.com/")) return Response.json({ stargazers_count: 7 });
    if (url.startsWith("https://audio.invalid/")) return new Response(silence());
    if (!url.startsWith("https://itunes.apple.com/")) return real(input, init);
    const term = new URL(url).searchParams.get("term") ?? "";
    w.__searches.push(term);
    if (w.__appleDown) throw new TypeError("offline");
    const title = Object.keys(artists).find((t) => term.startsWith(t));
    return Response.json({ results: title ? [{ trackName: title, artistName: artists[title], previewUrl: "https://audio.invalid/p.wav", trackViewUrl: "https://music.apple.com/x", artworkUrl100: w.__cover }] : [] });
  };
}

/** Opens the page and waits until the cassette has arrived and the live song is on it. */
export async function open(page: Page, site: Backend) {
  await page.goto(site.url);
  await expect(page.locator("#listen")).not.toHaveClass(/\bwaiting\b/, { timeout: 45_000 });
  await expect(page.locator("#live-label")).not.toHaveText("");
}

export const searches = (page: Page) => page.evaluate(() => (window as unknown as { __searches: string[] }).__searches);
