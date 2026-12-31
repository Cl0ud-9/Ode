// Words that arrive as they are read: headings, the reading light, the counting numbers and the footer's halftone name.

import { calm } from "../calm.js";
import { $, reduced } from "./context.js";

/** Splits the story paragraph into words, so each can be lit on its own. */
export function splitWords(el) {
  const words = el.textContent.trim().split(/\s+/);
  el.textContent = "";
  words.forEach((w, i) => {
    const span = document.createElement("span");
    span.className = "w";
    span.textContent = w;
    el.append(span, i < words.length - 1 ? " " : "");
  });
}

/** Lights the story's words in reading order as the page is scrolled. The page moves as it always does; the light follows the
    scroll with a short ease, so a mouse wheel's jumps sweep through the words one by one. */
export function readingLight(el) {
  if (reduced) return;
  const words = [...el.querySelectorAll(".w")];
  const EDGE = 2; // how many words are part-lit at the leading edge
  const EASE_MS = 140;
  let shown = 0, frame = 0, last = 0, near = !("IntersectionObserver" in window);
  const written = [];
  // Every new shade repaints a whole paragraph of very large type. A phone gets a few shades a word, not one a frame.
  const fine = matchMedia("(pointer: coarse)").matches ? (v) => Math.round(v * 3) / 3 : (v) => v;
  // From nothing lit with the paragraph's top low on the screen, to all lit by the time it is a fifth of the way down, while
  // the whole of it is still comfortably in view.
  const target = () => Math.min(1, Math.max(0, (0.85 - el.getBoundingClientRect().top / innerHeight) / 0.65)) * (words.length + EDGE);
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const paint = () => words.forEach((w, i) => {
    // The glow rises as the light enters the word (nothing before that) and fades more slowly behind it.
    const past = shown - i - 1;
    const lit = fine(clamp((shown - i) / EDGE)).toFixed(3), hot = fine(clamp(past < 0 ? 1 + past : 1 - past / 1.6)).toFixed(3);
    if (written[i] === `${lit} ${hot}`) return;
    written[i] = `${lit} ${hot}`;
    w.style.setProperty("--lit", lit);
    w.style.setProperty("--hot", hot);
    w.classList.toggle("hot", hot > 0);
  });
  const step = (now) => {
    const goal = target(), dt = Math.min(64, now - last);
    last = now;
    shown += (goal - shown) * (1 - Math.exp(-dt / EASE_MS));
    const settled = Math.abs(goal - shown) < 0.02;
    if (settled) shown = goal;
    paint();
    frame = settled ? 0 : requestAnimationFrame(step);
  };
  const wake = () => { if (frame || !near) return; last = performance.now(); frame = requestAnimationFrame(step); };
  el.classList.add("reading");
  shown = target();
  paint();
  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", wake, { passive: true });
  // Far from it, its place on the page is not asked for: asking lays out a section the browser was leaving alone.
  if ("IntersectionObserver" in window) new IntersectionObserver((reports) => { const e = reports[reports.length - 1]; near = e.isIntersecting; if (near) wake(); }, { rootMargin: "100% 0px" }).observe(el);
}

/** Splits a heading into words that rise into view from behind a mask, one after another, when it is first seen.
    Screen readers keep the plain heading through its label. */
export function splitHeading(h) {
  const label = h.textContent.trim().replace(/\s+/g, " ");
  // (A word inside <em> keeps the accent it had.)
  const words = [...h.childNodes].flatMap((node) => node.textContent.split(/\s+/).filter(Boolean).map((text) => ({ text, accent: node.nodeName === "EM" })));
  h.setAttribute("aria-label", label);
  h.textContent = "";
  words.forEach(({ text, accent }, i) => {
    const outer = document.createElement("span");
    outer.className = "hw";
    outer.setAttribute("aria-hidden", "true");
    const inner = document.createElement("span");
    inner.style.setProperty("--i", String(i));
    inner.textContent = text;
    if (accent) inner.className = "accent";
    outer.append(inner);
    h.append(outer, i < words.length - 1 ? " " : "");
  });
}

/** The "5s" counts up the first time it is seen. */
export function countUp() {
  const el = $("five");
  if (reduced || !("IntersectionObserver" in window)) return;
  el.textContent = "0";
  const io = new IntersectionObserver((reports) => {
    if (!reports.some((r) => r.isIntersecting)) return;
    io.disconnect();
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 1100), ease = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(5 * ease));
      if (k < 1) requestAnimationFrame(step);
    };
    setTimeout(() => requestAnimationFrame(step), 350);
  }, { threshold: 0.6 });
  io.observe(el);
}

/** The footer wordmark in halftone dots (halftone.js). It waits for the face, so the dots are set in the real letters;
    without a canvas, or if anything fails, the plain wordmark stays. */
export function halftoneMark() {
  const stage = $("foot-mark"), canvas = stage?.querySelector("canvas");
  if (!canvas?.getContext) return;
  const start = async () => {
    try {
      await document.fonts?.load('800 expanded 100px "Google Sans Flex"').catch(() => {});
      const { halftone } = await import("../halftone.js");
      // The plain wordmark stays until the dots are on the canvas, so there is never a moment with neither.
      await halftone({ stage, canvas, word: "Ode", reduced }).ready;
      stage.classList.add("on");
    } catch (e) {
      console.warn("Ode: halftone wordmark unavailable", e);
    }
  };
  // Building the word takes some work. Once the visitor has started to scroll, it is done at their first pause, so it is
  // finished before the footer is reached; a page that is only looked at builds nothing. Getting close to the footer
  // first (a link, a jump, one long scroll) starts it at once.
  let started = false, io = null;
  const go = () => {
    if (started) return;
    started = true;
    io?.disconnect();
    start();
  };
  const atRest = () => { removeEventListener("scroll", atRest); calm(900).then(go); };
  addEventListener("scroll", atRest, { passive: true });
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver((reports) => reports.some((r) => r.isIntersecting) && go(), { rootMargin: "900px 0px" });
    io.observe(stage);
  }
  // The script itself is fetched ahead, at idle, so starting it is quick.
  if ("requestIdleCallback" in window) requestIdleCallback(() => import("../halftone.js").catch(() => {}), { timeout: 8000 });
}
