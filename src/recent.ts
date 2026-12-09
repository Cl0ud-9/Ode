import type { Art } from "./art.ts";
import { thumbJpeg } from "./art/image.ts";
import type { Track } from "./model.ts";
import { bytesToBase64 } from "./util.ts";

/** A song played just before the one on the card: its name for the record, and a tiny cover to draw. */
export interface RecentPlay {
  title: string;
  artist: string;
  /** A small JPEG as a data URI (about 2 KB), so a card with a strip stays light. */
  thumb: string;
}

/** The most songs a strip can show, and the thumbnail's size: drawn about 36px wide, so twice that is sharp on a 2x screen. */
export const MAX_RECENT = 4;
const THUMB_PX = 72;
/** How many earlier listens are looked through for songs that have a cover. */
const SCAN = 8;

/** A cover (JPEG or PNG data URI) as a small JPEG data URI, or null when it cannot be read. */
export function thumbOf(dataUri: string): string | null {
  const m = /^data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUri);
  if (!m) return null;
  try {
    const bin = atob(m[1]!);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const out = thumbJpeg(bytes, THUMB_PX);
    return out ? `data:image/jpeg;base64,${bytesToBase64(out)}` : null;
  } catch {
    return null;
  }
}

/**
 * The songs to show: the listens before the one on the card, newest first, each song once. The song on the card itself is left out
 * (it is the card), and so is a song played again and again.
 */
export function distinctRecent(listens: Track[], current: Pick<Track, "artist" | "title"> | null, idOf: (t: Pick<Track, "artist" | "title">) => string | number): Track[] {
  const seen = new Set<string | number>(current ? [idOf(current)] : []);
  const out: Track[] = [];
  for (const t of listens) {
    const id = idOf(t);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(t);
  }
  return out;
}

/**
 * Looks for covers of the candidates, newest first, until `want` have one or the time is up. A song with no cover is skipped, not
 * drawn as a blank square, so the strip holds only what can be seen. One at a time: the lookups of a cold song are real requests to
 * catalogues that throttle, and most are remembered from when the song was played anyway.
 */
export async function buildRecent(candidates: Track[], cover: (t: Track) => Promise<Art | null>, want: number, budgetMs: number, now: () => number = Date.now): Promise<RecentPlay[]> {
  const end = now() + budgetMs;
  const out: RecentPlay[] = [];
  for (const t of candidates.slice(0, SCAN)) {
    if (out.length >= Math.min(want, MAX_RECENT) || now() >= end) break;
    const art = await cover(t).catch(() => null);
    const thumb = art && thumbOf(art.dataUri);
    if (thumb) out.push({ title: t.title, artist: t.artist, thumb });
  }
  return out;
}
