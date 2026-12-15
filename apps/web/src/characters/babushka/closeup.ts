import { PixelBuffer, hexToRgba } from '@channel-green/shared';

/**
 * Shotgun Babushka, close up, for cutscenes. A small bust built from ellipsoids and boxes in code,
 * drawn with a software rasteriser. Each output pixel is sampled several times (supersampling), so
 * the edges are soft and the light falls off smoothly, the way a painted portrait does, rather than
 * in flat cel bands. Skin is warm and slightly mottled with a warmer shadow side; the headscarf and
 * cardigan have soft prints and knit rows; the face has brows, eyes, forehead lines, a stern mouth
 * that opens when she talks.
 *
 * It uses only the description of the character (fierce, strong, protective, a guide). No photo or
 * real face was used, and no third-party model.
 */

export const CLOSEUP_W = 96;
export const CLOSEUP_H = 112;

/** Samples per output pixel along each side: 3 gives 9 samples, which softens every edge. */
const SS = 3;

export const CLOSEUP_COLOURS = {
  ink: '#2a1d1a',
  scarf: '#a4483c',
  scarfDot: '#e3a073',
  scarfFold: '#6b2b25',
  skin: '#c98f66',
  skinShade: '#94604a',
  blush: '#b9614f',
  sclera: '#ece3cf',
  highlight: '#fff6e6',
  iris: '#4a3022',
  brow: '#5a4640',
  mouth: '#8a4b3a',
  mouthInside: '#3a1d18',
  teeth: '#e8dfc8',
  cardi: '#6e7d45',
  cardiShade: '#4c5830',
  button: '#ebdcb0',
  bag: '#d98b57',
  bagShade: '#b36a3c',
  handle: '#7f4329',
} as const;

type Tag = 'skin' | 'neck' | 'scarf' | 'cardi' | 'button' | 'bag' | 'handle';
type RGB = [number, number, number];
type V3 = readonly [number, number, number];
interface Vert {
  p: V3;
  n: V3;
}
interface Tri {
  tag: Tag;
  a: Vert;
  b: Vert;
  c: Vert;
}

const P = Object.fromEntries(
  Object.entries(CLOSEUP_COLOURS).map(([key, hex]) => {
    const [r, g, b] = hexToRgba(hex);
    return [key, [r, g, b] as RGB];
  }),
) as { [K in keyof typeof CLOSEUP_COLOURS]: RGB };

// Camera: looks down -z from z = CAM_Z at the figure, centred on LOOK_Y. FOCAL sets the zoom.
const CAM_Z = 7.5;
const LOOK_Y = -1.1;
const FOCAL = 175;
const LIGHT = normal([-0.45, 0.55, 0.7]);
const HALF = normal([-0.45, 0.55, 1.7]);
const EPS = 1e-9;
const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Shadows keep a little hue: skin goes redder, the knit and the bag go warmer. */
const SHADOW_TINT: Record<Tag, RGB> = {
  skin: [0.74, 0.6, 0.56],
  neck: [0.74, 0.6, 0.56],
  scarf: [0.7, 0.58, 0.6],
  cardi: [0.7, 0.72, 0.58],
  button: [0.8, 0.78, 0.72],
  bag: [0.72, 0.58, 0.52],
  handle: [0.7, 0.62, 0.6],
};

function normal(v: readonly number[]): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function mix3(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function pushTri(out: Tri[], tag: Tag, a: Vert, b: Vert, c: Vert, keep?: (p: V3) => boolean) {
  if (keep) {
    const centre: V3 = [(a.p[0] + b.p[0] + c.p[0]) / 3, (a.p[1] + b.p[1] + c.p[1]) / 3, (a.p[2] + b.p[2] + c.p[2]) / 3];
    if (!keep(centre)) return;
  }
  out.push({ tag, a, b, c });
}

/** An ellipsoid as a latitude/longitude grid. `keep` drops triangles whose centre fails the test; `warp` bends the surface. */
function ellipsoid(c: V3, r: V3, tag: Tag, lat: number, lon: number, keep?: (p: V3) => boolean, warp?: (p: V3) => V3): Tri[] {
  const grid: Vert[][] = [];
  for (let i = 0; i <= lat; i++) {
    const th = (Math.PI * i) / lat;
    const row: Vert[] = [];
    for (let j = 0; j <= lon; j++) {
      const ph = (2 * Math.PI * j) / lon;
      const ux = Math.sin(th) * Math.cos(ph);
      const uy = Math.cos(th);
      const uz = Math.sin(th) * Math.sin(ph);
      const raw: V3 = [c[0] + r[0] * ux, c[1] + r[1] * uy, c[2] + r[2] * uz];
      row.push({
        p: warp ? warp(raw) : raw,
        n: normal([ux / r[0], uy / r[1], uz / r[2]]),
      });
    }
    grid.push(row);
  }
  const out: Tri[] = [];
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = grid[i][j];
      const b = grid[i][j + 1];
      const c2 = grid[i + 1][j];
      const d = grid[i + 1][j + 1];
      pushTri(out, tag, a, c2, b, keep);
      pushTri(out, tag, b, c2, d, keep);
    }
  }
  return out;
}

/** A row of small spheres along a path: a cheap rope or handle. */
function tube(points: V3[], radius: number, tag: Tag): Tri[] {
  return points.flatMap((p) => ellipsoid(p, [radius, radius, radius], tag, 6, 8));
}

/** A box with flat faces, for the shopping bag. */
function box(c: V3, h: V3, tag: Tag): Tri[] {
  const out: Tri[] = [];
  for (let k = 0; k < 3; k++) {
    const u = (k + 1) % 3;
    const v = (k + 2) % 3;
    for (const s of [-1, 1]) {
      const n: V3 = normal([k === 0 ? s : 0, k === 1 ? s : 0, k === 2 ? s : 0]);
      const corner = (du: number, dv: number): Vert => {
        const p: number[] = [c[0], c[1], c[2]];
        p[k] += s * h[k];
        p[u] += du * h[u];
        p[v] += dv * h[v];
        return { p: [p[0], p[1], p[2]], n };
      };
      const p0 = corner(-1, -1);
      const p1 = corner(1, -1);
      const p2 = corner(1, 1);
      const p3 = corner(-1, 1);
      pushTri(out, tag, p0, p1, p2);
      pushTri(out, tag, p0, p2, p3);
    }
  }
  return out;
}

let scene: Tri[] | null = null;

/** The jaw narrows toward the chin, so the face reads as a face and not an egg. */
const jaw = (p: V3): V3 => {
  const t = Math.max(0, -p[1]);
  const f = 1 - 0.14 * t * t;
  return [p[0] * f, p[1], p[2]];
};

/** The whole bust, built once. Order does not matter: the depth buffer sorts it out. */
function buildScene(): Tri[] {
  const scarfKeep = (p: V3) => p[1] > 0.55 || p[2] < -0.15 || Math.abs(p[0]) > 0.7;
  const handPos: V3 = [1.0, -1.75, 0.75];
  const handleArc: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const th = (Math.PI * i) / 8;
    handleArc.push([1.05 + 0.2 * Math.cos(th), -2.23 + 0.3 * Math.sin(th), 0.95]);
  }
  return [
    ...ellipsoid([0, 0, 0], [0.82, 1.0, 0.9], 'skin', 22, 26, undefined, jaw),
    ...ellipsoid([0, 0.18, 0.72], [0.5, 0.11, 0.2], 'skin', 10, 16), // brow ridge, shades the eyes
    ...ellipsoid([0, 0.02, -0.02], [0.92, 1.1, 0.98], 'scarf', 22, 26, scarfKeep),
    ...ellipsoid([0, -1.45, -0.05], [0.42, 0.62, 0.42], 'neck', 12, 16),
    ...ellipsoid([0, -0.12, 0.85], [0.14, 0.18, 0.16], 'skin', 10, 12), // nose
    ...ellipsoid([0, -3.1, 0], [1.7, 1.6, 0.95], 'cardi', 16, 24),
    ...ellipsoid([0, -2.4, 0.94], [0.07, 0.07, 0.07], 'button', 4, 6),
    ...ellipsoid([0, -3.0, 0.92], [0.07, 0.07, 0.07], 'button', 4, 6),
    ...ellipsoid([1.2, -2.6, 0.1], [0.38, 0.9, 0.4], 'cardi', 12, 16),
    ...ellipsoid(handPos, [0.2, 0.2, 0.2], 'skin', 10, 12),
    ...box([1.05, -2.65, 0.95], [0.36, 0.42, 0.18], 'bag'),
    ...tube(handleArc, 0.045, 'handle'),
  ];
}

function segmentDistance(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(ax + t * vx - x, ay + t * vy - y);
}

/** Painted detail on the skin, from the front of the face. Returns a colour, or null for plain skin. */
function faceDetail(x: number, y: number, mouthOpen: boolean): RGB | null {
  for (const s of [-1, 1]) {
    const dx = x - s * 0.3;
    const dy = y - 0.02;
    if ((dx / 0.14) ** 2 + (dy / 0.075) ** 2 <= 1) {
      if (dy > 0.04) return P.skinShade; // heavy upper lid, gives the stern look
      if (dx * dx + dy * dy <= 0.05 * 0.05) return P.iris;
      if ((dx - 0.02) ** 2 + (dy + 0.02) ** 2 <= 0.012 ** 2) return P.highlight;
      return dy < -0.035 ? mix3(P.sclera, P.skinShade, 0.25) : P.sclera;
    }
    if (Math.abs(dy + 0.095) < 0.01 && Math.abs(dx) < 0.13) return mix3(P.skin, P.skinShade, 0.6); // lower lid
    if (segmentDistance(x, y, s * 0.12, 0.27, s * 0.56, 0.35) < 0.035) return P.brow;
    if (segmentDistance(x, y, s * 0.16, -0.12, s * 0.3, -0.44) < 0.022) return mix3(P.skin, P.skinShade, 0.7); // laugh line
    if ((x - s * 0.42) ** 2 / 0.09 + (y + 0.2) ** 2 / 0.05 <= 1) return mix3(P.skin, P.blush, 0.35); // cheek
    if (Math.hypot(x - s * 0.07, y + 0.2) < 0.03) return P.skinShade; // nostril
  }
  // forehead lines, faint, so she reads as a grandmother and not a doll
  if (Math.abs(x) < 0.36) {
    if (Math.abs(y - (0.49 + 0.012 * Math.sin(x * 11))) < 0.01) return mix3(P.skin, P.skinShade, 0.5);
    if (Math.abs(y - (0.43 + 0.01 * Math.sin(x * 9 + 1))) < 0.008) return mix3(P.skin, P.skinShade, 0.3);
  }
  if (mouthOpen) {
    if ((x / 0.165) ** 2 + ((y + 0.54) / 0.1) ** 2 <= 1) {
      if ((x / 0.15) ** 2 + ((y + 0.54) / 0.085) ** 2 <= 1) return y > -0.5 ? P.teeth : P.mouthInside;
      return P.mouth;
    }
  } else if (Math.abs(x) < 0.24) {
    // the closed mouth dips at the corners: a firm, unsmiling line with a lip either side
    const m = -0.5 - 0.25 * x * x;
    if (Math.abs(y - m) < 0.014) return P.mouth;
    if (Math.abs(y - (m + 0.03)) < 0.012 && Math.abs(x) < 0.17) return mix3(P.skin, P.mouth, 0.3);
    if (Math.abs(y - (m - 0.03)) < 0.014 && Math.abs(x) < 0.15) return mix3(P.skin, P.mouth, 0.2);
  }
  return null;
}

/** A faint, uneven tone over the skin so it does not read as a single flat colour. */
function mottle(c: RGB, x: number, y: number, z: number): RGB {
  const m = 1 + 0.035 * Math.sin(x * 23.1 + z * 5) * Math.cos(y * 19.7 - x * 4);
  return [c[0] * m, c[1] * m, c[2] * m];
}

/** The base colour of a surface point, before lighting. */
function surfaceColour(tag: Tag, p: V3, mouthOpen: boolean): RGB {
  const [x, y, z] = p;
  switch (tag) {
    case 'skin': {
      if (z > 0.2 && y > -0.7) {
        const detail = faceDetail(x, y, mouthOpen);
        if (detail) return detail;
      }
      return mottle(P.skin, x, y, z);
    }
    case 'neck':
      return mix3(P.skin, P.skinShade, 0.2);
    case 'scarf': {
      // a soft print of dots, staggered every other row, with a darker fold where the scarf meets the forehead
      const row = Math.floor(y * 9);
      const u = Math.atan2(x, z) * 4 + ((((row % 2) + 2) % 2) * 0.5);
      const fu = u - Math.floor(u);
      const fv = y * 9 - row;
      const d = Math.hypot(fu - 0.5, fv - 0.5);
      let c = mix3(P.scarf, P.scarfDot, 0.6 * (1 - smoothstep(0.16, 0.26, d)));
      if (y > 0.5 && y < 0.6 && z > 0.4) c = mix3(c, P.scarfFold, 0.45);
      return c;
    }
    case 'cardi': {
      // knitted rows and a darker placket down the front
      if (Math.abs(x) < 0.035 && z > 0.75) return P.cardiShade;
      const rows = 0.5 + 0.5 * Math.cos(2 * Math.PI * 22 * y);
      const stitches = 0.5 + 0.5 * Math.cos(2 * Math.PI * 26 * x);
      return mix3(P.cardiShade, P.cardi, 0.45 + 0.35 * rows + 0.2 * stitches);
    }
    case 'button':
      return P.button;
    case 'bag': {
      const weave = 0.5 + 0.5 * Math.cos(2 * Math.PI * 9 * (x + y));
      return mix3(P.bagShade, P.bag, 0.35 + 0.65 * weave);
    }
    case 'handle':
      return P.handle;
  }
}

/** Smooth light from one key direction, a soft wrap for skin, and a faint sheen. */
function lit(base: RGB, tag: Tag, n: V3): RGB {
  const ndl = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2];
  const wrap = tag === 'skin' || tag === 'neck' ? 0.5 : 0.25; // skin scatters light, so its edge of shadow is softer
  const tint = SHADOW_TINT[tag];
  const shadow: RGB = [base[0] * tint[0], base[1] * tint[1], base[2] * tint[2]];
  const c = mix3(shadow, base, smoothstep(0, 1, clamp01((ndl + wrap) / (1 + wrap))));
  const sheen = Math.max(0, n[0] * HALF[0] + n[1] * HALF[1] + n[2] * HALF[2]) ** 24 * (tag === 'skin' ? 0.12 : 0.2);
  return mix3(c, P.highlight, sheen);
}

function project(p: V3) {
  const depth = CAM_Z - p[2];
  return {
    sx: (CLOSEUP_W / 2 + (p[0] / depth) * FOCAL) * SS,
    sy: (CLOSEUP_H / 2 - ((p[1] - LOOK_Y) / depth) * FOCAL) * SS,
    depth,
  };
}

/**
 * Renders the close-up at SS times the output resolution with a depth buffer, shades each sample,
 * then averages each output pixel's samples. Edges come out soft, and the coverage becomes alpha.
 */
function render(mouthOpen: boolean): PixelBuffer {
  scene ??= buildScene();
  const W = CLOSEUP_W * SS;
  const H = CLOSEUP_H * SS;
  const N = W * H;
  const depth = new Float32Array(N).fill(Infinity);
  const tags: (Tag | null)[] = new Array(N).fill(null);
  const pos = new Float32Array(N * 3);
  const nrm = new Float32Array(N * 3);

  for (const t of scene) {
    const A = project(t.a.p);
    const B = project(t.b.p);
    const C = project(t.c.p);
    const minX = Math.max(0, Math.floor(Math.min(A.sx, B.sx, C.sx)));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(A.sx, B.sx, C.sx)));
    const minY = Math.max(0, Math.floor(Math.min(A.sy, B.sy, C.sy)));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(A.sy, B.sy, C.sy)));
    const det = (B.sy - C.sy) * (A.sx - C.sx) + (C.sx - B.sx) * (A.sy - C.sy);
    if (Math.abs(det) < EPS) continue;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((B.sy - C.sy) * (px - C.sx) + (C.sx - B.sx) * (py - C.sy)) / det;
        const w1 = ((C.sy - A.sy) * (px - C.sx) + (A.sx - C.sx) * (py - C.sy)) / det;
        const w2 = 1 - w0 - w1;
        if (w0 < -EPS || w1 < -EPS || w2 < -EPS) continue;
        const d = w0 * A.depth + w1 * B.depth + w2 * C.depth;
        const i = y * W + x;
        if (d >= depth[i]) continue;
        depth[i] = d;
        tags[i] = t.tag;
        for (let k = 0; k < 3; k++) {
          pos[i * 3 + k] = w0 * t.a.p[k] + w1 * t.b.p[k] + w2 * t.c.p[k];
          nrm[i * 3 + k] = w0 * t.a.n[k] + w1 * t.b.n[k] + w2 * t.c.n[k];
        }
      }
    }
  }

  const buf = new PixelBuffer(CLOSEUP_W, CLOSEUP_H);
  const ink = P.ink;
  // neighbours two samples away decide the edges: background gives a soft dark rim, a nearer part gives a contact shadow
  const EDGE = 2;
  for (let ly = 0; ly < CLOSEUP_H; ly++) {
    for (let lx = 0; lx < CLOSEUP_W; lx++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let hit = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = lx * SS + sx;
          const Y = ly * SS + sy;
          const i = Y * W + X;
          const tag = tags[i];
          if (tag === null) continue;
          let rim = false;
          let occluded = false;
          for (const [dx, dy] of NEIGHBOURS) {
            const nx = X + dx * EDGE;
            const ny = Y + dy * EDGE;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const j = ny * W + nx;
            if (tags[j] === null) rim = true;
            else if (depth[i] - depth[j] > 0.1) occluded = true;
          }
          const n: V3 = normal([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]);
          const p: V3 = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
          let c = lit(surfaceColour(tag, p, mouthOpen), tag, n);
          if (occluded) c = [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72];
          if (rim) c = mix3(c, ink, 0.45);
          r += c[0];
          g += c[1];
          b += c[2];
          hit++;
        }
      }
      if (hit > 0) buf.set(lx, ly, [r / hit, g / hit, b / hit, (255 * hit) / (SS * SS)]);
    }
  }
  return buf;
}

const cache = new Map<string, PixelBuffer>();

/** Draws the close-up bust. `mouthOpen` gives the talking frame. Same input, same pixels. */
export function renderBabushkaCloseup({ mouthOpen = false }: { mouthOpen?: boolean } = {}): PixelBuffer {
  const key = mouthOpen ? 'open' : 'closed';
  let buf = cache.get(key);
  if (!buf) {
    buf = render(mouthOpen);
    cache.set(key, buf);
  }
  return buf;
}
