import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { renderCard } from "../src/card.ts";
import { demoCard, demoCover } from "../src/demo.ts";
import type { Track } from "../src/model.ts";
import { cacheKey, parseParams } from "../src/params.ts";
import { MAX_RECENT, buildRecent, distinctRecent, thumbOf } from "../src/recent.ts";
import { bytesToBase64 } from "../src/util.ts";

const t = (title: string, artist = "A"): Track => ({ title, artist, album: "", artUrl: null, playedAt: 1 });
const id = (x: Pick<Track, "artist" | "title">) => `${x.artist}|${x.title}`;
const cover = `data:image/png;base64,${bytesToBase64(demoCover(112))}`;
const art = { dataUri: cover, seed: null as never };

describe("thumbOf", () => {
  it("shrinks a cover to a small JPEG", () => {
    const out = thumbOf(cover)!;
    expect(out.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(out.length).toBeLessThan(cover.length);
    expect(out.length).toBeLessThan(6000);
  });
  it("gives null for what it cannot read", () => {
    expect(thumbOf("data:text/plain;base64,AAAA")).toBeNull();
    expect(thumbOf("data:image/png;base64,AAAA")).toBeNull();
  });
});

describe("distinctRecent", () => {
  it("drops the current song and repeats, newest first", () => {
    const list = [t("now"), t("b"), t("b"), t("c"), t("now"), t("d")];
    expect(distinctRecent(list, t("now"), id).map((x) => x.title)).toEqual(["b", "c", "d"]);
  });
  it("keeps everything when nothing is current", () => {
    expect(distinctRecent([t("a"), t("b")], null, id)).toHaveLength(2);
  });
});

describe("buildRecent", () => {
  it("skips songs with no cover and stops at the wanted count", async () => {
    const out = await buildRecent([t("a"), t("b"), t("c"), t("d")], async (x) => (x.title === "a" ? null : art), 2, 5000);
    expect(out.map((x) => x.title)).toEqual(["b", "c"]);
  });
  it("never returns more than the strip can hold", async () => {
    const many = Array.from({ length: 8 }, (_, i) => t(`s${i}`));
    expect((await buildRecent(many, async () => art, 99, 5000)).length).toBe(MAX_RECENT);
  });
  it("stops when the time is up, and survives a failing lookup", async () => {
    let clock = 0;
    const out = await buildRecent([t("a"), t("b"), t("c")], async (x) => { clock += 10; if (x.title === "a") throw new Error("x"); return art; }, 3, 15, () => clock);
    expect(out.map((x) => x.title)).toEqual(["b"]);
  });
});

describe("the strip on the card", () => {
  const now = 1_800_000_000;
  it("is drawn from ?recent=, in valid light SVG, and only on the expressive theme", () => {
    const { data, seed } = demoCard("playing", now, 3);
    expect(data.recent).toHaveLength(3);
    const svg = renderCard(data, seed, { theme: "expressive", mode: "dark", still: false, recent: 3 });
    expect(svg.match(/<clipPath id="rp\d"/g)).toHaveLength(3);
    expect(() => new Resvg(svg).render()).not.toThrow();
    expect(svg.length).toBeLessThan(60_000);
    expect(renderCard(data, seed, { theme: "expressive", mode: "dark", still: false })).not.toContain('id="rp0"');
    expect(renderCard(data, seed, { theme: "terminal", mode: "dark", still: false, recent: 3 })).not.toContain('id="rp0"');
  });
  it("changes the card's key", async () => {
    const { cardKey } = await import("../src/card.ts");
    const a = demoCard("playing", now, 0).data, b = demoCard("playing", now, 3).data;
    expect(cardKey(a)).not.toBe(cardKey(b));
  });
  it("parses recent as 0 to 4 and keeps demos apart in the cache", () => {
    const p = (q: string) => parseParams(new URL(`https://x.dev/api/now?${q}`));
    expect(p("recent=3").opts.recent).toBe(3);
    expect(p("recent=99").opts.recent).toBe(MAX_RECENT);
    expect(p("recent=-2").opts.recent).toBe(0);
    expect(p("recent=abc").opts.recent).toBe(0);
    expect(cacheKey("https://x.dev", p("demo=playing&recent=3"))).not.toBe(cacheKey("https://x.dev", p("demo=playing")));
  });
});
