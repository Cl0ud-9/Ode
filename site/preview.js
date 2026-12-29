// What the cassette on the first screen does (cassette.js draws it): click it or press play and it plays Apple's
// 30-second preview of the song on the card; drag it to turn it over. The preview is looked up and fetched by the
// visitor's own browser, and only once they reach for the player; the Worker is not involved. The 3D model loads after
// the page is up; where it cannot run, the button plays all the same.

import { calm } from "./calm.js";
import { trail } from "./trail.js";

const norm = (s) => String(s ?? "").toLowerCase().replace(/\(.*?\)|\[.*?\]| - .*$/g, "").replace(/[^\p{L}\p{N}]+/gu, "");

/** The separate names in an artist credit. A label's "Music" or "Official" on the end is not part of the name. */
const names = (credit) => String(credit ?? "").split(/,|&| feat\.? | ft\.? | x | and /i)
  .map((n) => norm(n.trim().replace(/\s+(music|official)$/i, ""))).filter(Boolean);

/** The preview of exactly this song, or null: none is better than someone else's song. */
export async function findPreview(title, artist) {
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

export function preview({ root, card, reduced }) {
  const tracks = root.querySelector(".player-tracks"), flip = root.querySelector(".player-flip");
  const key = (s) => `${s.title}|${s.artist}`;
  // `picked` is a song from side B while one of those is playing. The shapes about the cassette stay away from the
  // large one until it has first set off across the page, or played.
  let picked = null, revealed = false;
  const glow_trail = reduced ? null : trail();
  const button = root.querySelector(".player-play"), note = root.querySelector(".player-note"), link = root.querySelector(".player-link");
  const stage = root.querySelector(".player-stage");
  const HINT = "Click the tape to play";
  const box = root.querySelector(".dock-box"), size = root.querySelector(".dock-size");
  let trouble = "", tint = null, watcher = null;
  /** New words pop into a bubble; they do not just swap. */
  function utter(bubble, words) {
    if (bubble.textContent === words) return;
    bubble.textContent = words;
    if (!reduced) bubble.animate?.([{ scale: "0.86" }, { scale: "1.07", offset: 0.6 }, { scale: "1" }], { duration: 320, easing: "ease-out" });
  }
  /** What the speech bubbles are saying: they are the cassette's buttons, and its voice. */
  function say() {
    const turned = scene?.side() === "b", loading = root.classList.contains("loading");
    utter(button, loading ? "Tuning in\u2026" : playing ? "Shh! Stop it" : trouble || "Click me to play!");
    utter(flip, turned ? "Flip me back!" : "Psst\u2026 my old jams?");
    utter(size, root.classList.contains("big") ? "Close \u2715" : "Go big!");
    root.classList.toggle("flip-b", turned);
    root.classList.toggle("sorry", !!trouble);
    watcher?.(playing ? picked : null);
  }

  /** A song picked from side B brings its own colours, read off its cover; `null` goes back to the page's. */
  function dress(colours) {
    tint = colours;
    for (const [name, value] of [["--md-primary", tint?.primary], ["--md-on-primary", tint?.ink]]) {
      if (value) box.style.setProperty(name, value);
      else box.style.removeProperty(name);
    }
    recolour();
  }
  function coloursOf(img) {
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
    c.width = c.height = 24;
    g.drawImage(img, 0, 0, 24, 24);
    const data = g.getImageData(0, 0, 24, 24).data;
    // The hue with the most strong colour behind it.
    const hues = Array.from({ length: 18 }, () => ({ weight: 0, hue: 0, sat: 0 }));
    for (let i = 0; i < data.length; i += 4) {
      const [r, gr, b] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
      const max = Math.max(r, gr, b), min = Math.min(r, gr, b), d = max - min, light = (max + min) / 2;
      if (d < 0.08) continue;
      const hue = 60 * (max === r ? ((gr - b) / d + 6) % 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4);
      const sat = d / (1 - Math.abs(2 * light - 1)), weight = d * (1 - Math.abs(light - 0.5));
      const bin = hues[Math.floor(hue / 20) % 18];
      bin.weight += weight;
      bin.hue += hue * weight;
      bin.sat += sat * weight;
    }
    const best = hues.reduce((a, b) => (b.weight > a.weight ? b : a));
    // A black-and-white cover gets a quiet blue-grey.
    const grey = best.weight < 1;
    const h = grey ? 225 : Math.round(best.hue / best.weight), s = grey ? 14 : Math.round(Math.max(55, (100 * best.sat) / best.weight));
    return {
      primary: `hsl(${h}, ${s}%, 76%)`, deep: `hsl(${h}, ${s}%, 24%)`,
      warm: `hsl(${(h + 45) % 360}, ${s}%, 26%)`, ink: `hsl(${h}, ${s}%, 12%)`,
    };
  }
  let song = { title: "", artist: "" }, art = null, scene = null;
  const previews = new Map();
  let ctx = null, analyser = null, levels = null, source = null, take = 0, playing = false, began = null, length = 30, bass = 0;

  /* ---------- The model ---------- */

  /** Side B lists what was played before: asked for again when the visitor reaches for the tape, at most twice a minute. */
  let bsides = [], asked = 0;
  async function flipside() {
    if (Date.now() - asked < 30_000) return;
    asked = Date.now();
    try {
      const list = (await (await fetch("/api/theme", { cache: "no-store" })).json()).recent ?? [];
      // One line per song, however its capitals were logged.
      bsides = [...new Map(list.map((s) => [`${norm(s.title)}|${norm(s.artist)}`, s])).values()];
      scene?.bside(bsides);
      // The same lines as buttons, for the keyboard and screen readers: the drawn ones cannot be reached by either.
      tracks.replaceChildren(...bsides.slice(0, 4).map((s) => {
        const item = document.createElement("li"), press = document.createElement("button");
        press.type = "button";
        press.textContent = `Play ${s.title} by ${s.artist}`;
        press.addEventListener("click", () => choose(s));
        item.append(press);
        return item;
      }));
    } catch { /* side B keeps what it had */ }
  }

  function recolour() {
    if (tint) return scene?.colours(tint);
    const css = getComputedStyle(document.documentElement), read = (name, was) => css.getPropertyValue(name).trim() || was;
    scene?.colours({
      primary: read("--md-primary", "#ffa1a3"), deep: read("--md-primary-container", "#720c20"),
      warm: read("--md-tertiary-container", "#4e3000"), ink: read("--md-on-primary", "#371013"),
    });
  }

  /** The cover follows the card: the card's SVG carries it inside. */
  let labelled = "", sleeve = null;
  async function recover() {
    const src = card.getAttribute("src");
    if (!src || src === labelled) return;
    labelled = src;
    try {
      const data = (await (await fetch(src)).text()).match(/<image[^>]+href="(data:image\/(?:jpeg|png|webp);base64,[^"]+)"/)?.[1];
      // A new colour style draws the card again round the same cover: the tape's print of it stands.
      if (data === sleeve) return;
      let img = null;
      if (data) { img = new Image(); img.src = data; await img.decode(); }
      if (labelled !== src) return;
      sleeve = data;
      art = img;
      relabel();
    } catch { labelled = ""; }
  }
  card.addEventListener("load", recover);

  /** The front of the tape names what is playing: a song picked from side B while it plays, else the card's. */
  let pickedArt = null;
  function relabel() {
    // A song picked from side B says so; one picked from "On repeat" is a front-side song like the card's.
    if (picked) scene?.label(pickedArt, picked.title, picked.artist, picked.week ? undefined : "B");
    else scene?.label(art, song.title, song.artist);
  }
  /** Apple's cover for a side B song. Without it the label carries the words alone. */
  async function cover(s, url, when) {
    let img = null;
    if (url) {
      img = new Image();
      img.crossOrigin = "anonymous"; // or the drawing it goes into could not be used
      img.src = url;
      try { await img.decode(); } catch { img = null; }
    }
    await when;
    if (picked !== s) return;
    if (!img) return relabel();
    pickedArt = img;
    relabel();
    dress(coloursOf(img));
  }

  function onFrame() {
    let low = 0;
    if (source && began !== null) {
      analyser.getByteFrequencyData(levels);
      for (let i = 1; i < 12; i++) low += levels[i];
      low = (low / (11 * 255)) ** 2.5;
      scene.progress(Math.min(1, (ctx.currentTime - began) / length));
    }
    bass += (low - bass) * 0.3;
    scene.pulse(reduced ? 0 : bass);
  }

  async function build() {
    if (navigator.connection?.saveData) return root.classList.add("flat");
    try {
      const { cassetteScene } = await import("./cassette.js");
      scene = cassetteScene(stage, { reduced });
      scene.eachFrame(onFrame);
      recolour();
      relabel();
      scene.play(playing);
      say();
      recover();
      flipside();
      await scene.ready;
      new MutationObserver(() => { recolour(); setTimeout(recolour, 700); }).observe(document.getElementById("palette"), { childList: true, characterData: true, subtree: true });
      matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => setTimeout(recolour, 700));
    } catch (e) {
      console.warn("Ode: 3D cassette unavailable", e);
      root.classList.add("flat");
    }
  }
  /* ---------- The dock ---------- */

  // One player, two places. On the first screen it stands on its side, very large, half out of the left edge of the
  // page. As the page is scrolled it comes out, turns level and shrinks on its way to a corner (the bottom right unless
  // it has been dragged elsewhere), and stays
  // there to the very end. It is a single element throughout, so what is playing carries on.
  const player = root.querySelector(".player"), bar = root.querySelector(".player-bar");
  const HEAD = 90; // the top corners stay clear of the page's header
  root.dataset.corner = "br";
  try { root.dataset.corner = localStorage.getItem("ode-corner")?.match(/^[tb][lr]$/)?.[0] ?? "br"; } catch { /* not kept */ }
  const SHELL = 0.427, WIDE = 0.67; // the cassette's height and width, as shares of its box's width
  const narrow = matchMedia("(max-width: 960px)");
  const goal = () => Math.min(1, Math.max(0, scrollY / Math.max(320, innerHeight * 0.7)));
  const smooth = (t) => t * t * (3 - 2 * t);
  const curve = (a, b, c, d, t) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
  let way = goal(), hover = 0, hovering = false, entrance = 0, arrived = false, frame = 0, last = 0;

  /** Where it rests on the first screen: how much shows, how wide that makes it, and how far down. Turned on its
      side, it stands a good deal taller than the words beside it, a little above the middle of the screen, and half of
      it shows. */
  function rest() {
    const edge = (sel, side) => document.querySelector(sel).getBoundingClientRect()[side] + scrollY;
    if (!narrow.matches) {
      const words = edge(".hero .cta", "bottom") - edge(".hero h1", "top");
      const W = Math.min(1.35 * words, 0.85 * innerHeight) / WIDE;
      return { V: (SHELL * W) / 2, W, y: 0.48 * innerHeight };
    }
    // On a phone it stands under the headline, with the paragraph and then its bubbles beside it.
    const V = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--peek")) || 68;
    const W = (2 * V) / SHELL;
    const under = edge(".hero .sub", "bottom");
    return { V, W, under, y: edge(".hero .sub", "top") + (WIDE * W) / 2 };
  }

  // Reading the page's layout on every frame, straight after writing to it, makes the browser lay it out again each
  // time: it is measured once and kept until something changes size.
  let measured = null;
  function measure() {
    if (measured) return measured;
    const css = getComputedStyle(root), num = (name) => parseFloat(css.getPropertyValue(name));
    measured = {
      ...rest(), vw: document.documentElement.clientWidth, dw: num("--dw"), dr: num("--dr"), db: num("--db"), bar: num("--bar"),
      primary: getComputedStyle(document.documentElement).getPropertyValue("--md-primary").trim() || "#ffa1a3",
    };
    return measured;
  }
  const remeasure = () => { measured = null; ask(); };

  /** In the corner, as the stylesheet has it. Once it is there, further scrolling changes nothing, so nothing is
      written: every write would have the browser work the styles out again, on every frame of a scroll. */
  let parked = "";
  // What was last written while it is on its way, so that only what changes is written again.
  let laid = 0, barred = "";
  function dock() {
    revealed ||= way > 0.35;
    scene?.toys(revealed);
    const as = `${root.classList.contains("big")} ${!!scene}`;
    if (parked === as) return;
    parked = as;
    root.classList.remove("lead");
    // While it is being dragged, its place is the pointer's.
    const dragged = root.style.translate;
    root.style.cssText = bar.style.cssText = player.style.cssText = "";
    laid = 0;
    barred = "";
    root.style.translate = dragged;
    stage.firstElementChild.title = root.classList.contains("big") ? "" : "Drag to flip \u00b7 hold, then drag to move";
    scene?.swing(0);
    scene?.roll(0);
  }

  function draw() {
    if (root.classList.contains("flat")) document.documentElement.classList.add("no-tape");
    const p = way;
    if (root.classList.contains("big") || root.classList.contains("flat") || p > 0.999) return dock();
    parked = "";
    root.classList.add("lead");
    stage.firstElementChild.title = "";
    const { V, W, y, under, vw, dw, dr, db, bar: foot, primary } = measure();
    // Shrinking by equal ratios looks like an even pace; by equal steps it would seem to rush at the end.
    const e = smooth(p), k = (dw / W) ** e, turn = (Math.PI / 2) * (1 - e);
    // It springs in from beyond the edge when it first appears.
    const back = entrance - 1, spring = 1 + 2.7 * back ** 3 + 1.7 * back ** 2;
    const fromX = V * (spring - 1) - 60 * (1 - spring) + 16 * hover;
    const [edge, side] = root.dataset.corner;
    const toX = side === "l" ? dr + dw / 2 : vw - dr - dw / 2;
    // The bottom of what can be seen. While a phone is putting its address bar away in a fast scroll, innerHeight still says
    // the shorter height until the scroll ends: aimed by that, it arrived too high and dropped when the page stopped.
    const seen = window.visualViewport?.scale === 1 ? visualViewport.height : innerHeight;
    const toY = edge === "t" ? HEAD + 0.375 * dw : seen - db - foot - 8 - 0.375 * dw;
    // Out sideways first, then down into the corner.
    const x = curve(fromX, fromX + vw * 0.4, toX, toX, e), at = curve(y, y - 40, toY + (edge === "t" ? 120 : -120), toY, e);
    // At rest it sits on whole pixels, which keeps its lettering sharp.
    const whole = (n) => (p < 0.001 ? Math.round(n) : n);
    if (laid !== W) root.style.cssText = `position:fixed;left:0;top:0;width:${(laid = W)}px`;
    root.style.transform = `translate(${whole(x - (k * W) / 2)}px,${whole(at - k * 0.375 * W)}px) scale(${k})`;
    player.style.rotate = `${turn}rad`;
    scene?.roll(turn);
    // One whole spin on the way across.
    scene?.swing(2 * Math.PI * e);
    revealed ||= p > 0.35;
    scene?.toys(revealed);
    // A glow is left behind it for as long as it is on the move.
    const across = Math.abs(Math.cos(turn)) * WIDE + Math.abs(Math.sin(turn)) * SHELL;
    const tall = Math.abs(Math.sin(turn)) * WIDE + Math.abs(Math.cos(turn)) * SHELL;
    const glow = tint?.primary ?? primary;
    if (p > 0.004) glow_trail?.move(x, at, k * W * Math.max(across, tall), glow);
    // The bubbles stand beside it, covering none of it. They stay where they are when it comes out under the pointer: a
    // bubble that moved from under the pointer would send it back, and it would flicker to and fro.
    const left = V + (narrow.matches ? 20 : 24), top = narrow.matches ? under + 18 : y - 138;
    const beside = `left:${left - (fromX - W / 2)}px;top:${top - (y - 0.375 * W)}px;opacity:${entrance * Math.max(0, 1 - p * 5)};visibility:${p < 0.2 ? "visible" : "hidden"}`;
    if (beside !== barred) bar.style.cssText = barred = beside;
  }

  /** Follows the page a little behind, so that a notched mouse wheel does not make it jump. */
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (last || now - 16)) / 1000), ease = 1 - Math.exp(-dt * 7.5);
    last = now;
    const to = goal(), lift = hovering ? 1 : 0;
    way = reduced ? Math.round(to) : Math.abs(to - way) < 0.002 ? to : way + (to - way) * ease;
    hover = reduced || Math.abs(lift - hover) < 0.01 ? lift : hover + (lift - hover) * ease;
    if (arrived) entrance = reduced ? 1 : Math.min(1, entrance + dt / 0.9);
    draw();
    if (way !== to || hover !== lift || (arrived && entrance < 1)) ask();
    else last = 0;
  }
  function ask() { frame ||= requestAnimationFrame(tick); }
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", remeasure);
  new ResizeObserver(remeasure).observe(document.querySelector(".hero"));
  document.fonts?.ready.then(remeasure);
  // A new song repaints the page's colours.
  new MutationObserver(() => setTimeout(remeasure, 700)).observe(document.getElementById("palette"), { childList: true, characterData: true, subtree: true });
  // Under the pointer it comes a little further out.
  root.addEventListener("pointerenter", (e) => { hovering = e.pointerType === "mouse"; ask(); });
  root.addEventListener("pointerleave", () => { hovering = false; ask(); });
  draw();

  // Every few seconds, while nothing plays, the Play bubble hops to be noticed (see .nudging in styles.css).
  if (!reduced) setInterval(() => {
    if (document.hidden || document.documentElement.classList.contains("scrolling")) return;
    root.classList.add("nudging");
    setTimeout(() => root.classList.remove("nudging"), 700);
  }, 3600);

  /** Shown once it is drawn: it springs in, the tape making one turn as it comes. */
  function arrive() {
    root.classList.remove("waiting");
    arrived = true;
    ask();
    if (reduced) return;
    if (!root.classList.contains("lead")) {
      root.classList.add("entering"); // already in the corner
      box.addEventListener("animationend", (e) => { if (e.target === box) root.classList.remove("entering"); });
    }
    scene?.enter();
  }
  // three.js is fetched at once, without waiting for the rest of the page, and the model is made the first moment the page
  // is at rest.
  if (!navigator.connection?.saveData) import("./cassette.js").catch(() => {});
  calm(100).then(async () => {
    await build();
    requestAnimationFrame(() => requestAnimationFrame(arrive));
  });

  const docked = () => !root.classList.contains("lead") && !root.classList.contains("big");
  const small = () => !root.classList.contains("big") && (root.classList.contains("lead") || stage.getBoundingClientRect().width < 260);
  function turnOver() {
    flipside();
    scene?.flip();
    say();
  }
  function enlarge(on) {
    // Closed again, it is back on side A.
    if (!on && root.classList.contains("big") && scene?.side() === "b") turnOver();
    root.classList.toggle("big", on);
    // The page behind holds still while the large cassette is over it.
    document.documentElement.classList.toggle("held-page", on);
    size.setAttribute("aria-expanded", String(on));
    if (on) flipside();
    say();
    draw();
  }
  size.addEventListener("click", () => enlarge(!root.classList.contains("big")));
  root.addEventListener("click", (e) => { if (e.target === root) enlarge(false); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("big")) enlarge(false); });

  /** Let go after a drag: it slides to whichever corner it is nearest. */
  function settle() {
    const from = root.getBoundingClientRect(), mid = stage.getBoundingClientRect();
    const corner = (mid.top + mid.height / 2 < innerHeight / 2 ? "t" : "b") + (mid.left + mid.width / 2 < document.documentElement.clientWidth / 2 ? "l" : "r");
    root.style.translate = "";
    root.dataset.corner = corner;
    try { localStorage.setItem("ode-corner", corner); } catch { /* it is only not remembered */ }
    const to = root.getBoundingClientRect();
    if (!reduced) root.animate([{ translate: `${from.x - to.x}px ${from.y - to.y}px` }, { translate: "0px 0px" }], { duration: 450, easing: "cubic-bezier(0.2, 0.9, 0.25, 1.12)" });
  }

  /* ---------- Sound ---------- */

  /** The current song's preview, looked up once. */
  function lookup(s = song) {
    if (!s.title) return Promise.resolve(null);
    const id = key(s);
    if (!previews.has(id)) {
      const mine = findPreview(s.title, s.artist);
      previews.set(id, mine);
      mine.catch(() => previews.delete(id));
    }
    return previews.get(id);
  }

  /* Printing the cassette afresh holds frames up while it goes to the graphics chip, so it waits for whatever is moving: the
     note on its way in and the knock as it lands, or a button's pop. */
  const LANDED_MS = 1000, POPPED_MS = 420;
  const after = (ms) => new Promise((done) => setTimeout(done, ms));

  /** `next` is true when another song is about to take its place: the cassette is then printed once, for that one. */
  function stop(message = HINT, next = false) {
    take++;
    if (source) { source.onended = null; source.stop(); source.disconnect(); source = null; }
    playing = false;
    began = null;
    scene?.play(false);
    scene?.progress(0);
    scene?.now(null);
    if (picked) {
      const was = picked;
      picked = pickedArt = null;
      const back = () => { if (!picked) { relabel(); dress(null); } };
      if (!next) was.week ? after(POPPED_MS).then(back) : back();
    }
    root.classList.remove("playing", "loading");
    button.setAttribute("aria-pressed", "false");
    trouble = message === HINT ? "" : `${message}!`;
    note.textContent = message === HINT ? "" : message;
    link.hidden = true;
    say();
  }

  /** Must be called from a tap or a key press, so that sound is allowed. */
  async function play(s = song) {
    if (!s.title) return stop("Nothing played yet");
    if (source) stop(HINT, true); // one song at a time
    const mine = ++take;
    picked = s === song ? null : s;
    revealed = true;
    scene?.now(picked && key(picked));
    pickedArt = null;
    // A song from "On repeat" is put on the tape once its note has landed there.
    const landed = picked?.week ? after(reduced ? 0 : LANDED_MS) : null;
    if (!landed) { relabel(); dress(null); }
    trouble = "";
    ask();
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    playing = true;
    root.classList.add("playing", "loading");
    button.setAttribute("aria-pressed", "true");
    note.textContent = `Playing ${s.title}`;
    say();
    try {
      const hit = await lookup(s);
      if (mine !== take) return;
      if (!hit) return stop("Aw, no preview for this one");
      link.href = hit.page;
      if (picked) cover(s, hit.cover, landed);
      const data = await (await fetch(hit.url)).arrayBuffer();
      const buffer = await ctx.decodeAudioData(data);
      if (mine !== take) return;
      analyser ??= Object.assign(ctx.createAnalyser(), { fftSize: 512, smoothingTimeConstant: 0.82 });
      levels ??= new Uint8Array(analyser.frequencyBinCount);
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser).connect(ctx.destination);
      source.onended = () => stop();
      length = buffer.duration;
      scene?.play(true);
      source.start();
      began = ctx.currentTime;
      root.classList.remove("loading");
      link.hidden = false;
      say();
    } catch (e) {
      console.warn("Ode: preview unavailable", e);
      if (mine === take) stop("Apple Music unreachable");
    }
  }

  const toggle = () => (playing ? stop() : play());
  const choose = (s) => (picked && key(picked) === key(s) ? stop() : play(s));
  button.addEventListener("click", toggle);
  // On the large cassette at the edge, or on a very small one, the list cannot be read: it is brought up large.
  say();
  flip.addEventListener("click", () => {
    if (!small()) return turnOver();
    enlarge(true);
    if (scene?.side() !== "b") turnOver();
  });
  root.addEventListener("pointerenter", () => flipside(), { passive: true });
  for (const type of ["pointerenter", "focusin"]) root.addEventListener(type, () => lookup().catch(() => {}), { passive: true });

  // A click on the tape plays it; a drag turns it over; in its corner, held still for a moment first, a drag carries it
  // somewhere else. (The liquid card listens across the hero: these presses are not its.)
  const HOLD = 350; // milliseconds
  let held = null;
  stage.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    e.stopPropagation();
    lookup().catch(() => {});
    const along = way < 0.5 && root.classList.contains("lead") ? e.clientY : e.clientX;
    held = { x: e.clientX, y: e.clientY, last: along, moved: false, move: false, id: e.pointerId, speed: 0, at: e.timeStamp };
    if (docked()) {
      held.timer = setTimeout(() => {
        if (!held || held.moved) return;
        held.move = true;
        root.classList.add("lifted"); // picked up
        navigator.vibrate?.(15);
      }, HOLD);
    }
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    if (e.pointerType === "mouse") {
      scene?.lean((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
      const line = !held && !root.classList.contains("lead") && scene?.side() === "b" ? scene.pick(e.clientX, e.clientY) : -1;
      scene?.point(line);
      stage.firstElementChild.style.cursor = line >= 0 ? "pointer" : "";
    }
    if (!held) return;
    held.moved ||= Math.hypot(e.clientX - held.x, e.clientY - held.y) > 8;
    // A finger has no hover: on the large cassette, pulling up or down tips it, as far as the mouse does.
    if (e.pointerType !== "mouse" && held.moved && root.classList.contains("big")) {
      scene?.lean(0, Math.max(-0.5, Math.min(0.5, (e.clientY - held.y) / (r.height * 0.6))));
    }
    if (held.moved && !held.move) clearTimeout(held.timer); // it is a flip, not a carry
    // It turns over along its own length: up and down while it stands on its side.
    const at = way < 0.5 && root.classList.contains("lead") ? e.clientY : e.clientX;
    if (held.moved && held.move) root.style.translate = `${e.clientX - held.x}px ${e.clientY - held.y}px`;
    else if (held.moved) {
      const by = (at - held.last) * (docked() || narrow.matches ? 0.02 : 0.012); // a small one turns on a shorter pull
      scene?.drag(by);
      held.speed = held.speed * 0.4 + (by / Math.max(0.008, (e.timeStamp - held.at) / 1000)) * 0.6;
      held.at = e.timeStamp;
    }
    held.last = at;
  });
  const let_go = (e, cancelled) => {
    if (!held || e.pointerId !== held.id) return;
    const { moved, move, timer, speed, at } = held;
    held = null;
    clearTimeout(timer);
    root.classList.remove("lifted");
    scene?.release(e.timeStamp - at < 90 ? speed : 0); // held still before letting go: no flick
    if (e.pointerType !== "mouse") scene?.lean(0, 0); // and it comes level again
    if (move) return moved ? settle() : undefined; // put down: neither a click nor a flip
    if (moved) return say();
    if (cancelled) return;
    if (scene?.side() !== "b") return toggle();
    if (small()) return enlarge(true);
    const line = scene.pick(e.clientX, e.clientY);
    if (line >= 0 && bsides[line]) choose(bsides[line]);
    else if (playing) stop();
  };
  // While it is being carried the finger must not scroll the page, and a long press must not open a menu.
  stage.addEventListener("touchmove", (e) => { if (held?.move) e.preventDefault(); }, { passive: false });
  stage.addEventListener("contextmenu", (e) => e.preventDefault());
  stage.addEventListener("pointerup", (e) => let_go(e, false));
  stage.addEventListener("pointercancel", (e) => let_go(e, true));
  stage.addEventListener("pointerleave", () => { scene?.lean(0, 0); scene?.point(-1); });

  return {
    /** A song chosen elsewhere on the page. Call it straight from the tap, so that sound is allowed; the same one again stops it. */
    choose: (s) => choose(s),
    /** Sets up the sound ahead of the first tap: left until then, making it held the page up for a tenth of a second. */
    warm() {
      try { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); } catch { /* made at the tap instead */ }
    },
    /** Its preview, looked up once and kept for the tap. */
    lookup: (s) => lookup(s),
    /** Told which chosen song is playing, or `null`. */
    watch(fn) { watcher = fn; },
    /** A thing has landed in the cassette: it takes the knock. */
    catch() {
      if (!reduced) box.animate?.([{ scale: "1" }, { scale: "1.12", offset: 0.4 }, { scale: "1" }], { duration: 340, easing: "ease-out" });
    },
    /** Where the cassette is, for something flying to it. */
    place: () => (root.classList.contains("flat") ? button : stage).getBoundingClientRect(),
    /** The song now on the card. A change of song stops the preview of the last one. */
    track(t) {
      const next = { title: t.title ?? "", artist: t.artist ?? "" };
      if (next.title === song.title && next.artist === song.artist) return;
      song = next;
      // A song picked from side B plays on: only the card's own preview is out of date.
      if (!picked) stop();
      relabel();
      asked = 0;
      if (scene) flipside();
    },
  };
}
