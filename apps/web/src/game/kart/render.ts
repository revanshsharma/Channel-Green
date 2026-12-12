import type { Box, CarDef } from './cars';
import { buildingImage, buildingVariant } from './buildings';
import { treeImage, treeVariant } from './trees';
import { CHASE_FRAME, FRAME_PX, FRAMES, SPRITE_SCALE, TOP_FRAME, carImage, frameFor } from './sprites';
import type { Npc } from './npc';
import type { Prop, Track } from './track';
import type { CarState } from './physics';

/**
 * Canvas drawing for the Kart race and the garage preview, in the Channel Green pixel style.
 * Each frame is painted into a small offscreen canvas where one art pixel is ART_PX screen
 * pixels, then scaled up with smoothing off, so every edge is a hard pixel step. Colours come
 * from the town palette (packages/shared/src/tokens.ts). There are no gradients or soft shadows.
 * Cars are eight-frame pixel sheets (sprites.ts, public/kart/cars). The chase view and the garage
 * show the frame for the car's turn, and the top view keeps each car upright while the map turns.
 */

export type View = 'chase' | 'top';

/** Logical (CSS) pixels per art pixel. */
export const ART_PX = 3;
/** Scale that maps logical pixels onto the art buffer. */
const K = 1 / ART_PX;

export const INK = '#2a1d1a';
export const CREAM = '#f1e3c1';
export const OFFWHITE = '#faf5e8';
const ORANGE = '#e8955a';
const ORANGE_DEEP = '#c9683a';
export const CHARCOAL = '#2a2c28';
export const CHARCOAL_2 = '#2f302d';
const GRASS_A = '#2f5a36';
const GRASS_B = '#274d2f';
export const FOREST_DEEP = '#0b1f15';
export const FOREST = '#14301f';
export const MOSS = '#264a30';
const TREE_DARK = '#1f4a30';
const TREE_BASE = '#2f6b45';
const TREE_LIGHT = '#4f8c55';
const BLOSSOM_DARK = '#c97a92';
const BLOSSOM_BASE = '#e8a0b0';
const BLOSSOM_LIGHT = '#fde2ea';
const LAMP_LIGHT = '#fff1c4';
const WINDOW_LIT = '#e8c15a';
const WINDOW_DARK = '#2a2c28';

/** Dusk sky, top to horizon: forest greens melt into olive and then the orange glow. */
const SKY = [FOREST_DEEP, FOREST, '#1d3d2a', MOSS, '#4a5a34', '#6f7d3c', ORANGE_DEEP, ORANGE];
/** Ground under the horizon, darkening toward the bottom of the screen. */
const GROUND = [MOSS, '#1d3d28', FOREST, FOREST_DEEP];

const UP: V3 = { x: 0, y: 0, z: 1 };
const CHASE_BACK = 6.5;
const CHASE_HEIGHT = 2.6;

interface V3 {
  x: number;
  y: number;
  z: number;
}
interface P2 {
  x: number;
  y: number;
  depth: number;
}
interface Frame {
  ox: number;
  oy: number;
  oz: number;
  h: number;
}
interface Cam {
  pos: V3;
  f: V3;
  r: V3;
  u: V3;
  focal: number;
  ox: number;
  oy: number;
}
interface Item {
  depth: number;
  paint: (g: CanvasRenderingContext2D) => void;
}

function sub(a: V3, b: V3): V3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function dot(a: V3, b: V3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
function cross(a: V3, b: V3): V3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
function norm(a: V3): V3 {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

/** Right-hand direction for a heading (matches the lateral sign used by the track). */
function rightOf(h: number): { x: number; y: number } {
  return { x: -Math.sin(h), y: Math.cos(h) };
}
function fwdOf(h: number): { x: number; y: number } {
  return { x: Math.cos(h), y: Math.sin(h) };
}

/** Local car or prop space (x right, y up, z forward) to world space (z is height). */
function toWorld(fr: Frame, x: number, y: number, z: number): V3 {
  const R = rightOf(fr.h);
  const F = fwdOf(fr.h);
  return { x: fr.ox + R.x * x + F.x * z, y: fr.oy + R.y * x + F.y * z, z: fr.oz + y };
}

function lookCam(pos: V3, target: V3, focal: number, ox: number, oy: number): Cam {
  const f = norm(sub(target, pos));
  const r = norm(cross(UP, f));
  const u = cross(f, r);
  return { pos, f, r, u, focal, ox, oy };
}

function project(c: Cam, p: V3): P2 | null {
  const d = sub(p, c.pos);
  const depth = dot(d, c.f);
  if (depth < 0.3) return null;
  return {
    x: c.ox + (c.focal * dot(d, c.r)) / depth,
    y: c.oy - (c.focal * dot(d, c.u)) / depth,
    depth,
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const SHADE_CACHE = new Map<string, string>();
/** Same colour, brighter (k above 1) or darker (k below 1). */
export function shade(hex: string, k: number): string {
  const key = `${hex}|${k}`;
  const hit = SHADE_CACHE.get(key);
  if (hit) return hit;
  const [r, g, b] = hexToRgb(hex);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  const out = `rgb(${c(r)},${c(g)},${c(b)})`;
  SHADE_CACHE.set(key, out);
  return out;
}

/** Snap a logical coordinate to the art pixel grid. */
export function snap(v: number): number {
  return Math.round(v / ART_PX) * ART_PX;
}

/** A filled polygon with a one-art-pixel ink outline. */
export function fillPoly(g: CanvasRenderingContext2D, poly: Array<{ x: number; y: number }>, col: string, outline = true) {
  g.beginPath();
  g.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) g.lineTo(poly[i].x, poly[i].y);
  g.closePath();
  g.fillStyle = col;
  g.fill();
  if (outline) {
    g.strokeStyle = INK;
    g.lineWidth = ART_PX;
    g.lineJoin = 'miter';
    g.stroke();
  }
}

/** A stepped disc: one row of art pixels at a time, so the edge is a clean pixel staircase. */
function disc(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string, dx = 0, dy = 0) {
  const x0 = snap(cx + dx);
  const y0 = snap(cy + dy);
  const R = Math.max(ART_PX, snap(r));
  g.fillStyle = col;
  for (let yy = -R; yy <= R; yy += ART_PX) {
    const hw = Math.floor(Math.sqrt(Math.max(0, R * R - yy * yy)) / ART_PX) * ART_PX;
    g.fillRect(x0 - hw, y0 + yy, hw * 2 + ART_PX, ART_PX);
  }
}

/** A stepped ellipse (used for car and tree shadows). */
function ellipse(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, col: string) {
  const x0 = snap(cx);
  g.fillStyle = col;
  for (let yy = -ry; yy <= ry; yy += ART_PX) {
    const hw = Math.floor((rx * Math.sqrt(Math.max(0, 1 - (yy * yy) / (ry * ry)))) / ART_PX) * ART_PX;
    g.fillRect(x0 - hw, snap(cy + yy), Math.max(ART_PX, hw * 2 + ART_PX), ART_PX);
  }
}

const FACES: Array<[number, number]> = [
  [1, 1],
  [0, 1],
  [0, -1],
  [2, 1],
  [2, -1],
];

/** Adds the visible faces of one box (local space) to the item list. */
function boxItems(fr: Frame, cam: Cam, box: Box, out: Item[]): void {
  const c = [box.x, box.y, box.z];
  const half = [box.w / 2, box.h / 2, box.d / 2];
  const centreW = toWorld(fr, c[0], c[1], c[2]);
  const depth = dot(sub(centreW, cam.pos), cam.f);
  if (depth < 0.3) return;
  const R = rightOf(fr.h);
  const F = fwdOf(fr.h);
  for (const [a, s] of FACES) {
    const nl = [0, 0, 0];
    nl[a] = s;
    const nW: V3 = { x: R.x * nl[0] + F.x * nl[2], y: R.y * nl[0] + F.y * nl[2], z: nl[1] };
    const fc = [c[0], c[1], c[2]];
    fc[a] += s * half[a];
    const fcW = toWorld(fr, fc[0], fc[1], fc[2]);
    if (dot(nW, sub(cam.pos, fcW)) <= 0) continue;
    const b = (a + 1) % 3;
    const cc = (a + 2) % 3;
    const poly: P2[] = [];
    let ok = true;
    for (const [sb, sc] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const p = [c[0], c[1], c[2]];
      p[a] += s * half[a];
      p[b] += sb * half[b];
      p[cc] += sc * half[cc];
      const q = project(cam, toWorld(fr, p[0], p[1], p[2]));
      if (!q) {
        ok = false;
        break;
      }
      poly.push(q);
    }
    if (!ok) continue;
    // three tones per car: lit top, mid sides, and a dark back face, as in the sprite shading
    const k = a === 1 ? 1.08 : a === 0 ? 0.8 : s > 0 ? 0.92 : 0.66;
    const col = shade(box.color, k);
    out.push({ depth, paint: (g) => fillPoly(g, poly, col) });
  }
}

const TRUNK: Box = { x: 0, y: 1.2, z: 0, w: 0.3, h: 2.4, d: 0.3, color: '#5a3b2a', kind: 'paint' };
const LAMP_POLE: Box = { x: 0, y: 3.5, z: 0, w: 0.25, h: 7, d: 0.25, color: INK, kind: 'trim' };
const LAMP_HEAD: Box = { x: 0, y: 7.1, z: 0, w: 0.5, h: 0.2, d: 0.5, color: LAMP_LIGHT, kind: 'light' };

/** Where a prop stands: the road point at its distance, pushed out to its side. */
function propFrame(track: Track, d: number, lat: number): Frame {
  const n = track.points.length;
  const i = ((Math.round(d / track.spacing) % n) + n) % n;
  const p = track.points[i];
  const R = rightOf(track.heading[i]);
  return { ox: p.x + R.x * lat, oy: p.y + R.y * lat, oz: 0, h: track.heading[i] };
}

/**
 * A pixel tree canopy: a dark skirt, a lit middle tier and a small top tier, each with an ink
 * ring, a lit upper-left edge and a few leaves or blossoms scattered on the top tier.
 */
function canopy(g: CanvasRenderingContext2D, x: number, y: number, r: number, blossom: boolean, seed: number) {
  const dark = blossom ? BLOSSOM_DARK : TREE_DARK;
  const base = blossom ? BLOSSOM_BASE : TREE_BASE;
  const light = blossom ? BLOSSOM_LIGHT : TREE_LIGHT;
  disc(g, x, y + r * 0.3, r + ART_PX, INK);
  disc(g, x, y + r * 0.3, r, dark);
  disc(g, x, y, r * 0.8, base, -r * 0.1, -r * 0.14);
  disc(g, x, y - r * 0.38, r * 0.52, base, -r * 0.1, -r * 0.12);
  disc(g, x, y - r * 0.4, r * 0.26, light, -r * 0.14, -r * 0.14);
  for (let i = 0; i < 6; i++) {
    const a = frac(Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453) * Math.PI * 2;
    const d = frac(Math.sin(seed * 39.346 + i * 11.135) * 24634.634) * r * 0.7;
    g.fillStyle = light;
    g.fillRect(snap(x + Math.cos(a) * d), snap(y + Math.sin(a) * d), ART_PX, ART_PX);
  }
}

function frac(v: number): number {
  return v - Math.floor(v);
}

/** A building drawn as its pixel facade, standing on the road-side face and sorted like a box. */
function buildingSpriteItem(fr: Frame, cam: Cam, prop: Prop, img: HTMLImageElement, out: Item[]): void {
  const face = prop.lat >= 0 ? -3.5 : 3.5;
  const base = project(cam, toWorld(fr, face, 0, 0));
  const top = project(cam, toWorld(fr, face, prop.h, 0));
  if (!base || !top) return;
  const h = base.y - top.y;
  if (h <= 0) return;
  const w = (h * img.naturalWidth) / img.naturalHeight;
  out.push({
    depth: base.depth,
    paint: (g) => {
      g.save();
      g.imageSmoothingEnabled = false;
      g.drawImage(img, base.x - w / 2, top.y, w, h);
      g.restore();
    },
  });
}

function propItems(track: Track, cam: Cam, prop: Prop, out: Item[]): void {
  const fr = propFrame(track, prop.d, prop.lat);
  if (prop.kind === 'building') {
    const facade = buildingImage(buildingVariant(prop.seed), 'front');
    if (facade) {
      buildingSpriteItem(fr, cam, prop, facade, out);
      return;
    }
    const sx = prop.lat >= 0 ? -1 : 1;
    const face = 3.5;
    // the block, a darker roof cap that overhangs it, and a shopfront strip at street level
    boxItems(fr, cam, { x: 0, y: prop.h / 2, z: 0, w: 7, h: prop.h, d: prop.w, color: prop.color, kind: 'paint' }, out);
    boxItems(fr, cam, { x: 0, y: prop.h + 0.2, z: 0, w: 7.6, h: 0.4, d: prop.w + 0.6, color: CHARCOAL, kind: 'trim' }, out);
    boxItems(fr, cam, { x: sx * (face + 0.05), y: 0.7, z: 0, w: 0.1, h: 1.4, d: prop.w - 1, color: CREAM, kind: 'trim' }, out);
    // warm windows with cream sills on the face that looks at the road
    for (let wy = 3.4; wy < prop.h - 1.8; wy += 3.6) {
      for (let wz = -prop.w / 2 + 1.6; wz < prop.w / 2 - 1.2; wz += 3) {
        const lit = (prop.seed + Math.round(wy * 2) * 7 + Math.round(wz) * 3) % 4 !== 0;
        boxItems(fr, cam, { x: sx * (face + 0.03), y: wy + 0.9, z: wz, w: 0.06, h: 0.2, d: 1.8, color: CREAM, kind: 'trim' }, out);
        boxItems(fr, cam, { x: sx * (face + 0.04), y: wy, z: wz, w: 0.08, h: 1.8, d: 1.4, color: lit ? WINDOW_LIT : WINDOW_DARK, kind: 'light' }, out);
      }
    }
    // an awning over the shopfront at the end of the block
    if (prop.w > 8) {
      boxItems(fr, cam, { x: sx * (face + 0.3), y: 3.0, z: -prop.w / 2 + 2.5, w: 0.6, h: 0.1, d: 3.0, color: ORANGE, kind: 'trim' }, out);
    }
    return;
  }
  if (prop.kind === 'lamp') {
    boxItems(fr, cam, LAMP_POLE, out);
    boxItems(fr, cam, LAMP_HEAD, out);
    return;
  }
  // trees and blossom trees: a pixel picture standing on the ground when it has loaded
  const blossom = prop.kind === 'blossom';
  const picture = treeImage(treeVariant(blossom, prop.seed), 'side');
  if (picture) {
    treeSpriteItem(fr, cam, prop, picture, out);
    return;
  }
  // until then, a trunk box and a tiered round canopy
  boxItems(fr, cam, TRUNK, out);
  const top = project(cam, toWorld(fr, 0, prop.h, 0));
  if (!top) return;
  const r = (cam.focal * prop.w) / top.depth;
  out.push({
    depth: top.depth - 0.05,
    paint: (g) => canopy(g, top.x, top.y, r, blossom, prop.seed),
  });
}

/** Half the picture's width for a tree, in world units, from its canopy radius. */
const TREE_WIDTH = 1.6;
/** Plan picture size relative to the canopy radius in the top view. */
const TREE_PLAN = 1.25;

/** A tree drawn as its pixel side picture, standing on its base point and sorted like a box. */
function treeSpriteItem(fr: Frame, cam: Cam, prop: Prop, img: HTMLImageElement, out: Item[]): void {
  const base = project(cam, toWorld(fr, 0, 0, 0));
  if (!base) return;
  const w = (cam.focal * prop.w * TREE_WIDTH) / base.depth;
  const h = (w * img.naturalHeight) / img.naturalWidth;
  out.push({
    depth: base.depth,
    paint: (g) => {
      g.save();
      g.imageSmoothingEnabled = false;
      g.drawImage(img, base.x - w / 2, base.y - h, w, h);
      g.restore();
    },
  });
}

function stripeColour(i: number): string {
  return Math.floor(i / 2) % 2 === 0 ? CREAM : ORANGE_DEEP;
}

/** The lit road from the car forward: kerbs, asphalt, lane lines, dashes and the start line. */
function drawRoad(g: CanvasRenderingContext2D, cam: Cam, track: Track, carIdx: number): void {
  const n = track.points.length;
  const hw = track.halfWidth;
  const kb = hw + track.kerb;
  const rows: Array<{ i: number; p: Array<P2 | null> }> = [];
  for (let k = carIdx - 4; k <= carIdx + 85; k++) {
    const i = ((k % n) + n) % n;
    const pt = track.points[i];
    const R = rightOf(track.heading[i]);
    const p = [-kb, -hw, 0, hw, kb].map((l) => project(cam, { x: pt.x + R.x * l, y: pt.y + R.y * l, z: 0 }));
    rows.push({ i, p });
  }
  for (let j = 0; j < rows.length - 1; j++) {
    const a = rows[j];
    const b = rows[j + 1];
    if (a.p.some((q) => q === null) || b.p.some((q) => q === null)) continue;
    const A = a.p as P2[];
    const B = b.p as P2[];
    const stripe = stripeColour(a.i);
    fillPoly(g, [A[0], A[1], B[1], B[0]], stripe, false);
    fillPoly(g, [A[3], A[4], B[4], B[3]], stripe, false);
    fillPoly(g, [A[1], A[3], B[3], B[1]], a.i % 2 ? CHARCOAL : CHARCOAL_2, false);

    const edge = Math.max(ART_PX, (cam.focal * 0.18) / A[1].depth);
    g.strokeStyle = OFFWHITE;
    g.lineWidth = edge;
    g.beginPath();
    g.moveTo(A[1].x, A[1].y);
    g.lineTo(B[1].x, B[1].y);
    g.moveTo(A[3].x, A[3].y);
    g.lineTo(B[3].x, B[3].y);
    g.stroke();

    if (Math.floor(a.i / 4) % 2 === 0) {
      g.strokeStyle = CREAM;
      g.lineWidth = Math.max(ART_PX, (cam.focal * 0.25) / A[2].depth);
      g.beginPath();
      g.moveTo(A[2].x, A[2].y);
      g.lineTo(B[2].x, B[2].y);
      g.stroke();
    }

    if (a.i === 0) {
      const pt = track.points[0];
      const h = track.heading[0];
      const R = rightOf(h);
      const F = fwdOf(h);
      for (let c = 0; c < 8; c++) {
        const l0 = -hw + (c * 2 * hw) / 8;
        const l1 = l0 + (2 * hw) / 8;
        const corners = [
          [l0, 0],
          [l1, 0],
          [l1, 1.6],
          [l0, 1.6],
        ].map(([l, lo]) => project(cam, { x: pt.x + R.x * l + F.x * lo, y: pt.y + R.y * l + F.y * lo, z: 0 }));
        if (corners.some((q) => q === null)) continue;
        fillPoly(g, corners as P2[], c % 2 ? INK : OFFWHITE, false);
      }
    }
  }
}

/** Flat dusk bands for the sky with a small sun on the horizon, then the ground bands. */
function backdrop(g: CanvasRenderingContext2D, W: number, H: number, hy: number): void {
  const sh = hy / SKY.length;
  SKY.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(0, snap(i * sh), W, snap(sh) + ART_PX);
  });
  disc(g, W * 0.72, hy - 24, 16, ORANGE);
  disc(g, W * 0.72, hy - 24, 11, CREAM);
  const gh = (H - hy) / GROUND.length;
  GROUND.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(0, snap(hy + i * gh), W, snap(gh) + ART_PX);
  });
}

/** Petals falling past the view, drawn as two-pixel flecks in screen space. */
export interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  tone: string;
}

const PETAL_TONES = [BLOSSOM_BASE, '#f3a6bd', BLOSSOM_LIGHT, '#e98fb0'];

export function makePetals(count: number, W: number, H: number): Petal[] {
  const out: Petal[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: 0,
      vy: 0,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 3,
      size: 3 + Math.random() * 3,
      tone: PETAL_TONES[i % PETAL_TONES.length],
    });
  }
  return out;
}

export function stepPetals(ps: Petal[], dt: number, W: number, H: number, time: number, carSpeed: number): void {
  for (const p of ps) {
    const wind = Math.sin(time * 0.7 + p.y * 0.01) * 14;
    p.vx += (wind - p.vx) * Math.min(1, dt * 2);
    p.vy += (28 + carSpeed * 0.3 - p.vy) * Math.min(1, dt * 1.5);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    if (p.y > H + 10) {
      p.y = -10;
      p.x = Math.random() * W;
    }
    if (p.x < -10) p.x = W + 10;
    if (p.x > W + 10) p.x = -10;
  }
}

function drawPetals(g: CanvasRenderingContext2D, ps: Petal[]): void {
  for (const p of ps) {
    g.fillStyle = p.tone;
    const x = snap(p.x);
    const y = snap(p.y);
    if (Math.abs(Math.cos(p.rot)) > 0.5) g.fillRect(x, y, ART_PX * 2, ART_PX);
    else g.fillRect(x, y, ART_PX, ART_PX * 2);
  }
}

/** A one-pixel frame of darker green around the picture. */
export function edgeFrame(g: CanvasRenderingContext2D, W: number, H: number): void {
  g.fillStyle = 'rgba(11,31,21,0.45)';
  g.fillRect(0, 0, W, ART_PX);
  g.fillRect(0, H - ART_PX, W, ART_PX);
  g.fillRect(0, 0, ART_PX, H);
  g.fillRect(W - ART_PX, 0, ART_PX, H);
}

/**
 * Runs a draw in logical pixels on a small buffer (one art pixel = ART_PX logical pixels),
 * then copies it onto the visible canvas with smoothing off.
 */
let LOW: HTMLCanvasElement | null = null;
export function pixelPass(ctx: CanvasRenderingContext2D, W: number, H: number, draw: (g: CanvasRenderingContext2D) => void): void {
  const lw = Math.ceil(W / ART_PX);
  const lh = Math.ceil(H / ART_PX);
  if (!LOW) LOW = document.createElement('canvas');
  if (LOW.width !== lw) LOW.width = lw;
  if (LOW.height !== lh) LOW.height = lh;
  const g = LOW.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, lw, lh);
  g.imageSmoothingEnabled = false;
  g.setTransform(K, 0, 0, K, 0, 0);
  draw(g);
  g.setTransform(K, 0, 0, K, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(LOW, 0, 0, ctx.canvas.width, ctx.canvas.height);
}

/** Draws one frame of a car sheet centred on (cx, cy), in logical pixels, snapped to the art grid. */
function drawSprite(g: CanvasRenderingContext2D, img: HTMLImageElement, frame: number, cx: number, cy: number, size: number): void {
  const w = Math.max(ART_PX, Math.round(size / ART_PX) * ART_PX);
  const x = Math.round((cx - w / 2) / ART_PX) * ART_PX;
  const y = Math.round((cy - w / 2) / ART_PX) * ART_PX;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, frame * FRAME_PX, 0, FRAME_PX, FRAME_PX, x, y, w, w);
}

/** The frame for another car: its turn relative to the player's car, added to the player's frame. */
function relFrame(base: number, heading: number, playerHeading: number): number {
  return (base + frameFor(heading - playerHeading)) % FRAMES;
}

/** A car standing on the road at its distance, sorted with the props. */
function carItems(img: HTMLImageElement, car: CarDef, x: number, y: number, frame: number, cam: Cam, out: Item[]): void {
  const p = project(cam, { x, y, z: 0.6 });
  if (!p) return;
  const size = (cam.focal * car.length * SPRITE_SCALE) / p.depth;
  out.push({ depth: p.depth, paint: (g) => drawSprite(g, img, frame, p.x, p.y, size) });
}

function paintSorted(g: CanvasRenderingContext2D, items: Item[]): void {
  items.sort((p, q) => q.depth - p.depth);
  for (const it of items) it.paint(g);
}

/** The third-person chase view: pinhole camera behind the car, horizon near the top third. */
export function drawChase(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  dpr: number,
  track: Track,
  state: CarState,
  car: CarDef,
  petals: Petal[],
  npcs: Npc[] = [],
): void {
  void dpr;
  pixelPass(ctx, W, H, (g) => {
    const hy = H * 0.38;
    backdrop(g, W, H, hy);

    const F = fwdOf(state.heading);
    const pos: V3 = { x: state.x - F.x * CHASE_BACK, y: state.y - F.y * CHASE_BACK, z: CHASE_HEIGHT };
    const target: V3 = { x: pos.x + F.x * 20, y: pos.y + F.y * 20, z: CHASE_HEIGHT };
    const cam = lookCam(pos, target, H * 0.9, W / 2, hy);

    drawRoad(g, cam, track, state.index);

    const items: Item[] = [];
    const L = track.length;
    for (const prop of track.props) {
      let delta = (prop.d - state.metres) % L;
      if (delta < -L / 2) delta += L;
      if (delta > L / 2) delta -= L;
      if (delta < -20 || delta > 150) continue;
      propItems(track, cam, prop, items);
    }
    for (const npc of npcs) {
      const ni = carImage(npc.car);
      if (ni) carItems(ni, npc.car, npc.x, npc.y, relFrame(CHASE_FRAME, npc.heading, state.heading), cam, items);
    }
    const img = carImage(car);
    if (img) carItems(img, car, state.x, state.y, CHASE_FRAME, cam, items);
    paintSorted(g, items);

    drawPetals(g, petals);
    edgeFrame(g, W, H);
  });
}

const PATHS = new WeakMap<Track, Path2D>();
function trackPath(track: Track): Path2D {
  const hit = PATHS.get(track);
  if (hit) return hit;
  const p = new Path2D();
  track.points.forEach((q, i) => {
    if (i === 0) p.moveTo(q.x, q.y);
    else p.lineTo(q.x, q.y);
  });
  p.closePath();
  PATHS.set(track, p);
  return p;
}

/** The top-down view: the map turns so the car always points up the screen. */
export function drawTop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  dpr: number,
  track: Track,
  state: CarState,
  car: CarDef,
  petals: Petal[],
  npcs: Npc[] = [],
): void {
  void dpr;
  pixelPass(ctx, W, H, (g) => {
    g.fillStyle = GRASS_A;
    g.fillRect(0, 0, W, H);

    // top view zoom: about 11 px per metre on an 800 px screen, so the cars read clearly
    const S = H / 72;
    const R = rightOf(state.heading);
    const F = fwdOf(state.heading);
    const a = S * R.x;
    const b = -S * F.x;
    const c = S * R.y;
    const d = -S * F.y;
    const e = W / 2 - (a * state.x + c * state.y);
    const f = H / 2 - (b * state.x + d * state.y);
    g.setTransform(K * a, K * b, K * c, K * d, K * e, K * f);

    const path = trackPath(track);
    g.lineJoin = 'miter';
    g.lineCap = 'butt';
    g.strokeStyle = ORANGE_DEEP;
    g.lineWidth = 2 * (track.halfWidth + track.kerb);
    g.stroke(path);
    g.strokeStyle = CHARCOAL;
    g.lineWidth = 2 * track.halfWidth;
    g.stroke(path);
    g.save();
    g.setLineDash([3, 4]);
    g.strokeStyle = CREAM;
    g.lineWidth = ART_PX / S;
    g.stroke(path);
    g.restore();

    const start = track.points[0];
    const sh = track.heading[0];
    g.save();
    g.translate(start.x, start.y);
    g.rotate(sh);
    g.fillStyle = OFFWHITE;
    g.fillRect(-0.7, -track.halfWidth, 1.4, track.halfWidth * 2);
    g.restore();

    const outline = ART_PX / S;
    for (const prop of track.props) {
      const fr = propFrame(track, prop.d, prop.lat);
      if (prop.kind === 'building') {
        const corners = [
          [-3.5, -prop.w / 2],
          [3.5, -prop.w / 2],
          [3.5, prop.w / 2],
          [-3.5, prop.w / 2],
        ].map(([x, z]) => toWorld(fr, x, 0, z));
        const roof = buildingImage(buildingVariant(prop.seed), 'top');
        if (roof) {
          // the plan sprite is laid over the footprint: columns run along the road, rows across it
          const [p0, p1, , p3] = corners;
          g.save();
          g.transform((p3.x - p0.x) / roof.naturalWidth, (p3.y - p0.y) / roof.naturalWidth, (p1.x - p0.x) / roof.naturalHeight, (p1.y - p0.y) / roof.naturalHeight, p0.x, p0.y);
          g.imageSmoothingEnabled = false;
          g.drawImage(roof, 0, 0);
          g.restore();
          continue;
        }
        g.beginPath();
        corners.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
        g.closePath();
        g.fillStyle = shade(prop.color, 0.85);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = outline;
        g.stroke();
      } else if (prop.kind === 'lamp') {
        g.beginPath();
        g.arc(fr.ox, fr.oy, 0.4, 0, Math.PI * 2);
        g.fillStyle = LAMP_LIGHT;
        g.fill();
      } else {
        const plan = treeImage(treeVariant(prop.kind === 'blossom', prop.seed), 'top');
        if (plan) {
          const s = prop.w * TREE_PLAN;
          g.save();
          g.imageSmoothingEnabled = false;
          g.drawImage(plan, fr.ox - s, fr.oy - s, s * 2, s * 2);
          g.restore();
          continue;
        }
        g.beginPath();
        g.arc(fr.ox, fr.oy, prop.w, 0, Math.PI * 2);
        g.fillStyle = prop.kind === 'blossom' ? BLOSSOM_BASE : TREE_BASE;
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = outline;
        g.stroke();
      }
    }

    // the map turns under the cars, so they stay upright; the player's car is centred
    g.setTransform(K, 0, 0, K, 0, 0);
    for (const npc of npcs) {
      const ni = carImage(npc.car);
      if (!ni) continue;
      const q = { x: a * npc.x + c * npc.y + e, y: b * npc.x + d * npc.y + f };
      drawSprite(g, ni, relFrame(TOP_FRAME, npc.heading, state.heading), q.x, q.y, S * npc.car.length * SPRITE_SCALE);
    }
    const topImg = carImage(car);
    if (topImg) drawSprite(g, topImg, TOP_FRAME, W / 2, H / 2, S * car.length * SPRITE_SCALE);

    drawPetals(g, petals);
    edgeFrame(g, W, H);
  });
}

/** The garage: the chosen car turns slowly in the middle of the screen, on a stepped floor. */
export function drawCarPreview(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, car: CarDef, yaw: number): void {
  void dpr;
  pixelPass(ctx, W, H, (g) => {
    const hy = H * 0.52;
    const sh = hy / 4;
    [FOREST_DEEP, FOREST, '#1d3d2a', MOSS].forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect(0, snap(i * sh), W, snap(sh) + ART_PX);
    });
    const floor = (H - hy) / 3;
    [MOSS, FOREST, FOREST_DEEP].forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect(0, snap(hy + i * floor), W, snap(floor) + ART_PX);
    });

    const focal = Math.min(W * 1.0, H * 2.2);
    const cam = lookCam({ x: 6.2, y: -6.2, z: 2.9 }, { x: 0, y: 0, z: 0.8 }, focal, W / 2, H * 0.56);
    const shadow = project(cam, { x: 0, y: 0, z: 0 });
    if (shadow) {
      const rx = (focal * 2.6) / shadow.depth;
      ellipse(g, shadow.x, shadow.y, rx, rx * 0.28, FOREST_DEEP);
    }

    const img = carImage(car);
    const at = project(cam, { x: 0, y: 0, z: 0.6 });
    if (img && at) drawSprite(g, img, frameFor(yaw), at.x, at.y, (focal * car.length * SPRITE_SCALE) / at.depth);
    edgeFrame(g, W, H);
  });
}
