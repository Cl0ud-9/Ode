import * as lastfm from "./lastfm.ts";
import * as listenbrainz from "./listenbrainz.ts";
import type { Track } from "./model.ts";
import { refreshWeek, refreshWeekListenBrainz, type DayCounts, type WeekStats } from "./week.ts";

/** Where the listening comes from. ListenBrainz needs no key; Last.fm needs the owner's key (and, since 1 Dec 2026, Last.fm Pro). */
export type Provider = "lastfm" | "listenbrainz";

export interface ProviderEnv {
  /** "lastfm" or "listenbrainz". Unset: Last.fm when a key is set (existing deployments keep working), else ListenBrainz. */
  PROVIDER?: string;
  LASTFM_API_KEY?: string;
}

export function providerOf(env: ProviderEnv): Provider {
  const named = env.PROVIDER?.trim().toLowerCase();
  if (named === "lastfm" || named === "listenbrainz") return named;
  return env.LASTFM_API_KEY?.trim() ? "lastfm" : "listenbrainz";
}

export const providerName = (env: ProviderEnv): string => (providerOf(env) === "lastfm" ? "Last.fm" : "ListenBrainz");

/** Whether the provider can be read at all: ListenBrainz always; Last.fm only with its key. */
export const providerReady = (env: ProviderEnv): boolean => providerOf(env) === "listenbrainz" || !!env.LASTFM_API_KEY?.trim();

/** Whether this is a username the provider could have: it also keeps odd text out of URLs, logs and cache keys. */
export const isValidUser = (env: ProviderEnv, user: string): boolean =>
  (providerOf(env) === "lastfm" ? lastfm.USERNAME_RE : listenbrainz.USERNAME_RE).test(user);

/** What is playing for a user, or why not. Last.fm without its key is an upstream failure; callers check providerReady first. */
export function readNowPlaying(env: ProviderEnv, user: string, fetcher: typeof fetch = fetch): Promise<lastfm.SourceResult> {
  if (providerOf(env) === "listenbrainz") return listenbrainz.fetchNowPlaying(user, fetcher);
  const key = env.LASTFM_API_KEY?.trim();
  return key ? lastfm.fetchNowPlaying(user, key, fetcher) : Promise.resolve({ ok: false, reason: "upstream" });
}

/**
 * The listener's newest plays as tracks, newest first, or null when they could not be read or the provider cannot say. Only
 * ListenBrainz is read for this; the strip of recent plays is not drawn for Last.fm.
 */
export function readRecent(env: ProviderEnv, user: string, count: number, fetcher: typeof fetch = fetch): Promise<Track[] | null> {
  return providerOf(env) === "listenbrainz" ? listenbrainz.fetchRecentTracks(user, count, fetcher) : Promise.resolve(null);
}

/** Where a presence object keeps its day counts and week: apart for each provider, so counts from two services are never mixed. */
export const weekKeys = (env: ProviderEnv): { days: string; week: string } =>
  providerOf(env) === "lastfm" ? { days: "days", week: "week" } : { days: "days:listenbrainz", week: "week:listenbrainz" };

/** The listener's week from the provider in use, or null when it could not be worked out (the caller keeps what it had). */
export function refreshWeekFor(env: ProviderEnv, kept: DayCounts, user: string, tz: string, nowMs: number, fetcher: typeof fetch = fetch): Promise<{ days: DayCounts; week: WeekStats } | null> {
  if (providerOf(env) === "listenbrainz") return refreshWeekListenBrainz(kept, user, tz, nowMs, fetcher);
  const key = env.LASTFM_API_KEY?.trim();
  return key ? refreshWeek(kept, user, key, tz, nowMs, fetcher) : Promise.resolve(null);
}
