// Heavy setting-up (a graphics context, shaders, thousands of dots) is put off until the page is at rest: done in the
// middle of a scroll, it is what makes the scroll stick.

let scrolled = -1e9;
addEventListener("scroll", () => (scrolled = performance.now()), { passive: true });

/** Resolves once the page has not scrolled for `quiet` milliseconds and the browser has a moment to spare. */
export function calm(quiet = 500) {
  return new Promise((done) => {
    const look = () => {
      if (document.hidden) return document.addEventListener("visibilitychange", look, { once: true });
      const wait = scrolled + quiet - performance.now();
      if (wait > 0) return setTimeout(look, wait);
      if (!window.requestIdleCallback) return setTimeout(done, 50);
      requestIdleCallback(() => (performance.now() - scrolled >= quiet ? done() : look()), { timeout: 800 });
    };
    look();
  });
}
