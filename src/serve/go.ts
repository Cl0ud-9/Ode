import { isTracked, servesUser, type Env } from "../config.ts";
import type { Track } from "../model.ts";
import { isValidUser, providerOf, providerReady, readNowPlaying, type Provider } from "../source.ts";
import { presenceSnapshot } from "./presence.ts";

/** Where a click on the card can lead: the song's page on Last.fm, a search for it elsewhere, or the listener's profile. */
export const TARGETS = ["song", "spotify", "youtube", "apple", "profile", "lastfm"] as const;
export type Target = (typeof TARGETS)[number];

const enc = encodeURIComponent;
/** Last.fm writes spaces in its addresses as plus signs. */
const lastfm = (s: string) => enc(s).replace(/%20/g, "+");

/**
 * The address for a click. Only these fixed sites are ever returned, with the song's words encoded into one path or query,
 * so what Last.fm says a track is called can never send anyone somewhere else. With no song, or `profile`, it is the profile.
 * `lastfm` is the listener's Last.fm profile whatever the provider, for someone who reads ListenBrainz but still scrobbles there too;
 * `lastfmUser` is the name to use when it differs from the card's.
 */
export function destination(user: string, track: Pick<Track, "artist" | "title"> | null, to: Target, provider: Provider = "lastfm", lastfmUser?: string): string {
  if (to === "lastfm") return `https://www.last.fm/user/${enc(lastfmUser || user)}`;
  const profile = provider === "lastfm" ? `https://www.last.fm/user/${enc(user)}` : `https://listenbrainz.org/user/${enc(user)}/`;
  if (!track || to === "profile") return profile;
  const words = enc(`${track.artist} ${track.title}`);
  switch (to) {
    case "spotify":
      return `https://open.spotify.com/search/${words}`;
    case "youtube":
      return `https://music.youtube.com/search?q=${words}`;
    case "apple":
      return `https://music.apple.com/search?term=${words}`;
    default:
      // ListenBrainz has no page per song to point at; MusicBrainz is its catalogue, so a search there is the nearest thing.
      return provider === "lastfm" ? `https://www.last.fm/music/${lastfm(track.artist)}/_/${lastfm(track.title)}` : `https://musicbrainz.org/search?type=recording&query=${words}`;
  }
}

/** The song the card shows: from the presence object when it can answer, otherwise straight from Last.fm. */
async function cardTrack(user: string, env: Env): Promise<Track | null> {
  if (env.PRESENCE && isTracked(env, user)) {
    const snap = await presenceSnapshot(env, user).catch(() => null);
    if (snap) return snap.ok && snap.np ? snap.np.track : null;
  }
  if (!providerReady(env)) return null;
  const res = await readNowPlaying(env, user);
  return res.ok ? res.data.track : null;
}

/**
 * GET /api/go?user=NAME&to=song|spotify|youtube|apple|profile|lastfm: sends the visitor to the song on the card. A README's image
 * cannot link to something that changes, but the link around it can point here and be sent on to whatever plays now. Only for
 * users this deployment serves, and never cached, since the song changes.
 */
export async function goResponse(url: URL, env: Env): Promise<Response> {
  const user = url.searchParams.get("user")?.trim() ?? "";
  if (!isValidUser(env, user) || !servesUser(env, user)) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const asked = (url.searchParams.get("to") ?? "").toLowerCase();
  const to = TARGETS.includes(asked as Target) ? (asked as Target) : "song";
  // The Last.fm profile may go by another name than the card's; it is checked against Last.fm's own rule, so only a plain name is ever used.
  const named = url.searchParams.get("lastfm")?.trim() ?? "";
  const lastfmUser = isValidUser({ PROVIDER: "lastfm" }, named) ? named : undefined;
  const track = to === "lastfm" ? null : await cardTrack(user, env).catch(() => null);
  return new Response(null, { status: 302, headers: { Location: destination(user, track, to, providerOf(env), lastfmUser), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
