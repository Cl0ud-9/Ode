// The cassette on the first screen, modelled in code with three.js: a soft matte shell in the song's colour, the cover
// printed across its label, and two reels that turn and pass the tape across while the preview plays. preview.js decides
// what it does; this only draws it.
import { calm } from "./calm.js";
import * as T from "./vendor/three.js";

/** A rounded rectangle, centred on (x, y). */
function rounded(w, h, r, x = 0, y = 0, path = new T.Shape()) {
  const l = x - w / 2, b = y - h / 2;
  path.moveTo(l + r, b);
  path.lineTo(l + w - r, b);
  path.quadraticCurveTo(l + w, b, l + w, b + r);
  path.lineTo(l + w, b + h - r);
  path.quadraticCurveTo(l + w, b + h, l + w - r, b + h);
  path.lineTo(l + r, b + h);
  path.quadraticCurveTo(l, b + h, l, b + h - r);
  path.lineTo(l, b + r);
  path.quadraticCurveTo(l, b, l + r, b);
  return path;
}

const slab = (shape, depth, bevel) => {
  // `depth` is the whole thickness, the rounded edges included.
  const g = new T.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 18 });
  g.translate(0, 0, bevel - depth / 2);
  return g;
};

// The label and the window through it, in the model's units.
const LABEL = { w: 3.52, h: 1.78, y: 0.18 }; // clear of the screws at the corners
const WINDOW = { w: 1.9, h: 0.66, y: -0.05 };
const REEL = 0.62;
const FONT = '"Google Sans Flex", system-ui, sans-serif';
const COMIC = `"Ode Comic", ${FONT}`;

// Drawn like a frame of an animated film: flat colour, shade with a hard edge, and an ink line round every part.
const INK = "#12070a";
const LINE_VERT = `attribute vec3 soft;uniform float width;
void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position+soft*width,1.);}`;
const LINE_FRAG = `uniform vec3 colour;
void main(){gl_FragColor=vec4(colour,1.);
  #include <colorspace_fragment>
}`;

/** Each corner's normal averaged over every face that meets there, so the swollen outline has no gaps. */
function soften(geometry) {
  if (geometry.attributes.soft) return;
  const at = geometry.attributes.position, normal = geometry.attributes.normal, sums = new Map();
  const keys = Array.from({ length: at.count }, (_, i) => `${at.getX(i).toFixed(3)},${at.getY(i).toFixed(3)},${at.getZ(i).toFixed(3)}`);
  keys.forEach((key, i) => {
    const sum = sums.get(key) ?? sums.set(key, [0, 0, 0]).get(key);
    sum[0] += normal.getX(i);
    sum[1] += normal.getY(i);
    sum[2] += normal.getZ(i);
  });
  const soft = new Float32Array(at.count * 3);
  keys.forEach((key, i) => {
    const [x, y, z] = sums.get(key), length = Math.hypot(x, y, z) || 1;
    soft.set([x / length, y / length, z / length], i * 3);
  });
  geometry.setAttribute("soft", new T.BufferAttribute(soft, 3));
}

export function cassetteScene(host, { reduced }) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 4 / 3, 0.1, 60);
  camera.position.set(0, 0, 8.35);

  scene.add(new T.HemisphereLight(0xffffff, 0x3a3038, 1.7));
  const key = new T.DirectionalLight(0xffffff, 1.5);
  key.position.set(3, 4, 6);
  scene.add(key);
  const rim = new T.DirectionalLight(0xffffff, 1.8);
  rim.position.set(-5, 2, -3);
  scene.add(rim);

  // Three tones and nothing between them.
  const steps = document.createElement("canvas");
  steps.width = 4;
  steps.height = 1;
  ["#666", "#999", "#e6e6e6", "#fff"].forEach((tone, i) => {
    const g = steps.getContext("2d");
    g.fillStyle = tone;
    g.fillRect(i, 0, 1, 1);
  });
  const gradientMap = new T.CanvasTexture(steps);
  gradientMap.minFilter = gradientMap.magFilter = T.NearestFilter;
  gradientMap.generateMipmaps = false;
  const cel = (color) => new T.MeshToonMaterial({ color, gradientMap });
  const shell = cel(0xd2455c), lip = cel(0xb07a2a), well = cel(0x1c0f12), tape = cel(0x3a2420), hub = cel(0xffffff),
    pin = cel(0xffa1a3), shapeA = cel(0xffa1a3), shapeB = cel(0xffbb66);
  const ink = (width) => new T.ShaderMaterial({ vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, side: T.BackSide,
    uniforms: { colour: { value: new T.Color(INK) }, width: { value: width } } });
  const bold = ink(0.04), fine = ink(0.016);

  const tilt = new T.Group(), body = new T.Group();
  scene.add(tilt);
  tilt.add(body);

  const add = (geometry, material, x = 0, y = 0, z = 0, parent = body) => {
    const m = new T.Mesh(geometry, material);
    m.position.set(x, y, z);
    parent.add(m);
    if (material.isMeshToonMaterial) {
      soften(geometry);
      // A heavy line round the big shapes, a fine one round the small parts.
      geometry.computeBoundingSphere();
      m.add(new T.Mesh(geometry, geometry.boundingSphere.radius > 0.33 ? bold : fine));
    }
    return m;
  };
  const disc = (radius, depth, material, x, y, z, parent = body) => {
    const m = add(new T.CylinderGeometry(radius, radius, depth, 48), material, x, y, z, parent);
    m.rotation.x = Math.PI / 2;
    return m;
  };

  // The shell, and the thicker foot where the tape comes out.
  add(slab(rounded(4, 2.55, 0.24), 0.5, 0.12), shell);
  const foot = new T.Shape();
  foot.moveTo(-1.45, -1.26);
  foot.lineTo(-1.18, -0.78);
  foot.lineTo(1.18, -0.78);
  foot.lineTo(1.45, -1.26);
  foot.closePath();
  add(slab(foot, 0.64, 0.05), lip);
  for (const x of [-0.72, -0.28, 0.28, 0.72]) disc(0.085, 0.68, well, x, -1.05, 0);
  for (const [x, y] of [[-1.87, 1.15], [1.87, 1.15], [-1.87, -1.13], [1.87, -1.13]]) {
    disc(0.085, 0.54, hub, x, y, 0.005);
    for (const z of [0.29, -0.28]) for (const turn of [0.6, 0.6 + Math.PI / 2]) add(new T.BoxGeometry(0.11, 0.025, 0.02), well, x, y, z).rotation.z = turn;
  }
  for (const x of [-1.04, 1.04]) disc(0.1, 0.7, hub, x, -1.04, 0);

  // The window: a dark well, the tape wound on each reel, and the toothed hubs.
  add(new T.ShapeGeometry(rounded(WINDOW.w + 0.06, WINDOW.h + 0.06, 0.36, 0, WINDOW.y + LABEL.y), 24), well, 0, 0, 0.253);
  const reels = [-REEL, REEL].map((x) => {
    const y = WINDOW.y + LABEL.y;
    const wound = disc(1, 0.012, tape, x, y, 0.262);
    const wheel = new T.Group();
    wheel.position.set(x, y, 0.272);
    wheel.scale.set(0.9, 0.9, 0.35);
    body.add(wheel);
    add(new T.TorusGeometry(0.2, 0.055, 14, 40), hub, 0, 0, 0, wheel);
    for (let i = 0; i < 6; i++) {
      const tooth = add(new T.BoxGeometry(0.055, 0.1, 0.06), hub, 0, 0, 0, wheel), a = (i / 6) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * 0.125, Math.sin(a) * 0.125, 0);
      tooth.rotation.z = a - Math.PI / 2;
    }
    disc(0.045, 0.06, pin, 0, 0, 0, wheel);
    return { wound, wheel };
  });

  // The label: a print with the window cut out of it, and one for the back.
  // Everything is laid out in the w by h given here. A little finer than that on a large screen and no more:
  // beyond what the screen can show, the dots only cost memory and time.
  const fineness = renderer.capabilities.maxTextureSize >= 4096 && Math.min(screen.width, screen.height) > 700 ? 1.25 : 1;
  const print = (w, h) => {
    const canvas = document.createElement("canvas");
    canvas.width = w * fineness;
    canvas.height = h * fineness;
    const g = canvas.getContext("2d");
    g.scale(fineness, fineness);
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return { c: { width: w, height: h }, g, texture };
  };

  // A change of colour or of song is faded into the living cassette: it goes on turning and playing all the while. The
  // shell and the labels change first; the waves, notes and sparks that leave it take their new colour a little after.
  const TURN_MS = 900, PRINT_MS = 800, PARTICLES_AFTER = 600;
  const shifting = new Map(), printing = new Map();
  const changing = () => shifting.size > 0 || printing.size > 0;
  const worthFading = () => !reduced && compiled && visible;
  const smoothly = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
  /** Turns a colour of the model towards another. */
  function shift(color, to, after = 0) {
    if (!worthFading()) {
      shifting.delete(color);
      color.copy(to);
      return;
    }
    shifting.set(color, { from: color.clone(), to: to.clone(), at: performance.now() + after });
  }
  /** Call before painting a sheet anew. What is on the graphics chip is kept as the old print, and the new painting goes
      to a texture of its own; the two are mixed until the new one has taken over. */
  function renew(sheet, after = 0) {
    if (!worthFading()) return;
    const old = sheet.texture, next = new T.CanvasTexture(old.image);
    next.colorSpace = old.colorSpace;
    next.anisotropy = old.anisotropy;
    sheet.texture = next;
    printing.get(sheet)?.old.dispose(); // overtaken part-way: only the newest two are kept
    const worn = [];
    scene.traverse((o) => { if (o.material?.map === old) worn.push(o.material); });
    for (const m of worn) {
      m.map = next;
      m.userData.fade.mapWas.value = old;
      m.userData.fade.was.value = 1;
    }
    printing.set(sheet, { old, worn, at: performance.now() + after });
    wake();
  }
  /** Carries every change under way on to `now`. */
  function blend(now) {
    const meterTurning = shifting.has(level);
    for (const [color, s] of shifting) {
      const k = smoothly((now - s.at) / TURN_MS);
      color.lerpColors(s.from, s.to, k);
      if (k === 1) shifting.delete(color);
    }
    for (const [sheet, p] of printing) {
      const k = smoothly((now - p.at) / PRINT_MS);
      for (const m of p.worn) m.userData.fade.was.value = 1 - k;
      if (k < 1) continue;
      for (const m of p.worn) m.userData.fade.mapWas.value = m.map;
      p.old.dispose();
      printing.delete(sheet);
    }
    if (meterTurning) drawWave(); // standing still, nothing else would draw it again
  }
  /** Gives every printed material its second, outgoing, print. */
  function fadable() {
    scene.traverse(({ material: m }) => {
      if (!m?.map || m.userData.fade) return;
      const fade = (m.userData.fade = { mapWas: { value: m.map }, was: { value: 0 } }), bias = m.userData.bias ?? 0;
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, fade);
        shader.fragmentShader = "uniform sampler2D mapWas;\nuniform float was;\n" + shader.fragmentShader.replace("#include <map_fragment>",
          // The outgoing print is read only while there is one: at rest a pixel costs no more than it did.
          `vec4 ink = texture2D(map, vMapUv, float(${bias}));
          if (was > 0.0) ink = mix(ink, texture2D(mapWas, vMapUv, float(${bias})), was);
          diffuseColor *= ink;`);
      };
      m.customProgramCacheKey = () => `ode-fade ${bias}`;
    });
  }
  const front = print(1440, 728), back = print(1440, 728);
  // Read a little finer than the graphics card would pick: its own choice leaves small lettering soft.
  const plate = (texture) => Object.assign(new T.MeshBasicMaterial({ map: texture, transparent: true }), { userData: { bias: -0.6 } });
  const face = add(new T.PlaneGeometry(LABEL.w, LABEL.h), plate(front.texture), 0, LABEL.y, 0.272);
  add(new T.PlaneGeometry(LABEL.w, LABEL.h), plate(back.texture), 0, LABEL.y, -0.256).rotation.y = Math.PI;

  // The line of side B under the pointer, and the one playing: each a small sheet of its own laid over the print, with
  // the line written again on it, on top of its colour. Moving from line to line only draws one small sheet; printing
  // the whole back again for it cost several frames a time.
  const marker = (ringed) => {
    const art = print(1284, 104);
    const m = add(new T.PlaneGeometry((LABEL.w * art.c.width) / 1440, (LABEL.h * art.c.height) / 728), plate(art.texture), 0, 0, -0.259);
    m.rotation.y = Math.PI;
    m.material.depthWrite = false;
    m.renderOrder = 1;
    m.visible = false;
    let drawn = "";
    return Object.assign(m, {
      /** Laid on a line of the list, or put away. */
      on(line) {
        m.visible = line >= 0;
        if (line < 0) return;
        m.position.y = LABEL.y + (0.5 - (256 + line * 110) / 728) * LABEL.h;
        const song = earlier[line], now = [line, colour.primary, song.title, song.artist, fontsIn].join("|");
        if (now === drawn) return;
        drawn = now;
        const { g, c, texture } = art;
        g.clearRect(0, 0, c.width, c.height);
        g.beginPath();
        g.roundRect(6, 6, c.width - 12, c.height - 12, 18);
        g.fillStyle = colour.primary;
        g.fill();
        if (ringed) {
          g.lineWidth = 7;
          g.strokeStyle = INK;
          g.stroke();
        }
        g.save();
        g.translate(-78, -(204 + line * 110));
        written(g, line);
        g.restore();
        texture.needsUpdate = true;
      },
    });
  };
  const hovered = marker(true), sounding = marker(false);

  // The site's own Material shapes keep it company, one to each corner of the sides.
  const blob = (size, lobes, depth) => {
    const shape = new T.Shape();
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * Math.PI * 2, r = size * (1 + depth * Math.cos(lobes * a));
      if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.moveTo(r, 0);
    }
    return slab(shape, size * 0.7, size * 0.22);
  };
  const toys = [
    [blob(0.25, 9, 0.07), shapeA, -2.75, 1.5, -0.4], // cookie
    [blob(0.19, 4, 0.18), shapeB, 2.8, 1.5, -0.3], // clover
    [blob(0.17, 8, 0.1), shapeB, -2.95, -0.25, -0.2], // flower
    [blob(0.23, 12, 0.09), shapeA, 2.95, -0.4, -0.3], // burst
  ].map(([geometry, material, x, y, z], i) => {
    const m = add(geometry, material, x, y, z);
    m.userData = { x, y, i };
    return m;
  });

  // Everything the music throws off. It grows out from inside the shell, and goes back the same way.
  const halo = new T.Group();
  halo.renderOrder = 1; // drawn after every part of the cassette, or the paint on its edges would cover the words
  body.add(halo);

  // Sound waves: the site's wavy line, bent into arcs that leave both sides while it plays.
  class Wavy extends T.Curve {
    getPoint(u, out = new T.Vector3()) {
      const a = (u - 0.5) * 1.15, r = 1 + 0.028 * Math.sin(u * Math.PI * 2 * 5);
      return out.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    }
  }
  const curve = new Wavy(), line = new T.TubeGeometry(curve, 100, 0.028, 10), cap = new T.SphereGeometry(0.028, 12, 8);
  const ends = [curve.getPoint(0), curve.getPoint(1)];
  const waves = [];
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const material = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }); // flat already
    const m = add(line, material, side * 1.88, 0, 0, halo); // starts inside the shell and comes out of its side
    for (const end of ends) add(cap, material, end.x, end.y, 0, m);
    m.rotation.z = side > 0 ? 0 : Math.PI;
    waves.push({ m, i });
  }

  // And off the top, spread wider to suit the longer edge.
  for (let i = 0; i < 3; i++) {
    const material = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const m = add(line, material, 0, 1.05, 0, halo);
    for (const end of ends) add(cap, material, end.x, end.y, 0, m);
    m.rotation.z = Math.PI / 2;
    waves.push({ m, i, wide: 1.6 });
  }

  // While it plays, the frame comes alive: rays turning behind, notes popping out of the top, sparks twinkling.
  const drawing = (draw) => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    c.getContext("2d").scale(2, 2); // drawn on a 256 square
    const texture = new T.CanvasTexture(c);
    texture.colorSpace = T.SRGBColorSpace;
    const art = {
      texture,
      repaint(colour) {
        renew(art, PARTICLES_AFTER);
        const g = c.getContext("2d");
        g.clearRect(0, 0, 256, 256);
        draw(g, colour);
        art.texture.needsUpdate = true;
      },
    };
    return art;
  };
  const rays = drawing((g, colour) => {
    g.fillStyle = colour;
    for (let i = 0; i < 16; i++) {
      g.beginPath();
      g.moveTo(128, 128);
      g.arc(128, 128, 128, (i / 16) * Math.PI * 2, ((i + 0.45) / 16) * Math.PI * 2);
      g.fill();
    }
    // Fading out before the edge of the frame.
    const fade = g.createRadialGradient(128, 128, 40, 128, 128, 126);
    fade.addColorStop(0, "#000");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    g.globalCompositeOperation = "destination-in";
    g.fillStyle = fade;
    g.fillRect(0, 0, 256, 256);
    g.globalCompositeOperation = "source-over";
  });
  const inked = (path) => drawing((g, colour) => {
    g.lineJoin = g.lineCap = "round";
    g.strokeStyle = INK;
    g.fillStyle = colour;
    path(g);
  });
  const note = (double) => inked((g) => {
    const heads = double ? [[72, 188], [176, 168]] : [[104, 184]];
    const stems = () => {
      g.beginPath();
      for (const [x, y] of heads) { g.moveTo(x + 24, y); g.lineTo(x + 24, y - 128); }
      if (double) { g.moveTo(96, 60); g.lineTo(200, 40); } else { g.moveTo(128, 56); g.quadraticCurveTo(196, 72, 180, 128); }
    };
    const fill = g.fillStyle;
    for (const [width, stroke] of [[40, INK], [18, fill]]) {
      g.lineWidth = width;
      g.strokeStyle = stroke;
      stems();
      g.stroke();
    }
    for (const [x, y] of heads) {
      g.beginPath();
      g.ellipse(x, y, 34, 26, -0.4, 0, Math.PI * 2);
      g.lineWidth = 22;
      g.strokeStyle = INK;
      g.stroke();
      g.fill();
    }
  });
  const spark = inked((g) => {
    g.beginPath();
    g.moveTo(128, 20);
    for (const [cx, cy, x, y] of [[146, 110, 236, 128], [146, 146, 128, 236], [110, 146, 20, 128], [110, 110, 128, 20]]) g.quadraticCurveTo(cx, cy, x, y);
    g.lineWidth = 18;
    g.stroke();
    g.fill();
  });
  const drawings = [note(false), note(true), spark];
  const flatly = (map) => new T.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false });
  const burst = add(new T.PlaneGeometry(4.9, 4.9), new T.MeshBasicMaterial({ map: rays.texture, transparent: true, opacity: 0, depthWrite: false }), 0, 0, -1.6, tilt);
  burst.renderOrder = -1;
  const notes = Array.from({ length: 8 }, (_, i) => {
    const s = new T.Sprite(flatly(drawings[i % 2].texture));
    halo.add(s);
    return s;
  });
  const sparks = [[-3.1, 0.75], [-1.9, 2.05], [1.5, 2.15], [3.15, 0.6], [2.75, -1.65], [-2.8, -1.5]].map(([x, y]) => {
    const s = new T.Sprite(flatly(drawings[2].texture));
    s.userData = { x, y };
    halo.add(s);
    return s;
  });
  const WORDS = ["BOOM!", "YEAH!", "THUMP", "WOO!", "HEY!"];
  const shouts = WORDS.map(() => {
    const art = print(360, 180), s = new T.Sprite(flatly(art.texture));
    halo.add(s);
    return { art, s };
  });
  function shout() {
    shouts.forEach(({ art: sheet }, i) => {
      renew(sheet, PARTICLES_AFTER);
      const { g, c, texture } = sheet;
      g.clearRect(0, 0, c.width, c.height);
      // A jagged burst with the word inked across it.
      g.beginPath();
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2, r = k % 2 ? 0.7 : 1;
        g.lineTo(180 + Math.cos(a) * 172 * r, 90 + Math.sin(a) * 84 * r);
      }
      g.closePath();
      g.fillStyle = i % 2 ? colour.primary : colour.warm;
      g.fill();
      g.lineWidth = 9;
      g.lineJoin = "round";
      g.strokeStyle = INK;
      g.stroke();
      g.font = `78px ${COMIC}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 16;
      g.strokeText(WORDS[i], 180, 94);
      g.fillStyle = "#fff3df";
      g.fillText(WORDS[i], 180, 94);
      texture.needsUpdate = true;
    });
  }
  const bit = (path) => inked((g) => { g.lineWidth = 26; path(g); g.stroke(); g.fill(); });
  const bits = [
    bit((g) => { g.beginPath(); g.moveTo(128, 30); g.lineTo(226, 210); g.lineTo(30, 210); g.closePath(); }),
    bit((g) => { g.beginPath(); g.arc(128, 128, 90, 0, Math.PI * 2); }),
    bit((g) => { g.beginPath(); g.moveTo(150, 14); g.lineTo(60, 140); g.lineTo(118, 140); g.lineTo(96, 242); g.lineTo(200, 100); g.lineTo(138, 100); g.closePath(); }),
  ];
  const confetti = Array.from({ length: 22 }, (_, i) => {
    const s = new T.Sprite(flatly(bits[i % 3].texture));
    halo.add(s);
    return s;
  });
  // What it throws off is drawn at one size wherever the cassette is, so nothing swells as it settles in the corner.
  const SIZE = 0.72;
  function party(t, on) {
    shouts.forEach(({ s }, i) => {
      const p = (t * 0.42 + i / shouts.length) % 1, side = i % 2 ? 1 : -1, out = 1 - (1 - p) ** 3;
      const pop = p < 0.14 ? (p / 0.14) * 1.25 : 1.25 - Math.min(1, (p - 0.14) / 0.12) * 0.25;
      // The fifth goes straight up over the top.
      if (i === 4) s.position.set(Math.sin(t * 1.3) * 0.55, 1.5 + out * 0.85, 0);
      else s.position.set(side * (2.05 + out * 1.1), [1.0, -0.8, -1.05, 0.8][i] + p * 0.25, 0);
      s.scale.set(0.86 * pop * (1 + state.bass * 0.25) * SIZE, 0.43 * pop * (1 + state.bass * 0.25) * SIZE, 1);
      s.material.rotation = state.roll + (i === 4 ? 0 : -side * 0.22) + Math.sin(t * 9 + i) * 0.05;
      s.material.opacity = on * Math.min(1, (1 - p) * 3);
      s.visible = s.material.opacity > 0.01;
    });
    confetti.forEach((s, i) => {
      // Each has its own place along the side, its own throw, and falls as it goes.
      const p = (t * (0.5 + (i % 5) * 0.06) + i * 0.137) % 1, side = i % 2 ? 1 : -1;
      s.position.set(side * (2.05 + p * (0.75 + (i % 4) * 0.3)), -1.15 + ((i * 7) % 11) * 0.23 + p * (0.5 + (i % 3) * 0.3) - p * p * 1.1, 0);
      s.scale.setScalar(0.09 + (i % 3) * 0.025 + state.bass * 0.09);
      s.material.rotation = t * (2 + (i % 3)) * side + i;
      s.material.opacity = on * Math.min(1, (1 - p) * 2.5);
      s.visible = s.material.opacity > 0.01;
    });
  }
  function celebrate(t) {
    const reach = state.out * state.out * (3 - 2 * state.out), on = reach * (1 - state.leave);
    halo.scale.setScalar(0.35 + 0.65 * reach + 0.3 * state.leave);
    halo.rotation.y = -state.swing; // it stays facing us while the cassette spins
    halo.visible = on > 0.001; // nothing while quiet (or under reduced motion)
    burst.material.opacity = on * (0.2 + state.bass * 0.3);
    burst.rotation.z = -t * 0.22;
    burst.scale.setScalar(0.92 + state.bass * 0.18);
    burst.visible = on > 0.01;
    party(t, on);
    notes.forEach((s, i) => {
      const p = (t * 0.34 + i / notes.length) % 1, side = i % 2 ? 1 : -1;
      // Popping out past full size, then drifting up and fading.
      const pop = p < 0.16 ? (p / 0.16) * 1.35 : 1.35 - Math.min(1, (p - 0.16) / 0.12) * 0.35;
      // Born inside the shell, where it is hidden, then up out of the top edge and fanning outward.
      s.position.set(side * (0.3 + (i % 4) * 0.48 + p * 1.2) + Math.sin(p * 9 + i) * 0.14 * p, 0.95 + p * 1.45, 0);
      s.scale.setScalar(0.38 * pop * (1 + state.bass * 0.3) * SIZE);
      s.material.rotation = state.roll + Math.sin(p * 7 + i) * 0.35;
      s.material.opacity = on * Math.min(1, (1 - p) * 2.2);
      s.visible = s.material.opacity > 0.01;
    });
    sparks.forEach((s, i) => {
      const flash = Math.max(0, Math.sin(t * 3.1 + i * 2.4)) ** 3;
      // Thrown out from the shell as it lights, drawn back as it dies.
      const out = 0.72 + 0.28 * flash;
      s.position.set(s.userData.x * out, s.userData.y * out, 0);
      s.scale.setScalar((0.12 + flash * 0.34 + state.bass * 0.2) * SIZE);
      s.material.rotation = t * 0.8 + i;
      s.material.opacity = on * Math.min(1, flash * 1.6 + state.bass);
      s.visible = s.material.opacity > 0.01;
    });
  }

  const meter = print(880, 88);
  add(new T.PlaneGeometry(2, 0.2), new T.MeshBasicMaterial({ map: meter.texture, transparent: true, depthWrite: false }), 0, LABEL.y - 0.62, 0.276).renderOrder = 1;

  // Spray paint over the shell, and a tag on the foot between its pegs.
  const paintwork = print(1600, 1020), tag = print(240, 150);
  const overspray = add(new T.PlaneGeometry(4, 2.55), plate(paintwork.texture), 0, 0, 0.278);
  const signature = add(new T.PlaneGeometry(0.4, 0.25), plate(tag.texture), 0, -0.93, 0.323);
  // Laid over everything else, and hiding nothing where there is no paint.
  // The same on the other face.
  const behind = [add(new T.PlaneGeometry(4, 2.55), plate(paintwork.texture), 0, 0, -0.278), add(new T.PlaneGeometry(0.4, 0.25), plate(tag.texture), 0, -0.93, -0.323)];
  for (const m of behind) m.rotation.y = Math.PI;
  for (const m of [overspray, signature, ...behind]) { m.material.depthWrite = false; m.renderOrder = 1; }

  // The edges are painted right round: each sheet bends from one face, over the rounded edge, across and onto the other.
  const BEND = 0.124, FLAT = 0.13; // the edge's radius, and half the flat between its two curves
  const wrapped = (length) => {
    const curve = (Math.PI / 2) * BEND, across = curve * 2 + FLAT * 2;
    const sheet = new T.PlaneGeometry(length, across, 1, 48), at = sheet.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const d = across / 2 - at.getY(i);
      let y, out;
      if (d < curve) { const a = d / BEND; y = FLAT + BEND * Math.cos(a); out = BEND * Math.sin(a); }
      else if (d < curve + FLAT * 2) { y = FLAT - (d - curve); out = BEND; }
      else { const a = (d - curve - FLAT * 2) / BEND; y = -FLAT - BEND * Math.sin(a); out = BEND * Math.cos(a); }
      at.setXYZ(i, at.getX(i), y, out);
    }
    return sheet;
  };
  const lidTop = print(1360, 260), lidFoot = print(1360, 260), rimShort = print(800, 260);
  for (const side of [-1, 1]) {
    const flank = add(wrapped(2), plate(rimShort.texture), side * 1.88, 0, 0);
    flank.rotation.set(0, (side * Math.PI) / 2, (side * Math.PI) / 2, "YXZ");
    const lid = add(wrapped(3.4), plate((side > 0 ? lidTop : lidFoot).texture), 0, side * 1.155, 0);
    lid.rotation.x = (-side * Math.PI) / 2;
    // Always painted before the faces, so the lettering on a face is never crossed by what bends over to it.
    for (const m of [flank, lid]) { m.material.depthWrite = false; m.renderOrder = 0.5; }
  }
  // Signed on the back, on the bare shell between the track list and the "XO!": found by turning it over.
  const byline = print(528, 96);
  const signed = add(new T.PlaneGeometry(0.66, 0.12), plate(byline.texture), -1.5, -0.815, -0.281);
  signed.rotation.y = Math.PI;
  signed.material.depthWrite = false;
  signed.renderOrder = 2;

  /** The same scatter every time: a repaint must not move the paint. */
  const scatter = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** One blot of spray paint with its flecks. */
  function splat(g, x, y, r, fill, random) {
    g.fillStyle = fill;
    g.beginPath();
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * Math.PI * 2, far = r * (0.72 + random() * 0.55);
      if (i) g.quadraticCurveTo(x + Math.cos(a - 0.17) * far * 1.18, y + Math.sin(a - 0.17) * far * 1.18, x + Math.cos(a) * far * 0.82, y + Math.sin(a) * far * 0.82);
      else g.moveTo(x + far * 0.82, y);
    }
    g.fill();
    for (let i = 0; i < 16; i++) {
      const a = random() * Math.PI * 2, far = r * (1.15 + random() * 0.75);
      g.beginPath();
      g.arc(x + Math.cos(a) * far, y + Math.sin(a) * far, r * (0.03 + random() * 0.09), 0, Math.PI * 2);
      g.fill();
    }
  }
  /** Outlined lettering for a tag, turned by `turn`. */
  function scrawl(g, text, x, y, size, turn, fill, face) {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.font = face ? `800 ${Math.round(size * 0.8)}px ${face}` : `${size}px ${COMIC}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = size * 0.24;
    g.strokeStyle = INK;
    g.strokeText(text, 0, 0);
    g.fillStyle = fill;
    g.fillText(text, 0, 0);
    g.restore();
  }
  /** A broad stroke of spray paint from one point to another: ragged along both edges, inked, with a shadow under it. */
  function stroke(g, [x0, y0], [x1, y1], wide, fill, random) {
    const long = Math.hypot(x1 - x0, y1 - y0), n = Math.round(long / 34), ax = (x1 - x0) / long, ay = (y1 - y0) / long;
    const edge = (side) => Array.from({ length: n + 1 }, (_, i) => {
      const along = (i / n) * long + (i % n ? (random() - 0.5) * 16 : 0), out = side * (wide / 2 + (random() - 0.5) * 14);
      return [x0 + ax * along - ay * out, y0 + ay * along + ax * out];
    });
    // Torn ends: a point or two thrown past each.
    const tip = ([x, y], way) => [x + ax * way * (16 + random() * 16), y + ay * way * (16 + random() * 16)];
    const points = [...edge(1), tip([x1, y1], 1), ...edge(-1).reverse(), tip([x0, y0], -1)];
    const path = (dx, dy) => {
      g.beginPath();
      points.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy)));
      g.closePath();
    };
    g.lineJoin = "round";
    path(7, 8);
    g.fillStyle = INK;
    g.fill();
    path(0, 0);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = INK;
    g.stroke();
  }
  function spray() {
    renew(paintwork);
    const { g, c, texture } = paintwork, random = scatter(7), cream = "#fff3df";
    const dark = new T.Color(colour.primary).lerp(new T.Color(INK), 0.45).getStyle();
    g.clearRect(0, 0, c.width, c.height);
    g.save();
    g.beginPath();
    g.roundRect(14, 14, c.width - 28, c.height - 28, 84);
    g.clip();
    // Paint all the way round: a dark undercoat, then a bright stroke with its words on it, down every side.
    stroke(g, [90, 46], [1510, 46], 70, dark, random);
    stroke(g, [48, 90], [48, 930], 82, dark, random);
    stroke(g, [1552, 90], [1552, 930], 82, dark, random);
    stroke(g, [420, 47], [1180, 45], 50, cream, random);
    stroke(g, [49, 250], [47, 750], 56, colour.warm, random);
    stroke(g, [1551, 250], [1553, 750], 56, colour.warm, random);
    for (const [x, y, fill] of [[110, 915, colour.warm], [1490, 915, colour.warm]]) splat(g, x, y, 62, fill, random);
    scrawl(g, "TURN IT UP", 800, 48, 60, 0, colour.warm);
    scrawl(g, "PLAY LOUD", 48, 500, 60, -Math.PI / 2, cream);
    scrawl(g, "NO SKIPS", 1552, 500, 60, Math.PI / 2, cream);
    scrawl(g, "XO!", 1470, 915, 82, -0.2, cream);
    scrawl(g, "\u266B", 122, 915, 118, -0.22, cream);
    // Stars, bolts and arrows fill what is left, so no side is bare.
    for (const [x, y, size, turn] of [[345, 48, 62, -0.2], [1255, 48, 62, 0.25], [48, 175, 52, 0.3], [1552, 175, 52, -0.3], [48, 820, 52, -0.2], [1552, 820, 52, 0.2]]) {
      scrawl(g, "\u2605", x, y, size, turn, cream);
    }
    g.lineCap = g.lineJoin = "round";
    for (const [x, way] of [[225, -1], [1375, 1]]) {
      for (const [width, paint] of [[22, INK], [10, cream]]) {
        g.lineWidth = width;
        g.strokeStyle = paint;
        g.beginPath();
        g.moveTo(x - way * 55, 48);
        g.lineTo(x + way * 55, 48);
        g.moveTo(x + way * 28, 28);
        g.lineTo(x + way * 58, 48);
        g.lineTo(x + way * 28, 68);
        g.stroke();
      }
    }
    g.restore();
    texture.needsUpdate = true;
  }
  function edges() {
    const cream = "#fff3df", dark = new T.Color(colour.primary).lerp(new T.Color(INK), 0.45).getStyle();
    // The edges of the shell, seen as it tilts and turns: paint, words between stars, and a zigzag along each curve.
    for (const sheet of [lidTop, lidFoot, rimShort, byline, tag]) renew(sheet);
    for (const [{ c: e, g: h, texture: skin }, words] of [[lidTop, "ODE MIXTAPE"], [lidFoot, "PLAY IT LOUD"], [rimShort, ""]]) {
      const chance = scatter(23);
      h.clearRect(0, 0, e.width, e.height);
      // The two ends keep to the flat of their side: whatever bends over would show along the edge of the face.
      stroke(h, [30, 130], [e.width - 30, 130], words ? 160 : 92, dark, chance);
      stroke(h, [e.width * 0.17, 130], [e.width * 0.83, 130], words ? 104 : 58, words ? cream : colour.warm, chance);
      h.lineCap = h.lineJoin = "round";
      for (const y of words ? [34, 204] : [130]) {
        for (const [width, paint] of [[20, INK], [9, y < 130 ? colour.warm : cream]]) {
          h.lineWidth = width;
          h.strokeStyle = paint;
          h.beginPath();
          for (let x = 30, up = 0; x <= e.width - 30; x += 44, up ^= 1) h.lineTo(x, y + (up ? -13 : 13));
          h.stroke();
        }
      }
      if (words) scrawl(h, words, e.width / 2, 156, 92, 0, colour.warm);
      for (const x of [e.width * 0.09, e.width * 0.91]) scrawl(h, "\u2605", x, 130, 92, x < e.width / 2 ? -0.2 : 0.2, cream);
      skin.needsUpdate = true;
    }
    byline.g.clearRect(0, 0, byline.c.width, byline.c.height);
    // The name is set in the site's own face: the comic one has a zero that reads as the letter O.
    scrawl(byline.g, "by Cl0ud-9", 264, 50, 76, 0, cream, FONT);
    byline.texture.needsUpdate = true;

    tag.g.clearRect(0, 0, tag.c.width, tag.c.height);
    splat(tag.g, 120, 75, 46, colour.primary, scatter(11));
    scrawl(tag.g, "ODE!", 120, 78, 92, -0.14, cream);
    tag.texture.needsUpdate = true;
  }

  let worn = "", fontsIn = false, art = null, earlier = [], title = "", artist = "", marked = null, pointed = -1, printed = "A", colour = { primary: "#ffa1a3", deep: "#720c20", warm: "#ffbb66" };

  const fit = (g, text, width) => {
    if (g.measureText(text).width <= width) return text;
    let t = text;
    while (t.length > 1 && g.measureText(`${t}\u2026`).width > width) t = t.slice(0, -1);
    return `${t}\u2026`;
  };
  /** The window's outline on the label canvas, as a hole. */
  const windowPath = (g, grow) => {
    const s = 1440 / LABEL.w, w = (WINDOW.w + grow) * s, h = (WINDOW.h + grow) * s;
    g.beginPath();
    g.roundRect(720 - w / 2, 364 - WINDOW.y * s - h / 2, w, h, h / 2);
  };
  /** The cover as a wash of its own colours: shrunk to a few dots and drawn large, which blurs it in every browser. */
  function wash(g, w, h) {
    const tiny = document.createElement("canvas"), mid = document.createElement("canvas");
    tiny.width = tiny.height = 8;
    tiny.getContext("2d").drawImage(art, 0, 0, 8, 8);
    mid.width = mid.height = 64;
    mid.getContext("2d").drawImage(tiny, 0, 0, 64, 64);
    g.drawImage(mid, 0, (h - w) / 2, w, w);
  }

  /** Prints one face of the label. */
  function paint(sheet) {
    renew(sheet);
    const { c, g, texture } = sheet, isFront = sheet !== back;
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, c.width, c.height);
    g.save();
    g.beginPath();
    g.roundRect(0, 0, c.width, c.height, 56);
    g.clip();
    g.fillStyle = colour.deep;
    g.fillRect(0, 0, c.width, c.height);
    if (art) wash(g, c.width, c.height);
    g.fillStyle = "rgba(10,4,7,0.74)";
    g.fillRect(0, 0, c.width, c.height);
    // Comic-print dots, growing toward the two lower corners.
    for (let row = 0, y = 420; y < c.height; row++, y += 26) {
      for (let x = (row % 2) * 15; x < c.width; x += 30) {
        const near = 1 - Math.min(1, Math.hypot(Math.min(x, c.width - x), c.height - y) / 380);
        if (near <= 0.08) continue;
        g.fillStyle = x < c.width / 2 ? colour.primary : colour.warm;
        g.beginPath();
        g.arc(x, y, near * 10, 0, Math.PI * 2);
        g.fill();
      }
    }
    // A cobweb tucked into each lower corner, faint enough to be found rather than seen.
    g.strokeStyle = "rgba(255,243,223,0.42)";
    g.lineWidth = 3;
    for (const [x, way] of [[0, 1], [c.width, -1]]) {
      const spoke = (i, r) => [x + way * Math.cos((i / 4) * Math.PI / 2) * r, c.height - Math.sin((i / 4) * Math.PI / 2) * r];
      for (let i = 0; i <= 4; i++) {
        g.beginPath();
        g.moveTo(x, c.height);
        g.lineTo(...spoke(i, 250));
        g.stroke();
      }
      for (const r of [80, 140, 200]) {
        g.beginPath();
        g.moveTo(...spoke(0, r));
        for (let i = 1; i <= 4; i++) g.quadraticCurveTo(...spoke(i - 0.5, r * 0.82), ...spoke(i, r));
        g.stroke();
      }
    }
    // Speed lines bursting from the window, as round a shout in a comic.
    g.fillStyle = "rgba(255,243,223,0.13)";
    const burstOf = scatter(31);
    for (let i = 0; i < 64; i++) {
      const a = ((i + burstOf() * 0.7) / 64) * Math.PI * 2, from = 400 + burstOf() * 190, thick = 0.005 + burstOf() * 0.012;
      g.beginPath();
      g.moveTo(720 + Math.cos(a) * from, 364 + Math.sin(a) * from * 0.55);
      g.lineTo(720 + Math.cos(a - thick) * 900, 364 + Math.sin(a - thick) * 500);
      g.lineTo(720 + Math.cos(a + thick) * 900, 364 + Math.sin(a + thick) * 500);
      g.fill();
    }
    // Sound rings going out from the window.
    [colour.primary, colour.warm, colour.primary].forEach((tone, i) => {
      g.globalAlpha = 1 - i * 0.3;
      g.strokeStyle = tone;
      g.lineWidth = 20 - i * 5;
      windowPath(g, 0.34 + i * 0.26);
      g.stroke();
    });
    g.globalAlpha = 1;
    if (!isFront) {
      tracklist(g, c);
      g.restore();
      texture.needsUpdate = true;
      return;
    }
    // The song on a plain cream card: dark on light, with nothing behind the letters and room all round.
    const tall = 174, side = 136;
    g.fillStyle = "#fff3df";
    g.strokeStyle = INK;
    g.lineWidth = 8;
    g.beginPath();
    g.roundRect(34, 24, c.width - 68, tall, 34);
    g.fill();
    g.stroke();
    dots(g, 800, 34, 370, tall - 20);
    let left = 80;
    if (art) {
      g.drawImage(art, 54, 24 + (tall - side) / 2, side, side);
      g.lineWidth = 6;
      g.strokeRect(54, 24 + (tall - side) / 2, side, side);
      left = side + 82;
    }
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    // Bangers for the Latin alphabet; anything else in a heavy face, unspaced so that its joins hold.
    const line = (text, y, size, fill) => {
      const latin = !/[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u20CF]/.test(text);
      g.letterSpacing = latin ? "2px" : "0px";
      g.font = latin ? `${size}px ${COMIC}` : `800 ${Math.round(size * 0.82)}px ${FONT}`;
      g.fillStyle = fill;
      g.fillText(fit(g, text, 1150 - left), left, y);
    };
    line(title || "Your music", 108, 84, INK);
    line(artist || "Ode", 166, 50, "#5c2a36");
    g.letterSpacing = "2px";
    g.textAlign = "center";
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(1176, 68, 190, 84, 42);
    g.fill();
    g.fillStyle = "#fff3df";
    g.font = `56px ${COMIC}`;
    g.fillText(`SIDE ${printed}`, 1271, 131);
    // The foot.
    g.font = `40px ${COMIC}`;
    g.lineJoin = "round";
    g.lineWidth = 10;
    g.strokeStyle = INK;
    for (const [text, x] of [["STEREO", 140], ["ODE MIXTAPE", c.width / 2], ["C-60", c.width - 140]]) {
      g.strokeText(text, x, c.height - 30);
      g.fillText(text, x, c.height - 30);
    }
    g.textAlign = "left";
    g.strokeStyle = INK;
    g.lineWidth = 22;
    g.beginPath();
    g.roundRect(8, 8, c.width - 16, c.height - 16, 50);
    g.stroke();
    g.restore();
    windowPath(g, 0.17);
    g.fillStyle = INK;
    g.fill();
    windowPath(g, 0.13);
    g.strokeStyle = "#fff3df";
    g.lineWidth = 6;
    g.stroke();
    g.globalCompositeOperation = "destination-out";
    windowPath(g, 0);
    g.fill();
    texture.needsUpdate = true;
  }
  /** Which lines of side B are marked: the one playing, and the one under the pointer unless it is that one. */
  function mark() {
    const playing = earlier.findIndex((song) => `${song.title}|${song.artist}` === marked);
    sounding.on(playing);
    hovered.on(pointed === playing || !earlier[pointed] ? -1 : pointed);
    wake();
  }

  /** Newsprint dots over a patch of card, thickening toward its right. */
  function dots(g, x, y, w, h) {
    g.fillStyle = colour.primary;
    for (let row = 0, at = y + 8; at < y + h; row++, at += 17) {
      for (let across = x + (row % 2) * 9; across < x + w; across += 18) {
        g.beginPath();
        g.arc(across, at, 5.5 * ((across - x) / w) ** 1.6, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  /** Side B: the songs played before, written on a card like a mixtape's track list. */
  function tracklist(g, c) {
    g.fillStyle = "#fff3df";
    g.strokeStyle = INK;
    g.lineWidth = 8;
    g.beginPath();
    g.roundRect(48, 40, c.width - 96, c.height - 80, 40);
    g.fill();
    g.stroke();
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.letterSpacing = "2px";
    g.fillStyle = INK;
    g.font = `92px ${COMIC}`;
    g.fillText("SIDE B", 100, 150);
    g.textAlign = "right";
    g.font = `54px ${COMIC}`;
    g.fillStyle = "#5c2a36";
    g.fillText("TAP ONE TO PLAY IT!", c.width - 100, 138);
    g.textAlign = "left";
    for (let i = 0; i < 4; i++) {
      // The ruled line it is written on, in the song's colour.
      g.fillStyle = colour.primary;
      g.fillRect(100, 308 + i * 110, c.width - 200, 6);
      written(g, i);
    }
  }
  /** One line of the list: its number, the song, and a play mark. */
  function written(g, i) {
    const y = 280 + i * 110, song = earlier[i], wide = 1440;
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.letterSpacing = "2px";
    g.fillStyle = "#5c2a36";
    g.font = `62px ${COMIC}`;
    g.fillText(String(i + 1), 108, y);
    if (!song && (i || earlier.length)) return;
    const text = song ? `${song.title}  \u2014  ${song.artist}` : "Nothing else on this side yet";
    const latin = !/[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u20CF]/.test(text);
    g.letterSpacing = latin ? "1px" : "0px";
    g.font = latin ? `62px ${COMIC}` : `800 50px ${FONT}`;
    g.fillStyle = INK;
    g.fillText(fit(g, text, wide - 380), 180, y);
    if (!song) return;
    // A play mark at the end of the line: this one can be heard.
    g.fillStyle = INK;
    g.beginPath();
    g.arc(wide - 140, y - 22, 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = colour.primary;
    g.beginPath();
    g.moveTo(wide - 150, y - 40);
    g.lineTo(wide - 120, y - 22);
    g.lineTo(wide - 150, y - 4);
    g.fill();
  }

  const level = new T.Color("#ffa1a3"); // the lit part of the waveform
  /** The waveform under the reels: its bars move with the music, and light up as far as the preview has got. */
  function drawWave() {
    const { g, c, texture } = meter, bars = 36, edge = 30, gap = (c.width - edge * 2) / bars;
    g.clearRect(0, 0, c.width, c.height);
    // A dark bed, so the bars read over whatever paint lies behind them.
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(0, 0, c.width, c.height, c.height / 2);
    g.fill();
    for (let i = 0; i < bars; i++) {
      const shape = 0.3 + 0.7 * Math.abs(Math.sin(i * 0.53) * Math.cos(i * 0.17 + 1));
      const live = state.turning && !reduced ? 0.55 + 0.45 * Math.abs(Math.sin(state.time * 7 + i * 1.7)) + state.bass * 0.6 : 1;
      const h = Math.max(8, Math.min(c.height - 14, c.height * 0.72 * shape * live));
      g.fillStyle = state.turning && (i + 0.5) / bars <= state.played ? level.getStyle() : "#fff3df";
      g.beginPath();
      g.roundRect(edge + i * gap + gap * 0.22, (c.height - h) / 2, gap * 0.56, h, gap * 0.28);
      g.fill();
    }
    texture.needsUpdate = true;
  }

  const state = { spin: 0, speed: 0, played: 0, bass: 0, yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, drag: 0, goal: 0, turn: 0, swing: 0, roll: 0, wanted: false, shown: 0, out: 0, leave: 0, apart: 0, held: false, time: 0, drawn: 0, turning: false, settling: false };
  let frame = 0, last = 0, visible = true, onFrame = null;

  // Standing on its side it is shown dead flat; the resting tilt returns as it is brought level.
  const loop = (now) => {
    frame = 0;
    if (!compiled) return;
    // Only idling (a slow bob): thirty frames a second is plenty, and half the power.
    const idle = !changing() && !state.turning && !state.held && !state.out && !state.apart && Math.abs((state.wanted ? 1 : 0) - state.shown) < 0.01 && Math.abs(state.turn) < 0.05 && Math.abs(state.goal - state.drag) < 0.02 && !state.swing
      && Math.abs(state.toYaw - state.yaw) < 0.005 && Math.abs(state.toPitch - state.pitch) < 0.005;
    if (idle && last && now - last < 28) return nap(28 - (now - last));
    // Sitting in its corner while the page scrolls, its bob is not missed, and the graphics chip has the page to draw.
    if (idle && last && !state.roll && document.documentElement.classList.contains("scrolling")) return nap(120);
    // Sixty drawings a second at the most: on a 120 or 165Hz screen, redrawing the model on every refresh took more than a
    // laptop's built-in graphics or a phone had to spare, and frames of the scroll were lost.
    if (last && now - last < 15.5) return wake();
    const dt = Math.min(0.05, (now - (last || now - 16)) / 1000);
    last = now;
    if (changing()) blend(now);
    onFrame?.();
    if (!reduced) state.time += dt;
    const ease = 1 - Math.exp(-dt * 6);
    state.speed += ((state.turning && !reduced ? 1 : 0) - state.speed) * ease * 0.6;
    state.spin += state.speed * dt;
    // Playing, everything comes out of the cassette. Stopping, it carries on outward and is gone: nothing is
    // pulled back in. The shapes wait for most of that before they close up again.
    if (state.turning && !reduced) {
      if (state.leave >= 1) state.leave = state.out = 0; // start again from inside
      state.leave = Math.max(0, state.leave - dt * 3);
      state.out = Math.min(1, state.out + dt / 1.5);
      state.apart = Math.min(1, state.apart + dt / 1.5);
    } else {
      if (state.out > 0) {
        state.leave = Math.min(1, state.leave + dt);
        if (state.leave >= 1) state.out = 0;
      }
      if (!state.out || state.leave > 0.6) state.apart = Math.max(0, state.apart - dt / 0.8);
    }
    if (state.held) state.turn = 0;
    else {
      state.turn += ((state.goal - state.drag) * 34 - state.turn * 11.7) * dt;
      state.drag += state.turn * dt;
    }
    state.yaw += (state.toYaw - state.yaw) * ease;
    state.pitch += (state.toPitch - state.pitch) * ease;
    const t = state.time;
    const level = 1 - state.roll / (Math.PI / 2);
    tilt.rotation.set((state.pitch + 0.08 + Math.sin(t * 0.7) * 0.03) * level, (state.yaw - 0.17 + Math.sin(t * 0.45) * 0.08) * level, (Math.sin(t * 0.55) * 0.015 - 0.035) * level);
    tilt.position.y = Math.sin(t * 0.9) * 0.06;
    body.rotation.y = state.drag + state.swing;
    body.scale.setScalar(1 + state.bass * 0.05);
    reels.forEach(({ wound, wheel }, i) => {
      // The tape leaves the left reel and gathers on the right one.
      const share = i ? 0.12 + 0.88 * state.played : 1 - 0.88 * state.played;
      const r = 0.245 + 0.075 * Math.sqrt(share);
      wound.scale.set(r, 1, r);
      wheel.rotation.z = -state.spin * (2.2 / (r * 2.6));
    });
    state.shown += ((state.wanted ? 1 : 0) - state.shown) * ease;
    for (const toy of toys) {
      toy.visible = state.shown > 0.01;
      const { x, y, i } = toy.userData;
      // Close by while it is quiet; the music pushes them out, and they drift back when it stops.
      const near = 0.84 + 0.16 * state.apart * state.apart * (3 - 2 * state.apart);
      toy.position.x = x * near;
      // A slow turn and drift; the beat makes them swell.
      toy.position.y = y * near + Math.sin(t * (0.7 + i * 0.11) + i * 2) * 0.08;
      toy.rotation.set(Math.sin(t * 0.6 + i) * 0.22, Math.sin(t * 0.5 + i * 2) * 0.32, (i % 2 ? -t : t) * 0.22);
      toy.scale.setScalar((1 + state.bass * 0.35) * state.shown);
    }
    for (const { m, i, wide = 1 } of waves) {
      const p = (t * 0.5 + i / 3) % 1; // how far out this one has travelled
      const size = (0.34 + p * 0.94 + state.bass * 0.07) * (wide > 1 ? SIZE : 1);
      m.scale.set(size, size * wide, size);
      m.material.opacity = Math.min(1, state.out * 1.5) * (1 - state.leave) * Math.sin(p * Math.PI) * (0.6 + state.bass * 0.5);
      m.visible = m.material.opacity > 0.01;
    }
    celebrate(t);
    if ((state.turning && state.time - state.drawn > 0.03) || (!state.turning && state.settling) || (reduced && state.turning)) {
      state.drawn = state.time;
      drawWave();
      state.settling = state.turning; // one last drawing after it stops
    }
    renderer.render(scene, camera);
    if (visible && (!reduced || state.turning || state.held)) { if (idle) nap(24); else wake(); }
    else last = 0;
  };
  function wake() { if (!frame && visible) frame = requestAnimationFrame(loop); }
  /** As wake(), but not before `ms` have passed: an idle cassette asks for no frame it would only let go by. */
  let napping = 0;
  const nap = (ms) => { napping ||= setTimeout(() => { napping = 0; wake(); }, ms); };

  // Rebuilding the drawing surface costs a frame or more. Docking and leaving the dock change only its size, not its
  // shape, so the old one is stretched until things have settled.
  let shape = 0, later = 0, drawnWide = 0;
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    clearTimeout(later);
    // Nor in the middle of a scroll: it waits for the page to be still.
    // Not when it is brought up large, though: stretched that far it is plainly blurred, and it was asked for by a press.
    const stretched = w > drawnWide * 1.15 && !!host.closest(".dock.big");
    if (!stretched && shape && Math.abs(w / h - shape) < 0.01) later = setTimeout(() => calm(250).then(rebuild), 260);
    else rebuild();
  };
  const rebuild = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    shape = w / h;
    drawnWide = w;
    // Drawn somewhat finer than the screen shows it, so the lettering stays sharp, within what a modest
    // graphics chip can keep up with.
    // A large one has pixels enough of its own: it is held to about two and a half million, never below the screen's.
    renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio * 1.5, 2), 3, 2400 / w, Math.max(devicePixelRatio, Math.sqrt(2.4e6 / (w * h)))));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // The canvas overhangs its box: widen the view by as much, so the cassette keeps the box's size.
    camera.fov = (2 * Math.atan(Math.tan(Math.PI / 12) * (h / host.clientHeight)) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    if (compiled) renderer.render(scene, camera); // at once: a new size starts blank
    wake();
  };
  fadable();
  // Printing is the costly part, and several things ask for it at once: each sheet is printed once, one to a frame, so
  // that no single frame carries the whole job. The shaders are then built (off the main thread where the browser can),
  // and only after that is anything drawn.
  const jobs = new Set();
  // A sheet printed anew is sent to the graphics chip again, which holds a frame up. After a change of colour or song
  // they go one at a time with a few frames between, so that the page's own change stays smooth.
  const GAP_MS = 70, RECOLOUR_MS = 150, TAPPING_MS = 500;
  let recoloured = -1e9;
  let due = 0, reprint = 0, compiled = false, started = false, ready;
  const whenReady = new Promise((done) => (ready = done));
  /** One draw with everything showing: side B, the shapes, the words and notes are all sent to the graphics chip now. */
  function warm() {
    const hidden = [];
    scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    renderer.render(scene, camera);
    for (const o of hidden) o.visible = false;
    renderer.render(scene, camera);
  }
  const faces = () => paint(front), reverse = () => paint(back);
  const everything = () => [faces, reverse, spray, edges, shout, drawWave];
  function queue(...which) {
    for (const job of which) jobs.add(job);
    due ||= requestAnimationFrame(work);
  }
  const later_on = () => setTimeout(() => { due = requestAnimationFrame(work); }, GAP_MS);
  const repaint = () => queue(...everything());
  function work() {
    due = 0;
    const [job] = jobs;
    if (job) {
      jobs.delete(job);
      job();
    }
    // At first, with nothing on screen to disturb, one a frame.
    if (jobs.size) due = compiled ? later_on() : requestAnimationFrame(work);
    else if (!started) start();
    else if (!visible && compiled) renderer.render(scene, camera);
    wake();
  }
  async function start() {
    started = true;
    try { await renderer.compileAsync(scene, camera); } catch { /* they are built at the first draw instead */ }
    compiled = true;
    warm();
    wake();
    ready();
  }
  host.append(canvas);
  new ResizeObserver(resize).observe(host);
  addEventListener("resize", resize); // browser zoom changes the pixel ratio without resizing the box
  new IntersectionObserver((reports) => { const e = reports[reports.length - 1]; visible = e.isIntersecting; if (visible) wake(); }).observe(host);
  resize();
  // The comic face (see the stylesheet). It is given a moment to arrive, so that everything is printed once; arriving
  // later, the lettering is printed again in it.
  const comic = Promise.all(["Aa", "\u0100"].map((sample) => document.fonts?.load(`80px "Ode Comic"`, sample))).catch(() => {});
  const fonts = Promise.all([comic, document.fonts?.ready]);
  let late = false;
  fonts.then(() => {
    fontsIn = true; // the marked lines are written again in the face
    mark();
    if (late) repaint();
  });
  Promise.race([fonts.then(() => true), new Promise((done) => setTimeout(done, 1200))]).then((inTime) => {
    late = !inTime;
    repaint();
  });

  return {
    /** Resolves once it can be drawn. */
    ready: whenReady,
    colours({ primary, deep, warm }) {
      const asked = [primary, deep, warm].join();
      if (asked === worn) return;
      worn = asked;
      // (A grey has no colour to deepen: given some, Monochrome came out pink.)
      const bright = new T.Color(warm), hsl = bright.getHSL({ h: 0, s: 0, l: 0 });
      colour = { primary, deep, warm: bright.offsetHSL(0, hsl.s < 0.02 ? 0 : 0.25, 0.34).getStyle() };
      // Cartoon colour is bright: the song's own, lifted.
      const main = new T.Color(primary);
      shift(shell.color, main.clone().lerp(new T.Color(deep), 0.32));
      shift(lip.color, new T.Color(warm).lerp(main, 0.4));
      shift(pin.color, main);
      shift(shapeA.color, main);
      shift(shapeB.color, new T.Color(warm).lerp(main, 0.35));
      shift(rim.color, main);
      for (const { m } of waves) shift(m.material.color, main, PARTICLES_AFTER);
      shift(level, main, PARTICLES_AFTER);
      rays.repaint(primary);
      drawings.forEach((d, i) => d.repaint(i === 2 ? "#fff6d8" : primary));
      bits.forEach((d, i) => d.repaint(["#fff6d8", primary, colour.warm][i]));
      mark();
      wake();
      // Tapping through colour styles prints only the one it stops at.
      clearTimeout(reprint);
      const now = performance.now(), tapping = now - recoloured < 1500;
      recoloured = now;
      reprint = setTimeout(() => {
        reprint = 0;
        repaint();
      }, !compiled ? 0 : tapping ? TAPPING_MS : RECOLOUR_MS);
    },
    label(img, name, by, from = "A") {
      if (img === art && name === title && by === artist && from === printed) return;
      printed = from;
      art = img;
      title = name;
      artist = by;
      queue(faces, reverse); // the cover washes both faces
    },
    lean(x, y) {
      if (reduced) return;
      state.toYaw = x * 0.45;
      state.toPitch = y * 0.75;
      wake();
    },
    /** The songs for side B. */
    bside(list) {
      const next = list.slice(0, 4);
      if (JSON.stringify(next) === JSON.stringify(earlier)) return;
      earlier = next;
      queue(reverse);
      mark();
    },
    /** How far the page has turned it clockwise, in radians (the stylesheet does the turning). */
    roll(angle) {
      if (angle === state.roll) return;
      state.roll = angle;
      wake();
    },
    /** The shapes that keep it company: there, or not yet. */
    toys(on) {
      if (on === state.wanted) return;
      state.wanted = on;
      if (reduced) state.shown = on ? 1 : 0;
      wake();
    },
    /** Which face it is, or is turning, towards. */
    side() { return Math.abs(Math.round(state.goal / Math.PI)) % 2 ? "b" : "a"; },
    /** The line of side B's list under a point on the screen, or -1. */
    pick(px, py) {
      if (Math.cos(state.drag + state.swing) > -0.7) return -1;
      const w = canvas.clientWidth, h = canvas.clientHeight, box = canvas.getBoundingClientRect();
      const cos = Math.cos(state.roll), sin = Math.sin(state.roll);
      const k = box.width / (w * Math.abs(cos) + h * Math.abs(sin));
      body.updateWorldMatrix(true, false);
      // Where a point of side B's drawing falls on the screen.
      const at = (x, y) => {
        const v = body.localToWorld(new T.Vector3(-(x / 1440 - 0.5) * LABEL.w, (0.5 - y / 728) * LABEL.h + LABEL.y, -0.256)).project(camera);
        const dx = (v.x * w) / 2, dy = (-v.y * h) / 2;
        return [box.left + box.width / 2 + k * (dx * cos - dy * sin), box.top + box.height / 2 + k * (dx * sin + dy * cos)];
      };
      for (let i = 0; i < Math.min(4, earlier.length); i++) {
        const top = 196 + i * 110, corners = [at(60, top), at(1380, top), at(1380, top + 110), at(60, top + 110)];
        const turns = corners.map(([ax, ay], j) => {
          const [bx, by] = corners[(j + 1) % 4];
          return Math.sign((bx - ax) * (py - ay) - (by - ay) * (px - ax));
        });
        if (turns.every((t) => t === turns[0])) return i;
      }
      return -1;
    },
    /** The line of side B under the pointer, or -1. */
    point(line) {
      if (line === pointed) return;
      pointed = line;
      mark();
    },
    /** Marks the line of side B that is being played, by "title|artist". */
    now(key) {
      if (key === marked) return;
      marked = key;
      mark();
    },
    /** How far round it has spun on its way across the page. */
    swing(angle) {
      if (angle === state.swing) return;
      state.swing = angle;
      wake();
    },
    /** One turn, settling face on: how it first appears. */
    enter() {
      if (reduced) return;
      state.drag = -Math.PI * 2;
      state.goal = 0;
      wake();
    },
    /** Turns it over. Without motion, at once. */
    flip() {
      state.goal = (Math.round(state.goal / Math.PI) + 1) * Math.PI;
      if (reduced) state.drag = state.goal;
      wake();
    },
    /** Turns the cassette by hand; letting go settles it on the nearer face. */
    drag(by) { state.drag += by; state.held = true; wake(); },
    /** Let go: a flick (`speed`, radians a second) carries it on round before it settles on a face. */
    release(speed = 0) {
      if (!state.held) return;
      state.held = false;
      const flick = reduced ? 0 : Math.max(-40, Math.min(40, speed));
      state.goal = Math.round((state.drag + flick * 0.34) / Math.PI) * Math.PI;
      state.turn = flick;
      wake();
    },
    play(on) { state.turning = on; wake(); },
    progress(v) { state.played = v; },
    pulse(v) { state.bass = v; },
    eachFrame(fn) { onFrame = fn; },
  };
}
