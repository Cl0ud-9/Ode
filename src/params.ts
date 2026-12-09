import { USERNAME_RE } from "./lastfm.ts";
import { DEMOS, type Demo } from "./demo.ts";
import { MAX_RECENT } from "./recent.ts";
import { MODES, STYLES, THEMES, type CardOptions, type Mode, type Style, type Theme } from "./model.ts";

export interface Params {
  user: string | null;
  /** True when a user was given but is not a valid username for the provider. */
  invalidUser: boolean;
  demo: Demo | null;
  /** Use the artist's latest cover when the track itself has none. Off unless `fallback=artist`. */
  artistCover: boolean;
  opts: CardOptions;
}

const pick = <T extends string>(allowed: readonly T[], v: string | null, fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

/** `isUser` says whether a name is valid for the deployment's provider (see isValidUser); Last.fm's rule when not given. */
export function parseParams(url: URL, isUser: (name: string) => boolean = (n) => USERNAME_RE.test(n)): Params {
  const q = url.searchParams;
  const rawUser = q.get("user")?.trim() ?? "";
  const user = isUser(rawUser) ? rawUser : null;
  const demoRaw = q.get("demo");
  const still = ["1", "true", "yes"].includes((q.get("still") ?? "").toLowerCase());
  return {
    user,
    invalidUser: rawUser !== "" && user === null,
    demo: DEMOS.includes(demoRaw as Demo) ? (demoRaw as Demo) : null,
    artistCover: (q.get("fallback") ?? "").toLowerCase() === "artist",
    opts: {
      theme: pick<Theme>(THEMES, q.get("theme"), "expressive"),
      mode: pick<Mode>(MODES, q.get("mode"), "auto"),
      still,
      clearCorners: (q.get("corners") ?? "").toLowerCase() === "clear",
      style: pick<Style>(STYLES, (q.get("scheme") ?? "").toLowerCase(), "content"),
      recent: Math.min(MAX_RECENT, Math.max(0, Math.floor(Number(q.get("recent"))) || 0)),
    },
  };
}

/** Normalised cache key: only recognised params, in a fixed order, so `?x=1` cannot bust the cache. */
export function cacheKey(origin: string, p: Params): string {
  const id = p.demo ? `demo-${p.demo}` : `u-${(p.user ?? "").toLowerCase()}`;
  return `${origin}/__cache/${id}/${p.opts.theme}/${p.opts.mode}/${p.opts.still ? "still" : "live"}/${p.artistCover ? "ac" : "noac"}/${p.opts.clearCorners ? "clear" : "gh"}/${p.opts.style ?? "content"}${p.demo ? `/r${p.opts.recent ?? 0}` : ""}`;
}
