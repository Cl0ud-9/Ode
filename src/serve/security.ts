import type { Env } from "../config.ts";

/** Hosts that are this machine or its own network, where `wrangler dev` answers over plain http. */
const LOCAL_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/;

/**
 * The reasons a request is turned away before any work is done for it, or null to serve it. The limit is per caller and
 * generous, since GitHub fetches everyone's README images through a few addresses of its own; it stops one machine from running
 * the card, the lookups behind it and the presence object flat out. It cannot protect the plan's daily request count (a refused
 * request still counts): that takes a custom domain with Cloudflare's firewall in front.
 */
export async function guard(req: Request, env: Env): Promise<Response | null> {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  const url = new URL(req.url);
  if (url.protocol === "http:" && !LOCAL_HOST.test(url.hostname)) return new Response(null, { status: 301, headers: { Location: `https://${url.host}${url.pathname}${url.search}` } });
  const caller = req.headers.get("CF-Connecting-IP");
  if (!env.LIMIT || !caller || url.pathname === "/health") return null;
  // A limiter that fails lets the request through: a missing card is worse than an uncounted one.
  const allowed = await env.LIMIT.limit({ key: caller }).then((r) => r.success, () => true);
  return allowed ? null : new Response("Too many requests", { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
}

/** An SVG answer is a picture: opened on its own it may style itself and show what it carries inside, and nothing else. */
const SVG_POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'none'";

/** The headers every answer of the Worker carries. The website's own are in site/_headers. */
export function harden(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Strict-Transport-Security", "max-age=31536000");
  if (out.headers.get("Content-Type")?.startsWith("image/svg+xml")) out.headers.set("Content-Security-Policy", SVG_POLICY);
  return out;
}
