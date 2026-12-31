import { afterEach, describe, expect, it, vi } from "vitest";
import { findPreview, norm } from "../site/apple.js";

const hit = (trackName, artistName, previewUrl = "https://a/p.m4a") => ({ trackName, artistName, previewUrl, trackViewUrl: "https://music.apple.com/x", artworkUrl100: "https://i/100x100bb.jpg" });
const answer = (...results) => vi.fn(async () => Response.json({ results }));
afterEach(() => vi.unstubAllGlobals());

// Each test uses its own title: answers are kept for the life of the module.
describe("Apple Music previews", () => {
  it("takes the song by the same artist, with the larger cover", async () => {
    vi.stubGlobal("fetch", answer(hit("One", "Someone Else"), hit("One", "Gravero")));
    await expect(findPreview("One", "Gravero")).resolves.toMatchObject({ cover: "https://i/600x600bb.jpg" });
  });

  it("never takes someone else's song, or part of a name", async () => {
    vi.stubGlobal("fetch", answer(hit("Two", "Zaid Khan")));
    await expect(findPreview("Two", "Khan")).resolves.toBeNull();
  });

  it("is null for a song with no preview", async () => {
    vi.stubGlobal("fetch", answer({ ...hit("Riptide", "The Chainsmokers"), previewUrl: undefined }));
    await expect(findPreview("Riptide", "The Chainsmokers")).resolves.toBeNull();
  });

  it("searches once however many ask", async () => {
    const fetch = answer(hit("Three", "A"));
    vi.stubGlobal("fetch", fetch);
    await Promise.all([findPreview("Three", "A"), findPreview("Three", "A")]);
    await findPreview("Three", "A");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tries again after a search that failed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 403 })));
    await expect(findPreview("Four", "A")).rejects.toThrow("403");
    vi.stubGlobal("fetch", answer(hit("Four", "A")));
    await expect(findPreview("Four", "A")).resolves.not.toBeNull();
  });

  it("matches titles without their bracketed extras", () => {
    expect(norm("Song (Remastered) [Live] - Single")).toBe("song");
  });
});
