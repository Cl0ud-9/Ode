import type { Track } from "../../model.ts";
import { Throttled, UA, isTransient } from "../http.ts";
import { embed } from "../image.ts";
import { core, norm, plainTitle, sameArtist } from "../match.ts";
import type { Loader } from "../types.ts";

/** A Spotify developer app's credentials (free): the client ID and secret. */
export interface SpotifyKeys { id: string; secret: string }

interface SpotifyTrack {
  name?: string;
  artists?: { name?: string }[];
  album?: { name?: string; images?: { url?: string; width?: number }[] };
}

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const SEARCH_URL = "https://api.spotify.com/v1/search";
const TIMEOUT_MS = 2500;

/**
 * An access token lasts an hour and is asked for with the app's own credentials, so it is kept in memory and reused until just before
 * it ends; a new one is not fetched for every song. Keyed by the client ID, so changed credentials never reuse the old one.
 */
const tokens = new Map<string, { value: string; until: number }>();
const asking = new Map<string, Promise<string>>();
/** For tests. */
export const resetSpotifyToken = () => (tokens.clear(), asking.clear());

async function accessToken(keys: SpotifyKeys, fetcher: typeof fetch): Promise<string> {
  const held = tokens.get(keys.id);
  if (held && held.until > Date.now()) return held.value;
  let pending = asking.get(keys.id);
  if (!pending) {
    pending = (async () => {
      let res: Response;
      try {
        res = await fetcher(TOKEN_URL, {
          method: "POST",
          headers: { Authorization: `Basic ${btoa(`${keys.id}:${keys.secret}`)}`, "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA },
          body: "grant_type=client_credentials",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new Throttled(TOKEN_URL, "timeout");
      }
      // A refused app (wrong ID or secret) is about us, not about the song: it is reported, and not remembered as a miss.
      if (!res.ok) throw new Throttled(TOKEN_URL, res.status === 400 ? 401 : res.status);
      const body = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
      if (!body?.access_token) throw new Throttled(TOKEN_URL, "bad-reply");
      tokens.set(keys.id, { value: body.access_token, until: Date.now() + Math.max(60, (body.expires_in ?? 3600) - 120) * 1000 });
      return body.access_token;
    })().finally(() => asking.delete(keys.id));
    asking.set(keys.id, pending);
  }
  return pending;
}

/** The album image closest to 300px, and the smallest one, for the card's colours. */
function images(album: SpotifyTrack["album"]): { small: string; medium: string } | null {
  const all = (album?.images ?? []).filter((i): i is { url: string; width?: number } => !!i.url?.startsWith("https://"));
  if (!all.length) return null;
  const width = (i: { width?: number }) => i.width ?? 300;
  const medium = [...all].sort((a, b) => Math.abs(width(a) - 300) - Math.abs(width(b) - 300))[0]!;
  const small = [...all].sort((a, b) => width(a) - width(b))[0]!;
  return { small: small.url, medium: medium.url };
}

/**
 * Spotify's catalogue, with the free credentials of a developer app. Its quota belongs to the app, not to an IP, so unlike iTunes it is
 * not throttled by other Workers sharing an address, and it holds songs the other keyless catalogues lack (independent and regional
 * releases among them). A match is the same artist and the same title (an exact title beats one that matches only once "(Remix)" and the
 * like are dropped), and the album the scrobble names is preferred when it is among the hits.
 */
export async function fromSpotify(track: Pick<Track, "title" | "artist" | "album">, keys: SpotifyKeys, fetcher: typeof fetch): Promise<Loader | null> {
  const token = await accessToken(keys, fetcher);
  const short = plainTitle(track.title) || track.title;
  const quoted = (s: string) => `"${s.replace(/"/g, " ")}"`; // a field's value is one phrase
  const q = new URLSearchParams({ q: `track:${quoted(short)} artist:${quoted(track.artist)}`, type: "track", limit: "10" });
  let res: Response;
  try {
    res = await fetcher(`${SEARCH_URL}?${q}`, { headers: { Authorization: `Bearer ${token}`, "User-Agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new Throttled(SEARCH_URL, "timeout");
  }
  if (res.status === 401) tokens.delete(keys.id); // an expired or revoked token: the next song asks for a new one
  if (isTransient(res.status)) throw new Throttled(SEARCH_URL, res.status);
  if (!res.ok) return null;
  const body = (await res.json().catch(() => null)) as { tracks?: { items?: SpotifyTrack[] } } | null;
  if (!body) throw new Throttled(SEARCH_URL, "bad-reply");

  const wanted = core(track.title);
  const album = norm(track.album);
  const hits = (body.tracks?.items ?? []).filter(
    (t) => !!t.name && core(t.name) === wanted && (t.artists ?? []).some((a) => !!a.name && sameArtist(a.name, track.artist)) && !!images(t.album),
  );
  const best =
    hits.find((t) => album && norm(t.album?.name ?? "") === album && norm(t.name!) === norm(track.title)) ??
    hits.find((t) => norm(t.name!) === norm(track.title)) ??
    hits[0];
  const img = best && images(best.album);
  return img ? () => embed(img.small, img.medium, fetcher) : null;
}
