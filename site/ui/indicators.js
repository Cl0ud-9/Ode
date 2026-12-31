// The pill that slides to the chosen button in a group.

import { $ } from "./context.js";

/** Marks a button pressed in its group and slides the group's indicator to it. */
export function press(group, btn) {
  group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
  placeIndicator(group, false);
}

/** Moves groups' indicators under their pressed buttons (measured, so it also works when the group wraps). Every size is read
    before anything is written: a read after a write makes the browser lay the whole page out again, and on a phone each of
    those took long enough to be felt. */
function placeIndicators(groups, instant) {
  const spots = [];
  for (const group of groups) {
    const ind = group.querySelector(".indicator");
    const on = group.querySelector('button[aria-pressed="true"]');
    if (ind && on) spots.push({ ind, w: on.offsetWidth, h: on.offsetHeight, x: on.offsetLeft, y: on.offsetTop });
  }
  for (const { ind, w, h, x, y } of spots) {
    ind.classList.toggle("instant", instant);
    ind.style.width = `${w}px`;
    ind.style.height = `${h}px`;
    ind.style.setProperty("--ix", `${x}px`);
    ind.style.setProperty("--iy", `${y}px`);
  }
  if (instant && spots.length) requestAnimationFrame(() => spots.forEach(({ ind }) => ind.classList.remove("instant")));
}

const placeIndicator = (group, instant) => placeIndicators([group], instant);

/** The automatic callers (the page starting, fonts arriving, a resize, a group's own size changing) fire together: they are
    merged into one placement of every group that asked, in the next frame. */
const waiting = new Set();

export function placeSoon(group) {
  waiting.add(group);
  if (waiting.size > 1) return;
  requestAnimationFrame(() => { const all = [...waiting]; waiting.clear(); placeIndicators(all, true); });
}

/* ---------- The bar ---------- */
