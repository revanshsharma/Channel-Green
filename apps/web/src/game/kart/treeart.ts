/**
 * Five pixel trees for the kart town, painted once in code as small side pictures on a 40 x 52
 * art-pixel grid: a round tree, a tall one, a pine, a flame-orange tree and a pink blossom tree.
 * Each has shading (light upper-left, dark lower-right), an ink outline, a trunk and a few leaf
 * specks. Ground shadows and the gentle sway are added by render.ts.
 */

export type TreeKind = 'round' | 'tall' | 'pine' | 'flame' | 'blossom';

const W = 40;
const H = 52;
const GROUND_Y = 50;
const INK = '#2a1d1a';
const TRUNK = '#5a3b2a';
const TRUNK_DARK = '#3e271b';

interface Palette {
  light: string;
  base: string;
  dark: string;
  speck: string;
  specks: number;
}

const PALETTES: Record<TreeKind, Palette> = {
  round: { light: '#4f8c55', base: '#2f6b45', dark: '#1f4a30', speck: '#8fbf6a', specks: 7 },
  tall: { light: '#4f8c55', base: '#2d6244', dark: '#1d4433', speck: '#7fb07a', specks: 6 },
  pine: { light: '#3f7a4c', base: '#24553a', dark: '#163a28', speck: '#6aa06a', specks: 4 },
  flame: { light: '#f1c27a', base: '#e8955a', dark: '#c9683a', speck: '#fbe3a0', specks: 8 },
  blossom: { light: '#fde2ea', base: '#e8a0b0', dark: '#c97a92', speck: '#fff6f8', specks: 14 },
};

/** Ellipse canopies: centre and radii on the art grid. */
const BLOBS: Partial<Record<TreeKind, { cx: number; cy: number; rx: number; ry: number }>> = {
  round: { cx: 20, cy: 19, rx: 15, ry: 14 },
  flame: { cx: 20, cy: 19, rx: 14, ry: 13 },
  blossom: { cx: 20, cy: 19, rx: 15, ry: 14 },
  tall: { cx: 20, cy: 18, rx: 9.5, ry: 19 },
};

/** Pine tiers: top and bottom rows, and the half-width at the bottom of each tier. */
const PINE_TIERS = [
  { top: 1, bottom: 19, r: 8 },
  { top: 10, bottom: 31, r: 11 },
  { top: 21, bottom: 41, r: 14 },
];

/** Deterministic pseudo-random check for leaf specks, so the picture is the same every time. */
function speck(x: number, y: number, n: number): boolean {
  const h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
  return (Math.imul(h, 2654435761) >>> 0) % 100 < n;
}

/** The canopy tone at a pixel inside the shape, or null when the pixel is outside the canopy. */
function canopyAt(kind: TreeKind, x: number, y: number): { tone: 'light' | 'base' | 'dark'; hw: number } | null {
  const px = x + 0.5;
  const py = y + 0.5;
  if (kind === 'pine') {
    let best: { tone: 'light' | 'base' | 'dark'; hw: number } | null = null;
    for (const t of PINE_TIERS) {
      if (py < t.top || py >= t.bottom) continue;
      const hw = 0.8 + (t.r - 0.8) * ((py - t.top) / (t.bottom - t.top));
      if (Math.abs(px - 20) > hw) continue;
      const dx = (px - 20) / hw;
      const tone: 'light' | 'base' | 'dark' = py > t.bottom - 2.5 ? 'dark' : dx < -0.35 ? 'light' : dx > 0.35 ? 'dark' : 'base';
      if (!best || tone === 'light') best = { tone, hw };
    }
    return best;
  }
  const b = BLOBS[kind];
  if (!b) return null;
  const nx = (px - b.cx) / b.rx;
  const ny = (py - b.cy) / b.ry;
  if (nx * nx + ny * ny > 1) return null;
  const tone: 'light' | 'base' | 'dark' = nx + ny < -0.45 ? 'light' : nx - ny > 0.7 ? 'dark' : 'base';
  return { tone, hw: b.rx };
}

/** Paints one tree into a grid of colours: null is transparent. */
function paintGrid(kind: TreeKind): Array<Array<string | null>> {
  const pal = PALETTES[kind];
  const grid: Array<Array<string | null>> = Array.from({ length: H }, () => Array<string | null>(W).fill(null));
  // trunk with a root flare, shaded on its right side
  for (let y = 33; y < GROUND_Y; y++) {
    const flare = y >= GROUND_Y - 2;
    for (let x = flare ? 17 : 18; x < (flare ? 23 : 21); x++) {
      if (x >= 0 && x < W) grid[y][x] = x === 20 ? TRUNK_DARK : TRUNK;
    }
  }
  const inside = (x: number, y: number) => canopyAt(kind, x, y) !== null;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = canopyAt(kind, x, y);
      if (!c) continue;
      let col = c.tone === 'light' ? pal.light : c.tone === 'dark' ? pal.dark : pal.base;
      if (speck(x, y, pal.specks / 2) && c.tone !== 'dark') col = pal.speck;
      grid[y][x] = col;
    }
  }
  // ink outline on every canopy pixel that touches the open air
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) grid[y][x] = INK;
    }
  }
  return grid;
}

const ART = new Map<TreeKind, HTMLCanvasElement>();

/** The painted picture for a kind, built on first use into a small canvas. */
export function treeArt(kind: TreeKind): HTMLCanvasElement {
  const hit = ART.get(kind);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (g) {
    const grid = paintGrid(kind);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const col = grid[y][x];
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  ART.set(kind, canvas);
  return canvas;
}

/** The kind of tree for a prop: blossom props are pink, the others cycle through the four greens and oranges. */
export function treeKindFor(blossom: boolean, seed: number): TreeKind {
  if (blossom) return 'blossom';
  const kinds: TreeKind[] = ['round', 'tall', 'pine', 'flame'];
  return kinds[Math.abs(Math.floor(seed)) % kinds.length];
}
