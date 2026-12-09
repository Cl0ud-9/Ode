import { isTracked, trackedUsers, type Env } from "../config.ts";
import { esc, fit, textEm } from "../util.ts";
import { presenceSnapshot } from "./presence.ts";
import { isValidUser, providerReady } from "../source.ts";

const FONT = 11;
const PAD = 8;
const H = 20;
/** The longest message, so a long title cannot make a badge wider than a README line. */
const MAX_MESSAGE_PX = 300;

const GREEN = "#2e9e4f";
const GREY = "#6b7280";
const LABEL = "#3b3f46";

/** A small shields-style badge: a dark label and a coloured message. Text is measured with the same conservative table as the card. */
export function badgeSvg(label: string, message: string, color: string): string {
  const msg = fit(message, MAX_MESSAGE_PX, FONT);
  const lw = Math.ceil(textEm(label, false, true) * FONT) + PAD * 2;
  const mw = Math.ceil(textEm(msg) * FONT) + PAD * 2;
  const w = lw + mw;
  const text = `${esc(label)}: ${esc(msg)}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}" role="img" aria-label="${text}">` +
    `<title>${text}</title>` +
    `<clipPath id="r"><rect width="${w}" height="${H}" rx="4"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${lw}" height="${H}" fill="${LABEL}"/><rect x="${lw}" width="${mw}" height="${H}" fill="${color}"/></g>` +
    `<g fill="#fff" font-family="Verdana,DejaVu Sans,Geneva,sans-serif" font-size="${FONT}" text-anchor="middle">` +
    `<text x="${lw / 2}" y="14" font-weight="bold">${esc(label)}</text><text x="${lw + mw / 2}" y="14">${esc(msg)}</text></g></svg>`
  );
}

const svg = (body: string, status = 200, maxAge = 60) =>
  new Response(body, { status, headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}` } });

/**
 * GET /api/badge?user=: "now playing: Artist – Title" (green) or "last played: ..." (grey), for a README line or a profile.
 * Like the cards, it answers only for this deployment's tracked users and costs one in-memory read of their presence object.
 */
export async function badgeResponse(url: URL, env: Env): Promise<Response> {
  const user = url.searchParams.get("user")?.trim() || trackedUsers(env)[0];
  if (!user || !isValidUser(env, user) || !env.PRESENCE || !providerReady(env) || !isTracked(env, user)) return svg(badgeSvg("ode", "not found", GREY), 404, 300);
  try {
    const snap = await presenceSnapshot(env, user);
    const track = snap.ok ? snap.np?.track : null;
    if (!track || !snap.np) return svg(badgeSvg("ode", "nothing yet", GREY), 200, 30);
    const playing = snap.np.status === "playing";
    return svg(badgeSvg(playing ? "now playing" : "last played", `${track.artist} – ${track.title}`, playing ? GREEN : GREY), 200, playing ? 20 : 60);
  } catch {
    return svg(badgeSvg("ode", "unavailable", GREY), 200, 15);
  }
}
