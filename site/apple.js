// Apple Music lookups, made by the visitor's own browser; the Worker is not involved. Shared by the cassette (preview.js)
// and the share button (share.js), with one cache, so each song is searched for once however many ask.

export const norm = (s) => String(s ?? "").toLowerCase().replace(/\(.*?\)|\[.*?\]| - .*$/g, "").replace(/[^\p{L}\p{N}]+/gu, "");

/** The separate names in an artist credit. A label's "Music" or "Official" on the end is not part of the name. */
const names = (credit) => String(credit ?? "").split(/,|&| feat\.? | ft\.? | x | and /i)
  .map((n) => norm(n.trim().replace(/\s+(music|official)$/i, ""))).filter(Boolean);

const found = new Map();

/** The preview of exactly this song, or null: none is better than someone else's song. A search that fails is not kept. */
export function findPreview(title, artist) {
  const id = `${title}|${artist}`;
  let out = found.get(id);
  if (!out) {
    out = search(title, artist);
    found.set(id, out);
    out.catch(() => found.delete(id));
  }
  return out;
}

async function search(title, artist) {
  const wanted = names(artist), first = artist.split(/,|&| feat\.? | ft\.? | x /i)[0].trim();
  const region = navigator.language?.split("-")[1]?.toUpperCase() || "US";
  for (const country of new Set([region, "US", "IN"])) {
    // No "media=music": asked from an iPhone, Apple answers that with a redirect into its Music app, which fetch cannot follow.
    const q = new URLSearchParams({ term: `${title} ${first}`, entity: "song", limit: "10", country });
    const res = await fetch(`https://itunes.apple.com/search?${q}`);
    if (!res.ok) throw new Error(String(res.status));
    // Whole names only: "Khan" is not "Zaid Khan". Of those that pass, the one sharing most of the credit.
    const [hit] = (await res.json()).results
      .filter((s) => s.previewUrl && norm(s.trackName) === norm(title))
      .map((s) => {
        const theirs = names(s.artistName), shared = theirs.filter((n) => wanted.includes(n)).length;
        return { s, shared, ours: theirs.includes(wanted[0]) || wanted.includes(theirs[0]) };
      })
      .filter((m) => m.ours)
      .sort((a, b) => b.shared - a.shared);
    if (hit) return { url: hit.s.previewUrl, page: hit.s.trackViewUrl, cover: hit.s.artworkUrl100?.replace("100x100bb", "600x600bb") };
  }
  return null;
}
