// The website as it is in site/, with its real headers, and a stand-in for the Worker that a test can steer. Nothing here
// reaches the internet. One is started for each test worker, so tests never share what they set up.

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = resolve(fileURLToPath(new URL("../site", import.meta.url)));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".txt": "text/plain" };
/** A one-pixel cover, as the card carries its own. */
export const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EBAAUAAf8o3W6tAAAAAElFTkSuQmCC";

export const DEFAULTS = () => ({
  kind: "playing", title: "Saajna", artist: "Gravero", key: "a",
  recent: [{ title: "Alfaaz", artist: "Hamza Malik" }, { title: "Riptide", artist: "The Chainsmokers" }],
  week: { streak: 57, songs: [{ title: "Saajna", artist: "Gravero", art: 0 }, { title: "Alfaaz", artist: "Hamza Malik", art: 0 }, { title: "Riptide", artist: "The Chainsmokers" }], covers: [PIXEL] },
  weekStatus: 200,
});

/** The security headers Cloudflare is told to send (site/_headers), so a test fails on anything the policy would block. */
async function siteHeaders() {
  const block = (await readFile(join(SITE, "_headers"), "utf8")).split(/\r?\n(?=\S)/).find((part) => part.startsWith("/*")) ?? "";
  return Object.fromEntries(block.split(/\r?\n/).slice(1).filter((l) => l.includes(":")).map((l) => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim()]));
}

export async function startServer() {
  const headers = await siteHeaders();
  let scene = DEFAULTS(), hits = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://local");
    const send = (status, type, body, extra = {}) => { res.writeHead(status, { ...headers, "Content-Type": type, ...extra }); res.end(req.method === "HEAD" ? undefined : body); };
    const json = (status, body) => send(status, "application/json", JSON.stringify(body), { "Cache-Control": "no-store" });
    if (url.pathname.startsWith("/api/")) hits.push({ method: req.method, path: url.pathname, query: url.search });
    if (url.pathname === "/api/key") return send(204, "text/plain", "", { "Cache-Control": "no-store", "X-Ode-State": scene.kind, "X-Ode-Key": scene.key, "X-Ode-Poll": "4000" });
    if (url.pathname === "/api/theme") {
      const { kind, title, artist, key, recent } = scene;
      return json(200, { user: "tester", kind, ...(title ? { title, artist, album: "" } : {}), ...(recent.length ? { recent } : {}), key, palette: scene.palette ?? { light: {}, dark: {} } });
    }
    if (url.pathname === "/api/week") return json(scene.weekStatus, scene.week);
    if (url.pathname === "/api/now") {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="150"><rect width="480" height="150" fill="#333"/><image href="${PIXEL}" width="100" height="100"/></svg>`;
      // As the Worker sends it (serve/http.ts): never fresh, so anything that fetches it anew shows up in the hits.
      return send(200, "image/svg+xml", svg, { "Cache-Control": "max-age=0, s-maxage=1, must-revalidate" });
    }
    const file = resolve(SITE, `.${url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname)}`);
    if (!file.startsWith(SITE + sep)) return send(404, "text/plain", "Not found");
    try {
      let body = await readFile(file);
      // As the Worker does (serve/page.ts): the home page arrives marked with its owner, showing the owner's card.
      if (extname(file) === ".html") {
        body = String(body)
          .replace("<html ", `<html data-owner="tester" data-key="${scene.key}" `)
          .replaceAll('src="/api/now?demo=playing&corners=clear"', `src="/api/now?user=tester&corners=clear&k=${scene.key}"`);
      }
      return send(200, TYPES[extname(file)] ?? "application/octet-stream", body, { "Cache-Control": "no-cache" });
    } catch { return send(404, "text/plain", "Not found"); }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    reset() { scene = DEFAULTS(); hits = []; },
    set(changes) { Object.assign(scene, changes); },
    hits: (path) => hits.filter((h) => !path || h.path === path),
    clearHits() { hits = []; },
    close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }),
  };
}
