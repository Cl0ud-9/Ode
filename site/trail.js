// The glow the cassette leaves behind it as it crosses the page: one soft, smooth tail in the song's colour. Drawn on a canvas
// of its own over the whole window, so that it stays where the cassette has been and fades there.

export function trail() {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  canvas.className = "trail";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);

  // Where it has been lately, newest last.
  let points = [], colour = "", frame = 0, then = 0;
  const LIFE = 0.9; // seconds
  const FIT = 0.25; // of the window: it is all soft light, and stretches without showing
  const LAYERS = 20;

  function paint(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (then || now - 16)) / 1000);
    then = now;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of points) p.age += dt;
    points = points.filter((p) => p.age < LIFE);
    if (points.length > 1) {
      const head = points[points.length - 1], tail = points[0];
      // Which way is sideways at each point, and how wide the tail is there: it narrows to nothing at the old end.
      const spine = points.map((p, i) => {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { x: p.x * FIT, y: p.y * FIT, nx: -(b.y - a.y) / len, ny: (b.x - a.x) / len, half: p.size * FIT * 0.5 * (1 - p.age / LIFE) * Math.sqrt(i / (points.length - 1)) };
      });
      const end = spine[spine.length - 1], heading = Math.atan2(-end.nx, end.ny);
      const fade = g.createLinearGradient(tail.x * FIT, tail.y * FIT, head.x * FIT, head.y * FIT);
      fade.addColorStop(0, "rgba(0,0,0,0)");
      fade.addColorStop(0.6, "rgba(0,0,0,0.7)");
      fade.addColorStop(1, "rgba(0,0,0,1)");
      g.fillStyle = fade;
      g.globalAlpha = 0.052 * (1 - head.age / LIFE);
      // The same shape at many widths, one over another: dense in the middle, soft at the sides.
      for (let layer = 1; layer <= LAYERS; layer++) {
        const wide = layer / LAYERS;
        g.beginPath();
        for (const p of spine) g.lineTo(p.x + p.nx * p.half * wide, p.y + p.ny * p.half * wide);
        g.arc(end.x, end.y, end.half * wide, heading + Math.PI / 2, heading - Math.PI / 2, true);
        for (let i = spine.length - 1; i >= 0; i--) g.lineTo(spine[i].x - spine[i].nx * spine[i].half * wide, spine[i].y - spine[i].ny * spine[i].half * wide);
        g.fill();
      }
      // Drawn as shade, then all of it turned to the song's colour.
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-in";
      g.fillStyle = colour;
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.globalCompositeOperation = "source-over";
    }
    if (points.length) frame = requestAnimationFrame(paint);
    else then = 0;
  }

  return {
    /** The cassette is now centred on (x, y) and this large: the tail follows it. */
    move(x, y, size, tint) {
      colour = tint;
      const [before, last] = points.slice(-2);
      if (last) {
        if (Math.hypot(x - last.x, y - last.y) < 2) return;
        // Turning back on itself would fold the tail over: it starts afresh.
        if (before && (last.x - before.x) * (x - last.x) + (last.y - before.y) * (y - last.y) < 0) points = [];
      }
      if (canvas.width !== Math.round(innerWidth * FIT) || canvas.height !== Math.round(innerHeight * FIT)) {
        canvas.width = Math.round(innerWidth * FIT);
        canvas.height = Math.round(innerHeight * FIT);
      }
      points.push({ x, y, size, age: 0 });
      points = points.slice(-90);
      frame ||= requestAnimationFrame(paint);
    },
  };
}
