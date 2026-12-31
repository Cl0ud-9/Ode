// The Material shapes behind the hero card, and the wavy lines that keep the song's tempo.

import { $, reduced, state } from "./context.js";

/* The Material shapes behind the hero card: each holds a shape, then springs into the next. The song's mood
   sets how long each is held and how fast they turn. */
const SHAPES = {
  cookie: (t) => 1 + 0.07 * Math.cos(9 * t),
  clover: (t) => 1 + 0.16 * Math.cos(4 * t),
  flower: (t) => 1 + 0.09 * Math.cos(8 * t),
  burst: (t) => 1 + 0.12 * Math.cos(12 * t),
  soft: (t) => 1 + 0.05 * Math.cos(6 * t),
};

const MOOD = { calm: { hold: 9000, spin: 0.6 }, steady: { hold: 6000, spin: 1 }, lively: { hold: 4200, spin: 1.4 }, intense: { hold: 2800, spin: 1.9 } };

const N = 96;

const radii = (name) => Array.from({ length: N }, (_, i) => SHAPES[name]((i / N) * Math.PI * 2));

/** A closed path through the radii, smoothed with quadratic curves between midpoints. */
function pathFor(r, turn = 0) {
  const pts = r.map((k, i) => { const a = (i / N) * Math.PI * 2 + turn; return [Math.cos(a) * 50 * k, Math.sin(a) * 50 * k]; });
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const f = (x) => x.toFixed(2);
  const first = mid(pts[N - 1], pts[0]);
  let d = `M${f(first[0])} ${f(first[1])}`;
  for (let i = 0; i < N; i++) { const p = pts[i], m = mid(p, pts[(i + 1) % N]); d += `Q${f(p[0])} ${f(p[1])} ${f(m[0])} ${f(m[1])}`; }
  return d + "Z";
}

/** A spring that overshoots a little, then settles: the M3 Expressive spatial spring. */
const spring = (t) => 1 - Math.exp(-6 * t) * Math.cos(7.5 * t);

export function morpher(el, order, offset, spin) {
  let index = offset % order.length;
  let from = radii(order[index]);
  el.setAttribute("d", pathFor(from));
  if (reduced) return;
  // The slow turn is a CSS rotation about the shape's centre (the origin of its viewBox), which costs the page nothing;
  // the outline itself is only rebuilt while one shape is springing into the next.
  el.style.transformOrigin = "0 0";
  let to = from, changed = performance.now(), turn = 0, last = changed, settled = true;
  const TWEEN = 1400;
  // Hidden on a narrow screen (see the stylesheet): nothing is drawn for it there.
  const narrow = matchMedia("(max-width: 960px)");
  // A frame is asked for only when one is to be drawn: asked for on every refresh and mostly let go by, it still had the
  // browser work out every animation on the page each time.
  const later = (ms) => setTimeout(() => requestAnimationFrame(frame), ms);
  const frame = (now) => {
    if (narrow.matches || !state.heroOn) { last = now; later(400); return; }
    const mood = MOOD[state.mood] ?? MOOD.steady;
    turn += (now - last) * spin * mood.spin;
    last = now;
    if (now - changed > mood.hold + TWEEN) {
      from = to;
      index = (index + 1) % order.length;
      to = radii(order[index]);
      changed = now;
    }
    const k = Math.min(1, (now - changed) / TWEEN);
    if (k < 1 || !settled) {
      el.setAttribute("d", pathFor(from.map((r, i) => r + (to[i] - r) * spring(k))));
      settled = k >= 1;
    }
    el.style.transform = `rotate(${turn.toFixed(4)}rad)`;
    later(24);
  };
  requestAnimationFrame(frame);
}

/** The tempo rows in the features grid: the M3 Expressive wavy indicator's wave, with round caps, across the whole
    row. Each mood has its own wavelength, height and crawl speed. The geometry is laid out at the row's real width,
    so nothing stretches; the waves only move while the grid is on screen, and hold still under reduced motion. */
export function tempoWaves() {
  const NS = "http://www.w3.org/2000/svg";
  const MOODS = { calm: { amp: 1.8, len: 54, speed: 0.3 }, steady: { amp: 2.6, len: 42, speed: 0.55 }, lively: { amp: 3.2, len: 34, speed: 0.9 }, intense: { amp: 3.8, len: 27, speed: 1.35 } };
  const H = 16, MID = 8, STROKE = 4;
  const rows = [...$("tempos").querySelectorAll(".tempo")].map((row) => {
    const svg = row.querySelector("svg");
    const make = (tag, cls) => { const el = document.createElementNS(NS, tag); el.setAttribute("class", cls); svg.append(el); return el; };
    return { svg, mood: MOODS[row.dataset.mood], wave: make("path", "wave-active"), end: 0, phase: 0 };
  });

  const layout = () => {
    const widths = rows.map((r) => r.svg.clientWidth); // all reads before any write
    rows.forEach((r, i) => {
      const w = widths[i];
      if (!w || r.width === w) return;
      r.width = w;
      r.svg.setAttribute("viewBox", `0 0 ${w} ${H}`);
      r.end = w - STROKE / 2;
    });
  };
  // Hovering the tile picks the music up: the waves ease to a faster crawl, and back.
  let boost = 1, target = 1, last = 0;
  const cell = $("tempos").closest(".cell");
  cell.addEventListener("pointerenter", () => (target = 2.4));
  cell.addEventListener("pointerleave", () => (target = 1));
  const draw = (t) => {
    const dt = last ? Math.min(64, t - last) / 1000 : 0;
    last = t;
    boost += (target - boost) * Math.min(1, dt * 5);
    for (const r of rows) {
      if (!r.end) continue;
      const { amp, len, speed } = r.mood;
      r.phase += dt * speed * boost * Math.PI * 2;
      const phase = r.phase;
      const start = STROKE / 2;
      let d = "";
      for (let x = start; x <= r.end; x += 2) d += `${d ? "L" : "M"}${x} ${(MID + amp * Math.sin((x / len) * Math.PI * 2 - phase)).toFixed(2)}`;
      r.wave.setAttribute("d", d);
    }
  };

  const start = () => {
    layout();
    draw(0);
    new ResizeObserver(() => { layout(); draw(performance.now()); }).observe($("tempos"));
    if (reduced || !("IntersectionObserver" in window)) return;
    let running = false;
    const frame = (t) => { if (!running) { last = 0; return; } draw(t); requestAnimationFrame(frame); };
    new IntersectionObserver((reports) => {
      const e = reports[reports.length - 1];
      const was = running;
      running = e.isIntersecting;
      if (running && !was) requestAnimationFrame(frame);
    }).observe($("tempos"));
  };
  // Measuring the rows makes the browser lay their section out, which it leaves undone until the section is near (see
  // content-visibility in styles.css): so the waves are built a screen or so before they are reached, not while the page starts.
  if (!("IntersectionObserver" in window)) { start(); return; }
  const near = new IntersectionObserver((reports) => { if (!reports.some((r) => r.isIntersecting)) return; near.disconnect(); start(); }, { rootMargin: "1200px 0px" });
  near.observe($("tempos"));
}
