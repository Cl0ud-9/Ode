// "Share" beside the line that names the song: a phone opens its own share sheet, anything else copies the link. The link is
// the song's Apple Music page, or a search for it there when Apple's catalogue has no exact match.

import { findPreview } from "./preview.js";

const APPLE = /^https:\/\/([a-z0-9-]+\.)*apple\.com\//i;
const search = (s) => `https://music.apple.com/search?term=${encodeURIComponent(`${s.artist} ${s.title}`)}`;

export function shareButton(button) {
  const label = button.querySelector("span");
  let song = null, url = "", reset = 0, ahead = 0;
  // Every tap answers at once: the bubble squashes and pops, and strokes fly out of it.
  const zap = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !button.animate) return;
    button.animate([{ scale: "0.82" }, { scale: "1.14", offset: 0.55 }, { scale: "1" }], { duration: 380, easing: "ease-out" });
    // Laid on the page round the button, not inside it: in it they would be given the bubble's shadows too.
    const at = button.getBoundingClientRect();
    for (let i = 0; i < 8; i++) {
      const stroke = document.createElement("i");
      stroke.className = "zap";
      stroke.setAttribute("aria-hidden", "true");
      stroke.style.cssText = `left:${at.left + at.width / 2}px;top:${at.top + at.height / 2}px`;
      document.body.append(stroke);
      const turn = `rotate(${i * 45 + 22}deg)`;
      stroke.animate([{ transform: `${turn} translateY(-18px) scaleY(0.4)` }, { transform: `${turn} translateY(-32px) scaleY(1)`, offset: 0.6 }, { transform: `${turn} translateY(-40px) scaleY(0)` }], { duration: 420, easing: "ease-out" })
        .finished.finally(() => stroke.remove());
    }
  };
  const say = (words) => {
    label.textContent = words;
    clearTimeout(reset);
    reset = setTimeout(() => (label.textContent = "Share"), 1800);
  };
  button.addEventListener("click", async () => {
    if (!song) return;
    zap();
    // Nothing is waited for before sharing: a phone only allows it straight from the tap.
    const link = url || search(song);
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: song.title, text: `${song.title} · ${song.artist}`, url: link });
        return;
      } catch (e) {
        if (e.name === "AbortError") return; // closed without sharing
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      say("Copied!");
    } catch {
      say("Couldn't copy");
    }
  });
  return {
    /** The song now named on the page; `null` hides the button. Its link is looked up a moment later, ready for the tap. */
    song(next) {
      if (next?.title === song?.title && next?.artist === song?.artist) return;
      song = next;
      url = "";
      button.hidden = !next;
      clearTimeout(ahead);
      if (!next) return;
      ahead = setTimeout(async () => {
        const hit = await findPreview(next.title, next.artist).catch(() => null);
        if (next === song && APPLE.test(hit?.page ?? "")) url = hit.page;
      }, 2500);
    },
  };
}
