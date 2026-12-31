// The header: its menu, the page it marks as current, the star count, and the glass it is made of.

import { $, reduced, state } from "./context.js";

export function bar() {
  // The disc: a click sends it round twice and takes you to the top.
  let turns = 0;
  $("brand").addEventListener("click", (e) => {
    e.preventDefault();
    $("brand").querySelector("svg").style.setProperty("--turns", String((turns += 2)));
    scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  });
  $("now-chip").addEventListener("click", (e) => { e.preventDefault(); scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" }); });

  // The nav highlight sits on the section you are reading, and follows the pointer while it is over the nav.
  const nav = $("nav"), ind = nav.querySelector(".nav-ind"), links = [...nav.querySelectorAll("a")];
  const sheetLinks = [...$("sheet").querySelectorAll("a")];
  let current = null;
  const place = (a, instant = false) => {
    ind.classList.toggle("instant", instant || ind.style.opacity !== "1");
    if (!a) { ind.style.opacity = "0"; return; }
    ind.style.width = `${a.offsetWidth}px`;
    ind.style.setProperty("--nx", `${a.offsetLeft}px`);
    ind.style.opacity = "1";
    requestAnimationFrame(() => ind.classList.remove("instant"));
  };
  const mark = () => {
    links.forEach((l) => l.classList.toggle("on", l === current));
    sheetLinks.forEach((l) => l.classList.toggle("on", !!current && l.hash === current.hash));
    place(current);
  };
  const point = (a) => { links.forEach((l) => l.classList.toggle("on", l === a)); place(a); };
  // The highlight marks places on this page. The GitHub link leaves the site, so it is not one: the highlight does not
  // move onto it (it goes back to the section being read, or away at the top), and GitHub answers with its own colour.
  links.forEach((a) => {
    const here = !!a.hash;
    a.addEventListener("pointerenter", () => (here ? point(a) : mark()));
    a.addEventListener("focus", () => (here ? point(a) : mark()));
  });
  nav.addEventListener("pointerleave", mark);
  nav.addEventListener("focusout", (e) => { if (!nav.contains(e.relatedTarget) && !nav.matches(":hover")) mark(); });
  // A clicked link holds the highlight while the page scrolls to it, instead of it sliding through every section on
  // the way; the reading highlight takes over again once the scroll ends.
  let heldUntil = 0;
  links.forEach((a) => a.addEventListener("click", () => {
    if (!a.hash) return;
    current = a;
    heldUntil = performance.now() + 1500;
  }));
  addEventListener("scrollend", () => (heldUntil = 0));
  if ("IntersectionObserver" in window) {
    const marks = new Map();
    // The links whose sections sit in the reading band right now, kept even while a click holds the highlight.
    const inBand = new Map();
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const link = links.find((l) => l.hash === `#${marks.get(e.target).id}`);
        if (!link) continue;
        if (e.isIntersecting) inBand.set(e.target, link); else inBand.delete(e.target);
      }
      if (performance.now() < heldUntil) return;
      const last = [...inBand.values()].pop();
      // (With the top of the page on screen and no section being read, nothing is highlighted: leaving Features upward ends here.)
      if (last) current = last; else if (state.heroOn) current = null;
      if (!nav.matches(":hover")) mark();
    }, { rootMargin: "-45% 0px -50% 0px" });
    // A section's box reaches 64px past its content where the browser skips unseen sections (content-visibility in styles.css), and the
    // highlight must not count that as part of the section: there, a marker covering the section's own box is watched in its place.
    const skips = !!(window.CSS && CSS.supports && CSS.supports("content-visibility", "auto"));
    document.querySelectorAll("main section[id]").forEach((s) => {
      let watched = s;
      if (skips) {
        watched = document.createElement("i");
        watched.className = "spy";
        watched.setAttribute("aria-hidden", "true");
        s.append(watched);
      }
      marks.set(watched, s);
      seen.observe(watched);
    });
    // The strip under the bar does not count: a section reached from the nav leaves the hero's last few pixels there, behind the bar, and
    // that took the highlight and the song chip away from a page that was plainly no longer at the top.
    // (Several reports can arrive together, on a busy page: only the newest says where the hero is now.)
    const top = new IntersectionObserver((reports) => {
      const e = reports[reports.length - 1];
      state.heroOn = e.isIntersecting;
      // (Not while a clicked link holds the highlight: the page is on its way to a section.)
      // (Nor while a section is already in the reading band: scrolling up into Features leaves the hero's last pixels in view, and
      // the section being read wins over them.)
      if (performance.now() >= heldUntil) {
        const reading = [...inBand.values()].pop() ?? null;
        if (e.isIntersecting ? !reading : reading && !current) { current = reading; if (!nav.matches(":hover")) mark(); }
      }
      $("now-chip").classList.toggle("show", !e.isIntersecting && !!$("now-chip-text").textContent);
    }, { rootMargin: "-96px 0px 0px 0px" });
    top.observe(document.querySelector(".hero"));
  }
  addEventListener("resize", () => place(current, true));
  document.fonts?.ready.then(() => place(current, true));

  const header = $("bar"), menu = $("menu-btn");
  // Past the very top the bar settles into its smaller pill.
  const settleBar = () => header.classList.toggle("scrolled", scrollY > 24);
  addEventListener("scroll", settleBar, { passive: true });
  settleBar();
  let openedAt = 0;
  const isOpen = () => header.classList.contains("open");
  const open = (on) => {
    if (on === isOpen()) return;
    header.classList.toggle("open", on);
    menu.setAttribute("aria-expanded", String(on));
    menu.setAttribute("aria-label", on ? "Close menu" : "Menu");
    openedAt = scrollY;
  };
  menu.addEventListener("click", (e) => {
    open(!isOpen());
    if (isOpen() && e.detail === 0) sheetLinks[0].focus();
  });
  header.addEventListener("click", (e) => { if (e.target.closest("a")) open(false); });
  addEventListener("scroll", () => { if (isOpen() && Math.abs(scrollY - openedAt) > 80) open(false); }, { passive: true });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) { open(false); menu.focus(); } });
  document.addEventListener("pointerdown", (e) => { if (!header.contains(e.target)) open(false); });
  matchMedia("(max-width: 880px)").addEventListener("change", (e) => e.matches || open(false));

  // GitHub stars, when GitHub answers; the button works the same without them.
  fetch("https://api.github.com/repos/Cl0ud-9/Ode", { headers: { Accept: "application/vnd.github+json" } })
    .then((r) => (r.ok ? r.json() : null))
    .then((r) => { if (r?.stargazers_count > 0) $("gh-stars").textContent = r.stargazers_count.toLocaleString(); })
    .catch(() => {});
}

/* Liquid glass. Chromium (desktop and Android) can run an SVG filter on what lies behind an element, so there the rim
   of the bar and of the phone menu bends the page like the edge of a lens. With a mouse the light also splits a
   little at the rim (red, green and blue bend by different amounts); on phones one pass keeps it light enough to run
   while scrolling. Each lens map is drawn at its element's exact size and shape, and redrawn whenever that changes.
   Safari and Firefox cannot filter a backdrop this way, and accessibility settings ask for a solid bar: those keep
   the CSS glass. */
export function liquidGlass() {
  const chromium = navigator.userAgentData?.brands?.some((b) => b.brand === "Chromium");
  const solid = matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)").matches;
  if (!chromium || solid || !CSS.supports("backdrop-filter", "url(#liquid)")) return;
  // The lens is a desktop flourish. An SVG filter over the page is costly for a phone's GPU, and the map behind it is
  // computed pixel by pixel at startup, so touch screens keep the CSS glass (which looks nearly the same).
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (!fine) return;
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  document.body.append(svg);

  const KEEP = ["1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0", "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0", "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0"];
  const passes = fine
    ? [-36, -39, -42].map((k, i) => `<feDisplacementMap in="SourceGraphic" in2="map" scale="${k}" xChannelSelector="R" yChannelSelector="G" result="d${i}"/><feColorMatrix in="d${i}" type="matrix" values="${KEEP[i]}" result="c${i}"/>`).join("") +
      `<feBlend in="c0" in2="c1" mode="screen" result="rg"/><feBlend in="rg" in2="c2" mode="screen"/>`
    : `<feDisplacementMap in="SourceGraphic" in2="map" scale="-38" xChannelSelector="R" yChannelSelector="G"/>`;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  const lens = (el, id) => {
    if (!el) return;
    svg.insertAdjacentHTML("beforeend", `<filter id="${id}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB" x="0" y="0"><feImage result="map" x="0" y="0" preserveAspectRatio="none"/>${passes}</filter>`);
    const filter = svg.lastElementChild, image = filter.querySelector("feImage");
    const canvas = document.createElement("canvas");
    let size = "";

    // Each pixel's colour says where to look instead: neutral grey inside, pushed along the rim's normal near the
    // edge (always inward, where the backdrop exists), most strongly right at it, so the middle and its text stay calm.
    const draw = () => {
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
      if (!w || !h || size === `${w}x${h}`) return;
      size = `${w}x${h}`;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      const img = ctx.createImageData(w, h);
      const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2), bezel = Math.min(18, h / 2);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const px = x + 0.5, py = y + 0.5;
          // Distance in from the rounded edge, and the outward direction there.
          const vx = px - clamp(px, r, w - r), vy = py - clamp(py, r, h - r);
          const dist = Math.hypot(vx, vy);
          let inset, nx, ny;
          if (dist > 0) { inset = r - dist; nx = vx / dist; ny = vy / dist; }
          else {
            const left = px, right = w - px, top = py, bottom = h - py;
            inset = Math.min(left, right, top, bottom);
            [nx, ny] = inset === left ? [-1, 0] : inset === right ? [1, 0] : inset === top ? [0, -1] : [0, 1];
          }
          let dx = 0, dy = 0;
          if (inset < bezel) {
            const t = 1 - Math.max(0, inset) / bezel, m = t * t;
            dx = nx * m;
            dy = ny * m;
          }
          const o = (y * w + x) * 4;
          img.data[o] = 128 + dx * 127;
          img.data[o + 1] = 128 + dy * 127;
          img.data[o + 2] = 128;
          img.data[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      for (const node of [filter, image]) { node.setAttribute("width", String(w)); node.setAttribute("height", String(h)); }
      image.setAttribute("href", canvas.toDataURL());
    };
    let settle = 0;
    new ResizeObserver(() => {
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
      if (w && h) for (const node of [filter, image]) { node.setAttribute("width", String(w)); node.setAttribute("height", String(h)); }
      clearTimeout(settle);
      settle = setTimeout(draw, 160);
    }).observe(el);
    draw();
  };

  lens(document.querySelector(".bar-inner"), "liquid");
  lens($("sheet"), "liquid-sheet");
  document.documentElement.classList.add("glass-lens");
}
