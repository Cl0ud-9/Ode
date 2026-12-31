// "On repeat": the three songs the owner has played most this week, among a few comic bubbles. No counts are shown, or sent.
// A tap on a cover sends a note flying to the cassette, which plays it. The section stays hidden when there is nothing to show
// (the demo, a Last.fm deployment, a quiet week). Song and artist names are only ever set as text.

import { calm } from "./calm.js";

const COVER = /^https:\/\/[a-z0-9.-]+\.mzstatic\.com\//i;
const INVITE = "Tap one to play!";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A note leaves the cover, arcs over and drops into the cassette. One small element, moved by the compositor. */
function fly(from, to, player) {
  const x = from.left + from.width / 2, y = from.top + from.height / 2;
  const dx = to.left + to.width / 2 - x, dy = to.top + to.height / 2 - y;
  const note = el("span", "week-flying", "\u266a");
  note.setAttribute("aria-hidden", "true");
  note.style.left = `${x}px`;
  note.style.top = `${y}px`;
  document.body.append(note);
  const lift = Math.min(160, 60 + Math.abs(dx) * 0.2);
  note.animate([
    { translate: "0 0", scale: "0.3", rotate: "-30deg" },
    { translate: `${dx * 0.45}px ${Math.min(0, dy) - lift}px`, scale: "1.3", rotate: "12deg", offset: 0.45 },
    { translate: `${dx}px ${dy}px`, scale: "0.45", rotate: "40deg" },
  ], { duration: 620, easing: "cubic-bezier(0.4, 0.1, 0.5, 1)" }).finished.finally(() => { note.remove(); player.catch(); });
}

export async function week(section, player, again = true) {
  const res = await fetch("/api/week");
  // One more try, for a read that failed on the way.
  if (res.status === 503 && again) setTimeout(() => week(section, player, false).catch(() => {}), 65_000);
  if (!res.ok) return;
  const data = await res.json();
  if (!data.songs?.length) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const covers = [];
  data.songs.forEach((song, i) => {
    const item = el("li"), art = el("button", "week-art"), title = el("p", "week-title", song.title), by = el("p", "week-by", song.artist);
    const track = { title: song.title, artist: song.artist, week: true };
    art.type = "button";
    art.setAttribute("aria-label", `Play a preview of ${song.title} by ${song.artist}`);
    art.setAttribute("aria-pressed", "false");
    art.append(el("span", "week-note", "\u266a"), el("b", "week-rank", String(i + 1)), el("span", "week-go"));
    art.addEventListener("click", () => {
      const stopping = art.getAttribute("aria-pressed") === "true";
      // Both places are read before anything is written, so that the page is laid out once, not twice.
      const from = art.getBoundingClientRect(), to = player.place();
      player.choose(track); // first, while this is still the tap
      if (still) return;
      art.animate?.([{ scale: "0.9" }, { scale: "1.05", offset: 0.55 }, { scale: "1" }], { duration: 320, easing: "ease-out" });
      if (!stopping) fly(from, to, player);
    });
    title.title = song.title;
    by.title = song.artist;
    item.append(art, title, by);
    section.querySelector(".week-songs").append(item);
    covers.push([art, track, data.covers?.[song.art]]);
  });

  const invite = section.querySelector(".week-loop");
  invite.textContent = INVITE;
  player.watch((playing) => {
    let any = false;
    for (const [art, track] of covers) {
      const on = !!playing?.week && playing.title === track.title && playing.artist === track.artist;
      any ||= on;
      art.setAttribute("aria-pressed", String(on));
    }
    const words = any ? "Now spinning!" : INVITE;
    if (invite.textContent === words) return;
    invite.textContent = words;
    if (!still) invite.animate?.([{ scale: "0.86" }, { scale: "1.1", offset: 0.6 }, { scale: "1" }], { duration: 320, easing: "ease-out" });
  });

  const streak = section.querySelector(".week-streak");
  if (data.streak > 1) {
    streak.textContent = `${data.streak} day streak!`;
    streak.hidden = false;
  }
  // Each bubble lands a little differently every visit.
  for (const bubble of section.querySelectorAll(".shout")) bubble.style.setProperty("--tilt", `${(Math.random() * 6 - 3).toFixed(1)}deg`);
  section.hidden = false;

  // Covers and previews are looked for only once the section is near.
  const load = async () => {
    calm(300).then(() => player.warm());
    for (const [art, track, own] of covers) {
      // Apple's copy of the cover is the sharper one; the card's own find stands in when Apple has none.
      const hit = await player.lookup(track).catch(() => undefined);
      // No preview there is: the cover is only a picture. (A failed search leaves it to be tried on the tap.)
      if (hit === null) art.disabled = true;
      else art.classList.add("playable");
      const src = hit?.cover?.replace("600x600bb", "300x300bb");
      const best = src && COVER.test(src) ? src : own;
      if (!best) continue;
      const img = el("img");
      img.alt = "";
      img.draggable = false;
      img.src = best;
      img.decode().then(() => art.prepend(img), () => {});
    }
  };
  if (!("IntersectionObserver" in window)) return load();
  const near = new IntersectionObserver((reports) => { if (reports.some((r) => r.isIntersecting)) { near.disconnect(); load(); } }, { rootMargin: "700px 0px" });
  near.observe(section);
  // The invitation hops once it is properly in view.
  const seen = new IntersectionObserver((reports) => { if (reports.some((r) => r.isIntersecting)) { seen.disconnect(); invite.classList.add("hop"); } }, { threshold: 1 });
  seen.observe(invite);
}
