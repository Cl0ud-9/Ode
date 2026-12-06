import { describe, expect, it } from "vitest";
import { fetchListenTimes } from "../src/listenbrainz.ts";
import { refreshWeekFor, weekKeys } from "../src/source.ts";
import { addDays, dayStart, localDay, refreshWeekListenBrainz, MAX_LOOKBACK } from "../src/week.ts";

const IST = "Asia/Kolkata";
/** 2026-11-02, 10:00 in India. */
const NOW = Date.UTC(2026, 10, 2, 4, 30);
const TODAY = "2026-11-02";

/** A ListenBrainz that serves these listen times the way it was measured to: newest first, 1000 a page, `max_ts` leaving out that second. */
function listenBrainz(times: number[], opts: { fail?: (call: number) => Response | null } = {}) {
  const sorted = [...times].sort((a, b) => b - a);
  const urls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    const failed = opts.fail?.(urls.length);
    if (failed) return failed;
    const max = new URL(String(input)).searchParams.get("max_ts");
    const page = sorted.filter((t) => max === null || t < Number(max)).slice(0, 1000);
    return Response.json({ payload: { count: page.length, listens: page.map((t) => ({ listened_at: t, track_metadata: { artist_name: "A", track_name: "T" } })), user_id: "u" } });
  }) as typeof fetch;
  return { fetcher, urls };
}

/** `n` listens spread over the listener's day, starting at the given local time of day. */
const onDay = (day: string, n: number, tz = IST, atSeconds = 3600) => Array.from({ length: n }, (_, i) => dayStart(day, tz) + atSeconds + i);
const daily = (from: number, to: number, perDay = 1) => Array.from({ length: to - from + 1 }, (_, i) => onDay(addDays(TODAY, -(from + i)), perDay)).flat();

const week = async (times: number[], kept = {}, tz = IST, now = NOW) => {
  const lb = listenBrainz(times);
  return { out: await refreshWeekListenBrainz(kept, "u", tz, now, lb.fetcher), ...lb };
};

describe("the week from ListenBrainz listens", () => {
  it("counts listens into the listener's own days, not UTC's", async () => {
    // 23:59:59 and 00:00:00 in India are on either side of midnight, though UTC puts both on the same day (18:29:59 and 18:30:00).
    const before = dayStart(TODAY, IST) - 1;
    const after = dayStart(TODAY, IST);
    const { out } = await week([before, before - 60, after, after + 5, after + 10]);
    expect(out?.week.bars.slice(-2)).toEqual([2, 3]);
    expect(out?.days[TODAY]).toBe(3);
    expect(out?.days[addDays(TODAY, -1)]).toBe(2);
    expect(localDay(before * 1000, "UTC")).toBe(localDay(after * 1000, "UTC")); // the trap this guards against
  });

  it("makes a week of seven bars, oldest first, with the total and the streak", async () => {
    const { out } = await week([...onDay(TODAY, 2), ...onDay(addDays(TODAY, -1), 3), ...onDay(addDays(TODAY, -3), 4)]);
    expect(out?.week).toMatchObject({ bars: [0, 0, 0, 4, 0, 3, 2], total: 9, streak: 2, day: TODAY, at: NOW });
  });

  it("answers an empty account with a flat week and one call", async () => {
    const { out, urls } = await week([]);
    expect(out?.week).toMatchObject({ bars: [0, 0, 0, 0, 0, 0, 0], total: 0, streak: 0 });
    expect(urls).toHaveLength(1);
    expect(urls[0]).toBe("https://api.listenbrainz.org/1/user/u/listens?count=1000");
  });

  it("starts the streak from yesterday while today has no listen yet", async () => {
    const { out } = await week(daily(1, 5));
    expect(out?.week.bars[6]).toBe(0);
    expect(out?.week.streak).toBe(5);
  });

  it("stops the streak at a day without a listen", async () => {
    const { out } = await week([...daily(0, 1), ...daily(3, 20)]);
    expect(out?.week.streak).toBe(2);
  });

  it("follows a long streak back past the week, up to the lookback limit", async () => {
    const { out } = await week(daily(0, 150));
    expect(out?.week.streak).toBe(MAX_LOOKBACK);
    expect(out?.week.bars).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it("walks back through pages without losing or doubling a listen at a page edge", async () => {
    // 2,500 listens in the last six days: three pages. The boundaries fall mid-day.
    const times = daily(0, 5, 417);
    expect(times).toHaveLength(2502);
    const { out, urls } = await week(times);
    expect(out?.week.bars).toEqual([0, 417, 417, 417, 417, 417, 417]);
    expect(out?.week.total).toBe(2502);
    expect(urls).toHaveLength(3);
    // each page continues from just under the oldest listen of the one before
    const sorted = [...times].sort((a, b) => b - a);
    expect(urls[1]).toBe(`https://api.listenbrainz.org/1/user/u/listens?count=1000&max_ts=${sorted[999]}`);
    expect(urls[2]).toBe(`https://api.listenbrainz.org/1/user/u/listens?count=1000&max_ts=${sorted[1999]}`);
  });

  it("reads back only as far as it must when the older days are already kept", async () => {
    // a kept streak of ten days, ended by a day known to be empty: nothing older can change the streak
    const kept = { ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [addDays(TODAY, -(i + 1)), 5 + i])), [addDays(TODAY, -11)]: 0 };
    // lots of listens on every day, but only today and yesterday are asked about; a kept streak needs nothing older
    const { out, urls } = await week(daily(0, 20, 600), kept);
    expect(urls).toHaveLength(2); // 1,200 listens for today and yesterday: two pages, not twenty
    expect(out?.days[TODAY]).toBe(600);
    expect(out?.days[addDays(TODAY, -1)]).toBe(600); // yesterday is asked again: a play can still land on it
    expect(out?.days[addDays(TODAY, -2)]).toBe(600); // a day the pages ran fully past is settled again, from what was seen
    expect(out?.days[addDays(TODAY, -5)]).toBe(9); // a day they never reached keeps its kept count
  });

  it("keeps the days it has settled, and none that are cut off mid-way", async () => {
    const { out } = await week(daily(0, 5, 417));
    for (let i = 0; i <= 5; i++) expect(out?.days[addDays(TODAY, -i)]).toBe(417);
    expect(Object.keys(out?.days ?? {}).every((d) => d <= TODAY)).toBe(true);
  });

  it("counts a listen dated after today for no day it shows", async () => {
    const tomorrow = dayStart(addDays(TODAY, 1), IST) + 60;
    const { out } = await week([tomorrow, ...onDay(TODAY, 2)]);
    expect(out?.week.bars[6]).toBe(2);
    expect(Object.keys(out?.days ?? {})).not.toContain(addDays(TODAY, 1));
  });

  it("puts a listener's days right across a clock change, a 25-hour day", async () => {
    const ny = "America/New_York";
    const day = "2026-11-01"; // clocks go back
    const noon = Date.UTC(2026, 10, 2, 17, 0); // 12:00 on 2 November in New York
    const times = [dayStart(day, ny), dayStart(day, ny) + 3600 * 24, dayStart(addDays(day, 1), ny) - 1]; // first second, 24 h in, and the last second
    const { out } = await week(times, {}, ny, noon);
    expect(out?.days[day]).toBe(3);
    expect(out?.days["2026-11-02"]).toBe(0);
  });
});

describe("when ListenBrainz cannot be read", () => {
  it("gives up, so the card keeps the week it had, for a failed page, a bot check or a wrong answer", async () => {
    const bad: Array<(n: number) => Response | null> = [
      () => new Response("", { status: 503 }),
      () => new Response("", { status: 429 }),
      () => new Response("<!DOCTYPE html><title>Verifying your browser</title>", { status: 200 }),
      () => Response.json({ payload: {} }),
      () => Response.json({ payload: { listens: [{ listened_at: "soon" }] } }),
      () => Response.json({ payload: { listens: [{ listened_at: 5 }, { listened_at: 9 }] } }), // not newest first
    ];
    for (const fail of bad) {
      const lb = listenBrainz([], { fail });
      expect(await refreshWeekListenBrainz({}, "u", IST, NOW, lb.fetcher)).toBeNull();
    }
  });

  it("gives up when a later page fails", async () => {
    const lb = listenBrainz(daily(0, 5, 417), { fail: (n) => (n === 2 ? new Response("", { status: 500 }) : null) });
    expect(await refreshWeekListenBrainz({}, "u", IST, NOW, lb.fetcher)).toBeNull();
    expect(lb.urls).toHaveLength(2);
  });

  it("gives up when the week is out of reach within the page budget", async () => {
    const lb = listenBrainz(daily(0, 5, 417));
    expect(await refreshWeekListenBrainz({}, "u", IST, NOW, lb.fetcher, 2)).toBeNull();
    expect(lb.urls).toHaveLength(2);
  });

  it("never loops on a server that keeps giving the same page", async () => {
    let calls = 0;
    const stuck = (async () => (calls++, Response.json({ payload: { listens: Array.from({ length: 1000 }, () => ({ listened_at: dayStart(TODAY, IST) + 5 })) } }))) as typeof fetch;
    expect(await refreshWeekListenBrainz({}, "u", IST, NOW, stuck)).toBeNull();
    expect(calls).toBeLessThanOrEqual(2);
  });
});

describe("fetchListenTimes", () => {
  it("asks for the newest page, then the one before a time, and returns the times", async () => {
    const lb = listenBrainz([30, 20, 10]);
    expect(await fetchListenTimes("a b", null, lb.fetcher)).toEqual({ ok: true, times: [30, 20, 10] });
    expect(await fetchListenTimes("a b", 20, lb.fetcher)).toEqual({ ok: true, times: [10] });
    expect(lb.urls).toEqual(["https://api.listenbrainz.org/1/user/a%20b/listens?count=1000", "https://api.listenbrainz.org/1/user/a%20b/listens?count=1000&max_ts=20"]);
  });

  it("fails on a network error", async () => {
    expect(await fetchListenTimes("u", null, () => Promise.reject(new Error("down")))).toEqual({ ok: false });
  });
});

describe("the provider's week", () => {
  it("keeps each provider's day counts apart", () => {
    expect(weekKeys({ PROVIDER: "lastfm" })).toEqual({ days: "days", week: "week" });
    expect(weekKeys({})).toEqual({ days: "days:listenbrainz", week: "week:listenbrainz" });
  });

  it("reads ListenBrainz without a key, and gives Last.fm nothing without its key", async () => {
    const lb = listenBrainz(onDay(TODAY, 2));
    expect((await refreshWeekFor({}, {}, "u", IST, NOW, lb.fetcher))?.week.total).toBe(2);
    const none = listenBrainz([]);
    expect(await refreshWeekFor({ PROVIDER: "lastfm" }, {}, "u", IST, NOW, none.fetcher)).toBeNull();
    expect(none.urls).toHaveLength(0);
  });
});
