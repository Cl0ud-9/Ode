import type { CardData, CardOptions } from "../model.ts";
import type { Palette } from "../palette.ts";
import { blobPath, eqHeights, notePath, scallopPath } from "../shapes.ts";
import { esc, fit, textEm, wrapLines } from "../util.ts";
import { dayLetters } from "../week.ts";
import { COMIC, INK, SANS, colorCss, comicFace, inksFor, speedLines, copyFor, cornerFill, fill, liveWave, livingCover, motionCss, playsLabel, stop, stroke, tempoFor, wrap } from "./common.ts";

// Material and an animated comic, half each, and each with its own job: the comic has the song's title (lettered, with a
// print's two inks a little off register), the cover's edge and the newsprint dots; Material has the shapes, the pill,
// the chips, the other words and the wave.
/** What the embedded face has in it (in capitals). A title with anything else is set in the sans. */
const COMIC_COVERS = /^[\x20-\x60\x7b-\x7e\u00b7\u00c0-\u00de\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]*$/;
/** The comic face's width as a share of what is estimated for the same capitals in the sans (measured: 0.50 to 0.59). */
const NARROW = 0.6;
const CHIP_PX = 23;

const SPEED_LINES = speedLines(800, 250, 136, 125, 128);

const W = 800;
const H = 250;
const CX = 136;
const CY = 125;
const COL_X = 272;
const COL_W = 490;
/** Wavelength of the M3-style wavy line; the drift animation moves it by exactly one period. */
const WAVELENGTH = 44;

const WEEK_BAR_W = 9;
const WEEK_BAR_STEP = 15;
const WEEK_BAR_MAX = 20;
const WEEK_CHIP_H = 32;

/** The strip of recent plays: small rounded covers in the pill's row, newest at the right edge. */
const STRIP_SIZE = 36;
const STRIP_GAP = 8;
const stripWidth = (n: number) => (n > 0 ? n * STRIP_SIZE + (n - 1) * STRIP_GAP : 0);

/**
 * The idle card's last row: seven small bars (plays per day, today on the right and brightest), the week's total, and a chip
 * with the streak when it is two days or more. Sits below the album line, where the wave is while playing. The bars, the total
 * and the chip are centred on one line. With room to spare (no album line) a weekday letter goes under each bar and the row
 * moves up to make space for them.
 */
function weekRow(week: NonNullable<CardData["week"]>, letters: boolean, inks: readonly [string, string]): string {
  const cy = letters ? 211 : 220;
  const peak = Math.max(...week.bars, 1);
  const base = cy + WEEK_BAR_MAX / 2;
  const bars = week.bars
    .map((n, i) => {
      const x = COL_X + 2 + i * WEEK_BAR_STEP;
      const last = i === week.bars.length - 1;
      // A day with no plays is a small dot; a day with plays is a bar, never shorter than a circle.
      if (n === 0) return `<circle cx="${x + WEEK_BAR_W / 2}" cy="${base - 3}" r="2.5" class="${fill("primary")}" opacity=".35"/>`;
      const h = Math.max(WEEK_BAR_W, Math.round((n / peak) * WEEK_BAR_MAX));
      return `<rect x="${x}" y="${base - h}" width="${WEEK_BAR_W}" height="${h}" rx="${WEEK_BAR_W / 2}" class="${fill("primary")}" opacity="${last ? ".95" : ".55"}"/>`;
    })
    .join("");
  const days = letters
    ? dayLetters(week.day)
        .map((c, i) => `<text x="${COL_X + 2 + i * WEEK_BAR_STEP + WEEK_BAR_W / 2}" y="${cy + 23}" text-anchor="middle" font-family="${SANS}" font-size="12" font-weight="${i === 6 ? 700 : 500}" class="${fill("onVariant")}" opacity="${i === 6 ? ".95" : ".7"}">${c}</text>`)
        .join("")
    : "";
  const barsEnd = COL_X + 2 + 6 * WEEK_BAR_STEP + WEEK_BAR_W;
  const right = COL_X + COL_W;
  const text = `${week.total.toLocaleString("en-US")} ${week.total === 1 ? "play" : "plays"} in 7 days`;
  const textX = barsEnd + 16;
  // Text widths are estimated (the viewer's font is unknown) and the estimate runs generous; this row, which is tight, scales it
  // to what the usual fonts really measure, so the chip is dropped only when the two truly do not fit side by side.
  const TRUE = 0.92;
  // The streak chip is only drawn when the total fits beside it; a long total keeps the whole row instead.
  const streak = week.streak >= 2 ? `${week.streak} day streak` : "";
  const chipW = streak ? Math.round(textEm(streak.toUpperCase(), false, true) * CHIP_PX * NARROW) + streak.length + 30 : 0;
  const chipFits = chipW > 0 && fit(text, (right - textX - chipW - 16) / TRUE, 22) === text;
  const label = fit(text, (right - textX - (chipFits ? chipW + 16 : 0)) / TRUE, 22);
  const chipBox = (dx: number, dy: number, paint: string) =>
    `<rect x="${right - chipW}" y="${cy - WEEK_CHIP_H / 2}" width="${chipW}" height="${WEEK_CHIP_H}" rx="9" ${paint}${dx || dy ? ` transform="translate(${dx} ${dy})"` : ""}/>`;
  const chip = chipFits
    ? // A comic sticker: the two inks peeping out to either side, an ink line round it.
      chipBox(-2, -1, `fill="${inks[0]}"`) +
      chipBox(2, 2, `fill="${inks[1]}"`) +
      chipBox(0, 0, `class="${fill("primaryContainer")}" stroke="${INK}" stroke-width="2"`) +
      `<text x="${right - chipW / 2}" y="${cy + 8}" text-anchor="middle" font-family="${COMIC}" font-size="${CHIP_PX}" letter-spacing="1" class="${fill("onPrimaryContainer")}">${esc(streak)}</text>`
    : "";
  return bars + days + `<text x="${textX}" y="${cy + 8}" font-family="${SANS}" font-size="22" class="${fill("onVariant")}">${esc(label)}</text>` + chip;
}

/** Material 3 Expressive-style card: cookie-shaped cover, tonal blobs and a wavy line that flattens when idle. */
export function renderExpressive(d: CardData, palette: Palette, opts: CardOptions): string {
  const copy = copyFor(d);
  const live = copy.live;

  // The pill hugs its label. SVG cannot measure text and the viewer's font is unknown, so the label is given an
  // exact width with textLength: whatever font draws it, it spans exactly that width and the padding stays even on
  // both sides. The width is a fair estimate (glyphs plus tracking), slightly generous so letters never crowd.
  const PILL_PX = 20;
  const PILL_PAD = 22;
  const TRACKING = 1.6;
  const pillText = copy.pill;
  // The animated bars only belong on a playing card; without them the pill is shorter and the name has room.
  const pillIcon = live ? 52 : 0;
  const pillTextW = Math.round(Math.min(COL_W - 2 * PILL_PAD - pillIcon, (textEm(pillText) / 1.06) * 1.1 * PILL_PX + TRACKING * (pillText.length - 1)));
  const pillW = PILL_PAD + pillIcon + pillTextW + PILL_PAD;

  const bars = eqHeights(d.seed, 4, 22);
  const eq = bars
    .map((h, i) => `<rect x="${i * 11}" y="${22 - h}" width="6" height="${h}" rx="3" style="animation-delay:-${(i * 0.31).toFixed(2)}s"${live ? "" : ' opacity=".55"'}/>`)
    .join("");

  // One line when it fits (shrinking a little first); otherwise two lines and a slightly tighter stack below.
  const TITLE_W = COL_W - 8;
  const comic = COMIC_COVERS.test(copy.title.toUpperCase());
  const titleText = comic ? copy.title.toUpperCase() : copy.title;
  const wide = comic ? NARROW : 1;
  let titlePx = comic ? 56 : 40;
  while (titlePx > (comic ? 40 : 34) && textEm(titleText, false, true) * titlePx * wide > TITLE_W) titlePx -= 1;
  const fitsOne = textEm(titleText, false, true) * titlePx * wide <= TITLE_W;
  const titleLines = fitsOne ? [titleText] : wrapLines(titleText, TITLE_W, titlePx * wide, 2, true);
  const two = titleLines.length > 1;
  if (two && comic) titlePx = 36;
  const hasMeta = copy.meta !== "";
  // With no album line, centre the stack between the pill and the wave. With no wave (nothing playing), the stack
  // moves down a little so the space below it matches the space above the pill.
  // The week row needs the room a two-line title takes, so a long title keeps the card as it was.
  const hasWeek = d.kind === "idle" && !!d.week && d.week.total > 0 && !two;
  const drop = live ? 0 : hasWeek ? -8 : 8;
  const lift = (hasMeta ? 0 : 14) + drop;
  const titleYs = (two ? [108, 142] : [132]).map((y) => y + lift);
  const subY = (two ? 173 : 170) + lift;
  const subPx = two ? 28 : 30;
  const metaY = (two ? 202 : 200) + drop;
  const metaPx = two ? 22 : 24;
  const sub = fit(copy.sub, COL_W, subPx, false, true);
  // The disc icon marks an album name. On the quiet and offline cards the line is a hint, so it stands alone.
  const isAlbum = !!d.track;
  const metaX = isAlbum ? COL_X + 30 : COL_X;
  const metaRoom = COL_W - (metaX - COL_X);
  // When nothing is playing, the album line also says how often the song has been played, if the two fit on the line together;
  // otherwise the album keeps the line to itself, as it always did.
  const plays = d.kind === "idle" ? playsLabel(d.track?.plays) : "";
  const withPlays = copy.meta && plays ? `${copy.meta} · ${plays}` : "";
  const meta = withPlays && fit(withPlays, metaRoom, metaPx) === withPlays ? withPlays : fit(copy.meta, metaRoom, metaPx);

  const cookie = scallopPath(CX, CY, 92, 9, 0.045);
  const cover = d.artDataUri ? livingCover(d, opts, { href: d.artDataUri, x: CX - 100, y: CY - 100, size: 200, clip: "cv" }) : null;
  const art = cover
    ? `<clipPath id="cv"><path d="${cookie}"/></clipPath>` +
      cover.svg
    : `<path class="${fill("primaryContainer")}" d="${cookie}"/>` +
      `<path class="${fill("onPrimaryContainer")}" d="${notePath(CX - 22, CY - 34, 1)}"/>`;

  // The songs played before this one, as far as they fit beside the pill (a long pill leaves room for fewer).
  let strip = (d.recent ?? []).slice(0, opts.recent ?? 0);
  while (strip.length && pillW + 16 + stripWidth(strip.length) > COL_W) strip = strip.slice(0, -1);
  const stripLeft = COL_X + COL_W - stripWidth(strip.length);
  const recent = strip
    .map((r, i) => {
      const x = COL_X + COL_W - (i + 1) * STRIP_SIZE - i * STRIP_GAP;
      const y = 26 + (44 - STRIP_SIZE) / 2;
      return (
        `<clipPath id="rp${i}"><rect x="${x}" y="${y}" width="${STRIP_SIZE}" height="${STRIP_SIZE}" rx="10"/></clipPath>` +
        `<image href="${esc(r.thumb)}" x="${x}" y="${y}" width="${STRIP_SIZE}" height="${STRIP_SIZE}" preserveAspectRatio="xMidYMid slice" clip-path="url(#rp${i})"/>` +
        `<rect x="${x}" y="${y}" width="${STRIP_SIZE}" height="${STRIP_SIZE}" rx="10" fill="none" class="${stroke("onSurface")}" stroke-width="1.5" opacity=".2"/>`
      );
    })
    .join("");

  // The viewer's name, top right, when it fits beside the pill (and the strip, which takes the right edge).
  const handleRight = strip.length ? stripLeft - 16 : COL_X + COL_W;
  // Prefer 24px; step down to 20px for a long name before giving up on showing it.
  const handleText = d.user ? `@${d.user}` : "";
  const handleRoom = handleRight - COL_X - pillW - 20;
  const HANDLE_PX = [24, 22, 20].find((px) => textEm(handleText) * px <= handleRoom) ?? 0;
  const handle = handleText && HANDLE_PX ? esc(handleText) : "";
  const wave = liveWave(d, opts, { x0: COL_X, x1: COL_X + COL_W, y: 228, stroke: 7, amp: 6, wavelength: WAVELENGTH });

  // In monochrome the two inks are greys too.
  const [cool, warm] = inksFor(opts);
  const week = hasWeek && d.week ? weekRow(d.week, !hasMeta, [cool, warm]) : "";
  const face = comic ? `font-family="${COMIC}" letter-spacing="1"` : `font-family="${SANS}" font-weight="800"`;
  const lettering = (ink: string, dx: number, dy: number) =>
    titleLines
      .map((l, i) => `<text x="${COL_X + dx}" y="${titleYs[i]! + dy}" ${face} font-size="${titlePx}" ${ink ? `fill="${ink}"` : `class="${fill("onSurface")}"`}>${esc(l)}</text>`)
      .join("");

  const body =
    `<defs>` +
    `<clipPath id="card"><rect width="${W}" height="${H}" rx="48"/></clipPath>` +
    `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="${stop("bgA")}"/><stop offset="1" class="${stop("bgB")}"/></linearGradient>` +
    `<radialGradient id="glow"><stop offset="0" class="${stop("primary")}" stop-opacity=".5"/><stop offset=".6" class="${stop("primary")}" stop-opacity=".14"/><stop offset="1" class="${stop("primary")}" stop-opacity="0"/></radialGradient>` +
    `<pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.1" class="${fill("primary")}"/></pattern>` +
    `<radialGradient id="fade" cx="1" cy="1" r="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>` +
    `<mask id="corner"><rect x="300" y="20" width="500" height="230" fill="url(#fade)"/></mask>` +
    // The speed lines die away before the far side, so the words there stay clear.
    `<radialGradient id="reach" cx="${CX}" cy="${CY}" r="620" gradientUnits="userSpaceOnUse"><stop offset=".35" class="${stop("onSurface")}"/><stop offset="1" class="${stop("onSurface")}" stop-opacity="0"/></radialGradient>` +
    `</defs>` +
    `<g clip-path="url(#card)">` +
    `<rect width="${W}" height="${H}" fill="url(#bg)"/>` +
    `<circle cx="${CX}" cy="${CY}" r="230" fill="url(#glow)"/>` +
    `<path d="${blobPath(745, 10, 130, d.seed + 3, 0.35)}" class="${fill("tertiaryContainer")}" opacity=".55"/>` +
    `<path d="${blobPath(70, 245, 110, d.seed, 0.3)}" class="${fill("secondaryContainer")}" opacity=".5"/>` +
    `<path d="${SPEED_LINES}" fill="url(#reach)" opacity=".17"/>` +
    `<rect x="300" y="20" width="500" height="230" fill="url(#dots)" mask="url(#corner)" opacity=".34"/>` +
    `<g class="spin" style="transform-origin:${CX}px ${CY}px"><path d="${scallopPath(CX, CY, 113, 9, 0.05)}" class="${fill("primaryContainer")}"/></g>` +
    `<g class="spin-rev" style="transform-origin:${CX}px ${CY}px"><path d="${scallopPath(CX, CY, 104, 7, 0.04, 1)}" class="${fill("primary")}" opacity=".3"/></g>` +
    `<path d="${scallopPath(CX + 3, CY + 7, 92, 9, 0.045)}" fill="#000" opacity=".42"/>` +
    `<path d="${cookie}" fill="${cool}" transform="translate(-4 -2)"/>` +
    `<path d="${cookie}" fill="${warm}" transform="translate(4 3)"/>` +
    art +
    `<path d="${cookie}" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>` +
    `<g transform="translate(${COL_X} 26)">` +
    `<rect width="${pillW}" height="44" rx="22" class="${fill("primaryContainer")}"/>` +
    (live ? `<g class="eq ${fill("onPrimaryContainer")}" transform="translate(${PILL_PAD} 11)">${eq}</g>` : "") +
    `<text x="${PILL_PAD + pillIcon}" y="29" textLength="${pillTextW}" lengthAdjust="spacing" font-family="${SANS}" font-size="${PILL_PX}" font-weight="700" letter-spacing="${TRACKING}" class="${fill("onPrimaryContainer")}">${esc(pillText)}</text>` +
    `</g>` +
    (handle
      ? `<text x="${handleRight}" y="56" text-anchor="end" font-family="${SANS}" font-size="${HANDLE_PX}" font-weight="500" class="${fill("onVariant")}">${handle}</text>`
      : "") +
    recent +
    // The two inks first, a little to either side, then the letters themselves over them.
    (comic ? `<g aria-hidden="true">${lettering(INK, 4, 4)}${lettering(cool, -2, 0)}${lettering(warm, 2, 1)}</g>` : "") +
    lettering("", 0, 0) +
    `<text x="${COL_X}" y="${subY}" font-family="${SANS}" font-size="${subPx}" font-weight="700" class="${fill("primary")}">${esc(sub)}</text>` +
    (meta
      ? (isAlbum ? `<circle cx="${COL_X + 10}" cy="${metaY - 8}" r="10" fill="none" class="${stroke("onVariant")}" stroke-width="2.5"/><circle cx="${COL_X + 10}" cy="${metaY - 8}" r="2.8" class="${fill("onVariant")}"/>` : "") +
        `<text x="${metaX}" y="${metaY}" font-family="${SANS}" font-size="${metaPx}" class="${fill("onVariant")}">${esc(meta)}</text>`
      : "") +
    week +
    wave.svg +
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="47" fill="none" class="${stroke("onSurface")}" stroke-width="2" opacity=".14"/>` +
    `</g>`;

  const corners = cornerFill(W, H, 48, opts);
  // The face travels only with a card that sets something in it.
  const css = comicFace(body) + colorCss(palette, opts) + motionCss(opts, tempoFor(d)) + wave.css + (cover?.css ?? "") + corners.css;
  return wrap(W, H, esc(`${copy.pill}: ${copy.title} - ${copy.sub}`), css, corners.svg + body);
}
