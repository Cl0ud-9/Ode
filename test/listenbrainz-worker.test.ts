import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RETRY_AFTER_MS } from "../src/facts.ts";
import { resetBackoff } from "../src/art.ts";
import worker from "../src/index.ts";
import { Presence, type Snapshot } from "../src/presence-do.ts";

/** The worker and the presence object with no Last.fm key at all: ListenBrainz is the default provider. */

class MemoryCache {
  store = new Map<string, Response>();
  async match(req: Request) {
    return this.store.get(req.url)?.clone();
  }
  async put(req: Request, res: Response) {
    this.store.set(req.url, res);
  }
}

function fakeState() {
  const data = new Map<string, unknown>();
  let alarm: number | null = null;
  const storage = {
    get: async (k: string) => structuredClone(data.get(k)),
    put: async (k: string, v: unknown) => { data.set(k, structuredClone(v)); },
    delete: async (k: string) => data.delete(k),
    getAlarm: async () => alarm,
    setAlarm: async (t: number) => { alarm = t; },
  };
  return { storage } as unknown as DurableObjectState;
}

const ctx = { waitUntil: (p: Promise<unknown>) => void p.catch(() => {}), passThroughOnException() {} } as unknown as ExecutionContext;
const env = { OPEN_TO_ALL: "true" };
const get = (path: string, e: Record<string, unknown> = env) => worker.fetch(new Request(`https://t.dev${path}`), e as never, ctx);

type Reply = { now: () => Response; recent: () => Response };
const listens = (items: object[], extra: object = {}) => Response.json({ payload: { count: items.length, listens: items, user_id: "rj", ...extra } });
const song = (title: string, artist: string, extra: object = {}) => ({ track_metadata: { artist_name: artist, track_name: title, ...extra } });

let reply: Reply;
let urls: string[];
/** What MusicBrainz says (its recording search and its artist lookup); nothing by default. */
let musicbrainz: (kind: "recording" | "artist") => Response;

beforeEach(() => {
  resetBackoff();
  urls = [];
  musicbrainz = (kind) => Response.json(kind === "recording" ? { recordings: [] } : { tags: [] });
  (globalThis as unknown as { caches: unknown }).caches = { default: new MemoryCache() };
  reply = { now: () => listens([{ playing_now: true, ...song("Air", "Band") }], { playing_now: true }), recent: () => listens([{ listened_at: 1700000000, ...song("Earlier", "Other") }]) };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    if (url.startsWith("https://api.listenbrainz.org/")) return url.includes("/playing-now") ? reply.now() : reply.recent();
    const u = new URL(url);
    if (u.hostname === "musicbrainz.org") return musicbrainz(u.pathname.includes("/artist/") ? "artist" : "recording");
    return new Response("", { status: 404 }); // every other catalogue: nothing found
  });
});
afterEach(() => vi.unstubAllGlobals());

const lastfmCalls = () => urls.filter((u) => u.includes("audioscrobbler") || u.includes("last.fm"));

describe("/api/now with ListenBrainz and no key", () => {
  it("draws a playing card and never calls Last.fm", async () => {
    const res = await get("/api/now?user=Cl0ud-9");
    const svg = await res.text();
    expect(res.headers.get("x-ode-state")).toMatch(/^playing/);
    expect(svg).toContain("NOW PLAYING");
    expect(svg).toContain("Air");
    expect(lastfmCalls()).toEqual([]);
  });

  it("draws an idle card for a song heard earlier", async () => {
    reply.now = () => listens([], { playing_now: true });
    const res = await get("/api/now?user=Cl0ud-9");
    expect(res.headers.get("x-ode-state")).toMatch(/^idle/);
    expect(await res.text()).toContain("Earlier");
  });

  it("draws the quiet card for an account with nothing in it, and the error card for an unknown user", async () => {
    reply.now = () => listens([], { playing_now: true });
    reply.recent = () => listens([]);
    expect((await get("/api/now?user=newbie")).headers.get("x-ode-state")).toBe("empty");
    reply.now = () => Response.json({ code: 404, error: "Cannot find user: nobody" }, { status: 404 });
    reply.recent = reply.now;
    expect((await get("/api/now?user=nobody")).headers.get("x-ode-state")).toBe("not_found");
  });

  it("shows the bot check as an outage, not as an empty card", async () => {
    reply.now = () => new Response("<!DOCTYPE html><title>Verifying your browser</title>", { status: 200 });
    const res = await get("/api/now?user=Cl0ud-9");
    expect(res.headers.get("x-ode-state")).toBe("upstream");
  });

  it("holds names to ListenBrainz's rule", async () => {
    const dotted = await get("/api/now?user=a.b");
    expect(dotted.headers.get("x-ode-state")).not.toBe("bad-user");
    const bad = await get("/api/now?user=a%20b");
    expect(bad.headers.get("x-ode-state")).toBe("bad-user");
    expect(await bad.text()).toContain("Not a valid username");
  });

  it("serves only its own user unless open to all", async () => {
    const priv = await get("/api/now?user=someone", { LISTEN_USER: "Cl0ud-9" });
    expect(priv.headers.get("x-ode-state")).toBe("private");
    expect(urls).toEqual([]);
    const own = await get("/api/now?user=Cl0ud-9", { LISTEN_USER: "Cl0ud-9" });
    expect(own.headers.get("x-ode-state")).toMatch(/^playing/);
  });
});

describe("the presence object with ListenBrainz and no key", () => {
  const snapshot = async (p: Presence) => (await (await p.fetch(new Request("https://presence/snapshot?user=Cl0ud-9"))).json()) as Snapshot;

  it("polls ListenBrainz, answers neutrally for what still needs Last.fm, and never calls Last.fm", async () => {
    const p = new Presence(fakeState(), {});
    const s = await snapshot(p);
    expect(s.ok).toBe(true);
    expect(s.np?.status).toBe("playing");
    expect(s.np?.track).toMatchObject({ title: "Air", artist: "Band" });
    expect(s.mood).toBe("steady");
    expect(s.len).toBe(0);
    expect(urls.some((u) => u.startsWith("https://api.listenbrainz.org/1/user/Cl0ud-9/playing-now"))).toBe(true);
    expect(lastfmCalls()).toEqual([]);
  });

  it("finishes a song as idle with the week counted from ListenBrainz listens, and still never calls Last.fm", async () => {
    const p = new Presence(fakeState(), {});
    await snapshot(p);
    const nowS = Math.floor(Date.now() / 1000);
    // the newest listen is the song just played; behind it, a few earlier ones the same day and the day before
    reply.now = () => listens([], { playing_now: true });
    reply.recent = () => listens([nowS - 30, nowS - 90, nowS - 86_400].map((t) => ({ listened_at: t, ...song("Air", "Band") })));
    await p.alarm();
    await p.idle();
    let s = await snapshot(p);
    expect(s.np?.status).toBe("idle");
    expect(s.np?.track.plays).toBeUndefined(); // no per-song count from ListenBrainz yet
    // the week is worked out in the background; wait for it
    for (let i = 0; i < 50 && !s.week; i++) {
      await new Promise((r) => setTimeout(r, 5));
      s = await snapshot(p);
    }
    expect(s.week?.bars).toHaveLength(7);
    expect(s.week?.total).toBe(3);
    expect(urls.some((u) => u.includes("/listens?count=1000"))).toBe(true);
    expect(lastfmCalls()).toEqual([]);
  });

  describe("the song's length and mood, found without Last.fm", () => {
    const artistId = "91a81925-92f9-4fc9-b897-93cf01226282";
    const recording = (extra: object = {}) => ({ title: "Air", length: 169394, "artist-credit": [{ name: "Band", artist: { id: artistId, name: "Band" } }], ...extra });
    const tick = async (p: Presence) => { await p.alarm(); await p.idle(); await new Promise((d) => setTimeout(d, 0)); };

    it("takes them from MusicBrainz for a song that is playing, shows no play count, and never calls Last.fm", async () => {
      musicbrainz = () => Response.json({ recordings: [recording({ tags: [{ name: "rock", count: 3 }, { name: "pop", count: 1 }] })] });
      const p = new Presence(fakeState(), {});
      const s = await snapshot(p);
      expect(s.np?.status).toBe("playing");
      expect(s.len).toBe(169);
      expect(s.mood).toBe("intense");
      expect(s.plays).toBe(0);
      expect(lastfmCalls()).toEqual([]);
    });

    it("asks MusicBrainz once for a song, not on every poll", async () => {
      musicbrainz = () => Response.json({ recordings: [recording({ tags: [{ name: "rock", count: 3 }] })] });
      const p = new Presence(fakeState(), {});
      await snapshot(p);
      // the cover source searches MusicBrainz too (sharing the request when they overlap); either way, more polls add none
      const after = urls.filter((u) => u.includes("musicbrainz.org/ws/2/recording") && !u.includes("Earlier")).length;
      expect(after).toBeLessThanOrEqual(2);
      await tick(p);
      await tick(p);
      await tick(p);
      expect(urls.filter((u) => u.includes("musicbrainz.org/ws/2/recording") && !u.includes("Earlier")).length).toBe(after);
    });

    it("shows the song at once when MusicBrainz is down, then fills in its length and mood once it answers", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        let up = false;
        musicbrainz = () => (up ? Response.json({ recordings: [recording({ tags: [{ name: "ambient", count: 4 }] })] }) : new Response("", { status: 503 }));
        const p = new Presence(fakeState(), {});
        const first = await snapshot(p);
        expect(first.np?.track.title).toBe("Air"); // the card did not wait for MusicBrainz to come back
        expect(first.mood).toBe("steady");
        expect(first.len).toBe(0);
        up = true;
        vi.setSystemTime(Date.now() + RETRY_AFTER_MS + 1000);
        await tick(p); // starts the second try
        await tick(p); // and reads what it found
        const later = await snapshot(p);
        expect(later.mood).toBe("calm");
        expect(later.len).toBe(169);
      } finally {
        vi.useRealTimers();
      }
    });

    it("leaves Last.fm's catalogue out of the cover sources, even when a key is still set", async () => {
      const p = new Presence(fakeState(), { PROVIDER: "listenbrainz", LASTFM_API_KEY: "left-over" });
      const s = await snapshot(p);
      expect(s.sources).not.toContain("lastfm");
      expect(lastfmCalls()).toEqual([]);
    });
  });

  it("is kept alive by the cron without a key", async () => {
    const kicked: string[] = [];
    const PRESENCE = {
      idFromName: (n: string) => n,
      get: () => ({ fetch: async (u: string) => (kicked.push(String(u)), new Response("ok")) }),
    };
    const waits: Promise<unknown>[] = [];
    await worker.scheduled({} as ScheduledController, { LISTEN_USER: "Cl0ud-9", PRESENCE } as never, { waitUntil: (p: Promise<unknown>) => void waits.push(p) } as unknown as ExecutionContext);
    await Promise.all(waits);
    expect(kicked).toHaveLength(1);
    expect(kicked[0]).toContain("/kick?user=Cl0ud-9");
  });

  it("refuses a name ListenBrainz could not have", async () => {
    const p = new Presence(fakeState(), {});
    expect((await p.fetch(new Request("https://presence/snapshot?user=a%20b"))).status).toBe(400);
  });
});

describe("the README badge", () => {
  const ns = () => {
    const p = new Presence(fakeState(), {});
    return { idFromName: (n: string) => n, get: () => ({ fetch: (u: string) => p.fetch(new Request(u)) }) } as unknown as DurableObjectNamespace;
  };
  const e = () => ({ LISTEN_USER: "Cl0ud-9", PRESENCE: ns() });
  const badge = (q: string, env = e()) => worker.fetch(new Request(`https://t.dev/api/badge${q}`), env as never, ctx);

  it("says what is playing, as a small SVG that can be cached briefly", async () => {
    const res = await badge("?user=Cl0ud-9");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    expect(res.headers.get("cache-control")).toContain("max-age=20");
    const svg = await res.text();
    expect(svg).toContain("now playing");
    expect(svg).toContain("Band – Air");
    expect(svg.length).toBeLessThan(2000);
  });

  it("defaults to the deployment's own user, and escapes what a title says", async () => {
    reply.now = () => listens([{ playing_now: true, ...song("</text><b>&", "A\"B") }], { playing_now: true });
    const svg = await (await badge("")).text();
    expect(svg).not.toContain("<b>");
    expect(svg).toContain("&lt;/text&gt;");
    expect(svg).toContain("&quot;");
  });

  it("answers nothing for anyone else", async () => {
    const res = await badge("?user=someone");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("not found");
  });
});
