import { describe, expect, it } from "vitest";
import { artStore, loadArt, resetBackoff, resetTopicChannels, resolveArt, sizedUrl, type ArtStore } from "../src/art.ts";
import { beforeEach } from "vitest";
import { resetYoutubeMusic } from "../src/art/sources/ytmusic.ts";

beforeEach(() => { resetBackoff(); resetTopicChannels(); resetYoutubeMusic(); });

const art = async (...a: Parameters<typeof resolveArt>) => (await resolveArt(...a)).art;
import { demoCover } from "../src/demo.ts";
import { encode as jpegEncode } from "jpeg-js";

describe("sizedUrl", () => {
  it("swaps the size segment on Last.fm hosts only", () => {
    expect(sizedUrl("https://lastfm.freetls.fastly.net/i/u/300x300/abc.jpg", "64s")).toBe("https://lastfm.freetls.fastly.net/i/u/64s/abc.jpg");
    expect(sizedUrl("https://lastfm.freetls.fastly.net/i/u/abc.jpg", "174s")).toBe("https://lastfm.freetls.fastly.net/i/u/174s/abc.jpg");
    // Last.fm moved its covers to this host; an exact allow-list dropped every one of them.
    expect(sizedUrl("https://lastfm-img.freetls.fastly.net/i/u/300x300/abc.jpg", "64s")).toBe("https://lastfm-img.freetls.fastly.net/i/u/64s/abc.jpg");
    expect(sizedUrl("https://lastfm-img2.akamaized.net/i/u/abc.jpg", "174s")).toBe("https://lastfm-img2.akamaized.net/i/u/174s/abc.jpg");
    expect(sizedUrl("https://lastfm.evil.example/i/u/300x300/abc.jpg", "64s")).toBeNull();
    expect(sizedUrl("https://xlastfm-img.freetls.fastly.net/i/u/300x300/abc.jpg", "64s")).toBeNull();
    expect(sizedUrl("https://evil.example/i/u/300x300/abc.jpg", "64s")).toBeNull();
    expect(sizedUrl("http://lastfm.freetls.fastly.net/i/u/300x300/abc.jpg", "64s")).toBeNull();
    expect(sizedUrl("not a url", "64s")).toBeNull();
  });
});

describe("loadArt", () => {
  const url = "https://lastfm.freetls.fastly.net/i/u/300x300/abc.png";

  it("embeds the image and derives a seed", async () => {
    const asked: string[] = [];
    const art = await loadArt(url, async (u) => {
      asked.push(String(u));
      return new Response(demoCover(String(u).includes("300x300") ? 112 : 64));
    });
    expect(art?.dataUri.startsWith("data:image/png;base64,")).toBe(true);
    // A small copy for the palette and a crisp 300px copy to embed.
    expect(asked.sort()).toEqual(["https://lastfm.freetls.fastly.net/i/u/300x300/abc.png", "https://lastfm.freetls.fastly.net/i/u/64s/abc.png"]);
    expect(art?.seed.c1).toBeGreaterThan(0.05);
  });

  it("returns null on fetch failure, garbage bytes or foreign hosts", async () => {
    expect(await loadArt(url, async () => new Response("", { status: 404 }))).toBeNull();
    expect(await loadArt(url, async () => new Response(new Uint8Array([1, 2, 3, 4])))).toBeNull();
    expect(await loadArt("https://example.com/i/u/x/a.png", async () => { throw new Error("must not fetch"); })).toBeNull();
  });
});

describe("resolveArt", () => {
  const track = { title: "Song", artist: "The Band", album: "Record", artUrl: null };
  const itunes = (rows: object[]) => async (u: string | URL | Request) => {
    const url = String(u);
    if (url.startsWith("https://itunes.apple.com/search")) return Response.json({ results: rows });
    return new Response(demoCover(url.includes("00x") && !url.includes("64x64") ? 112 : 64));
  };
  const row = (artistName: string, collectionName: string) => ({
    artistName,
    collectionName,
    artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/x/y/100x100bb.jpg",
  });

  it("falls back to the catalogue when Last.fm has no cover, preferring the same album", async () => {
    const asked: string[] = [];
    const f = itunes([row("Someone Else", "Record"), row("The Band", "Greatest Hits"), row("The Band", "Record")]);
    const got = await art(track, async (u) => { asked.push(String(u)); return f(u as string); });
    expect(got?.dataUri.startsWith("data:image/")).toBe(true);
    expect(asked.some((u) => u.endsWith("/300x300bb.jpg"))).toBe(true);
  });

  it("ignores hits by other artists and tolerates failures", async () => {
    expect(await art(track, itunes([row("Someone Else", "Record")]))).toBeNull();
    expect(await art(track, async () => { throw new Error("down"); })).toBeNull();
    expect(await art(track, async () => new Response("nope", { status: 500 }))).toBeNull();
  });

  it("prefers Last.fm's own cover and does not search when it works", async () => {
    const asked: string[] = [];
    await art({ ...track, artUrl: "https://lastfm.freetls.fastly.net/i/u/300x300/abc.png" }, async (u) => { asked.push(String(u)); return new Response(demoCover(64)); });
    expect(asked.every((u) => u.includes("lastfm"))).toBe(true);
  });
});

describe("resolveArt matching", () => {
  const mk = (rows: object[]) => async (u: string | URL | Request) => {
    const url = String(u);
    if (url.startsWith("https://itunes.apple.com/search")) {
      const entity = new URL(url).searchParams.get("entity");
      return Response.json({ results: rows.filter((r) => (r as { kind: string }).kind === entity) });
    }
    return new Response(demoCover(url.includes("00x") && !url.includes("64x64") ? 112 : 64));
  };
  const hit = (kind: "song" | "album", artistName: string, trackName: string, collectionName: string) => ({
    kind, artistName, trackName, collectionName,
    artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/x/y/100x100bb.jpg",
  });

  it("does not borrow another song's cover", async () => {
    const f = mk([hit("song", "The Band", "A Different Song", "Other")]);
    expect(await art({ title: "Song", artist: "The Band", album: "", artUrl: null }, f, {})).toBeNull();
  });

  it("matches the same song across release noise like (Remastered) and feat.", async () => {
    const f = mk([hit("song", "The Band", "Song (Remastered 2011)", "Greatest Hits")]);
    expect(await art({ title: "Song - Radio Edit", artist: "The Band", album: "", artUrl: null }, f, {})).not.toBeNull();
    const g = mk([hit("song", "The Band", "Song", "Greatest Hits")]);
    expect(await art({ title: "Song (feat. Someone)", artist: "The Band", album: "", artUrl: null }, g, {})).not.toBeNull();
  });

  it("uses the artist's latest release only when allowed", async () => {
    const f = mk([hit("album", "The Band", "", "Newest")]);
    const t = { title: "Unreleased Mashup", artist: "The Band", album: "", artUrl: null };
    expect(await art(t, f, { artistCover: false })).toBeNull();
    expect(await art(t, f, { artistCover: true })).not.toBeNull();
  });

  it("falls back to the album when the song itself is not listed", async () => {
    const f = mk([hit("album", "The Band", "", "Record (Deluxe)")]);
    expect(await art({ title: "Deep Cut", artist: "The Band", album: "Record", artUrl: null }, f, {})).not.toBeNull();
  });
});

describe("when a catalogue is throttled", () => {
  const track = { title: "Roslyn", artist: "Rishab Rikhiram Sharma", album: "", artUrl: null };
  const memory = (): ArtStore & { data: Map<string, unknown> } => {
    const data = new Map<string, unknown>();
    return {
      data,
      async get(k) { return (data.get(k) as never) ?? null; },
      async put(k, v) { data.set(k, v); },
    };
  };
  const throttled = (calls: string[]) => async (u: string | URL | Request) => {
    calls.push(String(u).split("?")[0]!);
    return new Response("Rate limit exceeded", { status: 429 });
  };

  it("stops asking iTunes for a while after a 429, and reports why", async () => {
    const calls: string[] = [];
    const store = memory();
    const first = await resolveArt(track, throttled(calls), {}, store);
    expect(first).toMatchObject({ art: null, source: "retrying", tried: ["itunes:429", "ytmusic:429", "musicbrainz:429"] });
    const before = calls.length;
    expect(before).toBeGreaterThan(0);
    await resolveArt({ ...track, title: "Another One" }, throttled(calls), {}, store);
    expect(calls.length).toBe(before);
  });

  it("the warm-up job can ignore the back-off marker", async () => {
    const calls: string[] = [];
    const store = memory();
    await resolveArt(track, throttled(calls), {}, store);
    const before = calls.length;
    await resolveArt(track, throttled(calls), { ignoreCooldown: true }, store);
    expect(calls.length).toBeGreaterThan(before);
  });

  it("remembers a found cover per track, then serves it without any network", async () => {
    const store = memory();
    const f = async (u: string | URL | Request) => {
      const url = String(u);
      if (url.includes("itunes.apple.com")) {
        return Response.json({ results: [{ artistName: "Rishab Rikhiram Sharma", trackName: "Roslyn", collectionName: "Roslyn", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/x/y/100x100bb.jpg" }] });
      }
      return new Response(demoCover(url.includes("300x300") ? 112 : 64));
    };
    expect((await resolveArt(track, f, {}, store)).source).toBe("itunes");
    const again = await resolveArt(track, async () => { throw new Error("must come from memory"); }, {}, store);
    expect(again.source).toBe("cache");
    expect(again.art?.dataUri.startsWith("data:image/")).toBe(true);
  });

  it("asks iTunes for crisp 300px artwork", async () => {
    const asked: string[] = [];
    await resolveArt(track, async (u) => {
      const url = String(u);
      asked.push(url);
      if (url.includes("itunes.apple.com")) return Response.json({ results: [{ artistName: "Rishab Rikhiram Sharma", trackName: "Roslyn", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/x/y/100x100bb.jpg" }] });
      return new Response(demoCover(url.includes("300x300") ? 112 : 64));
    }, {}, memory());
    expect(asked.some((u) => u.endsWith("/300x300bb.jpg"))).toBe(true);
  });

  it("does not remember a miss caused by throttling, but does remember a real one", async () => {
    const blocked = memory();
    await resolveArt(track, throttled([]), {}, blocked);
    expect([...blocked.data.keys()]).toEqual([]);

    resetBackoff();
    const real = memory();
    const none = await resolveArt(track, async () => Response.json({ results: [] }), {}, real);
    expect(none.source).toBe("none");
    expect([...real.data.values()]).toContain("none");
  });

  it("adapts a generic store", async () => {
    const m = new Map<string, unknown>();
    const store = artStore({ get: async (k) => (m.get(k) as never) ?? null, put: async (k, v) => { m.set(k, v); } });
    expect(await store.get("k")).toBeNull();
    await store.put("k", "none", 60);
    expect(await store.get("k")).toBe("none");
  });
});

describe("cover memory key", () => {
  it("treats the same song with and without an album, or with release noise, as one track", async () => {
    const data = new Map<string, unknown>();
    const store: ArtStore = { get: async (k) => (data.get(k) as never) ?? null, put: async (k, v) => { data.set(k, v); } };
    const f = async (u: string | URL | Request) => {
      const url = String(u);
      if (url.includes("itunes.apple.com")) return Response.json({ results: [{ artistName: "Billie Eilish", trackName: "WILDFLOWER", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/x/y/100x100bb.jpg" }] });
      return new Response(demoCover(url.includes("300x300") ? 112 : 64));
    };
    await resolveArt({ title: "WILDFLOWER", artist: "Billie Eilish", album: "", artUrl: null }, f, {}, store);
    const boom = async () => { throw new Error("must come from memory"); };
    expect((await resolveArt({ title: "Wildflower", artist: "billie eilish", album: "HIT ME HARD AND SOFT", artUrl: null }, boom, {}, store)).source).toBe("cache");
    expect((await resolveArt({ title: "WILDFLOWER (Remastered)", artist: "Billie Eilish", album: "", artUrl: null }, boom, {}, store)).source).toBe("cache");
  });
});

describe("answers that are not a clean result", () => {
  const track = { title: "Closer (feat. Halsey)", artist: "The Chainsmokers", album: "", artUrl: null };
  for (const [name, reply] of [
    ["a 403", () => new Response("Forbidden", { status: 403 })],
    ["a 500", () => new Response("oops", { status: 500 })],
    ["an HTML page served as 200", () => new Response("<html>slow down</html>", { status: 200 })],
  ] as const) {
    it(`treats ${name} as throttling, never as a remembered miss`, async () => {
      const data = new Map<string, unknown>();
      const store: ArtStore = { get: async (k) => (data.get(k) as never) ?? null, put: async (k, v) => { data.set(k, v); } };
      const r = await resolveArt(track, async () => reply(), {}, store);
      expect(r.source).toBe("retrying");
      expect([...data.entries()].filter(([, v]) => v === "none")).toEqual([]);
    });
  }
});

describe("Last.fm's own catalogue", () => {
  const key = "k";
  const IMG = (hash: string) => [{ "#text": `https://lastfm.freetls.fastly.net/i/u/300x300/${hash}.png`, size: "extralarge" }];
  const tr = (over: Partial<{ title: string; artist: string; album: string }> = {}) => ({ title: "Closer (feat. Halsey)", artist: "The Chainsmokers", album: "", artUrl: null, ...over });

  /** A fake Last.fm: `answers` maps "method|param" to a JSON body; everything else is "not found". */
  const lastfm = (answers: Record<string, unknown>, log: string[] = []) => async (u: string | URL | Request) => {
    const url = new URL(String(u));
    if (url.hostname === "ws.audioscrobbler.com") {
      const p = url.searchParams;
      const id = `${p.get("method")}|${p.get("track") ?? p.get("album")}`;
      log.push(id);
      return Response.json(answers[id] ?? { error: 6, message: "not found" });
    }
    if (url.hostname === "lastfm.freetls.fastly.net") return new Response(demoCover(url.pathname.includes("300x300") ? 112 : 64));
    return new Response("", { status: 404 });
  };
  const run = (t: ReturnType<typeof tr>, f: typeof fetch) => resolveArt(t, f, { lastfmKey: key }, undefined);

  it("finds the cover once the (feat. ...) suffix is dropped", async () => {
    const log: string[] = [];
    const r = await run(tr(), lastfm({ "track.getinfo|Closer": { track: { album: { image: IMG("closer") } } } }, log) as typeof fetch);
    expect(r.source).toBe("lastfm-info");
    expect(r.art?.dataUri.startsWith("data:image/")).toBe(true);
    expect(log).toContain("track.getinfo|Closer (feat. Halsey)");
    expect(log).toContain("track.getinfo|Closer");
  });

  it("asks all the cheap questions at the same time, not one after another", async () => {
    let inFlight = 0;
    let peak = 0;
    const f = async (u: string | URL | Request) => {
      const url = new URL(String(u));
      if (url.hostname !== "ws.audioscrobbler.com") return new Response(demoCover(64));
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((d) => setTimeout(d, 20));
      inFlight--;
      return Response.json({ error: 6 });
    };
    await run(tr({ album: "Closer" }), f as typeof fetch);
    expect(peak).toBeGreaterThanOrEqual(3); // album.getinfo + two track.getinfo
  });

  it("prefers the named album over a track guess", async () => {
    const f = lastfm({
      "album.getinfo|Closer": { album: { image: IMG("album") } },
      "track.getinfo|Closer": { track: { album: { image: IMG("track") } } },
    });
    const asked: string[] = [];
    await run(tr({ album: "Closer" }), (async (u: string | URL | Request) => { asked.push(String(u)); return f(u); }) as typeof fetch);
    expect(asked.some((u) => u.includes("/album.png"))).toBe(true);
    expect(asked.some((u) => u.includes("/track.png"))).toBe(false);
  });

  it("falls back to album search, but only for the same artist and a matching title", async () => {
    const search = (artist: string, name: string) => ({ results: { albummatches: { album: [{ name, artist, image: IMG("found") }] } } });
    const ok = await run(tr(), lastfm({ "album.search|Closer The Chainsmokers": search("The Chainsmokers", "Closer") }) as typeof fetch);
    expect(ok.source).toBe("lastfm-info");
    const wrongArtist = await run(tr(), lastfm({ "album.search|Closer The Chainsmokers": search("Some Cover Band", "Closer") }) as typeof fetch);
    expect(wrongArtist.art).toBeNull();
    const wrongTitle = await run(tr(), lastfm({ "album.search|Closer The Chainsmokers": search("The Chainsmokers", "Memories... Do Not Open") }) as typeof fetch);
    expect(wrongTitle.art).toBeNull();
    // Last.fm returns a lone match as an object, not a one-item list.
    const lone = await run(tr(), lastfm({ "album.search|Closer The Chainsmokers": { results: { albummatches: { album: { name: "Closer", artist: "The Chainsmokers", image: IMG("lone") } } } } }) as typeof fetch);
    expect(lone.art).not.toBeNull();
  });

  it("ignores Last.fm's grey placeholder image", async () => {
    const placeholder = [{ "#text": "https://lastfm.freetls.fastly.net/i/u/300x300/2a96cbd8b46e442fc41c2b86b821562f.png", size: "extralarge" }];
    const r = await run(tr(), lastfm({ "track.getinfo|Closer": { track: { album: { image: placeholder } } } }) as typeof fetch);
    expect(r.art).toBeNull();
  });

  it("treats Last.fm's own rate-limit error as throttling, never as a miss", async () => {
    const data = new Map<string, unknown>();
    const store: ArtStore = { get: async (k) => (data.get(k) as never) ?? null, put: async (k, v) => { data.set(k, v); } };
    const f = async (u: string | URL | Request) => (new URL(String(u)).hostname === "ws.audioscrobbler.com" ? Response.json({ error: 29, message: "Rate limit exceeded" }) : new Response("", { status: 404 }));
    const r = await resolveArt(tr(), f as typeof fetch, { lastfmKey: key }, store);
    expect(r.tried).toContain("lastfm-info:429");
    // Only a source that genuinely answered "no such track" is remembered; the throttled one is not.
    expect([...data.keys()].filter((k) => k.includes("lastfm-info"))).toEqual([]);
    expect([...data.keys()].some((k) => k.startsWith("miss-itunes-"))).toBe(true);
  });

  it("strips release noise from titles the way Last.fm names songs", async () => {
    const { plainTitle } = await import("../src/art.ts");
    expect(plainTitle("Closer (feat. Halsey)")).toBe("Closer");
    expect(plainTitle("Bohemian Rhapsody - Remastered 2011")).toBe("Bohemian Rhapsody");
    expect(plainTitle("Song [Live] ft. Someone")).toBe("Song");
    expect(plainTitle("Plain")).toBe("Plain");
  });
});

describe("remembering what each source said", () => {
  const track = { title: "ALL THE TIME", artist: "John Summit", album: "", artUrl: null };
  const memory = () => {
    const data = new Map<string, unknown>();
    const store: ArtStore = { get: async (k) => (data.get(k) as never) ?? null, put: async (k, v) => { data.set(k, v); } };
    return { data, store };
  };

  it("asks a source that said 'no such track' only once, and retries only the throttled one", async () => {
    const { store } = memory();
    const calls: string[] = [];
    const f = async (u: string | URL | Request) => {
      const url = new URL(String(u));
      calls.push(url.hostname);
      if (url.hostname === "ws.audioscrobbler.com") return Response.json({ error: 6, message: "not found" }); // a real miss
      return new Response("slow down", { status: 429 }); // iTunes throttles
    };
    const first = await resolveArt(track, f as typeof fetch, { lastfmKey: "k" }, store);
    expect(first.source).toBe("retrying");
    const lastfmCalls = calls.filter((h) => h === "ws.audioscrobbler.com").length;
    expect(lastfmCalls).toBeGreaterThan(0);

    resetBackoff();
    const second = await resolveArt(track, f as typeof fetch, { lastfmKey: "k" }, store);
    expect(second.tried).toContain("lastfm-info:known-miss");
    expect(calls.filter((h) => h === "ws.audioscrobbler.com").length).toBe(lastfmCalls); // not asked again
    expect(calls.some((h) => h === "itunes.apple.com")).toBe(true); // the throttled one is still tried
  });

  it("treats a timeout or network error as temporary, never as 'no such track'", async () => {
    const { data, store } = memory();
    const f = async () => { throw new Error("network down"); };
    const r = await resolveArt(track, f as unknown as typeof fetch, { lastfmKey: "k" }, store);
    expect(r.source).toBe("retrying");
    expect([...data.keys()]).toEqual([]);
  });
});

describe("Genius", () => {
  const track = { title: "High", artist: "The Chainsmokers", album: "", artUrl: null };
  const genius = (hits: object[], seen: string[] = []) => async (u: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(u));
    seen.push(url.hostname);
    if (url.hostname === "api.genius.com") {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok");
      return Response.json({ response: { hits: hits.map((result) => ({ result })) } });
    }
    if (url.hostname === "images.genius.com") return new Response(demoCover(112));
    return new Response("", { status: 429 }); // iTunes throttled, as on Cloudflare
  };
  const song = (title: string, artist: string, art = "https://images.genius.com/abc.300x300x1.jpg") => ({ title, primary_artist: { name: artist }, song_art_image_thumbnail_url: art });

  it("finds the cover when Last.fm and iTunes cannot", async () => {
    const r = await resolveArt(track, genius([song("High", "The Chainsmokers")]) as typeof fetch, { geniusToken: "tok" });
    expect(r.source).toBe("genius");
    expect(r.art?.dataUri.startsWith("data:image/")).toBe(true);
  });

  it("matches across 'feat.' and similar noise in Genius titles", async () => {
    const r = await resolveArt({ ...track, title: "Closer (feat. Halsey)" }, genius([song("Closer (Ft. Halsey)", "The Chainsmokers")]) as typeof fetch, { geniusToken: "tok" });
    expect(r.source).toBe("genius");
  });

  it("rejects another artist, another song, and Genius's own stand-in image", async () => {
    for (const hit of [song("High", "Someone Else"), song("Low", "The Chainsmokers"), song("High", "The Chainsmokers", "https://assets.genius.com/images/default_cover_image.png")]) {
      const r = await resolveArt(track, genius([hit]) as typeof fetch, { geniusToken: "tok" });
      expect(r.art).toBeNull();
    }
  });

  it("is never called without a token", async () => {
    const seen: string[] = [];
    await resolveArt(track, genius([song("High", "The Chainsmokers")], seen) as typeof fetch, {});
    expect(seen).not.toContain("api.genius.com");
  });
});

describe("a wrong or revoked Genius token", () => {
  it("is not taken to mean the song has no cover, so fixing the token works immediately", async () => {
    const data = new Map<string, unknown>();
    const store: ArtStore = { get: async (k) => (data.get(k) as never) ?? null, put: async (k, v) => { data.set(k, v); } };
    const f = async (u: string | URL | Request) => {
      const host = new URL(String(u)).hostname;
      if (host === "api.genius.com") return Response.json({ error: "invalid_token" }, { status: 401 });
      return new Response("", { status: 429 });
    };
    const r = await resolveArt({ title: "High", artist: "The Chainsmokers", album: "", artUrl: null }, f as typeof fetch, { geniusToken: "wrong" }, store);
    expect(r.art).toBeNull();
    expect(r.tried).toContain("genius:401"); // named for what it is, not as throttling
    expect([...data.entries()].filter(([, v]) => v === "none")).toEqual([]);
  });
});

describe("found while testing against real Genius data", () => {
  const cover = (url: string) => `https://images.genius.com/${url}.300x300x1.jpg`;
  const genius = (byQuery: Record<string, object[]>, asked: string[] = []) => async (u: string | URL | Request) => {
    const url = new URL(String(u));
    if (url.hostname === "api.genius.com") {
      const q = url.searchParams.get("q") ?? "";
      asked.push(q);
      return Response.json({ response: { hits: (byQuery[q] ?? []).map((result) => ({ result })) } });
    }
    if (url.hostname === "images.genius.com") return new Response(demoCover(url.pathname.includes("orig") ? 112 : 64));
    return new Response("", { status: 429 });
  };

  it("matches artists with accents (Tiësto was normalised to 'tie sto')", async () => {
    const f = genius({ "Split Tiësto": [{ title: "Split (Only U)", primary_artist: { name: "Tiësto" }, song_art_image_thumbnail_url: cover("a") }] });
    const r = await resolveArt({ title: "Split (Only U)", artist: "Tiësto", album: "", artUrl: null }, f as typeof fetch, { geniusToken: "t" });
    expect(r.source).toBe("genius");
  });

  it("accepts an artist credited anywhere on the song, not only first (Kesariya is listed under Pritam)", async () => {
    const f = genius({ "Kesariya Arijit Singh": [{ title: "Kesariya", primary_artist: { name: "Pritam" }, artist_names: "Pritam, Arijit Singh & Amitabh Bhattacharya", song_art_image_thumbnail_url: cover("k") }] });
    const r = await resolveArt({ title: "Kesariya", artist: "Arijit Singh", album: "", artUrl: null }, f as typeof fetch, { geniusToken: "t" });
    expect(r.source).toBe("genius");
  });

  it("does not accept a partial name as a credit (Arijit Singh is not 'Singh')", async () => {
    const f = genius({ "Kesariya Singh": [{ title: "Kesariya", primary_artist: { name: "Pritam" }, artist_names: "Pritam, Arijit Singhania", song_art_image_thumbnail_url: cover("k") }] });
    const r = await resolveArt({ title: "Kesariya", artist: "Singh", album: "", artUrl: null }, f as typeof fetch, { geniusToken: "t" });
    expect(r.art).toBeNull();
  });

  it("prefers the original over a remix whose cleaned title matches too", async () => {
    const asked: string[] = [];
    const f = genius({
      "Kesariya Arijit Singh": [
        { title: "Kesariya (Dance Mix)", primary_artist: { name: "Shashwat Singh" }, artist_names: "Shashwat Singh (Ft. Arijit Singh)", song_art_image_thumbnail_url: cover("remix") },
        { title: "Kesariya", primary_artist: { name: "Pritam" }, artist_names: "Pritam, Arijit Singh", song_art_image_thumbnail_url: cover("orig") },
      ],
    }, asked);
    const fetched: string[] = [];
    const r = await resolveArt({ title: "Kesariya", artist: "Arijit Singh", album: "", artUrl: null }, (async (u: string | URL | Request) => { fetched.push(String(u)); return f(u); }) as typeof fetch, { geniusToken: "t" });
    expect(r.source).toBe("genius");
    expect(fetched.some((u) => u.includes("/orig."))).toBe(true);
    expect(fetched.some((u) => u.includes("/remix."))).toBe(false);
  });

  it("tries the full title when the short search finds nothing", async () => {
    const asked: string[] = [];
    const f = genius({ "Split (Only U) Tiësto": [{ title: "Split (Only U)", primary_artist: { name: "Tiësto" }, song_art_image_thumbnail_url: cover("s") }] }, asked);
    const r = await resolveArt({ title: "Split (Only U)", artist: "Tiësto", album: "", artUrl: null }, f as typeof fetch, { geniusToken: "t" });
    expect(asked).toEqual(["Split Tiësto", "Split (Only U) Tiësto"]);
    expect(r.source).toBe("genius");
  });
});

describe("cover images", () => {
  it("decodes indexed (palette) PNGs in colour, not as grey", async () => {
    const { decodeToRgba } = await import("../src/art.ts");
    const { encode } = await import("fast-png");
    const png = encode({ width: 2, height: 1, data: new Uint8Array([0, 1]), depth: 8, channels: 1, palette: [[255, 0, 0], [0, 0, 255]] });
    const px = decodeToRgba(png)!;
    expect(Array.from(px.data)).toEqual([255, 0, 0, 255, 0, 0, 255, 255]);
  });

  it("shrinks a heavy cover to a 240px JPEG and keeps a small one as it is", async () => {
    const { compactCover, decodeToRgba } = await import("../src/art.ts");
    const big = demoCover(600);
    expect(big.length).toBeGreaterThan(24_000);
    const small = compactCover(big)!;
    expect(small.length).toBeLessThan(big.length);
    expect(small[0]).toBe(0xff); // JPEG
    const px = decodeToRgba(small)!;
    expect(Math.max(px.width, px.height)).toBe(240);
    expect(compactCover(demoCover(64))).toBeNull();
    expect(compactCover(new Uint8Array(30_000))).toBeNull(); // undecodable: left alone
  });
});

describe("asking every source at once", () => {
  const track = { title: "High", artist: "The Chainsmokers", album: "", artUrl: null };
  const delay = (ms: number) => new Promise((d) => setTimeout(d, ms));
  const itunesHit = { results: [{ artistName: "The Chainsmokers", trackName: "High", collectionName: "High", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg" }] };
  const geniusHit = { response: { hits: [{ result: { title: "High", primary_artist: { name: "The Chainsmokers" }, song_art_image_thumbnail_url: "https://images.genius.com/high.300x300x1.jpg" } }] } };
  /** iTunes and Genius both know the song; each search takes the given time. Records every image downloaded. */
  const both = (itunesMs: number, geniusMs: number, images: string[] = []) => async (u: string | URL | Request) => {
    const url = new URL(String(u));
    if (url.hostname === "itunes.apple.com") { await delay(itunesMs); return Response.json(itunesHit); }
    if (url.hostname === "api.genius.com") { await delay(geniusMs); return Response.json(geniusHit); }
    if (url.hostname === "musicbrainz.org") return Response.json({ recordings: [] });
    if (url.hostname === "music.youtube.com") return Response.json({});
    images.push(url.hostname);
    return new Response(demoCover(112));
  };

  it("takes as long as the slowest source, not the sum of them", async () => {
    const lastfmMiss = async (u: string | URL | Request) => {
      const url = new URL(String(u));
      if (url.hostname === "ws.audioscrobbler.com") { await delay(300); return Response.json({ error: 6 }); }
      if (url.hostname === "itunes.apple.com") { await delay(300); return Response.json({ results: [] }); }
      return both(0, 300)(u);
    };
    const t0 = performance.now();
    const r = await resolveArt(track, lastfmMiss as typeof fetch, { lastfmKey: "k", geniusToken: "tok" });
    expect(r.source).toBe("genius");
    expect(performance.now() - t0).toBeLessThan(700); // one after another would be 900ms or more
  });

  it("still prefers the higher source when a lower one answers first", async () => {
    const r = await resolveArt(track, both(0, 150) as typeof fetch, { geniusToken: "tok" });
    expect(r.source).toBe("genius");
  });

  it("downloads only the winning cover, not one per source", async () => {
    const images: string[] = [];
    await resolveArt(track, both(0, 0, images) as typeof fetch, { geniusToken: "tok" });
    expect(images.length).toBeGreaterThan(0);
    expect(images.every((h) => h === "images.genius.com")).toBe(true);
  });

  it("falls to the next source when the winner's image will not download", async () => {
    const f = async (u: string | URL | Request) => {
      if (new URL(String(u)).hostname === "images.genius.com") return new Response("", { status: 404 });
      return both(0, 0)(u);
    };
    const r = await resolveArt(track, f as typeof fetch, { geniusToken: "tok" });
    expect(r.source).toBe("itunes");
  });
});

describe("MusicBrainz and the Cover Art Archive", () => {
  const track = { title: "Nevada (feat. Cozi Zuehlsdorff)", artist: "Vicetone", album: "Nevada", artUrl: null };
  const release = (title: string, group: string, extra: object = {}) => ({ title, status: "Official", "release-group": { id: group, "primary-type": "Single", ...extra } });
  const recording = (over: object = {}) => ({ title: "Nevada", "artist-credit": [{ name: "Vicetone", artist: { name: "Vicetone" } }], releases: [release("Nevada", "g-single")], ...over });
  /** Only MusicBrainz and the archive answer; everything else is empty. `noArt` lists release groups without a cover. */
  const world = (recordings: object[], noArt: string[] = [], seen: string[] = []) => async (u: string | URL | Request) => {
    const url = new URL(String(u));
    seen.push(url.hostname + url.pathname);
    if (url.hostname === "itunes.apple.com") return Response.json({ results: [] });
    if (url.hostname === "musicbrainz.org") return Response.json({ recordings });
    if (url.hostname === "coverartarchive.org") return noArt.some((g) => url.pathname.includes(g)) ? new Response("", { status: 404 }) : new Response(demoCover(url.pathname.includes("500") ? 112 : 64));
    return new Response("", { status: 404 });
  };

  it("finds the cover of the same song by the same artist", async () => {
    const seen: string[] = [];
    const r = await resolveArt(track, world([recording()], [], seen) as typeof fetch);
    expect(r.source).toBe("musicbrainz");
    expect(r.art?.dataUri.startsWith("data:image/")).toBe(true);
    expect(seen).toContain("coverartarchive.org/release-group/g-single/front-500");
  });

  it("never borrows another artist's or another song's cover", async () => {
    const other = recording({ "artist-credit": [{ name: "Someone Else", artist: { name: "Someone Else" } }] });
    expect(await art(track, world([other]) as typeof fetch)).toBeNull();
    expect(await art(track, world([recording({ title: "Nevada Nights" })]) as typeof fetch)).toBeNull();
  });

  it("prefers the release the scrobble names, and skips compilations and live albums", async () => {
    const seen: string[] = [];
    const rec = recording({ releases: [release("Now That's What I Call Music", "g-comp", { "secondary-types": ["Compilation"] }), release("Live at Tomorrowland", "g-live", { "secondary-types": ["Live"] }), release("Other Album", "g-other", { "primary-type": "Album" }), release("Nevada", "g-named")] });
    await resolveArt(track, world([rec], [], seen) as typeof fetch);
    const covers = seen.filter((s) => s.startsWith("coverartarchive.org"));
    expect(covers[0]).toContain("g-named");
    expect(seen.join()).not.toContain("g-comp");
    expect(seen.join()).not.toContain("g-live");
  });

  it("tries the next release when the first has no cover", async () => {
    const rec = recording({ releases: [release("Nevada", "g-bare"), release("Nevada (Remixes)", "g-art")] });
    const r = await resolveArt(track, world([rec], ["g-bare"]) as typeof fetch);
    expect(r.source).toBe("musicbrainz");
  });

  it("is a miss, not an error, when MusicBrainz has no such recording", async () => {
    const r = await resolveArt(track, world([]) as typeof fetch);
    expect(r).toMatchObject({ art: null, source: "none" });
  });

  it("is only a fallback: iTunes wins when it has the cover", async () => {
    const f = async (u: string | URL | Request) => {
      const url = new URL(String(u));
      if (url.hostname === "itunes.apple.com") return Response.json({ results: [{ artistName: "Vicetone", trackName: "Nevada", collectionName: "Nevada", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg" }] });
      if (url.hostname.endsWith("mzstatic.com")) return new Response(demoCover(112));
      return world([recording()])(u);
    };
    expect((await resolveArt(track, f as typeof fetch)).source).toBe("itunes");
  });
});

describe("YouTube art tracks", () => {
  /** A 480x360 thumbnail laid out like a real art track: black bars, flat side panels, a detailed cover. */
  const thumb = (busySides = false) => {
    const w = 480, h = 360, data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let c = [0, 0, 0];
      if (y >= 45 && y < 315) {
        const cover = x >= 105 && x < 375;
        c = cover || busySides ? [(x * 7) % 255, (y * 5) % 255, ((x + y) * 3) % 255] : [20, 60, 80];
      }
      data[i] = c[0]!; data[i + 1] = c[1]!; data[i + 2] = c[2]!; data[i + 3] = 255;
    }
    return new Uint8Array(jpegEncode({ data, width: w, height: h }, 90).data);
  };

  it("cuts the square cover out of an art-track thumbnail", async () => {
    const { coverFromArtTrack, decodeToRgba } = await import("../src/art.ts");
    const cover = coverFromArtTrack(thumb())!;
    const px = decodeToRgba(cover)!;
    expect([px.width, px.height]).toEqual([240, 240]);
  });

  it("refuses a music video's frame instead of cropping it into a wrong cover", async () => {
    const { coverFromArtTrack } = await import("../src/art.ts");
    expect(coverFromArtTrack(thumb(true))).toBeNull();
  });

  const track = { title: "Roslyn", artist: "Rishab Rikhiram Sharma", album: "", artUrl: null };
  const TOPIC_ID = "UC" + "a".repeat(22);
  /**
   * A small YouTube Data API: a channel search, an uploads playlist served 50 at a time, and a search inside a
   * channel. `calls` records each call as "channel-search", "uploads" or "video-search" (100, 1 and 100 units).
   */
  const fakeYoutube = (opts: { channels?: object[]; uploads?: string[]; inChannel?: string[]; calls?: string[] }) => async (u: string | URL | Request) => {
    const url = new URL(String(u));
    if (url.hostname === "i.ytimg.com") return new Response(thumb());
    if (url.hostname !== "www.googleapis.com") return new Response("", { status: 429 });
    if (url.pathname.endsWith("/playlistItems")) {
      opts.calls?.push("uploads");
      expect(url.searchParams.get("playlistId")).toBe("UU" + TOPIC_ID.slice(2));
      const at = Number(url.searchParams.get("pageToken") ?? 0);
      const all = opts.uploads ?? [];
      const items = all.slice(at, at + 50).map((title, i) => ({ snippet: { title, resourceId: { videoId: `v${String(at + i).padStart(10, "0")}` } } }));
      return Response.json({ items, ...(at + 50 < all.length ? { nextPageToken: String(at + 50) } : {}) });
    }
    if (url.searchParams.get("type") === "channel") {
      opts.calls?.push("channel-search");
      return Response.json({ items: opts.channels ?? [{ id: { channelId: TOPIC_ID }, snippet: { title: "Rishab Rikhiram Sharma - Topic" } }] });
    }
    opts.calls?.push("video-search");
    expect(url.searchParams.get("channelId")).toBe(TOPIC_ID);
    return Response.json({ items: (opts.inChannel ?? []).map((title) => ({ id: { videoId: "abcdefghijk" }, snippet: { title } })) });
  };
  const yt = (titles: string[]) => fakeYoutube({ uploads: titles });

  it("finds the song among the artist's Topic uploads", async () => {
    const r = await resolveArt(track, yt(["Tilak Kamod", "Roslyn", "Raanjhana"]) as typeof fetch, { youtubeKey: "k" });
    expect(r.source).toBe("youtube");
  });

  it("uses only the artist's own Topic channel and the same song", async () => {
    // Another artist's Topic channel, or a channel that is not a Topic channel, is not used.
    for (const channels of [[{ id: { channelId: TOPIC_ID }, snippet: { title: "Someone Else - Topic" } }], [{ id: { channelId: TOPIC_ID }, snippet: { title: "Rishab Rikhiram Sharma" } }]]) {
      resetTopicChannels();
      expect((await resolveArt(track, fakeYoutube({ channels, uploads: ["Roslyn"] }) as typeof fetch, { youtubeKey: "k" })).art).toBeNull();
    }
    resetTopicChannels();
    expect((await resolveArt(track, yt(["Tilak Kamod"]) as typeof fetch, { youtubeKey: "k" })).art).toBeNull();
  });

  it("reads YouTube's HTML-escaped titles", async () => {
    const r = await resolveArt({ ...track, title: "Don't Stop" }, yt(["Don&#39;t Stop"]) as typeof fetch, { youtubeKey: "k" });
    expect(r.source).toBe("youtube");
  });

  it("searches for the artist's channel once, then costs about a unit per song", async () => {
    const calls: string[] = [];
    const f = fakeYoutube({ uploads: ["Roslyn", "The Burning Ghat"], calls });
    await resolveArt(track, f as typeof fetch, { youtubeKey: "k" });
    await resolveArt({ ...track, title: "The Burning Ghat" }, f as typeof fetch, { youtubeKey: "k" });
    expect(calls).toEqual(["channel-search", "uploads", "uploads"]);
  });

  it("pages through a long catalogue, then falls back to one search inside the channel", async () => {
    const calls: string[] = [];
    const filler = Array.from({ length: 400 }, (_, i) => `Song ${i}`);
    const deep = await resolveArt({ ...track, title: "Song 120" }, fakeYoutube({ uploads: filler, calls }) as typeof fetch, { youtubeKey: "k" });
    expect(deep.source).toBe("youtube");
    expect(calls).toEqual(["channel-search", "uploads", "uploads", "uploads"]);
    resetTopicChannels();
    calls.length = 0;
    const beyond = await resolveArt({ ...track, title: "Roslyn" }, fakeYoutube({ uploads: filler, inChannel: ["Roslyn"], calls }) as typeof fetch, { youtubeKey: "k" });
    expect(beyond.source).toBe("youtube");
    expect(calls.filter((c) => c === "uploads").length).toBe(6);
    expect(calls.at(-1)).toBe("video-search");
  });

  it("tries each artist of the same name: five \"Raanjha - Topic\" channels exist", async () => {
    const first = "UC" + "b".repeat(22), second = "UC" + "c".repeat(22);
    const uploads: Record<string, string[]> = { [`UU${first.slice(2)}`]: ["Some Other Song"], [`UU${second.slice(2)}`]: ["Sankatmochan Hanuman"] };
    const f = async (u: string | URL | Request) => {
      const url = new URL(String(u));
      if (url.hostname === "i.ytimg.com") return new Response(thumb());
      if (url.hostname !== "www.googleapis.com") return new Response("", { status: 429 });
      if (url.searchParams.get("type") === "channel") {
        return Response.json({ items: [first, second].map((channelId) => ({ id: { channelId }, snippet: { title: "Raanjha - Topic" } })) });
      }
      const list = uploads[url.searchParams.get("playlistId") ?? ""] ?? [];
      return Response.json({ items: list.map((title) => ({ snippet: { title, resourceId: { videoId: "abcdefghijk" } } })) });
    };
    const r = await resolveArt({ title: "Sankatmochan Hanuman", artist: "Raanjha", album: "", artUrl: null }, f as typeof fetch, { youtubeKey: "k" });
    expect(r.source).toBe("youtube");
  });

  it("searches inside the channel when it exposes no uploads list", async () => {
    const calls: string[] = [];
    const r = await resolveArt(track, fakeYoutube({ uploads: [], inChannel: ["Roslyn"], calls }) as typeof fetch, { youtubeKey: "k" });
    expect(r.source).toBe("youtube");
    expect(calls).toEqual(["channel-search", "uploads", "video-search"]);
  });

  it("remembers a song the Topic channel does not have for a day, to save quota", async () => {
    const data = new Map<string, { v: unknown; ttl: number }>();
    const store: ArtStore = { get: async (k) => (data.get(k)?.v as never) ?? null, put: async (k, v, ttl) => { data.set(k, { v, ttl }); } };
    await resolveArt(track, yt(["Tilak Kamod"]) as typeof fetch, { youtubeKey: "k" }, store);
    const miss = [...data.entries()].find(([k]) => k.startsWith("miss-youtube"));
    expect(miss?.[1].ttl).toBe(86_400);
  });

  it("is a last resort: never asked when another source has the cover, so its daily quota lasts", async () => {
    const seen: string[] = [];
    const f = async (u: string | URL | Request) => {
      const url = new URL(String(u));
      seen.push(url.hostname);
      if (url.hostname === "api.genius.com") return Response.json({ response: { hits: [{ result: { title: "Roslyn", primary_artist: { name: "Rishab Rikhiram Sharma" }, song_art_image_thumbnail_url: "https://images.genius.com/r.300x300x1.jpg" } }] } });
      if (url.hostname === "images.genius.com") return new Response(demoCover(112));
      return yt(["Roslyn"])(u);
    };
    const r = await resolveArt(track, f as typeof fetch, { geniusToken: "t", youtubeKey: "k" });
    expect(r.source).toBe("genius");
    expect(seen).not.toContain("www.googleapis.com");
  });

  it("treats a spent quota (403) as temporary, never as 'no such track'", async () => {
    const data = new Map<string, unknown>();
    const store: ArtStore = { get: async (k) => (data.get(k) as never) ?? null, put: async (k, v) => { data.set(k, v); } };
    const f = async (u: string | URL | Request) => (new URL(String(u)).hostname === "www.googleapis.com" ? Response.json({ error: { code: 403 } }, { status: 403 }) : new Response("", { status: 404 }));
    const r = await resolveArt(track, f as typeof fetch, { youtubeKey: "k" }, store);
    expect(r.tried).toContain("youtube:403");
    expect([...data.keys()].some((k) => k.includes("youtube"))).toBe(false);
  });
});

describe("cover sharpness", () => {
  it("uses a heavy 300px cover, shrunk to a 240px JPEG, instead of stepping down to the soft 174px one", async () => {
    const { decodeToRgba } = await import("../src/art.ts");
    const heavy = demoCover(900);
    expect(heavy.length).toBeGreaterThan(60_000);
    const f = async (u: string | URL | Request) => new Response(String(u).includes("/300x300/") ? heavy : demoCover(64));
    const art = await loadArt("https://lastfm-img.freetls.fastly.net/i/u/300x300/abc.png", f as typeof fetch);
    expect(art!.dataUri.startsWith("data:image/jpeg;base64,")).toBe(true);
    const px = decodeToRgba(Uint8Array.from(atob(art!.dataUri.split(",")[1]!), (c) => c.charCodeAt(0)))!;
    expect(px.width).toBe(240);
  });
});

describe("the scrobble's own cover", () => {
  const track = { title: "High", artist: "The Chainsmokers", album: "", artUrl: "https://lastfm-img.freetls.fastly.net/i/u/300x300/own.png" };
  const genius = { response: { hits: [{ result: { title: "High", primary_artist: { name: "The Chainsmokers" }, song_art_image_thumbnail_url: "https://images.genius.com/h.300x300x1.jpg" } }] } };
  const world = (ownMs: number, seen: string[] = []) => async (u: string | URL | Request) => {
    const url = new URL(String(u));
    seen.push(url.hostname);
    if (url.hostname === "lastfm-img.freetls.fastly.net") { await new Promise((d) => setTimeout(d, ownMs)); return new Response(demoCover(112)); }
    if (url.hostname === "api.genius.com") return Response.json(genius);
    if (url.hostname === "images.genius.com") return new Response(demoCover(112));
    return new Response("", { status: 429 });
  };

  it("is used alone when it arrives quickly: nothing else is searched", async () => {
    const seen: string[] = [];
    const r = await resolveArt(track, world(50, seen) as typeof fetch, { geniusToken: "t" });
    expect(r.source).toBe("lastfm");
    expect(seen).not.toContain("api.genius.com");
  });

  it("does not hold back a cover another source finds when its image server is slow", async () => {
    const t0 = performance.now();
    const r = await resolveArt(track, world(2_000) as typeof fetch, { geniusToken: "t" });
    expect(r.source).toBe("genius");
    expect(performance.now() - t0).toBeLessThan(1_500);
  });
});
