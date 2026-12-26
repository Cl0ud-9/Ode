import type { CardData, CardOptions } from "../model.ts";
import type { Palette } from "../palette.ts";
import { eqHeights, notePath, scallopPath } from "../shapes.ts";
import { esc, fit } from "../util.ts";
import { COMIC, INK, SANS, colorCss, comicFace, inksFor, speedLines, copyFor, cornerFill, fill, liveWave, livingCover, motionCss, stop, tempoFor, wrap } from "./common.ts";

const W = 800;
const H = 145; // 480 px wide shows it at exactly 87 px tall: a fractional height left a 1 px gap at each side
const WAVELENGTH = 32;

/** Compact single-row card for people who want something small. */
export function renderMinimal(d: CardData, palette: Palette, opts: CardOptions): string {
  const copy = copyFor(d);
  const live = copy.live;
  const cx = 72;
  const cy = 72;
  const textX = 148;
  const textW = W - textX - 130;

  const cookie = scallopPath(cx, cy, 50, 9, 0.045);
  const cover = d.artDataUri ? livingCover(d, opts, { href: d.artDataUri, x: cx - 54, y: cy - 54, size: 108, clip: "cv" }) : null;
  const art = cover
    ? `<clipPath id="cv"><path d="${cookie}"/></clipPath>` +
      cover.svg
    : `<path class="${fill("primaryContainer")}" d="${cookie}"/><path class="${fill("onPrimaryContainer")}" d="${notePath(cx - 16, cy - 25, 0.7)}"/>`;

  const bars = eqHeights(d.seed, 4, 24);
  const eq = bars
    .map((h, i) => `<rect x="${i * 11}" y="${24 - h}" width="6" height="${h}" rx="3" style="animation-delay:-${(i * 0.29).toFixed(2)}s"/>`)
    .join("");

  // Artist and album for any track, playing or not (the album used to vanish once the song ended); the quiet and
  // offline cards keep just their one line.
  const sub = copy.sub + (copy.meta && d.track ? ` · ${copy.meta}` : "");
  const wave = liveWave(d, opts, { x0: textX, x1: textX + textW, y: 129, stroke: 4.5, amp: 3.5, wavelength: WAVELENGTH });
  const [cool, warm] = inksFor(opts);
  const label = (ink: string, dx: number, dy: number) =>
    `<text x="${textX + dx}" y="${41 + dy}" font-family="${COMIC}" font-size="23" letter-spacing="1.5" ${ink ? `fill="${ink}" aria-hidden="true"` : `class="${fill("primary")}"`}>${esc(copy.pill)}</text>`;
  const body =
    `<defs><clipPath id="card"><rect width="${W}" height="${H}" rx="36"/></clipPath><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="${stop("bgA")}"/><stop offset="1" class="${stop("bgB")}"/></linearGradient>` +
    `<radialGradient id="reach" cx="${cx}" cy="${cy}" r="420" gradientUnits="userSpaceOnUse"><stop offset=".2" class="${stop("onSurface")}"/><stop offset="1" class="${stop("onSurface")}" stop-opacity="0"/></radialGradient>` +
    `<pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.1" class="${fill("primary")}"/></pattern>` +
    `<radialGradient id="fade" cx="1" cy="1" r="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>` +
    `<mask id="corner"><rect x="470" y="0" width="330" height="${H}" fill="url(#fade)"/></mask>` +
    `</defs>` +
    `<g clip-path="url(#card)">` +
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>` +
    `<path d="${speedLines(W, H, cx, cy, 66)}" fill="url(#reach)" opacity=".16"/>` +
    `<rect x="470" y="0" width="330" height="${H}" fill="url(#dots)" mask="url(#corner)" opacity=".32"/>` +
    `<path d="${cookie}" fill="${cool}" transform="translate(-3 -2)"/><path d="${cookie}" fill="${warm}" transform="translate(3 3)"/>` +
    art +
    `<path d="${cookie}" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
    label(cool, -1.2, 0) + label(warm, 1.2, 0.5) + label("", 0, 0) +
    `<text x="${textX}" y="80" font-family="${SANS}" font-size="36" font-weight="800" class="${fill("onSurface")}">${esc(fit(copy.title, textW, 36, false, true))}</text>` +
    `<text x="${textX}" y="108" font-family="${SANS}" font-size="25" class="${fill("onVariant")}">${esc(fit(sub, textW, 25))}</text>` +
    wave.svg +
    (live ? `<g class="eq ${fill("primary")}" transform="translate(${W - 100} ${H / 2 - 12})">${eq}</g>` : "") +
    `</g>`;

  const corners = cornerFill(W, H, 36, opts);
  return wrap(W, H, esc(`${copy.pill}: ${copy.title} - ${copy.sub}`), comicFace(body) + colorCss(palette, opts) + motionCss(opts, tempoFor(d)) + wave.css + (cover?.css ?? "") + corners.css, corners.svg + body);
}
