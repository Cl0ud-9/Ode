import { beforeEach, describe, expect, it } from "vitest";
import { resetBackoff, resolveArt } from "../src/art.ts";
import { resetYoutubeMusic } from "../src/art/sources/ytmusic.ts";
import { demoCover } from "../src/demo.ts";

beforeEach(() => (resetBackoff(), resetYoutubeMusic()));

const track = { title: "Dekho Na", artist: "Saksham", album: "Dekho Na", artUrl: null };

/** One row of YouTube Music's song search, laid out as the page sends it. */
const row = (title: string, byline: string, thumb = "https://yt3.googleusercontent.com/cover=w120-h120-l90-rj") => ({
  musicResponsiveListItemRenderer: {
    flexColumns: [
      { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } },
      { musicResponsiveListItemFlexColumnRenderer: { text: { runs: byline.split(" • ").flatMap((t, i) => (i ? [{ text: " • " }, { text: t }] : [{ text: t }])) } } },
    ],
    thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: thumb.replace("w120-h120", "w60-h60") }, { url: thumb }] } } },
  },
});
/** The answer nests its rows deep, and not always the same way. */
const answer = (...rows: object[]) => ({ contents: { tabbedSearchResultsRenderer: { tabs: [{ tabContentRenderer: { content: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: rows } }] } } } }] } } });

/** iTunes throttled, as on Cloudflare; YouTube Music answering. */
function world(rows: object[], seen: { url: string; init?: RequestInit }[] = []) {
  return async (u: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(u));
    seen.push({ url: String(u), init });
    if (url.hostname === "music.youtube.com") return Response.json(answer(...rows));
    if (url.hostname === "yt3.googleusercontent.com" || url.hostname === "lh3.googleusercontent.com") return new Response(demoCover(url.href.includes("w64") ? 64 : 112));
    if (url.hostname === "musicbrainz.org") return Response.json({ recordings: [] });
    return new Response("slow down", { status: 429 });
  };
}

describe("YouTube Music as a cover source", () => {
  it("finds the cover that iTunes, throttled, cannot give", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const r = await resolveArt(track, world([row("Dekho Na", "Saksham & Smriti Thakur • Dekho Na • 4:02")], seen) as typeof fetch, {});
    expect(r.source).toBe("ytmusic");
    expect(r.art?.dataUri.startsWith("data:image/")).toBe(true);
    const search = seen.find((s) => s.url.includes("music.youtube.com"))!;
    const sent = JSON.parse(String(search.init?.body));
    expect(sent.query).toBe("Saksham Dekho Na");
    expect(search.init?.method).toBe("POST");
    // a small copy for the colours and a 300px one to embed, both asked of the cover's own address
    expect(seen.some((s) => s.url === "https://yt3.googleusercontent.com/cover=w300-h300-l90-rj")).toBe(true);
    expect(seen.some((s) => s.url === "https://yt3.googleusercontent.com/cover=w64-h64-l90-rj")).toBe(true);
  });

  it("matches any credited artist and the same title, nothing else", async () => {
    for (const rows of [
      [row("Dekho Na", "Someone Else • Dekho Na • 3:00")],
      [row("A Different Song", "Saksham • Other • 3:00")],
      [],
    ]) {
      const r = await resolveArt(track, world(rows) as typeof fetch, {});
      expect(r.source).not.toBe("ytmusic");
      expect(r.art).toBeNull();
    }
    const credited = await resolveArt({ ...track, artist: "Smriti Thakur" }, world([row("Dekho Na", "Saksham & Smriti Thakur • Dekho Na • 4:02")]) as typeof fetch, {});
    expect(credited.source).toBe("ytmusic");
  });

  it("prefers the exact title on the scrobbled album over a remix of it", async () => {
    const seen: { url: string }[] = [];
    await resolveArt(
      { ...track, title: "Closer", album: "Collage" },
      world([row("Closer (Remix)", "Saksham • Remixes • 3:00", "https://yt3.googleusercontent.com/remix=w120-h120"), row("Closer", "Saksham • Collage • 3:00", "https://yt3.googleusercontent.com/own=w120-h120")], seen) as typeof fetch,
      {},
    );
    expect(seen.some((s) => s.url.includes("/own=w300"))).toBe(true);
    expect(seen.some((s) => s.url.includes("/remix="))).toBe(false);
  });

  it("only ever downloads images from Google's image servers", async () => {
    const seen: { url: string }[] = [];
    const r = await resolveArt(track, world([row("Dekho Na", "Saksham • Dekho Na • 4:02", "https://evil.example/cover=w120-h120")], seen) as typeof fetch, {});
    expect(r.source).not.toBe("ytmusic");
    expect(seen.some((s) => s.url.includes("evil.example"))).toBe(false);
  });

  it("treats a throttled or unreadable answer as temporary, never as 'no such song'", async () => {
    const throttled = async (u: string | URL | Request) => (new URL(String(u)).hostname === "music.youtube.com" ? new Response("", { status: 429 }) : new Response("", { status: 429 }));
    const r = await resolveArt(track, throttled as typeof fetch, {});
    expect(r.source).toBe("retrying");
    expect(r.tried).toContain("ytmusic:429");
    resetBackoff();
    const html = async (u: string | URL | Request) => (new URL(String(u)).hostname === "music.youtube.com" ? new Response("<html>consent</html>", { status: 200 }) : new Response("", { status: 429 }));
    expect((await resolveArt(track, html as typeof fetch, {})).tried).toContain("ytmusic:bad-reply");
  });
});

describe("the layout tripwire", () => {
  it("warns once when the search answers but no song can be read, and not for an ordinary miss", async () => {
    const { vi } = await import("vitest");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const unreadable = async (u: string | URL | Request) =>
        new URL(String(u)).hostname === "music.youtube.com" ? Response.json({ contents: { x: [{ musicResponsiveListItemRenderer: { somethingNew: true } }] } }) : new Response("", { status: 429 });
      await resolveArt(track, unreadable as typeof fetch, {});
      await resolveArt({ ...track, title: "Other Song" }, unreadable as typeof fetch, {});
      expect(warn).toHaveBeenCalledTimes(1); // the second is within ten minutes of the first
      expect(String(warn.mock.calls[0]?.[0])).toContain("ytmusic");

      // a search that lists songs, none of them this one, is just a miss
      resetYoutubeMusic();
      warn.mockClear();
      await resolveArt(track, world([row("Another Song", "Someone • Else • 3:00")]) as typeof fetch, {});
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
