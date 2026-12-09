import { describe, expect, it } from "vitest";
import { USERNAME_RE, USER_AGENT, fetchNowPlaying, normalize } from "../src/listenbrainz.ts";

// Shapes as ListenBrainz serves them (captured 6 Dec 2026): a playing-now entry has no listened_at, no release_name and no MBIDs;
// a listen has listened_at and sometimes an mbid_mapping.
const entry = (title: string, artist: string, extra: object = {}) => ({
  track_metadata: { additional_info: { media_player: "LastWave", submission_client: "LastWave Android" }, artist_name: artist, track_name: title, ...extra },
  user_name: "u",
});
const nowBody = (...listens: object[]) => ({ payload: { count: listens.length, listens: listens.map((l) => ({ playing_now: true, ...l })), playing_now: true, user_id: "u" } });
const listenBody = (...listens: object[]) => ({ payload: { count: listens.length, latest_listen_ts: 1, listens, oldest_listen_ts: 1, user_id: "u" } });
const heard = (title: string, artist: string, at: number, extra: object = {}) => ({ ...entry(title, artist, extra), listened_at: at, recording_msid: "msid" });

describe("normalize", () => {
  it("reads a song that is playing now, and notes the latest listen below it", () => {
    const r = normalize("u", nowBody(entry("Air", "Band")), listenBody(heard("Earlier", "Other", 1700000000)));
    expect(r).toEqual({
      ok: true,
      data: { user: "u", status: "playing", track: { title: "Air", artist: "Band", album: "", artUrl: null, playedAt: null }, lastScrobbleAt: 1700000000 },
    });
  });

  it("reads an idle song with the time it was heard", () => {
    const r = normalize("u", nowBody(), listenBody(heard("Dioma", "Artist", 1700000123, { release_name: "Record" })));
    expect(r).toEqual({ ok: true, data: { user: "u", status: "idle", track: { title: "Dioma", artist: "Artist", album: "Record", artUrl: null, playedAt: 1700000123 } } });
  });

  it("never offers a cover URL: the cover sources of the catalogue take over", () => {
    const r = normalize("u", nowBody(), listenBody(heard("S", "A", 5, { mbid_mapping: { caa_id: 44358263149, caa_release_mbid: "aae9a656-8dcb-463e-b5eb-c3551ce62285" } })));
    expect(r.ok && r.data.track.artUrl).toBeNull();
  });

  it("plays on with no listens at all behind it: a new account's first song", () => {
    const r = normalize("u", nowBody(entry("First", "Band")), listenBody());
    expect(r.ok && r.data.status).toBe("playing");
    expect(r.ok && "lastScrobbleAt" in r.data).toBe(false);
  });

  it("copes with a single listen, and with the playing song also being the latest listen", () => {
    const one = normalize("u", nowBody(), listenBody(heard("Only", "Band", 1700000000)));
    expect(one).toMatchObject({ ok: true, data: { status: "idle", track: { title: "Only", playedAt: 1700000000 } } });
    const same = normalize("u", nowBody(entry("Loop", "Band")), listenBody(heard("Loop", "Band", 1700000000)));
    expect(same).toMatchObject({ ok: true, data: { status: "playing", track: { title: "Loop", playedAt: null }, lastScrobbleAt: 1700000000 } });
  });

  it("trims names, and ignores entries without a title or an artist", () => {
    const r = normalize("u", nowBody(entry("  Air  ", " Band ")), listenBody());
    expect(r.ok && r.data.track).toMatchObject({ title: "Air", artist: "Band" });
    expect(normalize("u", nowBody(entry("", "Band")), listenBody())).toEqual({ ok: false, reason: "empty" });
    expect(normalize("u", nowBody(), listenBody(heard("Song", "  ", 5)))).toEqual({ ok: false, reason: "empty" });
  });

  it("ignores a listen time that is not a time", () => {
    const r = normalize("u", nowBody(), listenBody(heard("Song", "Band", Number.NaN)));
    expect(r).toMatchObject({ ok: true, data: { status: "idle", track: { playedAt: null } } });
    const zero = normalize("u", nowBody(entry("Song", "Band")), listenBody(heard("Old", "Band", 0)));
    expect(zero.ok && "lastScrobbleAt" in zero.data).toBe(false);
  });

  it("calls an account with nothing playing and nothing heard empty", () => {
    expect(normalize("u", nowBody(), listenBody())).toEqual({ ok: false, reason: "empty" });
  });

  it("calls anything that is not a listens answer an upstream failure, never empty", () => {
    for (const bad of [null, undefined, "", "<html>", {}, { payload: {} }, { payload: { listens: "x" } }, { code: 404, error: "Cannot find user: x" }]) {
      expect(normalize("u", bad, listenBody())).toEqual({ ok: false, reason: "upstream" });
      expect(normalize("u", nowBody(), bad)).toEqual({ ok: false, reason: "upstream" });
    }
  });
});

/** A fetch that answers each of the two reads by its address. */
const answering = (now: () => Response, recent: () => Response) => {
  const seen: { url: string; init?: RequestInit }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, init });
    return url.includes("/playing-now") ? now() : recent();
  }) as typeof fetch;
  return { fetcher, seen };
};

describe("fetchNowPlaying", () => {
  it("makes the two reads, with a User-Agent that says who is asking", async () => {
    const { fetcher, seen } = answering(() => Response.json(nowBody(entry("Air", "Band"))), () => Response.json(listenBody(heard("Earlier", "Other", 1700000000))));
    const r = await fetchNowPlaying("Cl0ud-9", fetcher);
    expect(r).toMatchObject({ ok: true, data: { status: "playing", lastScrobbleAt: 1700000000 } });
    expect(seen.map((s) => s.url).sort()).toEqual([
      "https://api.listenbrainz.org/1/user/Cl0ud-9/listens?count=1",
      "https://api.listenbrainz.org/1/user/Cl0ud-9/playing-now",
    ]);
    for (const s of seen) expect((s.init?.headers as Record<string, string>)["User-Agent"]).toBe(USER_AGENT);
    expect(USER_AGENT).toMatch(/https:\/\//); // a contact URL, which ListenBrainz asks for
    expect(USER_AGENT).not.toMatch(/@/); // and no personal address
  });

  it("encodes the name it was given", async () => {
    const { fetcher, seen } = answering(() => Response.json(nowBody()), () => Response.json(listenBody()));
    await fetchNowPlaying("a b/c?d", fetcher);
    expect(seen.every((s) => s.url.startsWith("https://api.listenbrainz.org/1/user/a%20b%2Fc%3Fd/"))).toBe(true);
  });

  it("maps an unknown user, a rate limit and server errors", async () => {
    const ok = () => Response.json(listenBody());
    expect(await fetchNowPlaying("u", answering(() => Response.json({ code: 404, error: "Cannot find user: u" }, { status: 404 }), () => Response.json({ code: 404 }, { status: 404 })).fetcher)).toEqual({ ok: false, reason: "not_found" });
    expect(await fetchNowPlaying("u", answering(ok, () => new Response("", { status: 429 })).fetcher)).toEqual({ ok: false, reason: "rate_limited" });
    expect(await fetchNowPlaying("u", answering(() => new Response("", { status: 503 }), ok).fetcher)).toEqual({ ok: false, reason: "upstream" });
  });

  it("takes ListenBrainz's bot check page for a failed read, not for an empty account", async () => {
    // It arrives with status 200 and HTML, as seen on 6 Dec 2026: not JSON means not an answer.
    const challenge = () => new Response("<!DOCTYPE html><html><title>Verifying your browser</title>", { status: 200, headers: { "Content-Type": "text/html" } });
    expect(await fetchNowPlaying("u", answering(challenge, () => Response.json(listenBody())).fetcher)).toEqual({ ok: false, reason: "upstream" });
    expect(await fetchNowPlaying("u", answering(() => Response.json(nowBody()), challenge).fetcher)).toEqual({ ok: false, reason: "upstream" });
  });

  it("lets the more specific failure win when both reads fail", async () => {
    const r = await fetchNowPlaying("u", answering(() => new Response("", { status: 500 }), () => new Response("", { status: 404 })).fetcher);
    expect(r).toEqual({ ok: false, reason: "not_found" });
    const r2 = await fetchNowPlaying("u", answering(() => new Response("", { status: 500 }), () => new Response("", { status: 429 })).fetcher);
    expect(r2).toEqual({ ok: false, reason: "rate_limited" });
  });

  it("treats a network failure as upstream", async () => {
    expect(await fetchNowPlaying("u", () => Promise.reject(new Error("down")))).toEqual({ ok: false, reason: "upstream" });
  });

  it("asks for the same short edge caching as the Last.fm read", async () => {
    const { fetcher, seen } = answering(() => Response.json(nowBody()), () => Response.json(listenBody()));
    await fetchNowPlaying("u", fetcher);
    expect((seen[0]!.init as { cf?: { cacheTtl?: number } }).cf?.cacheTtl).toBe(4);
  });
});

describe("USERNAME_RE", () => {
  it("accepts account names that are safe in a URL, and rejects the rest", () => {
    for (const ok of ["Cl0ud-9", "rj", "a", "user.name", "snake_case", "1password", "x".repeat(64)]) expect(USERNAME_RE.test(ok)).toBe(true);
    for (const bad of ["", "-a", ".a", "a b", "a/b", "a?b=1", "a&b", "../x", "x".repeat(65), "naïve"]) expect(USERNAME_RE.test(bad)).toBe(false);
  });
});

describe("fetchRecentTracks", () => {
  it("lists the latest listens, newest first, with when each was heard", async () => {
    const { fetchRecentTracks } = await import("../src/listenbrainz.ts");
    let asked = "";
    const out = await fetchRecentTracks("Cl0ud-9", 3, async (u) => { asked = String(u); return Response.json(listenBody(heard("B", "X", 200), heard("A", "Y", 100))); });
    expect(asked).toContain("/listens?count=3");
    expect(out?.map((t) => [t.title, t.artist, t.playedAt])).toEqual([["B", "X", 200], ["A", "Y", 100]]);
  });
  it("gives null when ListenBrainz cannot answer", async () => {
    const { fetchRecentTracks } = await import("../src/listenbrainz.ts");
    expect(await fetchRecentTracks("u", 5, async () => new Response("", { status: 503 }))).toBeNull();
    expect(await fetchRecentTracks("u", 5, () => Promise.reject(new Error("down")))).toBeNull();
  });
});
