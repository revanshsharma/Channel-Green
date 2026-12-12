import { ART_PX, CHARCOAL, CHARCOAL_2, CREAM, FOREST, FOREST_DEEP, INK, MOSS, OFFWHITE, edgeFrame, fillPoly, pixelPass, shade, snap } from './render';
import { BARE, CAN_COLOURS, SPRAY_RADIUS, cellAt, wallLayout, type Wall } from './paintyard';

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

/** The spray can, held in the right hand: the body in the chosen colour band, a nozzle, and a fist. */
function drawCan(g: CanvasRenderingContext2D, cx: number, base: number, colour: string, shake: number, time: number): void {
  // while it rattles the can jitters a little, snapped to the art grid
  const amp = (shake / 0.5) * ART_PX * 1.5;
  const x = cx + Math.sin(time * 75) * amp;
  const b = base + Math.cos(time * 58) * amp * 0.6;
  const w = 54;
  const h = 72;
  const left = x - w / 2;
  const top = b - h;
  // nozzle on the top, pointing up towards the wall
  box(g, x - 7 - ART_PX, top - 12 - ART_PX, 14 + ART_PX * 2, 12 + ART_PX, INK);
  box(g, x - 7, top - 12, 14, 12, OFFWHITE);
  // body, with an outline and a lit strip on the left
  box(g, left - ART_PX, top - ART_PX, w + ART_PX * 2, h + ART_PX * 2, INK);
  box(g, left, top, w, h, CHARCOAL_2);
  box(g, left + ART_PX, top + ART_PX * 3, ART_PX * 2, h - ART_PX * 6, shade(CHARCOAL_2, 2.2));
  // lid rim
  box(g, left, top, w, ART_PX * 3, shade(CHARCOAL, 1.4));
  // label band in the chosen colour, with ink lines above and below and a cream tag
  box(g, left, top + 20, w, 30, colour);
  box(g, left, top + 20, w, ART_PX, INK);
  box(g, left, top + 47, w, ART_PX, INK);
  box(g, x - 9, top + 29, 18, 12, CREAM);
  box(g, x - 6, top + 32, 12, ART_PX, INK);
  // the fist over the bottom of the can
  box(g, x - 20 - ART_PX, b - 28 - ART_PX, 40 + ART_PX * 2, 28 + ART_PX * 2, INK);
  box(g, x - 20, b - 28, 40, 28, CREAM);
  box(g, x - 20, b - 14, 40, ART_PX, INK);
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

    // the wall: grey block with a brick pattern, then the grime, then the paint
    const width = cell * cols;
    g.fillStyle = CHARCOAL;
    g.fillRect(x0, y0, width, cell * rows);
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
    const nozzle = { x: canX, y: canBase - 72 - 12 };
    if (cursor) ring(g, cursor.x, cursor.y, cell * SPRAY_RADIUS, onWall ? paint : OFFWHITE);
    if (spraying && onWall && cursor) drawSpray(g, nozzle, cursor, paint);
    drawCan(g, canX, canBase, paint, shake, time);
    edgeFrame(g, W, H);
  });
}
