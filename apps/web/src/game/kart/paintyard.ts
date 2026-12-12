import { PAINT_COLORS, PAINT_NAMES } from '@channel-green/shared';

/**
 * The paint yard: a graffiti wall seen in first person and a spray can with a few colours.
 * The wall is a grid of cells, each holding a colour index from the can or BARE for bare concrete.
 * The colours are the town's own paint colours (packages/shared/src/paint.ts). This file is the
 * logic only, so it can be tested without a canvas; drawing is in paintyard-draw.ts.
 */

export const WALL_COLS = 40;
export const WALL_ROWS = 24;
/** Radius of one spray, in cells. */
export const SPRAY_RADIUS = 2.5;
export const BARE = -1;

/** The first five town colours, in the order of the colour picker. */
export const CAN_COLOURS: ReadonlyArray<{ name: string; hex: string }> = [0, 1, 2, 3, 4].map((i) => ({
  name: PAINT_NAMES[i],
  hex: PAINT_COLORS[i],
}));

export type Wall = Int8Array;

export function newWall(): Wall {
  return new Int8Array(WALL_COLS * WALL_ROWS).fill(BARE);
}

/** The one wall of this page visit. It survives leaving and coming back to the paint yard. */
let wall: Wall = newWall();

export function currentWall(): Wall {
  return wall;
}

export function clearWall(): void {
  wall.fill(BARE);
}

export function validColour(i: number): boolean {
  return Number.isInteger(i) && i >= 0 && i < CAN_COLOURS.length;
}

/** The next or previous colour on the picker, wrapping at both ends. */
export function stepColour(i: number, dir: 1 | -1): number {
  const n = CAN_COLOURS.length;
  return (((i + dir) % n) + n) % n;
}

/** A chosen colour if it is on the picker, otherwise the colour already in the can. */
export function pickColour(current: number, next: number): number {
  return validColour(next) ? next : current;
}

/**
 * Where a point on screen lands on the wall. The wall is a flat rectangle in the middle of the
 * view, `cell` logical pixels per cell, with its corner on the pixel grid (`unit` logical pixels).
 */
export interface WallLayout {
  x0: number;
  y0: number;
  cell: number;
  cols: number;
  rows: number;
}

export function wallLayout(W: number, H: number, unit: number): WallLayout {
  const want = Math.min((W * 0.6) / WALL_COLS, (H * 0.42) / WALL_ROWS);
  const cell = unit * Math.max(2, Math.round(want / unit));
  const width = cell * WALL_COLS;
  const x0 = Math.round((W - width) / 2 / unit) * unit;
  const y0 = Math.round((H * 0.17) / unit) * unit;
  return { x0, y0, cell, cols: WALL_COLS, rows: WALL_ROWS };
}

/** The wall cell under a screen point, or null when the point is off the wall. */
export function cellAt(L: WallLayout, x: number, y: number): { col: number; row: number } | null {
  const col = Math.floor((x - L.x0) / L.cell);
  const row = Math.floor((y - L.y0) / L.cell);
  if (col < 0 || row < 0 || col >= L.cols || row >= L.rows) return null;
  return { col, row };
}

/**
 * One spray of paint around a cell. The middle of the spray is solid; the outer ring is speckled,
 * a random half of its cells left out, so a stroke looks sprayed and not stamped. Returns how many
 * cells changed colour.
 */
export function sprayCells(w: Wall, col: number, row: number, colour: number, radius: number, rnd: () => number = Math.random): number {
  if (!validColour(colour)) return 0;
  let changed = 0;
  const R = Math.ceil(radius);
  for (let dr = -R; dr <= R; dr++) {
    for (let dc = -R; dc <= R; dc++) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || r < 0 || c >= WALL_COLS || r >= WALL_ROWS) continue;
      const d = Math.hypot(dc, dr);
      if (d > radius) continue;
      if (d > radius * 0.6 && rnd() < 0.5) continue;
      const i = r * WALL_COLS + c;
      if (w[i] !== colour) {
        w[i] = colour;
        changed++;
      }
    }
  }
  return changed;
}

/** How many cells of the wall hold paint. */
export function paintedCount(w: Wall): number {
  let n = 0;
  for (let i = 0; i < w.length; i++) if (w[i] !== BARE) n++;
  return n;
}
