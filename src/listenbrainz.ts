import type { SourceResult } from "./lastfm.ts";
import type { Track } from "./model.ts";

const API = "https://api.listenbrainz.org/1/user";

/**
 * ListenBrainz asks every client to say who it is and how to reach it, and may block those that do not. This is
 * the project's public page, not anyone's personal contact.
 */
export const USER_AGENT = "Ode/0.1 (now-playing card for GitHub READMEs; +https://ode.cl0ud-9.workers.dev)";

/**
 * Letters, digits, dot, underscore and hyphen, up to 64: the safe subset of MusicBrainz account names (which may also
 * hold spaces and other symbols). It is also what keeps a name harmless inside a URL, a log line and a cache key.
 */
export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

interface RawListen {
  listened_at?: number;
  track_metadata?: { artist_name?: string; track_name?: string; release_name?: string };
}

/** The listens of a ListenBrainz answer, or null when the body is not one (an error body, a challenge page, nonsense). */
function listensOf(json: unknown): RawListen[] | null {
  const listens = (json as { payload?: { listens?: unknown } } | null)?.payload?.listens;
  return Array.isArray(listens) ? (listens as RawListen[]) : null;
}

const named = (l: RawListen | undefined): l is RawListen & { track_metadata: { artist_name: string; track_name: string } } =>
  !!l?.track_metadata?.track_name?.trim() && !!l.track_metadata.artist_name?.trim();

/**
 * Builds the card's source result from the two ListenBrainz answers: `playing-now` (at most one entry, with no
 * `listened_at`) and the newest listen (`listens?count=1`). Cover art is left empty on purpose: ListenBrainz gives
 * Cover Art Archive ids, not the sized Last.fm URLs the cover loader understands, so the other cover sources take over.
 */
export function normalize(user: string, nowJson: unknown, recentJson: unknown): SourceResult {
  const now = listensOf(nowJson);
  const recent = listensOf(recentJson);
  if (!now || !recent) return { ok: false, reason: "upstream" };

  const playing = now.find(named);
  const latest = recent.find(named);
  const latestAt = Number(latest?.listened_at);
  const scrobbled = Number.isFinite(latestAt) && latestAt > 0 ? latestAt : null;

  if (playing) {
    const m = playing.track_metadata;
    return {
      ok: true,
      data: {
        user,
        status: "playing",
        track: { title: m.track_name.trim(), artist: m.artist_name.trim(), album: m.release_name?.trim() ?? "", artUrl: null, playedAt: null },
        ...(scrobbled ? { lastScrobbleAt: scrobbled } : {}),
      },
    };
  }
  if (!latest) return { ok: false, reason: "empty" };
  const m = latest.track_metadata;
  return {
    ok: true,
    data: {
      user,
      status: "idle",
      track: { title: m.track_name.trim(), artist: m.artist_name.trim(), album: m.release_name?.trim() ?? "", artUrl: null, playedAt: scrobbled },
    },
  };
}

type Read = { ok: true; json: unknown } | { ok: false; reason: "not_found" | "rate_limited" | "upstream" };

async function read(url: string, fetcher: typeof fetch): Promise<Read> {
  // Edge-cached for a few seconds like the Last.fm read: one page load can trigger several requests. Errors are not cached.
  const init = { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, cf: { cacheTtl: 4, cacheEverything: true, cacheTtlByStatus: { "200-299": 4, "300-599": 0 } } } as RequestInit;
  const res = await fetcher(url, init);
  if (res.status === 404) return { ok: false, reason: "not_found" };
  if (res.status === 429) return { ok: false, reason: "rate_limited" };
  if (!res.ok) return { ok: false, reason: "upstream" };
  // ListenBrainz's bot check answers 200 with an HTML page: not JSON means a failed read, never "nothing playing".
  const json = await res.json().catch(() => null);
  return json === null ? { ok: false, reason: "upstream" } : { ok: true, json };
}

/** The most listens ListenBrainz returns in one call. */
export const PAGE_SIZE = 1000;

/**
 * One page of a user's listens, newest first: the Unix times only, which is all the week needs. With `before` it is the page that
 * ends just under that time (`max_ts`, which leaves out a listen at exactly that second), so calling again with the oldest time of
 * the last page walks back through the whole history. `min_ts` is not used for this: with more listens than fit in a page it
 * returns the oldest of them, not the newest.
 */
export async function fetchListenTimes(user: string, before: number | null, fetcher: typeof fetch = fetch): Promise<{ ok: true; times: number[] } | { ok: false }> {
  const url = `${API}/${encodeURIComponent(user)}/listens?count=${PAGE_SIZE}${before === null ? "" : `&max_ts=${before}`}`;
  try {
    const got = await read(url, fetcher);
    const listens = got.ok ? listensOf(got.json) : null;
    if (!listens) return { ok: false };
    const times = listens.map((l) => Number(l.listened_at));
    // A page that is not newest-first with real times cannot be walked back through safely.
    if (times.some((t, i) => !Number.isFinite(t) || t <= 0 || (i > 0 && t > times[i - 1]!))) return { ok: false };
    return { ok: true, times };
  } catch {
    return { ok: false };
  }
}

/**
 * The newest listens of a user as tracks, newest first, or null when they could not be read (an outage, a bot check, nonsense).
 * Cover art is left empty, as for the playing song; the other cover sources find it.
 */
export async function fetchRecentTracks(user: string, count: number, fetcher: typeof fetch = fetch): Promise<Track[] | null> {
  try {
    const got = await read(`${API}/${encodeURIComponent(user)}/listens?count=${Math.max(1, Math.min(100, Math.floor(count)))}`, fetcher);
    const listens = got.ok ? listensOf(got.json) : null;
    if (!listens) return null;
    return listens.filter(named).map((l) => {
      const at = Number(l.listened_at);
      const m = l.track_metadata;
      return { title: m.track_name.trim(), artist: m.artist_name.trim(), album: m.release_name?.trim() ?? "", artUrl: null, playedAt: Number.isFinite(at) && at > 0 ? at : null };
    });
  } catch {
    return null;
  }
}

export interface Listen {
  title: string;
  artist: string;
  /** Unix seconds. */
  at: number;
}

/**
 * One page of a user's listens with their names, newest first, ending just under `before` (see fetchListenTimes). `count` and
 * `oldest` are of the whole page, for walking further back. Null when it could not be read.
 */
export async function fetchListens(user: string, before: number | null, fetcher: typeof fetch = fetch): Promise<{ listens: Listen[]; count: number; oldest: number | null } | null> {
  const url = `${API}/${encodeURIComponent(user)}/listens?count=${PAGE_SIZE}${before === null ? "" : `&max_ts=${before}`}`;
  try {
    const got = await read(url, fetcher);
    const raw = got.ok ? listensOf(got.json) : null;
    if (!raw) return null;
    const oldest = Number(raw[raw.length - 1]?.listened_at);
    return {
      listens: raw.filter(named).map((l) => ({ title: l.track_metadata.track_name.trim(), artist: l.track_metadata.artist_name.trim(), at: Number(l.listened_at) })),
      count: raw.length,
      oldest: Number.isFinite(oldest) && oldest > 0 && oldest < (before ?? Infinity) ? oldest : null,
    };
  } catch {
    return null;
  }
}

export async function fetchNowPlaying(user: string, fetcher: typeof fetch = fetch): Promise<SourceResult> {
  const base = `${API}/${encodeURIComponent(user)}`;
  try {
    const [now, recent] = await Promise.all([read(`${base}/playing-now`, fetcher), read(`${base}/listens?count=1`, fetcher)]);
    // The more specific failure wins: an unknown user is not a hiccup, and a hiccup is not "nothing playing".
    for (const reason of ["not_found", "rate_limited", "upstream"] as const) {
      if ((!now.ok && now.reason === reason) || (!recent.ok && recent.reason === reason)) return { ok: false, reason };
    }
    return now.ok && recent.ok ? normalize(user, now.json, recent.json) : { ok: false, reason: "upstream" };
  } catch {
    return { ok: false, reason: "upstream" };
  }
}
