import { PixelBuffer, hexToRgba, mix, type RGBA } from '@channel-green/shared';

/**
 * Shotgun Babushka, close up, for cutscenes. This is the 64-bit style version: a small low-poly
 * bust built from ellipsoids and boxes in code, flat-lit in a few bands, drawn with a software
 * rasteriser into a fixed low-resolution buffer. Textures (headscarf dots, knitted cardigan,
 * shopping bag weave) and the face (brows, eyes, nose, nasolabial lines, a stern mouth) are
 * computed per pixel from the 3D surface, the way early N64 games did with affine texturing.
 *
 * It uses only the description of the character (fierce, strong, protective, a guide) and the
 * map sprite's palette. No photo or real face was used.
 */

export const CLOSEUP_W = 96;
export const CLOSEUP_H = 112;

export const CLOSEUP_COLOURS = {
  ink: '#2a1d1a',
  scarf: '#b8473d',
  scarfDot: '#e8955a',
  skin: '#d9a077',
  skinShade: '#b97f58',
  blush: '#c9695c',
  sclera: '#efe4d0',
  highlight: '#fff8ea',
  iris: '#4a3022',
  brow: '#4f3e36',
  mouth: '#7a4a33',
  mouthInside: '#3a1d18',
  cardi: '#6f7d3c',
  cardiShade: '#56612d',
  button: '#e9dcb4',
  bag: '#e8955a',
  bagShade: '#c9683a',
  handle: '#8f4a2e',
} as const;

type Tag = 'skin' | 'neck' | 'scarf' | 'cardi' | 'button' | 'bag' | 'handle';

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

// Camera: looks down -z from z = CAM_Z at the figure, centred on LOOK_Y. FOCAL sets the zoom.
const CAM_Z = 7.5;
const LOOK_Y = -1.1;
const FOCAL = 175;
const LIGHT = normal([-0.45, 0.55, 0.7]);
const EPS = 1e-9;

function normal(v: readonly number[]): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function pushTri(out: Tri[], tag: Tag, a: Vert, b: Vert, c: Vert, keep?: (p: V3) => boolean) {
  if (keep) {
    const centre: V3 = [(a.p[0] + b.p[0] + c.p[0]) / 3, (a.p[1] + b.p[1] + c.p[1]) / 3, (a.p[2] + b.p[2] + c.p[2]) / 3];
    if (!keep(centre)) return;
  }
  out.push({ tag, a, b, c });
}

/** An ellipsoid as a latitude/longitude grid. `keep` drops triangles whose centre fails the test. */
function ellipsoid(c: V3, r: V3, tag: Tag, lat: number, lon: number, keep?: (p: V3) => boolean): Tri[] {
  const grid: Vert[][] = [];
  for (let i = 0; i <= lat; i++) {
    const th = (Math.PI * i) / lat;
    const row: Vert[] = [];
    for (let j = 0; j <= lon; j++) {
      const ph = (2 * Math.PI * j) / lon;
      const ux = Math.sin(th) * Math.cos(ph);
      const uy = Math.cos(th);
      const uz = Math.sin(th) * Math.sin(ph);
      row.push({
        p: [c[0] + r[0] * ux, c[1] + r[1] * uy, c[2] + r[2] * uz],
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

/** A box with flat faces, so the light gives it a hard edge. */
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

/** A row of small spheres along a path: a cheap rope or handle. */
function tube(points: V3[], radius: number, tag: Tag): Tri[] {
  return points.flatMap((p) => ellipsoid(p, [radius, radius, radius], tag, 6, 8));
}

let scene: Tri[] | null = null;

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
    ...ellipsoid([0, 0, 0], [0.82, 1.0, 0.9], 'skin', 18, 22),
    ...ellipsoid([0, 0.02, -0.02], [0.92, 1.1, 0.98], 'scarf', 18, 22, scarfKeep),
    ...ellipsoid([0, -1.45, -0.05], [0.42, 0.62, 0.42], 'neck', 10, 14),
    ...ellipsoid([0, -0.12, 0.85], [0.14, 0.18, 0.16], 'skin', 8, 10),
    ...ellipsoid([0, -3.1, 0], [1.7, 1.6, 0.95], 'cardi', 14, 20),
    ...ellipsoid([0, -2.4, 0.94], [0.07, 0.07, 0.07], 'button', 4, 6),
    ...ellipsoid([0, -3.0, 0.92], [0.07, 0.07, 0.07], 'button', 4, 6),
    ...ellipsoid([1.2, -2.6, 0.1], [0.38, 0.9, 0.4], 'cardi', 12, 16),
    ...ellipsoid(handPos, [0.2, 0.2, 0.2], 'skin', 8, 10),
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
function faceDetail(x: number, y: number, mouthOpen: boolean): string | null {
  const C = CLOSEUP_COLOURS;
  for (const s of [-1, 1]) {
    const dx = x - s * 0.3;
    const dy = y - 0.02;
    const inEye = (dx / 0.14) ** 2 + (dy / 0.075) ** 2 <= 1;
    if (inEye) {
      if (dy > 0.04) return C.skinShade; // heavy upper lid, gives the stern look
      if (dx * dx + dy * dy <= 0.05 * 0.05) return C.iris;
      if ((dx - 0.02) ** 2 + (dy + 0.02) ** 2 <= 0.012 ** 2) return C.highlight;
      return C.sclera;
    }
    if (segmentDistance(x, y, s * 0.12, 0.27, s * 0.56, 0.35) < 0.04) return C.brow;
    if (segmentDistance(x, y, s * 0.16, -0.12, s * 0.3, -0.44) < 0.022) return C.skinShade; // laugh line
    if ((x - s * 0.42) ** 2 / 0.09 + (y + 0.2) ** 2 / 0.05 <= 1) return mix(C.skin, C.blush, 0.4); // cheek
    if (Math.hypot(x - s * 0.07, y + 0.2) < 0.03) return C.skinShade; // nostril
  }
  if (y > 0.42 && y < 0.56 && Math.abs(x) < 0.42) {
    if (Math.abs(y - (0.47 + 0.02 * Math.sin(x * 12))) < 0.012) return C.skinShade;
    if (Math.abs(y - (0.53 + 0.015 * Math.sin(x * 9 + 1))) < 0.01) return C.skinShade;
  }
  if (mouthOpen) {
    if ((x / 0.15) ** 2 + ((y + 0.54) / 0.085) ** 2 <= 1) return C.mouthInside;
  } else if (Math.abs(x) < 0.24 && Math.abs(y - (-0.5 - 0.5 * x * x)) < 0.02) {
    return C.mouth;
  }
  return null;
}

/** The base colour of a surface point, before lighting. */
function surfaceColour(tag: Tag, p: V3, mouthOpen: boolean): string {
  const C = CLOSEUP_COLOURS;
  const [x, y, z] = p;
  switch (tag) {
    case 'skin':
      return (z > 0.2 && faceDetail(x, y, mouthOpen)) || C.skin;
    case 'neck':
      return C.skinShade;
    case 'scarf': {
      // paisley-ish dots on a red headscarf, staggered every other row
      const row = Math.floor(y * 9);
      const u = Math.atan2(x, z) * 4 + (row % 2) * 0.5;
      const fu = u - Math.floor(u);
      const fv = y * 9 - Math.floor(y * 9);
      return (fu - 0.5) ** 2 + (fv - 0.5) ** 2 < 0.07 ? C.scarfDot : C.scarf;
    }
    case 'cardi': {
      // knitted rows, with a darker placket down the front
      if (Math.abs(x) < 0.035 && z > 0.75) return C.cardiShade;
      const k = y * 22 - Math.floor(y * 22);
      return k < 0.12 ? C.cardiShade : C.cardi;
    }
    case 'button':
      return C.button;
    case 'bag': {
      const k = (x + y) * 9 - Math.floor((x + y) * 9);
      return k < 0.2 ? C.bagShade : C.bag;
    }
    case 'handle':
      return C.handle;
  }
}

/** Flat lighting in four bands, so the shading reads as a 64-bit cel look. */
function lightFactor(n: V3): number {
  const ndl = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
  if (ndl < 0.15) return 0.62;
  if (ndl < 0.45) return 0.8;
  if (ndl < 0.75) return 0.93;
  return 1.06;
}

function project(p: V3) {
  const depth = CAM_Z - p[2];
  return {
    sx: CLOSEUP_W / 2 + (p[0] / depth) * FOCAL,
    sy: CLOSEUP_H / 2 - ((p[1] - LOOK_Y) / depth) * FOCAL,
    depth,
  };
}

/** Renders the close-up with a depth buffer, then shades each visible pixel and adds an ink outline. */
function render(mouthOpen: boolean): PixelBuffer {
  scene ??= buildScene();
  const N = CLOSEUP_W * CLOSEUP_H;
  const depth = new Float32Array(N).fill(Infinity);
  const tags: (Tag | null)[] = new Array(N).fill(null);
  const pos = new Float32Array(N * 3);
  const nrm = new Float32Array(N * 3);

  for (const t of scene) {
    const A = project(t.a.p);
    const B = project(t.b.p);
    const C = project(t.c.p);
    const minX = Math.max(0, Math.floor(Math.min(A.sx, B.sx, C.sx)));
    const maxX = Math.min(CLOSEUP_W - 1, Math.ceil(Math.max(A.sx, B.sx, C.sx)));
    const minY = Math.max(0, Math.floor(Math.min(A.sy, B.sy, C.sy)));
    const maxY = Math.min(CLOSEUP_H - 1, Math.ceil(Math.max(A.sy, B.sy, C.sy)));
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
        const i = y * CLOSEUP_W + x;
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
  const ink = hexToRgba(CLOSEUP_COLOURS.ink);
  const covered = (x: number, y: number) => x >= 0 && y >= 0 && x < CLOSEUP_W && y < CLOSEUP_H && tags[y * CLOSEUP_W + x] !== null;
  for (let y = 0; y < CLOSEUP_H; y++) {
    for (let x = 0; x < CLOSEUP_W; x++) {
      const i = y * CLOSEUP_W + x;
      const tag = tags[i];
      if (tag === null) {
        const edge = covered(x - 1, y) || covered(x + 1, y) || covered(x, y - 1) || covered(x, y + 1);
        if (edge) buf.set(x, y, ink);
        continue;
      }
      // a step in depth to a neighbour that is nearer to the camera draws an outline on this pixel
      const farther = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ].some(([nx, ny]) => nx >= 0 && ny >= 0 && nx < CLOSEUP_W && ny < CLOSEUP_H && tags[ny * CLOSEUP_W + nx] !== null && depth[i] - depth[ny * CLOSEUP_W + nx] > 0.12);
      if (farther) {
        buf.set(x, y, ink);
        continue;
      }
      const n: V3 = normal([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]]);
      const p: V3 = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
      const base: RGBA = hexToRgba(surfaceColour(tag, p, mouthOpen));
      const f = lightFactor(n);
      buf.set(x, y, [Math.min(255, base[0] * f), Math.min(255, base[1] * f), Math.min(255, base[2] * f), 255]);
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
