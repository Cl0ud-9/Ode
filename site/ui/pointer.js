// Pointer details for a real mouse.

import { $, reduced } from "./context.js";

/* Pointer details for a real mouse only (never touch, never under reduced motion): the cards tilt toward the pointer
   with a soft glare, and panels light up under it. Nothing else follows the cursor. */
export function pointerDetails() {
  if (reduced || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  for (const el of document.querySelectorAll(".tilt")) {
    // The liquid hero card does not tilt, and has no glare (the card is in pieces): nothing to follow the mouse.
    const liquidHero = el.closest(".hero-art") && document.documentElement.classList;
    el.addEventListener("pointermove", (e) => {
      if (liquidHero?.contains("liquid-still")) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.classList.add("tilting");
      el.style.setProperty("--ry", `${((x - 0.5) * 10).toFixed(2)}deg`);
      el.style.setProperty("--rx", `${((0.5 - y) * 8).toFixed(2)}deg`);
      el.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
      el.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
    });
    el.addEventListener("pointerleave", () => {
      el.classList.remove("tilting");
      el.style.setProperty("--rx", "0deg");
      el.style.setProperty("--ry", "0deg");
    });
  }
  for (const el of document.querySelectorAll(".cell, .surface")) {
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  }
}
