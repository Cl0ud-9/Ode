import { beforeEach, describe, expect, it } from "vitest";
import { resetYoutubeMusic } from "../src/art/sources/ytmusic.ts";
import { FactsMemo, MAX_ATTEMPTS, RETRY_AFTER_MS, retryAfter, fetchFacts, moodFromGenre, moodFromVotes, type Facts } from "../src/facts.ts";

beforeEach(() => resetYoutubeMusic());

const ARTIST_ID = "91a81925-92f9-4fc9-b897-93cf01226282";
const track = { title: "Air", artist: "The Chainsmokers" };

describe("moodFromVotes", () => {
  it("scales MusicBrainz's small vote counts the way Last.fm's weights run, so the one mood rule serves both", () => {
    expect(moodFromVotes([{ name: "rock", count: 3 }, { name: "pop", count: 1 }])).toBe("intense");
    expect(moodFromVotes([{ name: "Ambient", count: 2 }])).toBe("calm");
    expect(moodFromVotes([{ name: "dance", count: 4 }, { name: "edm", count: 1 }])).toBe("lively");
  });

  it("adds up a tag given twice, whatever its case", () => {
    expect(moodFromVotes([{ name: "Rock", count: 1 }, { name: "rock", count: 1 }, { name: "pop", count: 1 }])).toBe("intense");
  });

  it("takes a lone vote, a tag with no votes, and tags it does not know for no verdict", () => {
    expect(moodFromVotes([{ name: "metal", count: 1 }])).toBe("steady");
    expect(moodFromVotes([{ name: "metal", count: 0 }, { name: "ambient", count: -2 }])).toBe("steady");
    expect(moodFromVotes([{ name: "seen live", count: 9 }, { name: "2010s", count: 7 }])).toBe("steady");
    expect(moodFromVotes([])).toBe("steady");
    expect(moodFromVotes([{ count: 5 }, { name: "  ", count: 5 }])).toBe("steady");
  });
});

describe("moodFromGenre", () => {
  it("reads the genres a store gives", () => {
    expect(moodFromGenre("Dance")).toBe("lively");
    expect(moodFromGenre("Hip-Hop/Rap")).toBe("lively");
    expect(moodFromGenre("Classical")).toBe("calm");
    expect(moodFromGenre("Metal")).toBe("intense");
    expect(moodFromGenre("Alternative")).toBe("steady");
    expect(moodFromGenre("")).toBe("steady");
  });
});

/** MusicBrainz, its artist lookup and Apple, each answering as set. */
function catalogue(opts: {
  recordings?: object[] | Response;
  artistTags?: object[] | Response;
  genre?: string | Response;
}) {
  const urls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    urls.push(String(input));
    const as = (v: object | Response | undefined, fallback: object) => (v instanceof Response ? v : Response.json(v ?? fallback));
    if (url.hostname === "musicbrainz.org" && url.pathname.endsWith("/recording")) return as(opts.recordings instanceof Response ? opts.recordings : { recordings: opts.recordings ?? [] }, { recordings: [] });
    if (url.hostname === "musicbrainz.org" && url.pathname.includes("/artist/")) return as(opts.artistTags instanceof Response ? opts.artistTags : { tags: opts.artistTags ?? [] }, { tags: [] });
    if (url.hostname === "itunes.apple.com") {
      if (opts.genre instanceof Response) return opts.genre;
      return Response.json({ results: opts.genre ? [{ artistName: "The Chainsmokers", trackName: "Air", primaryGenreName: opts.genre }] : [] });
    }
    return new Response("", { status: 404 });
  }) as typeof fetch;
  return { fetcher, urls, asked: (host: string) => urls.filter((u) => new URL(u).hostname === host).length };
}
const rec = (extra: object = {}) => ({ title: "Air", length: 169394, "artist-credit": [{ name: "The Chainsmokers", artist: { id: ARTIST_ID, name: "The Chainsmokers" } }], ...extra });

describe("fetchFacts", () => {
  it("takes the length and the mood from MusicBrainz's recording alone when it has tags", async () => {
    const c = catalogue({ recordings: [rec({ tags: [{ name: "rock", count: 3 }, { name: "pop", count: 1 }] })] });
    expect(await fetchFacts(track, c.fetcher)).toEqual({ len: 169, mood: "intense", final: true });
    expect(c.asked("musicbrainz.org")).toBe(1);
    expect(c.asked("itunes.apple.com")).toBe(0);
  });

  it("goes on to the artist's tags when the song has none", async () => {
    const c = catalogue({ recordings: [rec()], artistTags: [{ name: "edm", count: 4 }, { name: "pop", count: 2 }] });
    expect(await fetchFacts(track, c.fetcher)).toEqual({ len: 169, mood: "intense", final: true });
    expect(c.urls.some((u) => u.includes(`/artist/${ARTIST_ID}?inc=tags`))).toBe(true);
    expect(c.asked("itunes.apple.com")).toBe(0);
  });

  it("goes on to Apple's genre when MusicBrainz has no tags for the song or the artist", async () => {
    const c = catalogue({ recordings: [rec()], genre: "Classical" });
    expect(await fetchFacts(track, c.fetcher)).toEqual({ len: 169, mood: "calm", final: true });
  });

  it("stays steady, and final, when nobody has anything: the song is just not catalogued", async () => {
    const c = catalogue({});
    expect(await fetchFacts(track, c.fetcher)).toEqual({ len: 0, mood: "steady", final: true });
    // Apple answering 429 (as it often does to shared cloud addresses) is a miss, not a reason to ask again
    const throttled = catalogue({ recordings: [rec()], genre: new Response("", { status: 429 }) });
    expect(await fetchFacts(track, throttled.fetcher)).toEqual({ len: 169, mood: "steady", final: true });
  });

  it("calls the answer partial when MusicBrainz is throttled, and still tries Apple", async () => {
    const c = catalogue({ recordings: new Response("", { status: 503 }), genre: "Metal" });
    expect(await fetchFacts(track, c.fetcher)).toEqual({ len: 0, mood: "intense", final: false });
    const timedOut = catalogue({ recordings: new Response("<html>busy</html>", { status: 200 }) });
    expect((await fetchFacts(track, timedOut.fetcher)).final).toBe(false);
  });

  it("keeps the length, and calls the answer partial, when only the artist lookup fails", async () => {
    const c = catalogue({ recordings: [rec()], artistTags: new Response("", { status: 503 }) });
    expect(await fetchFacts(track, c.fetcher)).toEqual({ len: 169, mood: "steady", final: false });
  });

  it("uses only recordings of this song by this artist", async () => {
    const c = catalogue({
      recordings: [
        rec({ title: "Air Supply", length: 1000, tags: [{ name: "metal", count: 9 }] }), // another song
        rec({ length: 2000, tags: [{ name: "metal", count: 9 }], "artist-credit": [{ name: "Someone Else", artist: { id: ARTIST_ID, name: "Someone Else" } }] }), // another artist
        rec({ title: "Air (Extended Version)", length: 202000 }), // the same song, edited: its noise is ignored
      ],
    });
    expect(await fetchFacts(track, c.fetcher)).toMatchObject({ len: 202, mood: "steady" });
  });

  it("takes the length of the song as released, not of a live take, a remix or an extended version", async () => {
    const live = (len: number, extra: object = {}) => rec({ length: len, disambiguation: "live, 2003-07-22: Sydney, Australia", ...extra });
    const c = catalogue({ recordings: [live(329000), rec({ title: "Air (Extended Version)", length: 202000 }), rec({ length: 169394 }), rec({ length: 171000, disambiguation: "radio edit" })] });
    expect((await fetchFacts(track, c.fetcher)).len).toBe(169);
  });

  it("calls the length unknown when every recording found is a live take or a remix, rather than guessing", async () => {
    const releases = (types: string[]) => [{ title: "A concert", status: "Official", "release-group": { id: "g", "primary-type": "Album", "secondary-types": types } }];
    const c = catalogue({ recordings: [rec({ length: 329000, releases: releases(["Live"]) }), rec({ length: 347000, disambiguation: "live, 2002" }), rec({ length: 190000, disambiguation: "Viceroy remix" })] });
    expect((await fetchFacts(track, c.fetcher)).len).toBe(0);
  });

  it("reads a recording note as words, so a name that merely contains \"live\" or \"cover\" does not rule a recording out", async () => {
    const c = catalogue({ recordings: [rec({ length: 169394, disambiguation: "Olive Oyl sessions, recovered in Oslo" })] });
    expect((await fetchFacts(track, c.fetcher)).len).toBe(169);
  });

  it("falls back to a title that matches only once its noise is stripped, when no recording has the exact title", async () => {
    const c = catalogue({ recordings: [rec({ title: "Air (Remastered 2011)", length: 205000 })] });
    expect((await fetchFacts(track, c.fetcher)).len).toBe(205);
  });

  it("takes the shorter of the two middle lengths, which is the original rather than the longer edit", async () => {
    const c = catalogue({ recordings: [rec({ length: 270000 }), rec({ length: 260000 }), rec({ length: 169000 }), rec({ length: 202000 })] });
    expect((await fetchFacts(track, c.fetcher)).len).toBe(202); // 169, 202, 260, 270: the lower middle
    const two = catalogue({ recordings: [rec({ length: 202000 }), rec({ length: 169000 })] });
    expect((await fetchFacts(track, two.fetcher)).len).toBe(169);
    const one = catalogue({ recordings: [rec({ length: undefined }), rec({ length: 232000 })] });
    expect((await fetchFacts(track, one.fetcher)).len).toBe(232);
  });

  it("never puts an artist id that is not one into an address", async () => {
    const c = catalogue({ recordings: [rec({ "artist-credit": [{ name: "The Chainsmokers", artist: { id: "../../x?evil=1", name: "The Chainsmokers" } }] })] });
    await fetchFacts(track, c.fetcher);
    expect(c.urls.some((u) => u.includes("evil"))).toBe(false);
  });

  it("never throws", async () => {
    expect(await fetchFacts(track, () => Promise.reject(new Error("down")))).toEqual({ len: 0, mood: "steady", final: false });
  });
});

describe("FactsMemo", () => {
  const facts = (extra: Partial<Facts> = {}): Facts => ({ len: 200, mood: "lively", final: true, ...extra });
  const counting = (...answers: Facts[]) => {
    let n = 0;
    return { lookup: (async () => answers[Math.min(n++, answers.length - 1)]!) as typeof fetchFacts, calls: () => n };
  };

  it("looks a song up once, however often it is asked about", async () => {
    const m = new FactsMemo();
    const c = counting(facts());
    for (let i = 0; i < 5; i++) expect(await m.get("a", track, 1000 + i * 5000, 100, c.lookup)).toEqual(facts());
    expect(c.calls()).toBe(1);
  });

  it("lets a song's first askers wait together for the one lookup, as its length and its mood are asked at once", async () => {
    const m = new FactsMemo();
    const c = { calls: 0 };
    const slowish = (async () => (c.calls++, await new Promise((r) => setTimeout(r, 15)), facts({ len: 233, mood: "calm" }))) as typeof fetchFacts;
    const [a, b] = await Promise.all([m.get("a", track, 0, 200, slowish), m.get("a", track, 0, 200, slowish)]);
    expect(a).toEqual(facts({ len: 233, mood: "calm" }));
    expect(b).toEqual(a);
    expect(c.calls).toBe(1);
  });

  it("waits until a wait has run out, and answers at once after that with whatever has arrived", async () => {
    const m = new FactsMemo();
    let release!: (f: Facts) => void;
    const slow = (() => new Promise<Facts>((r) => (release = r))) as typeof fetchFacts;
    const t0 = Date.now();
    expect(await m.get("a", track, 0, 30, slow)).toBeNull(); // too slow: the card goes ahead without
    expect(Date.now() - t0).toBeGreaterThanOrEqual(25);
    const t1 = Date.now();
    expect(await m.get("a", track, 100, 30, slow)).toBeNull(); // still not there, and it did not wait again
    expect(Date.now() - t1).toBeLessThan(25);
    release(facts());
    await new Promise((r) => setTimeout(r, 0));
    expect(await m.get("a", track, 200, 30, slow)).toEqual(facts()); // it has landed: the next look finds it
  });

  it("asks again, a little later, for a partial answer, adding what each try finds", async () => {
    const m = new FactsMemo();
    const c = counting(facts({ len: 0, mood: "steady", final: false }), facts({ len: 180, mood: "steady", final: false }), facts({ len: 0, mood: "calm", final: true }));
    expect(await m.get("a", track, 0, 100, c.lookup)).toMatchObject({ len: 0, final: false });
    expect(await m.get("a", track, RETRY_AFTER_MS - 1, 100, c.lookup)).toMatchObject({ len: 0 }); // too soon
    expect(c.calls()).toBe(1);
    expect(await m.get("a", track, RETRY_AFTER_MS, 100, c.lookup)).toMatchObject({ len: 0, final: false }); // second try is under way: not waited for
    await new Promise((r) => setTimeout(r, 0));
    expect(await m.get("a", track, RETRY_AFTER_MS * 2, 100, c.lookup)).toMatchObject({ len: 180, mood: "steady", final: false });
    await new Promise((r) => setTimeout(r, 0));
    await m.get("a", track, RETRY_AFTER_MS * 3, 100, c.lookup); // the third try starts, 30 seconds after the second
    await new Promise((r) => setTimeout(r, 0));
    expect(await m.get("a", track, RETRY_AFTER_MS * 3 + 1, 100, c.lookup)).toEqual({ len: 180, mood: "calm", final: true }); // earlier length kept
    expect(c.calls()).toBe(3);
    await m.get("a", track, RETRY_AFTER_MS * 9, 100, c.lookup);
    expect(c.calls()).toBe(3); // a final answer is left alone
  });

  it("waits longer between tries, and gives up after a few", async () => {
    const m = new FactsMemo();
    const c = counting(facts({ len: 0, mood: "steady", final: false }));
    for (let i = 0; i < MAX_ATTEMPTS + 4; i++) {
      await m.get("a", track, i * 1_000_000, 100, c.lookup);
      await new Promise((r) => setTimeout(r, 0));
    }
    expect(c.calls()).toBe(MAX_ATTEMPTS);
    // the wait doubles: 15, 30, 60, 120 and 240 seconds
    expect([1, 2, 3, 4, 5].map(retryAfter)).toEqual([15_000, 30_000, 60_000, 120_000, 240_000]);
  });

  it("starts afresh for the next song", async () => {
    const m = new FactsMemo();
    const c = counting(facts({ mood: "calm" }), facts({ mood: "intense" }));
    expect((await m.get("a", track, 0, 100, c.lookup))?.mood).toBe("calm");
    expect((await m.get("b", { title: "Other", artist: "Band" }, 10, 100, c.lookup))?.mood).toBe("intense");
    expect(c.calls()).toBe(2);
  });
});

describe("the length from YouTube Music, when MusicBrainz has none", () => {
  const listing = (title: string, byline: string, thumb = "https://yt3.googleusercontent.com/c=w120-h120") => ({
    musicResponsiveListItemRenderer: {
      flexColumns: [
        { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } },
        { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: byline }] } } },
      ],
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: thumb }] } } },
    },
  });
  /** MusicBrainz and Apple knowing nothing, YouTube Music answering as given. */
  function world(youtube: Response | object[]) {
    const urls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      urls.push(url.hostname);
      if (url.hostname === "music.youtube.com") return youtube instanceof Response ? youtube : Response.json({ contents: { shelf: youtube } });
      if (url.hostname === "musicbrainz.org") return Response.json({ recordings: [] });
      return new Response("", { status: 404 });
    }) as typeof fetch;
    return { fetcher, asked: (host: string) => urls.filter((h) => h === host).length };
  }
  const indie = { title: "Dekho Na", artist: "Saksham", album: "Dekho Na" };

  it("takes the length of the song as its listing gives it", async () => {
    const w = world([listing("Dekho Na", "Saksham & Smriti Thakur • Dekho Na • 4:02")]);
    expect(await fetchFacts(indie, w.fetcher)).toMatchObject({ len: 242, final: true });
    expect(await fetchFacts({ title: "Long", artist: "Saksham" }, world([listing("Long", "Saksham • Long • 1:02:03")]).fetcher)).toMatchObject({ len: 3723 });
  });

  it("is not asked at all when MusicBrainz already gave the length", async () => {
    const w = world([listing("Air", "The Chainsmokers • Air • 9:99")]);
    const mb = (async (input: RequestInfo | URL) => (new URL(String(input)).hostname === "musicbrainz.org" ? Response.json({ recordings: [rec()] }) : w.fetcher(input))) as typeof fetch;
    expect(await fetchFacts(track, mb)).toMatchObject({ len: 169 });
    expect(w.asked("music.youtube.com")).toBe(0);
  });

  it("leaves the length unknown for another artist's song, a missing length, or one that is no song's", async () => {
    for (const rows of [
      [listing("Dekho Na", "Someone Else • Dekho Na • 4:02")],
      [listing("Dekho Na", "Saksham • Dekho Na")],
      [listing("Dekho Na", "Saksham • Dekho Na • 0:05")],
      [listing("Dekho Na", "Saksham • Dekho Na • 5:00:00")],
      [],
    ]) {
      expect(await fetchFacts(indie, world(rows).fetcher)).toMatchObject({ len: 0, final: true });
    }
  });

  it("calls the answer partial when YouTube Music is throttled, so it is asked again", async () => {
    expect(await fetchFacts(indie, world(new Response("", { status: 429 })).fetcher)).toMatchObject({ len: 0, final: false });
    expect(await fetchFacts(indie, world(new Response("<html>consent</html>", { status: 200 })).fetcher)).toMatchObject({ len: 0, final: false });
  });

  it("shares one request with the cover lookup for the same song", async () => {
    const { searchSongs } = await import("../src/art/sources/ytmusic.ts");
    const w = world([listing("Dekho Na", "Saksham • Dekho Na • 4:02")]);
    const [songs] = await Promise.all([searchSongs(indie, w.fetcher), searchSongs(indie, w.fetcher), fetchFacts(indie, w.fetcher)]);
    expect(songs[0]?.seconds).toBe(242);
    expect(w.asked("music.youtube.com")).toBe(1);
  });
});
