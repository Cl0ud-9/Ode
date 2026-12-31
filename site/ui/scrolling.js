// What the page does while it scrolls: smooth wheel, resting loops, steady layout, ribbons, clean addresses.

import { $, reduced } from "./context.js";

/** The ribbons follow your scrolling: faster as you scroll down, backwards as you scroll up, leaning with the speed, then back
    to their pace. */
export function marqueeVelocity() {
  const ribbons = document.querySelector(".ribbons");
  if (!ribbons?.getAnimations || reduced) return;
  let lastY = scrollY, lastT = performance.now(), rate = 1, target = 1, running = false, shown = !("IntersectionObserver" in window);
  if ("IntersectionObserver" in window) new IntersectionObserver((reports) => (shown = reports[reports.length - 1].isIntersecting), { rootMargin: "20% 0px" }).observe(ribbons);
  // The whole band is leaned, not each word, and the animations are asked for once: either, done on every frame of a
  // scroll, has the browser work the styles out again.
  const bands = [...ribbons.querySelectorAll(".marquee")];
  let slides = null, leaned = "", sent = 1, sentAt = 0;
  // A phone can't afford a new speed and lean on every frame of a swipe (most of its frames came late). There they are
  // sent a few times a second, in half steps, and the lean eases between them by itself (styles.css).
  const touch = matchMedia("(pointer: coarse)").matches;
  const apply = () => {
    const next = touch ? Math.round(rate * 2) / 2 : rate;
    if (touch) {
      const now = performance.now();
      if (next === sent || (next !== 1 && now - sentAt < 160)) return;
      sentAt = now;
    }
    sent = next;
    slides ??= bands.flatMap((band) => band.querySelector(".marquee-track").getAnimations());
    for (const anim of slides) anim.playbackRate = next;
    const lean = next === 1 ? "" : `skewX(${((1 - next) * 2).toFixed(1)}deg)`;
    if (lean === leaned) return;
    leaned = lean;
    for (const band of bands) band.style.transform = lean;
  };
  const tick = () => {
    rate += (target - rate) * 0.1;
    target += (1 - target) * 0.05;
    const settled = Math.abs(rate - 1) <= 0.01 && Math.abs(target - 1) <= 0.01;
    if (settled) rate = 1;
    apply();
    if (!settled) requestAnimationFrame(tick);
    else running = false;
  };
  addEventListener("scroll", () => {
    const now = performance.now(), v = (scrollY - lastY) / Math.max(16, now - lastT);
    lastY = scrollY;
    lastT = now;
    target = Math.max(-5, Math.min(7, 1 + v * 5));
    if (!running && shown) { running = true; requestAnimationFrame(tick); }
  }, { passive: true });
}

/* In-page links scroll without writing "#section" into the address, so a link copied from anywhere on the page is
   the plain page. An address that arrives with a section still lands on it, and drops it once you are back at the top.
   New-tab clicks (modifier keys, middle button) keep the browser's own behaviour. */
export function cleanLinks() {
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const target = a.hash.length > 1 ? document.querySelector(a.hash) : null;
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  });
  addEventListener("scroll", () => { if (scrollY < 40) clearHash(); }, { passive: true });
}

const clearHash = () => location.hash && history.replaceState(history.state, "", location.href.split("#")[0]);

/** On a touch screen, holding a finger on a card (which is how you play with the liquid one) must not open the browser's
    image menu (Open image, Download, Share). Right-clicking with a mouse still works, so the card's address can be copied. */
export function holdSteady() {
  const touch = matchMedia("(hover: none), (pointer: coarse)");
  document.addEventListener("contextmenu", (e) => {
    if ((e.pointerType === "touch" || e.pointerType === "pen" || touch.matches) && e.target.closest?.(".hero-art, .preview, .foot-mark")) e.preventDefault();
  });
  // iOS starts a selection on a long press or a double tap even where `user-select` is off. The footer word is a picture,
  // not text to select.
  document.addEventListener("selectstart", (e) => {
    const at = e.target instanceof Element ? e.target : e.target?.parentElement;
    if (at?.closest(".foot-mark")) e.preventDefault();
    // Chrome picks the nearest word when a press lands on empty space; the dark space above the footer's small print is
    // empty, so a press there selects nothing
    const last = document.querySelector("#faq details:last-of-type")?.getBoundingClientRect();
    const row = document.querySelector(".foot-row")?.getBoundingClientRect();
    const blank = pressedAt && last && row && pressedAt.y > last.bottom && pressedAt.y < row.top;
    // A tap selects the word under the finger on Chrome (Touch to Search); a real long press selects while the finger is
    // still down, so only that is let through (and a later "Select all" or handle drag, which come long after the touch).
    // Fields keep their own caret and selection.
    const tap = touching === false && e.timeStamp - upAt < TAP_SELECT_MS && upAt - downAt < TAP_MS && !at?.closest("input, textarea, [contenteditable]");
    if (blank || tap) {
      e.preventDefault();
      // Refusing the new selection must not leave the old one standing: tapping away from a selection clears it.
      getSelection()?.removeAllRanges();
    }
  });
  const TAP_MS = 500, TAP_SELECT_MS = 250;
  let pressedAt = null, touching = null, downAt = 0, upAt = 0;
  const note = (e) => { const t = e.touches?.[0] ?? e; pressedAt = { x: t.clientX, y: t.clientY }; };
  document.addEventListener("pointerdown", (e) => { note(e); downAt = e.timeStamp; touching = e.pointerType === "mouse" ? null : true; }, { passive: true });
  document.addEventListener("keydown", () => { touching = null; }, { passive: true });
  for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, (e) => { if (e.pointerType !== "mouse") { touching = false; upAt = e.timeStamp; } }, { passive: true });
  document.addEventListener("touchstart", note, { passive: true });
}

/** The cards' own motion lives inside their pictures, out of the stylesheet's reach, and a phone redraws the whole
    picture for every step of it. While a swipe moves the page, a still copy of the frame on show stands in. */
function stillCards() {
  const held = new Map();
  const release = () => {
    for (const [img, copy] of held) { copy.remove(); img.style.visibility = ""; }
    held.clear();
  };
  const hold = () => {
    for (const img of document.querySelectorAll("#hero-card, #look-card")) {
      // Not while the liquid card is in the picture's place, and not for a card that is off the screen.
      if (!img.naturalWidth || (img.id === "hero-card" && document.documentElement.classList.contains("liquid-live"))) continue;
      const box = img.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) continue;
      const copy = document.createElement("canvas");
      copy.width = Math.round(img.offsetWidth * devicePixelRatio);
      copy.height = Math.round(img.offsetHeight * devicePixelRatio);
      copy.className = "card-still";
      copy.style.cssText = `left:${img.offsetLeft}px;top:${img.offsetTop}px;width:${img.offsetWidth}px;height:${img.offsetHeight}px`;
      const g = copy.getContext("2d");
      if (!g) continue;
      g.drawImage(img, 0, 0, copy.width, copy.height);
      img.after(copy);
      img.style.visibility = "hidden";
      held.set(img, copy);
    }
  };
  // A finger put on a card gets the live one.
  addEventListener("touchstart", (e) => {
    for (const img of held.keys()) if (img.parentElement.contains(e.target)) return release();
  }, { capture: true, passive: true });
  return { hold, release };
}

/** The slow drift of the background glows stops while the page scrolls. Every glass panel blurs what lies behind it again whenever that moves,
    so a drifting glow made each frame of a scroll dearer (on a laptop's graphics, about twice as long per frame), and a moving page hides a
    drift anyway. It resumes where it stopped a moment after the scrolling does. */
/** A little friction for a mouse wheel or a touchpad: the page glides to where it was sent instead of jumping there
    (Lenis, as on the author's bookshelf). Fingers keep the phone's own scrolling, which already glides. */
export function smoothWheel() {
  if (reduced || !matchMedia("(pointer: fine)").matches) return;
  import("../vendor/lenis.js").then(({ default: Lenis }) => {
    // A glide is dropped the moment something else is to move the page: left running, it pulled towards where it was
    // bound while the other pulled its own way, and the page shook between the two.
    const drop = () => { if (lenis.isScrolling === "smooth") lenis.reset(); };
    // The large cassette holds the page still. A menu or the code box scrolls by itself, but only if it has anything to
    // scroll: otherwise the page glides on over it as anywhere else.
    const own = (node) => {
      if (!node.matches?.(".dock.big") && !(node.matches?.(".menu, .sheet, .snippet") && node.scrollHeight > node.clientHeight + 1)) return false;
      drop();
      return true;
    };
    const lenis = new Lenis({ lerp: 0.2, autoRaf: false, prevent: own });
    // A press (on the scrollbar, on a link) or a key takes over too.
    for (const type of ["pointerdown", "keydown"]) addEventListener(type, drop, { capture: true, passive: true });
    // It asks for frames only while the page is gliding, not for as long as the page is open.
    let frame = 0;
    const glide = (time) => {
      lenis.raf(time);
      if (lenis.isScrolling === "smooth") frame = requestAnimationFrame(glide);
      else frame = lenis.time = 0; // the next glide counts its time afresh
    };
    lenis.on("virtual-scroll", () => (frame ||= requestAnimationFrame(glide)));
  }).catch(() => {}); // without it the page scrolls as it always did
}

export function calmWhileScrolling() {
  if ("IntersectionObserver" in window) {
    // The first screen and the ribbons are full of small loops: they rest while out of sight (see .away in styles.css).
    const watch = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle("away", !e.isIntersecting)), { rootMargin: "80px 0px" });
    document.querySelectorAll(".hero, .ribbons").forEach((el) => watch.observe(el));
    // Of the three dozen discs on the ribbons, only those in view turn: turning them all cost a phone a fifth of its frames.
    for (const band of document.querySelectorAll(".marquee")) {
      const inView = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle("offstage", !e.isIntersecting)), { root: band, rootMargin: "0px 120px" });
      band.querySelectorAll(".marquee-track span").forEach((s) => inView.observe(s));
    }
  }
  const root = document.documentElement;
  const cards = matchMedia("(pointer: coarse)").matches ? stillCards() : null;
  let timer = 0, still = false;
  const resume = () => { still = false; root.classList.remove("scrolling"); cards?.release(); };
  addEventListener("scroll", () => {
    if (!still) { still = true; root.classList.add("scrolling"); cards?.hold(); }
    clearTimeout(timer);
    timer = setTimeout(resume, 180);
  }, { passive: true });
  addEventListener("scrollend", () => { clearTimeout(timer); timer = setTimeout(resume, 60); }, { passive: true });
}
