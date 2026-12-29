import { artStore, resolveArt } from "../art.ts";
import { coverOptions, trackedUsers, type Env } from "../config.ts";
import { PAGE_SIZE, fetchListens, type Listen } from "../listenbrainz.ts";
import { providerOf } from "../source.ts";
import { chooseStore } from "../store.ts";
import { addDays, dayStart, localDay, zoneOf } from "../week.ts";
import { presenceSnapshot } from "./presence.ts";

/** Only this leaves the server: no play counts, days or totals, which would tell a visitor how the listener spends their week. */
export interface WeekOut {
  streak?: number;
  /** Most played first. `art` is a place in `covers`. */
  songs: { title: string; artist: string; art?: number }[];
  /** The covers as data URIs, each once. */
  covers: string[];
}

type Read = Omit<WeekOut, "streak">;

/** An answer is kept this long, so however often it is asked for, ListenBrainz is read a few times an hour at most. */
const FRESH_MS = 10 * 60_000;
const FAILED_MS = 60_000;
/** Pages of listens one answer may read: 3000 plays in a week is more than anyone's. */
const PAGES = 3;
const TOP = 3;

let kept: { id: string; until: number; out: Promise<Read | null> } | null = null;

/** The first name of a credit, so the same song credited two ways is one song. */
const leadArtist = (credit: string) => credit.split(/,| feat\.? | ft\.? /i)[0]!.trim() || credit;

/** The most played songs, ties going to the one played most recently (the listens are newest first). */
export function topSongs(listens: Listen[]): { title: string; artist: string }[] {
  const seen = new Map<string, { item: Listen; plays: number }>();
  for (const item of listens) {
    const id = `${item.title}\u0000${leadArtist(item.artist)}`.toLowerCase();
    const got = seen.get(id);
    if (got) got.plays++;
    else seen.set(id, { item, plays: 1 });
  }
  return [...seen.values()].sort((a, b) => b.plays - a.plays).slice(0, TOP).map(({ item }) => ({ title: item.title, artist: item.artist }));
}

/** Looks up the covers, by the same search the card uses. A song with none goes without. */
async function withCovers(songs: { title: string; artist: string }[], env: Env): Promise<Read> {
  const store = artStore(chooseStore(env, caches.default, "https://week.invalid"));
  const covers: string[] = [];
  const found = await Promise.all(
    songs.map(async ({ title, artist }) => {
      const r = await resolveArt({ title, artist, album: "", artUrl: null }, fetch, coverOptions(env, { tracked: true }), store).catch(() => null);
      return { title, artist, ...(r?.art ? { art: covers.push(r.art.dataUri) - 1 } : {}) };
    }),
  );
  return { songs: found, covers };
}

/** The top songs of the listener's last seven days, or null when the listens could not all be read. */
async function read(env: Env, user: string, tz: string, nowMs: number): Promise<Read | null> {
  const from = dayStart(addDays(localDay(nowMs, tz), -6), tz);
  const all: Listen[] = [];
  let before: number | null = null;
  for (let page = 0; page < PAGES; page++) {
    // A second go at once: now and then a read of a whole page does not come through.
    const got: Awaited<ReturnType<typeof fetchListens>> = (await fetchListens(user, before)) ?? (await fetchListens(user, before));
    if (!got) return null;
    all.push(...got.listens.filter((l) => l.at >= from));
    if (got.count < PAGE_SIZE || got.oldest === null || got.oldest < from) break;
    before = got.oldest;
  }
  return withCovers(topSongs(all), env);
}

const json = (body: unknown, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache } });

/**
 * GET /api/week: the songs this deployment's own listener played most over the last seven days, for the website. It takes no
 * parameters, so there is nothing to vary to force more reads. ListenBrainz only.
 */
export async function weekResponse(env: Env, nowMs: number = Date.now()): Promise<Response> {
  const user = trackedUsers(env)[0];
  if (!user || providerOf(env) !== "listenbrainz") return json({ error: "unavailable" }, 404);
  const tz = zoneOf(env.TIMEZONE);
  const id = `${user}\u0000${tz}`;
  if (!kept || kept.id !== id || nowMs >= kept.until) {
    // A read that fails keeps the answer from before, and is tried again sooner.
    const before = kept?.id === id ? kept.out : null;
    const fresh = read(env, user, tz, nowMs).catch(() => null);
    const entry = { id, until: nowMs + FRESH_MS, out: fresh.then((out) => out ?? before) };
    kept = entry;
    void fresh.then((out) => { if (!out) entry.until = nowMs + FAILED_MS; });
  }
  const out = await kept.out;
  if (!out) return json({ error: "upstream" }, 503);
  // The streak is the card's own, so the two never disagree.
  const streak = env.PRESENCE ? await presenceSnapshot(env, user).then((s) => s.week?.streak, () => undefined) : undefined;
  return json({ ...out, ...(streak ? { streak } : {}) } satisfies WeekOut, 200, "public, max-age=60");
}
