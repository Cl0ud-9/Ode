import { describe, expect, it } from "vitest";
import { dataForTrack, renderCard } from "../src/card.ts";
import worker, { type Env } from "../src/index.ts";
import { THEMES, type NowPlaying } from "../src/model.ts";
import { guard, harden } from "../src/serve/security.ts";
import { dressPage } from "../src/serve/page.ts";
import { parseParams } from "../src/params.ts";

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const ask = (url: string, init?: RequestInit, env: Env = {}) => worker.fetch(new Request(url, init), env, ctx);
const HOSTILE = `</text></svg><script>alert(1)</script>"'><img src=x onerror=alert(1)> $' $& $\` ]]> &#x0;`;

describe("hostile song details", () => {
  it("are text on every card, never markup", () => {
    for (const status of ["playing", "idle"] as const) {
      const np: NowPlaying = { user: "me", status, track: { title: HOSTILE, artist: HOSTILE, album: HOSTILE, artUrl: null, playedAt: status === "idle" ? 1000 : null } };
      const { data, seed } = dataForTrack(np, null, 2000);
      for (const theme of THEMES) {
        const svg = renderCard(data, seed, { theme, mode: "auto", still: false, clearCorners: false, style: "content" });
        expect(svg).not.toMatch(/<script|<img|<\/svg>.*<\/svg>/s);
      }
    }
  });

  it("cannot splice the home page into itself", () => {
    const html = `<html lang="en"><style id="palette"></style><p class="live" id="live"><span class="live-label" id="live-label">Tuning in</span><span class="live-song" id="live-song"></span></p><span id="now-chip-text"></span><footer>end</footer>`;
    const out = dressPage(html, { user: "me", kind: "idle", title: "$' $& $`", artist: "<b>", key: "k", palette: { light: {}, dark: {} } });
    expect(out.match(/<footer>/g)?.length).toBe(1);
    expect(out).toContain("$' $&amp; $` · &lt;b&gt;");
  });
});

describe("what a request may do", () => {
  it("only reads", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) expect((await ask("https://ode.test/api/now", { method })).status).toBe(405);
  });

  it("is sent to https, except on this machine and its network", async () => {
    const res = await ask("http://ode.example.workers.dev/api/now?demo=playing");
    expect([res.status, res.headers.get("Location")]).toEqual([301, "https://ode.example.workers.dev/api/now?demo=playing"]);
    for (const host of ["127.0.0.1:8787", "localhost:8787", "192.168.1.4:8787"]) expect((await ask(`http://${host}/health`)).status).toBe(200);
  });

  it("is refused past the limit, before anything is done for it", async () => {
    let touched = false;
    const env = { LIMIT: { limit: async () => ({ success: false }) }, ASSETS: { fetch: async () => ((touched = true), new Response("")) } } as unknown as Env;
    const req = new Request("https://ode.test/", { headers: { "CF-Connecting-IP": "203.0.113.9" } });
    const res = await worker.fetch(req, env, ctx);
    expect([res.status, res.headers.get("Retry-After"), touched]).toEqual([429, "60", false]);
  });

  it("is let through when the limiter fails, and /health is never counted", async () => {
    const env = { LIMIT: { limit: async () => { throw new Error("down"); } } } as Env;
    const from = { headers: { "CF-Connecting-IP": "203.0.113.9" } };
    expect(await guard(new Request("https://ode.test/api/now", from), env)).toBeNull();
    expect(await guard(new Request("https://ode.test/health", from), { LIMIT: { limit: async () => ({ success: false }) } })).toBeNull();
  });

  it("gets answers that cannot be sniffed into something else, and pictures that can run nothing", async () => {
    const svg = harden(new Response("<svg/>", { headers: { "Content-Type": "image/svg+xml" } }));
    expect(svg.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    for (const path of ["/health", "/api/theme?demo=playing", "/nothing"]) expect((await ask(`https://ode.test${path}`)).headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("takes only known values and plain usernames from the address", () => {
    for (const bad of ["../x", "a/b", "a b", "<svg>", "x".repeat(65), "a%00b", "a?k=1"]) expect(parseParams(new URL(`https://ode.test/api/now?user=${encodeURIComponent(bad)}`)).user).toBeNull();
    const p = parseParams(new URL("https://ode.test/api/now?theme=<x>&mode=__proto__&scheme=constructor&recent=1e9&demo=toString"));
    expect([p.opts.theme, p.opts.mode, p.opts.style, p.demo]).toEqual(["expressive", "auto", "content", null]);
    expect(p.opts.recent).toBeLessThanOrEqual(10);
  });
});
