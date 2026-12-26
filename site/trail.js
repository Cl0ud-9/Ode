// The glow the cassette leaves behind it as it crosses the page: one soft, smooth tail in the song's colour. Drawn on a canvas
// of its own over the whole window, so that it stays where the cassette has been and fades there.

export function trail() {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  canvas.className = "trail";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);

  // Where it has been lately, newest last.
  let points = [], colour = "", frame = 0, then = 0, shown = 0;
  const LIFE = 0.9; // seconds
  const FIT = 0.25; // of the window: it is all soft light, and stretches without showing
  const LAYERS = 20;
  const BEHIND = 0.4; // of the cassette's width: how far short of it the tail ends, and half how wide it is there
  // Where the stylesheet leaves it unblurred, on phones and narrow windows, the cassette is small too: there it is drawn a
  // little wider and brighter. The way across is short there for the cassette's size, so it also starts sooner.
  const blurred = matchMedia("(min-width: 961px) and (pointer: fine)");
  // There it is also blurred, so that no step shows in it. That is done to this small drawing itself: blurred by the
  // stylesheet, over the whole window, it cost frames. Safari cannot blur a drawing, and keeps to the stylesheet's way.
  const own = "filter" in g;
  // The size it is shown at, which the drawing is made to. Not the window's: while a phone's address bar slides away the
  // window still gives its old height, and the glow was stretched off the cassette it follows.
  let wide = 0, high = 0;
  new ResizeObserver(([e]) => ({ width: wide, height: high } = e.contentRect)).observe(canvas);

  function paint(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (then || now - 16)) / 1000);
    then = now;
    const across = Math.round((wide || innerWidth) * FIT), down = Math.round((high || innerHeight) * FIT);
    if (canvas.width !== across || canvas.height !== down) {
      canvas.width = across;
      canvas.height = down;
      canvas.style.filter = !own && blurred.matches ? "blur(14px)" : "";
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of points) p.age += dt;
    points = points.filter((p) => p.age < LIFE);
    // It stops short of where the cassette is: its rounded end would otherwise show in front of it, most of all when the
    // cassette is small or coming to rest. Until the cassette has gone that far there is nothing to show.
    const newest = points[points.length - 1];
    let short = newest ? newest.size * (blurred.matches ? BEHIND : 0.25) : 0, cut = points.length - 1, way = null;
    while (cut > 0) {
      const p = points[cut], q = points[cut - 1], step = Math.hypot(p.x - q.x, p.y - q.y);
      if (step >= short) {
        const f = step ? short / step : 0;
        way = points.slice(0, cut).concat({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, size: p.size, age: p.age });
        break;
      }
      short -= step;
      cut--;
    }
    if (way && way.length > 1) {
      const head = way[way.length - 1], tail = way[0];
      // Its width and strength, and how long a way (in cassettes) it takes to show at all and to show in full.
      const [spread, bright, from, to] = blurred.matches ? [1, 0.056, 0.4, 1.2] : [1.18, 0.072, 0.2, 0.75];
      // Creeping along, the cassette leaves too short a way to draw: rounded off, it would be a round puff that swelled
      // and went. So the glow shows only once it is long enough to read as a tail, and eases in and out.
      const long = way.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - way[i - 1].x, p.y - way[i - 1].y) : 0), 0) / head.size;
      shown += (Math.min(1, Math.max(0, long - from) / (to - from)) - shown) * (1 - Math.exp(-dt * 9));
      const slim = Math.min(1, long / 1.2);
      // Which way is sideways at each point, and how wide the tail is there: it narrows to nothing at the old end.
      const spine = way.map((p, i) => {
        const a = way[Math.max(0, i - 1)], b = way[Math.min(way.length - 1, i + 1)];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { x: p.x * FIT, y: p.y * FIT, nx: -(b.y - a.y) / len, ny: (b.x - a.x) / len, half: p.size * FIT * BEHIND * spread * slim * (1 - p.age / LIFE) * Math.sqrt(i / (way.length - 1)) };
      });
      const end = spine[spine.length - 1], heading = Math.atan2(-end.nx, end.ny);
      const fade = g.createLinearGradient(tail.x * FIT, tail.y * FIT, head.x * FIT, head.y * FIT);
      fade.addColorStop(0, "rgba(0,0,0,0)");
      fade.addColorStop(0.6, "rgba(0,0,0,0.7)");
      fade.addColorStop(1, "rgba(0,0,0,1)");
      g.fillStyle = fade;
      g.globalAlpha = bright * shown * (1 - head.age / LIFE);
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
      // Nothing of it may come level with the cassette: wider than the cassette is, it would show round the sides and seem
      // to run ahead. So it is wiped away towards the cassette, along the way it is going.
      const away = Math.hypot(newest.x - head.x, newest.y - head.y) || 1, ux = (newest.x - head.x) / away, uy = (newest.y - head.y) / away;
      const back = (n) => [(newest.x - ux * newest.size * n) * FIT, (newest.y - uy * newest.size * n) * FIT];
      const wipe = g.createLinearGradient(...back(0.6), ...back(0.2));
      wipe.addColorStop(0, "#000");
      wipe.addColorStop(1, "rgba(0,0,0,0)");
      g.globalCompositeOperation = "destination-in";
      g.fillStyle = wipe;
      g.fillRect(0, 0, canvas.width, canvas.height);
      if (own && blurred.matches) {
        g.globalCompositeOperation = "copy";
        g.filter = `blur(${14 * FIT}px)`;
        g.drawImage(canvas, 0, 0);
        g.filter = "none";
      }
      g.globalCompositeOperation = "source-over";
    }
    else shown = 0;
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
        if (before && (last.x - before.x) * (x - last.x) + (last.y - before.y) * (y - last.y) < 0) { points = []; shown = 0; }
      }
      points.push({ x, y, size, age: 0 });
      points = points.slice(-90);
      frame ||= requestAnimationFrame(paint);
    },
  };
}
