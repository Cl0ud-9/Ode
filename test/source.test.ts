import { afterEach, describe, expect, it, vi } from "vitest";
import { isTracked, servesUser, settingsPrint, trackedUsers } from "../src/config.ts";
import { destination } from "../src/serve/go.ts";
import { isValidUser, providerName, providerOf, providerReady, readNowPlaying } from "../src/source.ts";

afterEach(() => vi.unstubAllGlobals());

describe("providerOf", () => {
  it("keeps existing deployments on Last.fm, and makes ListenBrainz the default otherwise", () => {
    expect(providerOf({ LASTFM_API_KEY: "key" })).toBe("lastfm");
    expect(providerOf({})).toBe("listenbrainz");
    expect(providerOf({ LASTFM_API_KEY: "  " })).toBe("listenbrainz");
  });

  it("obeys PROVIDER, whatever its case, and ignores a value it does not know", () => {
    expect(providerOf({ PROVIDER: "listenbrainz", LASTFM_API_KEY: "key" })).toBe("listenbrainz");
    expect(providerOf({ PROVIDER: " LastFM " })).toBe("lastfm");
    expect(providerOf({ PROVIDER: "spotify" })).toBe("listenbrainz");
    expect(providerOf({ PROVIDER: "spotify", LASTFM_API_KEY: "key" })).toBe("lastfm");
  });

  it("names the provider for messages", () => {
    expect(providerName({})).toBe("ListenBrainz");
    expect(providerName({ PROVIDER: "lastfm" })).toBe("Last.fm");
  });
});

describe("providerReady", () => {
  it("needs a key for Last.fm only", () => {
    expect(providerReady({})).toBe(true);
    expect(providerReady({ PROVIDER: "lastfm" })).toBe(false);
    expect(providerReady({ PROVIDER: "lastfm", LASTFM_API_KEY: "  " })).toBe(false);
    expect(providerReady({ PROVIDER: "lastfm", LASTFM_API_KEY: "k" })).toBe(true);
  });
});

describe("isValidUser", () => {
  it("applies the rule of the provider in use", () => {
    expect(isValidUser({ PROVIDER: "lastfm" }, "user.name")).toBe(false);
    expect(isValidUser({ PROVIDER: "listenbrainz" }, "user.name")).toBe(true);
    expect(isValidUser({ PROVIDER: "lastfm" }, "a")).toBe(false); // Last.fm names have at least two characters
    expect(isValidUser({}, "a")).toBe(true);
    for (const bad of ["", "a b", "../x", "a&api_key=1"]) {
      expect(isValidUser({ PROVIDER: "lastfm" }, bad)).toBe(false);
      expect(isValidUser({ PROVIDER: "listenbrainz" }, bad)).toBe(false);
    }
  });
});

describe("readNowPlaying", () => {
  const seen = () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => (urls.push(String(input)), Response.json({ payload: { listens: [] } })));
    return urls;
  };

  it("reads ListenBrainz without any key", async () => {
    const urls = seen();
    expect(await readNowPlaying({}, "Cl0ud-9")).toEqual({ ok: false, reason: "empty" });
    expect(urls.length).toBe(2);
    expect(urls.every((u) => u.startsWith("https://api.listenbrainz.org/"))).toBe(true);
  });

  it("reads Last.fm with the key, and never calls it without one", async () => {
    const urls = seen();
    await readNowPlaying({ PROVIDER: "lastfm", LASTFM_API_KEY: "k" }, "rj");
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("https://ws.audioscrobbler.com/2.0/");
    expect(urls[0]).toContain("api_key=k");
    urls.length = 0;
    expect(await readNowPlaying({ PROVIDER: "lastfm" }, "rj")).toEqual({ ok: false, reason: "upstream" });
    expect(urls).toHaveLength(0);
  });
});

describe("tracked users under each provider", () => {
  it("reads LISTEN_USER, which wins over LASTFM_USER", () => {
    expect(trackedUsers({ LISTEN_USER: "Cl0ud-9", LASTFM_USER: "other" })).toEqual(["Cl0ud-9"]);
    expect(trackedUsers({ LASTFM_USER: "Cl0ud-9" })).toEqual(["Cl0ud-9"]);
    expect(trackedUsers({ LISTEN_USER: "  ", LASTFM_USER: "Cl0ud-9" })).toEqual(["Cl0ud-9"]);
    expect(trackedUsers({})).toEqual([]);
  });

  it("holds each name to the provider's rule", () => {
    expect(trackedUsers({ LISTEN_USER: "a.b, c d, e" })).toEqual(["a.b", "e"]);
    expect(trackedUsers({ PROVIDER: "lastfm", LISTEN_USER: "a.b, c d, e, fg" })).toEqual(["fg"]);
    expect(isTracked({ LISTEN_USER: "Cl0ud-9" }, "cl0ud-9")).toBe(true);
    expect(servesUser({ LISTEN_USER: "Cl0ud-9" }, "someone")).toBe(false);
    expect(servesUser({ LISTEN_USER: "Cl0ud-9", OPEN_TO_ALL: "true" }, "someone")).toBe(true);
  });
});

describe("settingsPrint", () => {
  it("changes with the provider, so presence objects restart onto it", () => {
    expect(settingsPrint({ PROVIDER: "lastfm" })).not.toBe(settingsPrint({ PROVIDER: "listenbrainz" }));
    expect(settingsPrint({ PROVIDER: "lastfm" })).toBe(settingsPrint({ PROVIDER: " lastfm " }));
  });
});

describe("destination", () => {
  const track = { artist: "Band & Co", title: "Song (live)" };
  it("keeps the Last.fm links as they were", () => {
    expect(destination("rj", track, "profile")).toBe("https://www.last.fm/user/rj");
    expect(destination("rj", track, "song")).toBe("https://www.last.fm/music/Band+%26+Co/_/Song+(live)");
  });

  it("points ListenBrainz users at ListenBrainz and MusicBrainz", () => {
    expect(destination("Cl0ud-9", track, "profile", "listenbrainz")).toBe("https://listenbrainz.org/user/Cl0ud-9/");
    expect(destination("Cl0ud-9", null, "song", "listenbrainz")).toBe("https://listenbrainz.org/user/Cl0ud-9/");
    expect(destination("Cl0ud-9", track, "song", "listenbrainz")).toBe("https://musicbrainz.org/search?type=recording&query=Band%20%26%20Co%20Song%20(live)");
    expect(destination("Cl0ud-9", track, "spotify", "listenbrainz")).toBe(destination("Cl0ud-9", track, "spotify"));
  });
});

describe("cover sources by provider", () => {
  it("asks Last.fm's catalogue for covers only when Last.fm is the provider", async () => {
    const { coverOptions, sourceList } = await import("../src/config.ts");
    expect(coverOptions({ LASTFM_API_KEY: "k" }, { tracked: true }).lastfmKey).toBe("k"); // an existing deployment, unchanged
    expect(coverOptions({ PROVIDER: "lastfm", LASTFM_API_KEY: "k" }, { tracked: true }).lastfmKey).toBe("k");
    // a key left over from before is not spent on covers once another provider is chosen
    expect(coverOptions({ PROVIDER: "listenbrainz", LASTFM_API_KEY: "k" }, { tracked: true }).lastfmKey).toBeUndefined();
    expect(coverOptions({}, { tracked: true }).lastfmKey).toBeUndefined();
    expect(sourceList(coverOptions({}, { tracked: true }))).toBe("itunes+ytmusic+musicbrainz");
    expect(sourceList(coverOptions({ PROVIDER: "listenbrainz", GENIUS_TOKEN: "g", YOUTUBE_API_KEY: "y" }, { tracked: true }))).toBe("genius+itunes+ytmusic+musicbrainz+youtube");
    expect(sourceList(coverOptions({ LASTFM_API_KEY: "k" }, { tracked: true }))).toBe("lastfm+itunes+ytmusic+musicbrainz");
  });
});

describe("to=lastfm", () => {
  const track = { artist: "Band", title: "Song" };
  it("opens the Last.fm profile whichever provider is in use, under the card's name or the one given", () => {
    expect(destination("Cl0ud-9", track, "lastfm", "listenbrainz")).toBe("https://www.last.fm/user/Cl0ud-9");
    expect(destination("Cl0ud-9", null, "lastfm", "listenbrainz")).toBe("https://www.last.fm/user/Cl0ud-9");
    expect(destination("Cl0ud-9", track, "lastfm", "listenbrainz", "other_name")).toBe("https://www.last.fm/user/other_name");
  });

  it("is served by /api/go, with a given name held to Last.fm's rule and no song looked up", async () => {
    const { default: worker } = await import("../src/index.ts");
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const env = { LISTEN_USER: "Cl0ud-9" };
    const go = (q: string) => worker.fetch(new Request(`https://t.dev/api/go${q}`), env as never, ctx);
    let calls = 0;
    vi.stubGlobal("fetch", async () => (calls++, new Response("", { status: 500 })));
    expect((await go("?user=Cl0ud-9&to=lastfm")).headers.get("location")).toBe("https://www.last.fm/user/Cl0ud-9");
    expect((await go("?user=Cl0ud-9&to=lastfm&lastfm=my_name")).headers.get("location")).toBe("https://www.last.fm/user/my_name");
    expect((await go("?user=Cl0ud-9&to=lastfm&lastfm=a%2Fb%3Fx")).headers.get("location")).toBe("https://www.last.fm/user/Cl0ud-9");
    expect(calls).toBe(0);
  });
});
