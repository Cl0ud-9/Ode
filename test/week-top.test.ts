import { afterEach, describe, expect, it, vi } from "vitest";
import { topSongs, weekResponse } from "../src/serve/week.ts";
import type { Env } from "../src/config.ts";

const listen = (title: string, artist: string, at = 1) => ({ title, artist, at });

afterEach(() => vi.unstubAllGlobals());

describe("the week's top songs", () => {
  it("orders songs by plays, one song however its credit is written", () => {
    const out = topSongs([listen("B", "Y"), listen("A", "X, Z"), listen("a", "X"), listen("C", "X feat. Q"), listen("B", "Y"), listen("B", "Y"), listen("D", "W")]);
    expect(out).toEqual([{ title: "B", artist: "Y" }, { title: "A", artist: "X, Z" }, { title: "C", artist: "X feat. Q" }]);
  });

  it("reads once however often it is asked, and counts only the last seven days", async () => {
    const now = Date.UTC(2026, 10, 10, 12);
    const at = (daysAgo: number) => now / 1000 - daysAgo * 86400;
    // Only the reads of the listening history are counted: the cover searches find nothing here.
    vi.stubGlobal("caches", { default: { match: async () => undefined, put: async () => undefined, delete: async () => true } });
    const fetcher = vi.fn(async (input: RequestInfo | URL) => !String(input).includes("listenbrainz.org") ? new Response("no", { status: 404 }) : Response.json({ payload: { listens: [0, 6, 8].map((d) => ({ listened_at: at(d), track_metadata: { artist_name: "A", track_name: `T${d}` } })) } }));
    vi.stubGlobal("fetch", fetcher);
    const env = { TRACKED_USERS: "someone", LISTEN_USER: "someone" } as unknown as Env;
    const [a, b] = await Promise.all([weekResponse(env, now), weekResponse(env, now)]);
    await weekResponse(env, now + 60_000);
    expect(fetcher.mock.calls.filter(([u]) => String(u).includes("listenbrainz.org"))).toHaveLength(1);
    const body = (await a.json()) as { songs: { title: string }[] };
    expect(body.songs.map((x) => x.title)).toEqual(["T0", "T6"]);
    // Nothing about how much or when is given away.
    expect(Object.keys(body).sort()).toEqual(["covers", "songs"]);
    expect(b.status).toBe(200);
  });
});
