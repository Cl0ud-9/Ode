import { beforeEach, describe, expect, it } from "vitest";
import { resetBackoff, resolveArt } from "../src/art.ts";
import { resetSpotifyToken } from "../src/art/sources/spotify.ts";
import { resetYoutubeMusic } from "../src/art/sources/ytmusic.ts";
import { coverOptions, secret, settingsPrint, sourceList } from "../src/config.ts";
import { demoCover } from "../src/demo.ts";

beforeEach(() => {
  resetBackoff();
  resetSpotifyToken();
  resetYoutubeMusic();
});

const track = { title: "Dekho Na", artist: "Saksham", album: "Dekho Na", artUrl: null };
const keys = { spotify: { id: "id", secret: "sec" } };
const hit = (name: string, artist: string, album = "Dekho Na", url = "https://i.scdn.co/image/abc") => ({
  name,
  artists: [{ name: artist }],
  album: { name: album, images: [{ url: `${url}-640`, width: 640 }, { url: `${url}-300`, width: 300 }, { url: `${url}-64`, width: 64 }] },
});

/** Spotify's token and search, with iTunes throttled as it is from Cloudflare. */
function world(items: object[], seen: { url: string; init?: RequestInit }[] = []) {
  return async (u: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(u));
    seen.push({ url: String(u), init });
    if (url.hostname === "accounts.spotify.com") return Response.json({ access_token: "tok", expires_in: 3600 });
    if (url.hostname === "api.spotify.com") return Response.json({ tracks: { items } });
    if (url.hostname === "i.scdn.co") return new Response(demoCover(url.pathname.endsWith("-64") ? 64 : 112));
    return new Response("slow down", { status: 429 });
  };
}

describe("Spotify as a cover source", () => {
  it("finds a cover that iTunes, throttled, cannot give", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const r = await resolveArt(track, world([hit("Dekho Na", "Saksham")], seen) as typeof fetch, keys);
    expect(r.source).toBe("spotify");
    expect(r.art?.dataUri.startsWith("data:image/")).toBe(true);
    const token = seen.find((s) => s.url.includes("accounts.spotify.com"))!;
    expect(new Headers(token.init?.headers).get("authorization")).toBe(`Basic ${btoa("id:sec")}`);
    expect(String(token.init?.body)).toBe("grant_type=client_credentials");
    const search = seen.find((s) => s.url.includes("api.spotify.com"))!;
    expect(new Headers(search.init?.headers).get("authorization")).toBe("Bearer tok");
    expect(new URL(search.url).searchParams.get("q")).toBe('track:"Dekho Na" artist:"Saksham"');
    // the 300px image to embed and the 64px one for the colours
    expect(seen.some((s) => s.url === "https://i.scdn.co/image/abc-300")).toBe(true);
    expect(seen.some((s) => s.url === "https://i.scdn.co/image/abc-64")).toBe(true);
  });

  it("reuses its access token across songs", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const f = world([hit("Dekho Na", "Saksham"), hit("Other", "Saksham")], seen) as typeof fetch;
    await resolveArt(track, f, keys);
    await resolveArt({ ...track, title: "Other" }, f, keys);
    expect(seen.filter((s) => s.url.includes("accounts.spotify.com"))).toHaveLength(1);
  });

  it("matches the same artist and the same title only", async () => {
    for (const items of [[hit("Dekho Na", "Someone Else")], [hit("Different Song", "Saksham")], []]) {
      resetSpotifyToken();
      const r = await resolveArt(track, world(items) as typeof fetch, keys);
      expect(r.source).not.toBe("spotify");
      expect(r.art).toBeNull();
    }
  });

  it("matches across 'feat.' noise, and prefers the exact title on the scrobbled album", async () => {
    const r = await resolveArt({ ...track, title: "Closer (feat. Halsey)", album: "Collage" }, world([hit("Closer - Remix", "Saksham", "Remixes", "https://i.scdn.co/image/remix"), hit("Closer (feat. Halsey)", "Saksham", "Collage", "https://i.scdn.co/image/own")]) as typeof fetch, keys);
    expect(r.source).toBe("spotify");
  });

  it("reports refused credentials and throttling as temporary, never as 'no such track'", async () => {
    const refused = async (u: string | URL | Request) => (new URL(String(u)).hostname === "accounts.spotify.com" ? Response.json({ error: "invalid_client" }, { status: 400 }) : new Response("", { status: 429 }));
    const r = await resolveArt(track, refused as typeof fetch, keys);
    expect(r.source).toBe("retrying");
    expect(r.tried).toContain("spotify:401");
  });

  it("asks for a new token when Spotify says the old one is no good", async () => {
    let tokens = 0;
    const f = async (u: string | URL | Request) => {
      const url = new URL(String(u));
      if (url.hostname === "accounts.spotify.com") return tokens++, Response.json({ access_token: `t${tokens}`, expires_in: 3600 });
      if (url.hostname === "api.spotify.com") return tokens === 1 ? new Response("", { status: 401 }) : Response.json({ tracks: { items: [hit("Dekho Na", "Saksham")] } });
      if (url.hostname === "i.scdn.co") return new Response(demoCover(112));
      return new Response("", { status: 429 });
    };
    expect((await resolveArt(track, f as typeof fetch, keys)).source).toBe("retrying");
    resetBackoff();
    expect((await resolveArt(track, f as typeof fetch, keys)).source).toBe("spotify");
    expect(tokens).toBe(2);
  });

  it("is never asked without both credentials", async () => {
    const seen: { url: string }[] = [];
    await resolveArt(track, world([hit("Dekho Na", "Saksham")], seen) as typeof fetch, {});
    expect(seen.some((s) => s.url.includes("spotify"))).toBe(false);
  });
});

describe("Spotify settings", () => {
  const env = { SPOTIFY_CLIENT_ID: " id\n", SPOTIFY_CLIENT_SECRET: " sec " };

  it("takes both credentials, trimmed, and none unless both are set", () => {
    expect(secret(env, "SPOTIFY_CLIENT_ID")).toBe("id");
    expect(coverOptions(env, { tracked: true }).spotify).toEqual({ id: "id", secret: "sec" });
    expect(coverOptions({ SPOTIFY_CLIENT_ID: "id" }, { tracked: true }).spotify).toBeUndefined();
    expect(coverOptions({ SPOTIFY_CLIENT_SECRET: "sec" }, { tracked: true }).spotify).toBeUndefined();
  });

  it("is named in the trace, and changing it restarts presence objects", () => {
    expect(sourceList(coverOptions(env, { tracked: true }))).toBe("spotify+itunes+ytmusic+musicbrainz");
    expect(sourceList(coverOptions({ ...env, GENIUS_TOKEN: "g" }, { tracked: true }))).toBe("genius+spotify+itunes+ytmusic+musicbrainz");
    expect(settingsPrint(env)).not.toBe(settingsPrint({}));
    expect(settingsPrint(env)).not.toBe(settingsPrint({ ...env, SPOTIFY_CLIENT_SECRET: "other" }));
  });
});
