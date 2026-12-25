// The glow the cassette leaves behind it as it crosses the page: a comet's tail in bands of colour, the song's first. Drawn on a canvas
// of its own over the whole window, so that it stays where the cassette has been and fades there.

export function trail() {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  canvas.className = "trail";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);

  // One soft round light in each colour, drawn once and stamped from then on.
  const lights = new Map();
  function light(colour) {
    if (lights.has(colour)) return lights.get(colour);
    const c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = c.height = 128;
    x.fillStyle = colour;
    x.fillRect(0, 0, 128, 128);
    const soft = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    soft.addColorStop(0, "#000");
    soft.addColorStop(0.4, "rgba(0,0,0,0.5)");
    soft.addColorStop(1, "rgba(0,0,0,0)");
    x.globalCompositeOperation = "destination-in";
    x.fillStyle = soft;
    x.fillRect(0, 0, 128, 128);
    lights.set(colour, c);
    return c;
  }

  let marks = [], last = null, frame = 0, then = 0, scale = 1;
  const LIFE = 0.85; // seconds

  function paint(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (then || now - 16)) / 1000);
    then = now;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    marks = marks.filter((m) => (m.age += dt) < LIFE);
    // Laid over one another, not added together: adding would wash the colours out to white.
    for (const m of marks) {
      const left = 1 - m.age / LIFE, size = m.size * (0.18 + 0.3 * left);
      g.globalAlpha = 0.24 * left;
      for (const [image, at] of m.bands) {
        // The bands draw together as they fade: the tail tapers.
        const off = at * m.size * (0.35 + 0.65 * left);
        g.drawImage(image, m.x + m.nx * off - size / 2, m.y + m.ny * off - size / 2, size, size);
      }
    }
    if (marks.length) frame = requestAnimationFrame(paint);
    else then = 0;
  }

  return {
    /** The cassette is now centred on (x, y) and this large: lay light along the way it has come. */
    move(x, y, size, colour) {
      const from = last;
      last = { x, y };
      if (!from) return;
      const gone = Math.hypot(x - from.x, y - from.y);
      if (gone < 1) return;
      const fit = 0.3; // of the window: it is all soft light, and stretches without showing
      if (canvas.width !== Math.round(innerWidth * fit) || canvas.height !== Math.round(innerHeight * fit)) {
        canvas.width = Math.round(innerWidth * fit);
        canvas.height = Math.round(innerHeight * fit);
      }
      scale = fit;
      const bands = [[light("#8b5cff"), -0.33], [light("#ff2fb3"), -0.16], [light(colour), 0], [light("#ffb020"), 0.16], [light("#14c8ff"), 0.33]];
      // Spread across the way it is going.
      const nx = -(y - from.y) / gone, ny = (x - from.x) / gone;
      const steps = Math.min(30, Math.ceil(gone / Math.max(8, size * 0.09)));
      for (let i = 1; i <= steps; i++) {
        marks.push({ x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps, nx, ny, size, age: 0, bands });
      }
      marks = marks.slice(-220);
      frame ||= requestAnimationFrame(paint);
    },
    /** It has stopped travelling: what is lit fades out, and the next move starts afresh. */
    lift() { last = null; },
  };
}
