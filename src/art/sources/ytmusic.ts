import type { Track } from "../../model.ts";
import { Throttled, UA, isTransient } from "../http.ts";
import { embed } from "../image.ts";
import { core, norm, plainTitle, sameArtist } from "../match.ts";
import type { Loader } from "../types.ts";

const SEARCH_URL = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
/** The search filter for songs only (what the site sends when "Songs" is picked), so videos and playlists are not in the way. */
const SONGS_ONLY = "EgWKAQIIAWoKEAkQBRAKEAMQBA==";
const TIMEOUT_MS = 2500;

interface Run { text?: string }
interface Thumb { url?: string }
interface Item {
  flexColumns?: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Run[] } } }[];
  thumbnail?: { musicThumbnailRenderer?: { thumbnail?: { thumbnails?: Thumb[] } } };
}

/** A song of the search, as the page lists it. `seconds` is 0 when the page gave no readable length. */
export interface Song { title: string; artists: string[]; album: string; thumb: string; seconds: number }

const text = (col: { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Run[] } } } | undefined) =>
  (col?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []).map((r) => r.text ?? "").join("");

/** "4:02" or "1:02:03" as seconds, or 0. */
const duration = (s: string | undefined): number => {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(s ?? "");
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
};

/** Every result row in the answer, wherever the page nests them (its layout changes more often than the rows do). */
function rows(node: unknown, out: Item[] = []): Item[] {
  if (!node || typeof node !== "object") return out;
  const row = (node as { musicResponsiveListItemRenderer?: Item }).musicResponsiveListItemRenderer;
  if (row) out.push(row);
  for (const v of Object.values(node)) rows(v, out);
  return out;
}

/**
 * A row reads "Title" and, under it, "Artist & Artist • Album • 4:02" (with its plays). Album art is hosted on Google's image
 * servers, and any size can be asked for by changing the `=w120-h120` ending of its address.
 */
function songOf(row: Item): Song | null {
  const title = text(row.flexColumns?.[0]).trim();
  const [artists, album, length] = text(row.flexColumns?.[1]).split(" • ").map((s) => s.trim());
  const thumb = row.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.at(-1)?.url;
  if (!title || !artists || !thumb) return null;
  let host = "";
  try {
    const u = new URL(thumb);
    if (u.protocol === "https:") host = u.hostname;
  } catch {
    return null;
  }
  // Only Google's image servers are ever fetched, whatever the page said.
  if (!/(^|\.)googleusercontent\.com$/.test(host)) return null;
  return { title, artists: artists.split(/\s*(?:,|&)\s*/).filter(Boolean), album: album ?? "", thumb, seconds: duration(length) };
}

/** The same cover at another size. */
const sized = (url: string, px: number) => (/=w\d+-h\d+/.test(url) ? url.replace(/=w\d+-h\d+/, `=w${px}-h${px}`) : url);

/**
 * A search is kept for a moment, in flight or done, so the cover and the length asked for the same song (a second or two apart, the
 * length waits on MusicBrainz first) share one request. A failed one is dropped at once, so the next ask tries again.
 */
const SHARE_MS = 30_000;
const searches = new Map<string, { at: number; found: Promise<Song[]> }>();
/** For tests. */
export const resetYoutubeMusic = () => (searches.clear(), (warnedAt = 0));

/** The tripwire: a warning is written at most this often. */
const WARN_EVERY_MS = 10 * 60_000;
let warnedAt = 0;
function warn(why: string): void {
  if (Date.now() - warnedAt < WARN_EVERY_MS) return;
  warnedAt = Date.now();
  console.warn(`ytmusic: ${why}; its page layout may have changed, so covers and lengths from it may stop`);
}

async function ask(query: string, fetcher: typeof fetch): Promise<unknown> {
  const body = { context: { client: { clientName: "WEB_REMIX", clientVersion: "1.20241127.01.00", hl: "en", gl: "US" } }, query, params: SONGS_ONLY };
  let res: Response;
  try {
    res = await fetcher(SEARCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://music.youtube.com", "User-Agent": UA },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Throttled(SEARCH_URL, "timeout");
  }
  if (isTransient(res.status)) throw new Throttled(SEARCH_URL, res.status);
  if (!res.ok) return null;
  const answer = await res.json().catch(() => null);
  if (!answer) throw new Throttled(SEARCH_URL, "bad-reply");
  return answer;
}

/**
 * YouTube Music's own search, which needs no key and holds the official art and length of nearly every release, independent and
 * regional ones included. It has no public API, so this speaks to the site the way its own pages do, and anything unexpected in the
 * answer is a miss, not a failure. A match is the same artist (any of those credited) and the same title. Throws Throttled when the
 * site is throttling us or answers with something that is not its search, which says nothing about the song.
 */
export function searchSongs(track: Pick<Track, "title" | "artist">, fetcher: typeof fetch): Promise<Song[]> {
  const short = plainTitle(track.title) || track.title;
  const id = `${norm(track.artist)}\u0000${core(track.title)}`;
  const held = searches.get(id);
  if (held && Date.now() - held.at < SHARE_MS) return held.found;
  const wanted = core(track.title);
  const found = ask(`${track.artist} ${short}`, fetcher).then((answer) => {
    const listed = rows(answer);
    const readable = listed.map(songOf).filter((s): s is Song => !!s);
    // The search answered, yet not one song could be read from it: the page's layout has probably changed, and covers and lengths
    // from here would silently stop. One line, at most every ten minutes, so `wrangler tail` shows it.
    if (answer && !readable.length) warn(listed.length ? `${listed.length} rows came back and none could be read` : "the answer listed no songs");
    return readable.filter((s) => core(s.title) === wanted && s.artists.some((a) => sameArtist(a, track.artist)));
  });
  const entry = { at: Date.now(), found };
  searches.set(id, entry);
  found.catch(() => {
    if (searches.get(id) === entry) searches.delete(id);
  });
  return found;
}

/** The match for the scrobble: an exact title on the scrobbled album wins over a remix or another release of the song. */
export function bestSong(songs: Song[], track: Pick<Track, "title" | "album">): Song | undefined {
  const album = norm(track.album);
  return (
    songs.find((s) => album && norm(s.album) === album && norm(s.title) === norm(track.title)) ??
    songs.find((s) => norm(s.title) === norm(track.title)) ??
    songs[0]
  );
}

/** The cover of the song, from its YouTube Music listing. */
export async function fromYoutubeMusic(track: Pick<Track, "title" | "artist" | "album">, fetcher: typeof fetch): Promise<Loader | null> {
  const best = bestSong(await searchSongs(track, fetcher), track);
  return best ? () => embed(sized(best.thumb, 64), sized(best.thumb, 300), fetcher) : null;
}

/** How long the song is, in seconds, from its YouTube Music listing; 0 when it is not listed or the page gave no length. */
export async function youtubeMusicLength(track: Pick<Track, "title" | "artist" | "album">, fetcher: typeof fetch): Promise<number> {
  const best = bestSong(await searchSongs(track, fetcher), track);
  // A length that is no song's (a loop of hours, a few seconds) is no length at all.
  return best && best.seconds >= 20 && best.seconds <= 3 * 3600 ? best.seconds : 0;
}
