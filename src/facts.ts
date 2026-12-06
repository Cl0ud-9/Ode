import { UA, json } from "./art/http.ts";
import { core, norm, sameArtist } from "./art/match.ts";
import { credited, searchRecordings, studio, type Recording } from "./art/sources/musicbrainz.ts";
import { youtubeMusicLength } from "./art/sources/ytmusic.ts";
import type { Track } from "./model.ts";
import { moodFromTags, type Mood } from "./mood.ts";

/**
 * What Ode can tell about a song without Last.fm: how long it is and how it feels. A song playing on ListenBrainz arrives with
 * no MusicBrainz ID (only artist and title), so everything is found by searching on those, from sources that need no key:
 * MusicBrainz for the length and the song's tags, then its artist's tags, then Apple's genre for the song.
 */
export interface Facts {
  /** Length in seconds; 0 when unknown. */
  len: number;
  /** "steady" when nothing said otherwise. */
  mood: Mood;
  /** False when a MusicBrainz call failed (throttled, timed out): the answer is partial and worth asking for again. */
  final: boolean;
}

interface Tag { name?: string; count?: number }

const MB_ARTIST = "https://musicbrainz.org/ws/2/artist";
const ITUNES = "https://itunes.apple.com/search";
const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The mood of MusicBrainz tags, which carry vote counts (1, 2, 5...) where Last.fm's run 0..100 with the top tag at 100. They are
 * scaled the same way, so the one mood rule serves both. A lone vote is noise, not a verdict.
 */
export function moodFromVotes(tags: Tag[]): Mood {
  const votes = new Map<string, number>();
  for (const t of tags) {
    const name = t.name?.trim().toLowerCase();
    const n = Number(t.count);
    if (name && Number.isFinite(n) && n > 0) votes.set(name, (votes.get(name) ?? 0) + n);
  }
  const total = [...votes.values()].reduce((a, b) => a + b, 0);
  if (total < 2) return "steady";
  const top = Math.max(...votes.values());
  return moodFromTags([...votes].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, count: Math.round((n / top) * 100) })));
}

/** The mood of a store genre such as "Hip-Hop/Rap" or "Dance": each part votes in full. */
export function moodFromGenre(genre: string): Mood {
  return moodFromTags(genre.split(/[/,]/).map((name) => ({ name, count: 100 })));
}

/** Apple's genre for the song, or null. Apple throttles shared cloud IPs, so a failure here is a miss, not a reason to ask again. */
async function itunesGenre(track: Pick<Track, "title" | "artist">, fetcher: typeof fetch): Promise<string | null> {
  try {
    const q = new URLSearchParams({ term: `${track.artist} ${track.title}`, entity: "song", limit: "25" });
    const res = await json<{ results?: { artistName?: string; trackName?: string; primaryGenreName?: string }[] }>(`${ITUNES}?${q}`, fetcher);
    const wanted = core(track.title);
    const hit = res?.results?.find((h) => !!h.primaryGenreName && !!h.artistName && sameArtist(h.artistName, track.artist) && !!h.trackName && core(h.trackName) === wanted);
    return hit?.primaryGenreName ?? null;
  } catch {
    return null;
  }
}

/** What a recording's own note calls a version of the song that is not the one released: its length says nothing about the song. */
const REWORK = /\b(live|remix|demo|acoustic|karaoke|instrumental|session|cover|unplugged|edit|version)\b/i;

/** The recording that a song's length may be taken from: not a live take, a remix or a demo, by its note or by every release it is on. */
const studioRecording = (r: Recording): boolean => !REWORK.test(r.disambiguation ?? "") && (!r.releases?.length || r.releases.some(studio));

/**
 * The length of the song as released, from MusicBrainz's recordings of that title. Several are listed (live takes, remixes, edits) and
 * their ranking says nothing of which is which, so live and reworked ones are left out, an exact title beats one that matches only
 * once its "(Remastered)" or "- Radio Edit" is stripped, and of what is left the shorter middle one is taken. Unknown (0) is better than
 * the length of some other take.
 */
function lengthOf(matches: Recording[], title: string): number {
  const own = matches.filter(studioRecording);
  const exact = own.filter((r) => norm(r.title ?? "") === norm(title));
  const lengths = (exact.length ? exact : own).map((r) => r.length ?? 0).filter((n) => n > 0).sort((a, b) => a - b);
  return Math.round((lengths[Math.floor((lengths.length - 1) / 2)] ?? 0) / 1000);
}

/** Finds a song's length and mood. Never throws. See Facts.final for when to ask again. */
export async function fetchFacts(track: Pick<Track, "title" | "artist"> & { album?: string }, fetcher: typeof fetch = fetch): Promise<Facts> {
  let len = 0;
  let mood: Mood = "steady";
  let final = true;
  let artistId: string | undefined;

  try {
    const found = await searchRecordings(track, fetcher);
    const wanted = core(track.title);
    const matches = (found?.recordings ?? []).filter((r) => !!r.title && core(r.title) === wanted && credited(r, track.artist));
    len = lengthOf(matches, track.title);
    mood = moodFromVotes(matches.flatMap((r) => r.tags ?? []));
    artistId = matches
      .flatMap((r) => r["artist-credit"] ?? [])
      .find((c) => !!(c.name ?? c.artist?.name) && sameArtist((c.name ?? c.artist?.name)!, track.artist))?.artist?.id;
  } catch {
    final = false;
  }

  // MusicBrainz does not know every song (independent and regional releases often are not in it), but YouTube Music lists nearly all
  // of them with their length. It is asked only when MusicBrainz gave none, and its failing leaves the answer partial, to be asked again.
  if (len === 0) {
    try {
      len = await youtubeMusicLength({ title: track.title, artist: track.artist, album: track.album ?? "" }, fetcher);
    } catch {
      final = false;
    }
  }

  if (mood === "steady" && artistId && MBID.test(artistId)) {
    try {
      const artist = await json<{ tags?: Tag[] }>(`${MB_ARTIST}/${artistId}?inc=tags&fmt=json`, fetcher, { "User-Agent": UA });
      mood = moodFromVotes(artist?.tags ?? []);
    } catch {
      final = false;
    }
  }

  if (mood === "steady") {
    const genre = await itunesGenre(track, fetcher);
    if (genre) mood = moodFromGenre(genre);
  }
  return { len, mood, final };
}

/**
 * How long a partial answer stands before it is asked for again, and how many times that is done. The wait doubles each time (15, 30,
 * 60, 120 and 240 seconds), so a MusicBrainz that throttles for a few minutes is waited out, not given up on after the first half
 * minute; the song's length matters most while it plays, and one cheap call per wait is all it costs.
 */
export const RETRY_AFTER_MS = 15_000;
export const MAX_ATTEMPTS = 6;
export const retryAfter = (attempts: number): number => RETRY_AFTER_MS * 2 ** Math.max(0, attempts - 1);

/**
 * Keeps the facts of the song in play, so each song is looked up once, not once per poll. MusicBrainz often answers 503 or
 * times out, and a failure must not stick to a song for the whole of it: a partial answer is asked for again a few times,
 * a little apart, and what each attempt finds is added to what the last one did.
 */
export class FactsMemo {
  private entry: { id: string; attempts: number; at: number; gaveUp: boolean; value?: Facts; pending?: Promise<Facts> } | null = null;

  /**
   * The facts known for this song now. A song's first askers (its length and its mood are asked at the same moment) wait up to
   * `waitMs` for the lookup, so a new song's card is not held up longer than that; once a wait has run out, nobody waits again for
   * this song: they answer with what has arrived.
   */
  async get(id: string, track: Pick<Track, "title" | "artist"> & { album?: string }, now: number, waitMs: number, lookup: typeof fetchFacts = fetchFacts): Promise<Facts | null> {
    if (this.entry?.id !== id) this.entry = { id, attempts: 0, at: 0, gaveUp: false };
    const e = this.entry;
    const due = !e.pending && (e.attempts === 0 || (!!e.value && !e.value.final && e.attempts < MAX_ATTEMPTS && now - e.at >= retryAfter(e.attempts)));
    if (due) {
      e.attempts++;
      e.at = now;
      e.pending = lookup(track).then((v) => {
        const old = e.value;
        e.value = { len: v.len || old?.len || 0, mood: v.mood !== "steady" ? v.mood : old?.mood ?? "steady", final: v.final };
        return e.value;
      }).finally(() => {
        e.pending = undefined;
      });
    }
    if (e.pending && e.attempts === 1 && !e.gaveUp) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((done) => (timer = setTimeout(() => done(null), waitMs)));
      const got = await Promise.race([e.pending, timeout]);
      clearTimeout(timer);
      if (got) return got;
      e.gaveUp = true;
    }
    return e.value ?? null;
  }
}
