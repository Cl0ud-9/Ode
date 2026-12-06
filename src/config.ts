import type { ArtOptions } from "./art.ts";
import { isValidUser, providerOf, type ProviderEnv } from "./source.ts";
import { hash } from "./util.ts";

export interface Env {
  /** Where the listening is read from: "listenbrainz" (no key needed) or "lastfm". See src/source.ts for the default. */
  PROVIDER?: string;
  LASTFM_API_KEY?: string;
  /** Users (comma-separated) kept warm by presence objects: their cards are served from memory. Wins over LASTFM_USER when set. */
  LISTEN_USER?: string;
  /** The same list under its first name; it is read for any provider, not only Last.fm. */
  LASTFM_USER?: string;
  /** Optional KV namespace. Needed for covers and the stuck-playing guard to persist on workers.dev. */
  ART?: KVNamespace;
  /** Optional Genius client access token: another cover source, with its own quota. */
  GENIUS_TOKEN?: string;
  /** Optional Spotify developer app credentials (both): a cover source with its own quota, for songs the keyless ones lack. */
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  /** Optional YouTube Data API key: a last-resort cover source (official art from "Artist - Topic" uploads). */
  YOUTUBE_API_KEY?: string;
  /** The website's static files (site/), served by Cloudflare (wrangler.toml `assets`). */
  ASSETS?: Fetcher;
  /** Optional presence objects, one per tracked user (see src/presence-do.ts). */
  PRESENCE?: DurableObjectNamespace;
  /**
   * "true" to serve cards for any user of the provider. Off by default: only the tracked users are served, so nobody else can spend
   * this deployment's keys or limits. Everyone else gets a card inviting them to deploy their own.
   */
  OPEN_TO_ALL?: string;
  /** The listener's timezone (an IANA name such as "Asia/Kolkata"), so the week on the idle card follows their days. UTC when unset. */
  TIMEZONE?: string;
  /** This deployment's version (wrangler.toml `version_metadata`): lets presence objects notice new code. */
  CF_VERSION_METADATA?: { id: string };
}

/** The secrets Ode reads. */
export type SecretName = "LASTFM_API_KEY" | "GENIUS_TOKEN" | "YOUTUBE_API_KEY" | "SPOTIFY_CLIENT_ID" | "SPOTIFY_CLIENT_SECRET";
export type Secrets = Partial<Record<SecretName, string>>;
/** What a presence object is configured with: the secrets and the version of the code it runs. */
export type Settings = Secrets & Pick<Env, "CF_VERSION_METADATA" | "TIMEZONE" | "PROVIDER">;
type Tracking = Pick<Env, "LASTFM_USER" | "LISTEN_USER"> & ProviderEnv;

/** A secret as set, minus stray whitespace from pasting; empty counts as unset. */
export const secret = (env: Secrets, name: SecretName): string | undefined => env[name]?.trim() || undefined;

/** Users the presence objects keep warm (LISTEN_USER or LASTFM_USER, comma-separated). Anyone else uses the plain path. */
export function trackedUsers(env: Tracking): string[] {
  return (env.LISTEN_USER?.trim() || env.LASTFM_USER || "").split(",").map((u) => u.trim()).filter((u) => isValidUser(env, u));
}

export const isTracked = (env: Tracking, user: string) => trackedUsers(env).some((u) => u.toLowerCase() === user.toLowerCase());

/** Whether this deployment draws cards for this user: its own tracked users, or anyone when OPEN_TO_ALL is set. */
export const servesUser = (env: Tracking & Pick<Env, "OPEN_TO_ALL">, user: string) =>
  env.OPEN_TO_ALL?.trim().toLowerCase() === "true" || isTracked(env, user);

/** Spotify's two credentials, or undefined unless both are set. */
const spotifyKeys = (env: Secrets): { id: string; secret: string } | undefined => {
  const id = secret(env, "SPOTIFY_CLIENT_ID");
  const key = secret(env, "SPOTIFY_CLIENT_SECRET");
  return id && key ? { id, secret: key } : undefined;
};

/**
 * Which cover sources a card may use. YouTube has a small daily quota that belongs to the owner, so only the
 * owner's tracked users spend it: otherwise anyone could drain it by asking this Worker for random users' cards.
 * The others are free to ask (their limits are per request rate, not per day).
 */
export function coverOptions(env: Secrets & ProviderEnv, opts: { tracked: boolean; artistCover?: boolean }): ArtOptions {
  return {
    // Last.fm's catalogue is a cover source only for a deployment that reads Last.fm: with another provider the key, if one is
    // still set, is not spent on covers.
    lastfmKey: providerOf(env) === "lastfm" ? secret(env, "LASTFM_API_KEY") : undefined,
    geniusToken: secret(env, "GENIUS_TOKEN"),
    spotify: spotifyKeys(env),
    youtubeKey: opts.tracked ? secret(env, "YOUTUBE_API_KEY") : undefined,
    artistCover: opts.artistCover,
  };
}

/** The cover sources a set of options will ask, for the trace: "lastfm+genius+itunes+ytmusic+musicbrainz+youtube". */
export const sourceList = (o: ArtOptions) => [o.lastfmKey ? "lastfm" : "", o.geniusToken ? "genius" : "", o.spotify ? "spotify" : "", "itunes", "ytmusic", "musicbrainz", o.youtubeKey ? "youtube" : ""].filter(Boolean).join("+");

/**
 * A fingerprint of the secrets (a hash, never the values) and the deployed version, so a presence object can tell
 * when either changed. It is created with the settings and code of its day and, kept awake by its own alarm, can
 * run for days: measured, neither `wrangler secret put` nor a deploy restarted it.
 */
export function settingsPrint(env: Settings): string {
  const secrets = (["LASTFM_API_KEY", "GENIUS_TOKEN", "YOUTUBE_API_KEY", "SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"] as const).map((n) => secret(env, n) ?? "");
  return hash([...secrets, env.PROVIDER?.trim() ?? "", env.CF_VERSION_METADATA?.id ?? ""].join("\u0000")).toString(36);
}
