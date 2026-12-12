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

/**
 * The graffiti already on the wall when you arrive: pixel shapes from a free pixel set and tags
 * drawn in code. Each shape is a PNG in public/kart/graffiti (see CREDITS); w and h are its size in
 * art pixels, checked by the tests. The PNGs are white and get the paint colour when drawn.
 */
export const GRAFFITI_SHAPES: ReadonlyArray<{ id: string; w: number; h: number }> = [
  { id: 'arrow', w: 10, h: 14 },
  { id: 'blob', w: 9, h: 8 },
  { id: 'blob-wide', w: 11, h: 11 },
  { id: 'bubbles', w: 11, h: 10 },
  { id: 'burst', w: 33, h: 30 },
  { id: 'cross', w: 7, h: 6 },
  { id: 'crown', w: 7, h: 6 },
  { id: 'heart', w: 8, h: 9 },
  { id: 'heart-large', w: 9, h: 10 },
  { id: 'loop', w: 19, h: 16 },
  { id: 'ring', w: 6, h: 6 },
  { id: 'skull', w: 18, h: 18 },
  { id: 'skull-small', w: 6, h: 5 },
  { id: 'spiral', w: 11, h: 11 },
  { id: 'star', w: 10, h: 10 },
  { id: 'star-large', w: 32, h: 32 },
];

/** Paint value for a white spray on the wall (the picker colours are 0 to 7 in PAINT_COLORS). */
export const GRAFFITI_WHITE = -1;

/** Tags drawn in code, in a 3 by 5 block letter font. Every letter in a tag must be in TAG_FONT. */
export const TAG_WORDS = ['ZAP', 'KIT', 'OK', 'RIO', 'SKY', 'NOX', 'JAM'] as const;
export const TAG_FONT: Readonly<Record<string, readonly string[]>> = {
  A: ['010', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '010'],
  K: ['101', '101', '110', '101', '101'],
  M: ['101', '111', '111', '101', '101'],
  N: ['101', '111', '111', '111', '101'],
  O: ['010', '101', '101', '101', '010'],
  P: ['110', '101', '110', '100', '100'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'],
  Z: ['111', '001', '010', '100', '111'],
};

/** A piece of old graffiti. u and v are the top-left corner as fractions of the wall's width and height. */
export type GraffitiPiece =
  | { kind: 'shape'; shape: number; flip: boolean; u: number; v: number; paint: number }
  | { kind: 'tag'; text: string; u: number; v: number; paint: number; drips: Array<{ at: number; len: number }> };

export const GRAFFITI_SEED = 20261212;

/** A small seeded random number generator, so the old graffiti is the same on every visit. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The old graffiti on the wall: seven tags and fourteen shapes, spread out by picking, for each
 * piece, the spot among a few random ones that is furthest from the pieces already placed.
 */
export function graffitiPieces(seed: number = GRAFFITI_SEED): GraffitiPiece[] {
  const rnd = seededRandom(seed);
  const spots: Array<{ u: number; v: number }> = [];
  const place = (): { u: number; v: number } => {
    let best = { u: 0.5, v: 0.5 };
    let bestD = -1;
    for (let k = 0; k < 12; k++) {
      const p = { u: 0.04 + rnd() * 0.92, v: 0.05 + rnd() * 0.88 };
      let d = Infinity;
      for (const s of spots) d = Math.min(d, Math.hypot((s.u - p.u) * WALL_COLS, (s.v - p.v) * WALL_ROWS));
      if (d > bestD) {
        best = p;
        bestD = d;
      }
    }
    spots.push(best);
    return { u: Math.round(best.u * 1000) / 1000, v: Math.round(best.v * 1000) / 1000 };
  };
  const paint = (): number => (rnd() < 0.25 ? GRAFFITI_WHITE : Math.floor(rnd() * PAINT_COLORS.length));

  const out: GraffitiPiece[] = [];
  for (let i = 0; i < 14; i++) {
    const { u, v } = place();
    out.push({ kind: 'shape', shape: Math.floor(rnd() * GRAFFITI_SHAPES.length), flip: rnd() < 0.5, u, v, paint: paint() });
  }
  for (let i = 0; i < TAG_WORDS.length; i++) {
    const { u, v } = place();
    const text = TAG_WORDS[i];
    const fontWidth = text.length * 4 - 1;
    const drips: Array<{ at: number; len: number }> = [];
    const n = 1 + Math.floor(rnd() * 3);
    for (let j = 0; j < n; j++) drips.push({ at: Math.floor(rnd() * fontWidth), len: 2 + Math.floor(rnd() * 5) });
    out.push({ kind: 'tag', text, u, v, paint: paint(), drips });
  }
  return out;
}
