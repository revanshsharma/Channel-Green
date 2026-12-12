import { PAINT_COLORS } from '@channel-green/shared';
import { ART_PX, CHARCOAL, CREAM, FOREST, FOREST_DEEP, INK, MOSS, OFFWHITE, edgeFrame, fillPoly, pixelPass, shade, snap } from './render';
import {
  BARE,
  CAN_COLOURS,
  GRAFFITI_SHAPES,
  GRAFFITI_WHITE,
  SPRAY_RADIUS,
  TAG_FONT,
  cellAt,
  graffitiPieces,
  wallLayout,
  type GraffitiPiece,
  type Wall,
} from './paintyard';

/**
 * Drawing for the paint yard, in the Channel Green pixel style. The view is first person: the
 * graffiti wall faces you, the yard walls recede to it, and the spray can is held in the lower
 * right, its nozzle towards the wall. Everything is drawn on the small art buffer (see render.ts),
 * so each shape is a hard pixel step. Colours come from the town palette.
 */

interface Pt {
  x: number;
  y: number;
}

/** A filled art-pixel block at logical coordinates, snapped to the grid. */
function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string): void {
  g.fillStyle = col;
  g.fillRect(snap(x), snap(y), Math.max(ART_PX, snap(w)), Math.max(ART_PX, snap(h)));
}

/** A few dark specks on bare concrete, placed by the cell number so they stay put. */
function grime(i: number): boolean {
  return (((i * 2654435761) >>> 0) % 13) === 0;
}

/** Old graffiti already on the wall, placed once so it is the same on every visit. */
const OLD_GRAFFITI: GraffitiPiece[] = graffitiPieces();

/** Pictures loaded from public/kart/graffiti, one element per shape. */
const GRAFFITI_IMAGES = new Map<string, HTMLImageElement>();
/** Pictures already recoloured, by shape, colour and flip. */
const TINTED = new Map<string, HTMLCanvasElement>();

/** The loaded picture for a graffiti shape, or null while it is still loading. */
function graffitiImage(id: string): HTMLImageElement | null {
  let img = GRAFFITI_IMAGES.get(id);
  if (!img) {
    img = new Image();
    img.src = `/kart/graffiti/${id}.png`;
    GRAFFITI_IMAGES.set(id, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/**
 * A graffiti shape in one paint colour. The picture is white on transparent, so the colour is
 * laid over it and only its solid pixels keep it. Flipped shapes are mirrored when they are made.
 */
function tinted(shape: number, col: string, flip: boolean): HTMLCanvasElement | null {
  const def = GRAFFITI_SHAPES[shape];
  const key = `${def.id}|${col}|${flip ? 1 : 0}`;
  const hit = TINTED.get(key);
  if (hit) return hit;
  const img = graffitiImage(def.id);
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = def.w;
  c.height = def.h;
  const t = c.getContext('2d');
  if (!t) return null;
  t.imageSmoothingEnabled = false;
  if (flip) {
    t.translate(def.w, 0);
    t.scale(-1, 1);
  }
  t.drawImage(img, 0, 0, def.w, def.h);
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = col;
  t.fillRect(0, 0, def.w, def.h);
  TINTED.set(key, c);
  return c;
}

/** A tag in block letters, each letter pixel two art pixels square, with its drips running down. */
function drawTag(g: CanvasRenderingContext2D, x: number, y: number, text: string, col: string, drips: Array<{ at: number; len: number }>): void {
  const s = 2 * ART_PX;
  let fx = 0;
  for (const ch of text) {
    const rows = TAG_FONT[ch] ?? [];
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        if (rows[r][c] === '1') box(g, x + (fx + c) * s, y + r * s, s, s, col);
      }
    }
    fx += 4;
  }
  for (const d of drips) box(g, x + d.at * s, y + 5 * s, ART_PX, d.len * ART_PX, col);
}

/** Draws the old graffiti. Callers clip to the wall first. */
function drawGraffiti(g: CanvasRenderingContext2D, x0: number, y0: number, width: number, height: number): void {
  for (const p of OLD_GRAFFITI) {
    const x = snap(x0 + p.u * width);
    const y = snap(y0 + p.v * height);
    const col = p.paint === GRAFFITI_WHITE ? OFFWHITE : PAINT_COLORS[p.paint];
    if (p.kind === 'shape') {
      const pic = tinted(p.shape, col, p.flip);
      if (pic) g.drawImage(pic, x, y, pic.width * ART_PX, pic.height * ART_PX);
    } else {
      drawTag(g, x, y, p.text, col, p.drips);
    }
  }
}

/** Steel tones for the can, darkest to brightest. */
const STEEL = ['#3f474e', '#6f7880', '#aab2b9', '#d9dee2', '#f5f8fa'];
/** The steel tone of each art-pixel column of the can body: lit from the left, dark on the right. */
const STEEL_COLS = [1, 2, 3, 3, 4, 4, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 0, 0];
/** Brightness of the paint on the label per column, so the colour wraps round the can. */
const LABEL_K = [0.7, 0.8, 0.95, 1.05, 1.15, 1.2, 1.15, 1.05, 1, 1, 0.95, 0.9, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65];

/**
 * The spray can, held in the right hand: a steel body with a shaded highlight, a crimped lid, a
 * label band in the chosen colour, a coloured cap with its nozzle tip, and the fist over the base.
 */
function drawCan(g: CanvasRenderingContext2D, cx: number, base: number, colour: string, shake: number, time: number): void {
  // while it rattles the can jitters a little, snapped to the art grid
  const amp = (shake / 0.5) * ART_PX * 1.5;
  const x = cx + Math.sin(time * 75) * amp;
  const b = base + Math.cos(time * 58) * amp * 0.6;
  const w = 54;
  const h = 72;
  const left = x - w / 2;
  const top = b - h;

  // ink outline round the body
  box(g, left - ART_PX, top - ART_PX, w + ART_PX * 2, h + ART_PX * 2, INK);
  // steel body, one art-pixel column at a time
  for (let i = 0; i < STEEL_COLS.length; i++) box(g, left + i * ART_PX, top, ART_PX, h, STEEL[STEEL_COLS[i]]);
  // crimped lid rim and the dark seam under it
  box(g, left, top, w, ART_PX * 2, STEEL[4]);
  box(g, left, top + ART_PX * 2, w, ART_PX, STEEL[1]);
  // label band in the chosen colour, lit like the steel, with ink lines above and below
  for (let i = 0; i < LABEL_K.length; i++) box(g, left + i * ART_PX, top + 20, ART_PX, 30, shade(colour, LABEL_K[i]));
  box(g, left, top + 20, w, ART_PX, INK);
  box(g, left, top + 47, w, ART_PX, INK);
  // cream sticker on the label
  box(g, x - 9, top + 29, 18, 12, CREAM);
  box(g, x - 6, top + 32, 12, ART_PX, INK);
  box(g, x - 6, top + 35, 8, ART_PX, shade(CREAM, 0.8));

  // nozzle tip pointing up at the wall, on a coloured cap
  box(g, x - 3 - ART_PX, top - 24 - ART_PX, 6 + ART_PX * 2, 12 + ART_PX, INK);
  box(g, x - 3, top - 24, 6, 12, OFFWHITE);
  box(g, x - 3, top - 24, ART_PX, ART_PX, INK);
  box(g, x - 9 - ART_PX, top - 12 - ART_PX, 18 + ART_PX * 2, 12 + ART_PX, INK);
  box(g, x - 9, top - 12, 18, 12, colour);
  box(g, x - 9, top - 12, 18, ART_PX, shade(colour, 1.35));
  box(g, x - 9, top - ART_PX * 2, 18, ART_PX * 2, shade(colour, 0.6));
  box(g, x - 9, top - 12, ART_PX, 12, shade(colour, 1.15));

  // the fist over the bottom of the can, with knuckle lines
  box(g, x - 20 - ART_PX, b - 28 - ART_PX, 40 + ART_PX * 2, 28 + ART_PX * 2, INK);
  box(g, x - 20, b - 28, 40, 28, CREAM);
  box(g, x - 20, b - 28, 40, ART_PX, shade(CREAM, 1.06));
  box(g, x - 20, b - 21, 40, ART_PX, INK);
  box(g, x - 20, b - 14, 40, ART_PX, INK);
  box(g, x - 8, b - 28, ART_PX, 14, shade(CREAM, 0.9));
}

/** Specks of paint on their way from the nozzle to the wall, redrawn each frame so they flicker. */
function drawSpray(g: CanvasRenderingContext2D, from: Pt, to: Pt, col: string): void {
  g.fillStyle = col;
  for (let k = 0; k < 6; k++) {
    const t = Math.random();
    const px = from.x + (to.x - from.x) * t + (Math.random() - 0.5) * 8;
    const py = from.y + (to.y - from.y) * t + (Math.random() - 0.5) * 8;
    box(g, px, py, ART_PX, ART_PX, col);
  }
}

/** The aim ring: a dotted circle the size of the spray. */
function ring(g: CanvasRenderingContext2D, x: number, y: number, r: number, col: string): void {
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    box(g, x + Math.cos(a) * r, y + Math.sin(a) * r, ART_PX, ART_PX, col);
  }
}

/**
 * One frame of the paint yard. `cursor` is the pointer in logical pixels (or null), `spraying` is
 * true while the mouse is held down, and `shake` is the seconds of rattle left after a colour pick
 * or the start of a spray.
 */
export function drawPaintYard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  wall: Wall,
  colour: number,
  shake: number,
  cursor: Pt | null,
  spraying: boolean,
  time: number,
): void {
  pixelPass(ctx, W, H, (g) => {
    const L = wallLayout(W, H, ART_PX);
    const { x0, y0, cell, cols, rows } = L;
    const x1 = x0 + cell * cols;
    const y1 = y0 + cell * rows;
    const paint = CAN_COLOURS[colour]?.hex ?? CAN_COLOURS[0].hex;

    g.fillStyle = FOREST_DEEP;
    g.fillRect(0, 0, W, H);
    // ceiling and floor, and the two yard walls running from the screen edges to the wall
    fillPoly(g, [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: x1, y: y0 }, { x: x0, y: y0 }], FOREST, false);
    fillPoly(g, [{ x: 0, y: H }, { x: W, y: H }, { x: x1, y: y1 }, { x: x0, y: y1 }], MOSS, false);
    fillPoly(g, [{ x: 0, y: 0 }, { x: x0, y: y0 }, { x: x0, y: y1 }, { x: 0, y: H }], shade(CHARCOAL, 0.85), false);
    fillPoly(g, [{ x: W, y: 0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: W, y: H }], shade(CHARCOAL, 0.65), false);

    // the wall: grey block with a brick pattern, then the grime, then the old graffiti, then the paint
    const width = cell * cols;
    const height = cell * rows;
    g.fillStyle = CHARCOAL;
    g.fillRect(x0, y0, width, height);
    g.fillStyle = shade(CHARCOAL, 1.3);
    for (let r = 0; r < rows; r += 4) {
      const yy = y0 + r * cell;
      g.fillRect(x0, yy, width, ART_PX);
      const off = (r / 4) % 2 ? 3 : 0;
      for (let c = off; c < cols; c += 6) g.fillRect(x0 + c * cell, yy, ART_PX, cell * 4);
    }
    g.fillStyle = shade(CHARCOAL, 0.7);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (wall[i] === BARE && grime(i)) g.fillRect(x0 + c * cell + ART_PX, y0 + r * cell + ART_PX, ART_PX, ART_PX);
      }
    }
    g.save();
    g.beginPath();
    g.rect(x0, y0, width, height);
    g.clip();
    drawGraffiti(g, x0, y0, width, height);
    g.restore();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = wall[r * cols + c];
        if (v === BARE || v < 0 || v >= CAN_COLOURS.length) continue;
        g.fillStyle = CAN_COLOURS[v].hex;
        g.fillRect(x0 + c * cell, y0 + r * cell, cell, cell);
      }
    }
    // an ink frame round the wall
    g.fillStyle = INK;
    g.fillRect(x0 - ART_PX, y0 - ART_PX, width + ART_PX * 2, ART_PX);
    g.fillRect(x0 - ART_PX, y1, width + ART_PX * 2, ART_PX);
    g.fillRect(x0 - ART_PX, y0, ART_PX, cell * rows);
    g.fillRect(x1, y0, ART_PX, cell * rows);

    const onWall = cursor !== null && cellAt(L, cursor.x, cursor.y) !== null;
    const canX = W * 0.83;
    const canBase = H - 84;
    const nozzle = { x: canX, y: canBase - 72 - 18 };
    if (cursor) ring(g, cursor.x, cursor.y, cell * SPRAY_RADIUS, onWall ? paint : OFFWHITE);
    if (spraying && onWall && cursor) drawSpray(g, nozzle, cursor, paint);
    drawCan(g, canX, canBase, paint, shake, time);
    edgeFrame(g, W, H);
  });
}
