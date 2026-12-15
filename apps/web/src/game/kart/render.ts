import type { Box, CarDef } from './cars';
import { buildingImage, buildingVariant } from './buildings';
import { treeImage, treeVariant } from './trees';
import { treeArt, treeKindFor } from './treeart';
import { CHASE_FRAME, FRAME_PX, FRAMES, SPRITE_SCALE, TOP_FRAME, carImage, frameFor } from './sprites';
import type { Npc } from './npc';
import type { Prop, Track } from './track';
import type { CarState } from './physics';
import { WIRE_HEIGHT, getStreet, nearWindow, wireHeight, wireSpans, type Actor, type Street } from './street';
import {
  BIRD_COUNT,
  BUMP_HALF,
  birdFlight,
  emitSparks,
  loopDelta,
  shakeOffset,
  speedStreaks,
  stepSparks,
  swayOffset,
  type Spark,
} from './feel';

/**
 * Canvas drawing for the Kart race and the garage preview, in the Channel Green pixel style.
 * Each frame is painted into a small offscreen canvas where one art pixel is ART_PX screen
 * pixels, then scaled up with smoothing off, so every edge is a hard pixel step. Colours come
 * from the town palette (packages/shared/src/tokens.ts). There are no gradients or soft shadows.
 * Cars are eight-frame pixel sheets (sprites.ts, public/kart/cars). The chase view and the garage
 * show the frame for the car's turn, and the top view keeps each car upright while the map turns.
 */

export type View = 'side' | 'chase' | 'top';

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
const TREE_BASE = '#2f6b45';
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
        const seedWin = prop.seed + Math.round(wy * 2) * 7 + Math.round(wz) * 3;
        // most lit windows hold steady; one in four blinks off now and then
        const flicker = seedWin % 4 === 1 && Math.sin(CLOCK * 5 + seedWin) > 0.92;
        const lit = seedWin % 4 !== 0 && !flicker;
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
  // trees: one of five painted pixel pictures, standing on the ground
  treeSpriteItem(fr, cam, prop, treeArt(treeKindFor(prop.kind === 'blossom', prop.seed)), out);
}

/** Half the picture's width for a tree, in world units, from its canopy radius. */
const TREE_WIDTH = 1.6;
const SHADOW = '#0f2418';
/** Plan picture size relative to the canopy radius in the top view. */
const TREE_PLAN = 1.25;

/** A tree drawn as its pixel side picture, standing on its base point and sorted like a box. */
function treeSpriteItem(fr: Frame, cam: Cam, prop: Prop, img: HTMLCanvasElement, out: Item[]): void {
  const base = project(cam, toWorld(fr, 0, 0, 0));
  if (!base) return;
  const w = (cam.focal * prop.w * TREE_WIDTH) / base.depth;
  const h = (w * img.height) / img.width;
  // a gentle sway of one art pixel, and a stepped ground shadow under the trunk
  const sway = Math.round(Math.sin(CLOCK * 1.3 + prop.seed) * 1.4) * ART_PX;
  out.push({
    depth: base.depth,
    paint: (g) => {
      g.save();
      g.imageSmoothingEnabled = false;
      ellipse(g, base.x, base.y, w * 0.45, w * 0.14, SHADOW);
      g.drawImage(img, base.x - w / 2 + sway, base.y - h, w, h);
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
function backdrop(g: CanvasRenderingContext2D, W: number, H: number, hy: number, time = 0): void {
  const sh = hy / SKY.length;
  SKY.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(0, snap(i * sh), W, snap(sh) + ART_PX);
  });
  disc(g, W * 0.72, hy - 24, 16, ORANGE);
  disc(g, W * 0.72, hy - 24, 11, CREAM);
  skyline(g, W, hy, time);
  skyLife(g, W, hy, time);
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

const PETAL_TONES = [BLOSSOM_BASE, '#f3a6bd', BLOSSOM_LIGHT, '#e98fb0', ORANGE, '#6aa06a'];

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
function carItems(img: HTMLImageElement, car: CarDef, x: number, y: number, frame: number, cam: Cam, out: Item[], lift = 0): void {
  const p = project(cam, { x, y, z: 0.6 + lift });
  if (!p) return;
  const size = (cam.focal * car.length * SPRITE_SCALE) / p.depth;
  out.push({ depth: p.depth, paint: (g) => drawSprite(g, img, frame, p.x, p.y, size) });
}

function paintSorted(g: CanvasRenderingContext2D, items: Item[]): void {
  items.sort((p, q) => q.depth - p.depth);
  for (const it of items) it.paint(g);
}

/** Time in seconds for the sway and blinking, set once per frame by drawChase. */
let CLOCK = 0;
const LAKE = '#2e6670';
const LAKE_GLINT = '#9fd3cf';
const SKIN = '#c8956a';
const SKY_HAZE = '#1d3d2a';
const CLOUD = '#e8b98a';
const BEACON = '#ff5a4a';
const ROOF_TANK = '#7c8c8c';
const PATCH = '#3a3c37';
const DRAIN = '#1a1b19';
const START_BANNER_D = 8;
const POLE_BOX: Box = { x: 0, y: 3.25, z: 0, w: 0.22, h: 6.5, d: 0.22, color: INK, kind: 'trim' };

/** Extra per-frame inputs for the chase view. All optional; a calm frame is drawn without them. */
export interface Feel {
  time: number;
  dt: number;
  boosting: boolean;
  /** how far the player's kart is lifted by a bump, metres */
  hop: number;
  /** screen shake strength, 0 to 1 */
  shake: number;
  sparks: Spark[];
  street: Street;
}

/** A point on the road at distance d, lateral offset lat and along-road offset along, height z. */
function worldAt(track: Track, d: number, lat: number, along: number, z: number): V3 {
  const n = track.points.length;
  const i = ((Math.round(d / track.spacing) % n) + n) % n;
  const p = track.points[i];
  const R = rightOf(track.heading[i]);
  const F = fwdOf(track.heading[i]);
  return { x: p.x + R.x * lat + F.x * along, y: p.y + R.y * lat + F.y * along, z };
}

/** A flat quad on the road or verge, or null when any corner is behind the camera. */
function groundQuad(cam: Cam, track: Track, d: number, lat0: number, lat1: number, a0: number, a1: number): P2[] | null {
  const pts = [
    project(cam, worldAt(track, d, lat0, a0, 0.02)),
    project(cam, worldAt(track, d, lat1, a0, 0.02)),
    project(cam, worldAt(track, d, lat1, a1, 0.02)),
    project(cam, worldAt(track, d, lat0, a1, 0.02)),
  ];
  return pts.every((q) => q !== null) ? (pts as P2[]) : null;
}

/** Ground features painted flat on the road and verge: the lake, crossings, bumps and manholes. */
function groundLayer(g: CanvasRenderingContext2D, cam: Cam, track: Track, street: Street, time: number, metres: number): void {
  const L = track.length;
  const hw = track.halfWidth;
  const lk = street.lake;
  if (nearWindow(lk.d0 + 35, metres, L, 40, 170)) {
    const samples = Math.floor((lk.d1 - lk.d0) / 6) + 1;
    const edge: P2[] = [];
    const outer: P2[] = [];
    for (let d = lk.d0; d <= lk.d1; d += 6) {
      const a = project(cam, worldAt(track, d, lk.lat, 0, 0.02));
      const b = project(cam, worldAt(track, d, lk.lat + lk.width, 0, 0.02));
      if (a && b) {
        edge.push(a);
        outer.push(b);
      }
    }
    if (edge.length > 2 && edge.length === samples) {
      fillPoly(g, [...edge, ...outer.reverse()], LAKE, true);
      // glints: short light dashes that wink on and off across the water
      for (let i = 0; i < 9; i++) {
        const blink = Math.sin(time * 3 + i * 1.7) > 0.1;
        if (!blink) continue;
        const d = lk.d0 + ((i * 9.1 + time * 4) % (lk.d1 - lk.d0));
        const p = project(cam, worldAt(track, d, lk.lat + lk.width * ((i * 0.37) % 1), 0, 0.03));
        if (!p) continue;
        const w = Math.max(ART_PX, Math.round((cam.focal * 1.4) / p.depth / ART_PX) * ART_PX);
        g.fillStyle = LAKE_GLINT;
        g.fillRect(snap(p.x) - w / 2, snap(p.y), w, ART_PX);
      }
    }
  }
  // patchy asphalt and drains along the kerbs, painted flat on the ground
  for (const pt of street.patches) {
    if (!nearWindow(pt.d, metres, L, 20, 150)) continue;
    const q = groundQuad(cam, track, pt.d, pt.lat - 1.5, pt.lat + 1.5, -pt.len / 2, pt.len / 2);
    if (q) fillPoly(g, q, PATCH, false);
  }
  for (const dr of street.drains) {
    if (!nearWindow(dr.d, metres, L, 20, 150)) continue;
    const q = groundQuad(cam, track, dr.d, dr.lat - 0.35, dr.lat + 0.35, -1.6, 1.6);
    if (q) fillPoly(g, q, DRAIN, false);
  }
  for (const d of street.crossings) {
    if (!nearWindow(d, metres, L, 20, 150)) continue;
    const step = (2 * hw) / 6;
    for (let k = 0; k < 6; k++) {
      const q = groundQuad(cam, track, d, -hw + k * step + 0.5, -hw + (k + 1) * step - 0.5, -2.2, 2.2);
      if (q) fillPoly(g, q, OFFWHITE, false);
    }
  }
  for (const d of street.bumps) {
    if (!nearWindow(d, metres, L, 20, 150)) continue;
    const q = groundQuad(cam, track, d, -hw, hw, -0.7, 0.7);
    if (q) fillPoly(g, q, CREAM, true);
  }
  for (const m of street.manholes) {
    if (!nearWindow(m.d, metres, L, 20, 150)) continue;
    const p = project(cam, worldAt(track, m.d, m.lat, 0, 0.03));
    if (!p) continue;
    const rx = Math.max(ART_PX, Math.round((cam.focal * 0.6) / p.depth / ART_PX) * ART_PX);
    ellipse(g, p.x, p.y, rx, Math.max(ART_PX, rx / 2), CHARCOAL_2);
  }
}

/** A traffic vehicle or a person, built from boxes like the cars and buildings. */
function actorItems(track: Track, cam: Cam, a: Actor, out: Item[]): void {
  const fr0 = propFrame(track, a.d, a.lat);
  const fr: Frame = a.speed < 0 ? { ...fr0, h: fr0.h + Math.PI } : fr0;
  const box = (b: Partial<Box> & { y: number; color: string; kind: Box['kind']; w: number; h: number; d: number }) =>
    boxItems(fr, cam, { x: 0, z: 0, ...b }, out);
  switch (a.kind) {
    case 'rickshaw':
      box({ y: 0.2, w: 1.5, h: 0.4, d: 1.2, color: INK, kind: 'tyre' });
      box({ y: 0.7, w: 1.2, h: 0.9, d: 1.8, color: a.color, kind: 'paint' });
      box({ y: 1.6, w: 1.4, h: 0.12, d: 2.0, color: INK, kind: 'trim' });
      break;
    case 'bus':
      box({ y: 0.25, w: 2.5, h: 0.5, d: 8, color: INK, kind: 'tyre' });
      box({ y: 1.7, w: 2.6, h: 2.9, d: 8.4, color: a.color, kind: 'paint' });
      box({ y: 1.2, w: 2.64, h: 0.25, d: 8.3, color: CREAM, kind: 'trim' });
      box({ y: 2.4, w: 2.66, h: 0.9, d: 7.6, color: WINDOW_DARK, kind: 'glass' });
      break;
    case 'scooter':
      box({ y: 0.3, w: 0.5, h: 0.5, d: 1.3, color: CHARCOAL, kind: 'trim' });
      box({ y: 1.0, w: 0.5, h: 0.9, d: 0.4, color: a.color, kind: 'paint' });
      box({ y: 1.7, w: 0.4, h: 0.4, d: 0.4, color: SKIN, kind: 'paint' });
      break;
    case 'cyclist':
      box({ y: 0.4, w: 0.15, h: 0.8, d: 1.4, color: INK, kind: 'trim' });
      box({ y: 1.2, w: 0.45, h: 0.9, d: 0.35, color: a.color, kind: 'paint' });
      box({ y: 1.8, w: 0.4, h: 0.4, d: 0.4, color: SKIN, kind: 'paint' });
      break;
    case 'pedestrian':
      box({ y: 0.9, w: 0.45, h: 1.1, d: 0.35, color: a.color, kind: 'paint' });
      box({ y: 1.7, w: 0.4, h: 0.4, d: 0.4, color: SKIN, kind: 'paint' });
      break;
  }
}

/** Pumps, the bus stop, hoardings and the roadside poles, only where they are near the player. */
function fixtureItems(track: Track, cam: Cam, street: Street, metres: number, out: Item[]): void {
  const near = (d: number) => nearWindow(d, metres, track.length, 20, 150);
  if (near(street.pump.d)) {
    const pf = propFrame(track, street.pump.d, street.pump.lat);
    boxItems(pf, cam, { x: 0, y: 4.4, z: 0, w: 5.5, h: 0.35, d: 3.5, color: BLOSSOM_BASE, kind: 'trim' }, out);
    boxItems(pf, cam, { x: -2.4, y: 2.1, z: 0, w: 0.25, h: 4.2, d: 0.25, color: CHARCOAL, kind: 'trim' }, out);
    boxItems(pf, cam, { x: 2.4, y: 2.1, z: 0, w: 0.25, h: 4.2, d: 0.25, color: CHARCOAL, kind: 'trim' }, out);
    boxItems(pf, cam, { x: -1, y: 0.8, z: 0, w: 0.8, h: 1.6, d: 0.6, color: '#c9473a', kind: 'paint' }, out);
    boxItems(pf, cam, { x: 1, y: 0.8, z: 0, w: 0.8, h: 1.6, d: 0.6, color: '#c9473a', kind: 'paint' }, out);
  }
  if (near(street.busStop.d)) {
    const bf = propFrame(track, street.busStop.d, street.busStop.lat);
    boxItems(bf, cam, { x: -1.7, y: 1.2, z: 0, w: 0.15, h: 2.4, d: 0.15, color: INK, kind: 'trim' }, out);
    boxItems(bf, cam, { x: 1.7, y: 1.2, z: 0, w: 0.15, h: 2.4, d: 0.15, color: INK, kind: 'trim' }, out);
    boxItems(bf, cam, { x: 0, y: 2.5, z: 0, w: 3.8, h: 0.18, d: 2.0, color: ORANGE, kind: 'trim' }, out);
    boxItems(bf, cam, { x: 0, y: 1.5, z: -0.9, w: 3.6, h: 1.2, d: 0.15, color: CREAM, kind: 'trim' }, out);
  }
  for (const h of street.hoardings) {
    if (!near(h.d)) continue;
    const hf = propFrame(track, h.d, h.lat);
    boxItems(hf, cam, { x: 0, y: 2.8, z: 0, w: 0.25, h: 3, d: 7.5, color: h.color, kind: 'paint' }, out);
    boxItems(hf, cam, { x: 0, y: 1.2, z: -3, w: 0.2, h: 2.4, d: 0.2, color: INK, kind: 'trim' }, out);
    boxItems(hf, cam, { x: 0, y: 1.2, z: 3, w: 0.2, h: 2.4, d: 0.2, color: INK, kind: 'trim' }, out);
  }
  for (const p of street.poles) {
    if (near(p.d)) boxItems(propFrame(track, p.d, p.lat), cam, POLE_BOX, out);
  }
  // the start banner: two posts and a strip across the road, a short way past the line
  if (near(START_BANNER_D)) {
    const sf = propFrame(track, START_BANNER_D, 0);
    const span = track.halfWidth * 2 + 3;
    boxItems(sf, cam, { x: -span / 2, y: 3.2, z: 0, w: 0.3, h: 6.4, d: 0.3, color: INK, kind: 'trim' }, out);
    boxItems(sf, cam, { x: span / 2, y: 3.2, z: 0, w: 0.3, h: 6.4, d: 0.3, color: INK, kind: 'trim' }, out);
    boxItems(sf, cam, { x: 0, y: 5.6, z: 0, w: span, h: 1.3, d: 0.3, color: ORANGE, kind: 'paint' }, out);
    boxItems(sf, cam, { x: 0, y: 5.6, z: 0, w: span * 0.9, h: 0.4, d: 0.32, color: CREAM, kind: 'trim' }, out);
  }
}

/** Rooftop water tanks, flags and blinking beacons on the buildings. */
function roofItems(track: Track, cam: Cam, prop: Prop, time: number, out: Item[]): void {
  const fr = propFrame(track, prop.d, prop.lat);
  if (prop.seed % 3 === 0) {
    boxItems(fr, cam, { x: 0, y: prop.h + 0.9, z: -prop.w * 0.25, w: 1.6, h: 1.8, d: 1.6, color: ROOF_TANK, kind: 'paint' }, out);
  }
  if (prop.seed % 4 === 1) {
    const z = prop.w * 0.3;
    boxItems(fr, cam, { x: 0, y: prop.h + 1.6, z, w: 0.12, h: 3.2, d: 0.12, color: INK, kind: 'trim' }, out);
    const band = [ORANGE, CREAM, '#4f8c55'][prop.seed % 3];
    boxItems(fr, cam, { x: 0.7, y: prop.h + 2.9, z, w: 1.3, h: 0.9, d: 0.06, color: band, kind: 'paint' }, out);
  }
  if (prop.h > 12 && Math.sin(time * 4 + prop.seed) > 0) {
    boxItems(fr, cam, { x: 0, y: prop.h + 0.5, z: prop.w * 0.3, w: 0.35, h: 0.35, d: 0.35, color: BEACON, kind: 'light' }, out);
  }
}

/** Power wires: one sagging line across the road at each pole, and one along each side. */
function wireLayer(g: CanvasRenderingContext2D, cam: Cam, track: Track, street: Street, metres: number): void {
  const L = track.length;
  g.strokeStyle = INK;
  g.lineWidth = ART_PX;
  for (const s of wireSpans(street)) {
    if (Math.abs(s.b.d - s.a.d) > L / 2) continue;
    if (!nearWindow(s.a.d, metres, L, 20, 150)) continue;
    g.beginPath();
    let started = false;
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const d = s.a.d + (s.b.d - s.a.d) * t;
      const lat = s.a.lat + (s.b.lat - s.a.lat) * t;
      const p = project(cam, worldAt(track, d, lat, 0, wireHeight(t)));
      if (!p) {
        started = false;
        continue;
      }
      if (started) g.lineTo(p.x, p.y);
      else g.moveTo(p.x, p.y);
      started = true;
    }
    g.stroke();
  }
}

/** Clouds drifting across the sky and a small flock of birds, flapping. */
function skyLife(g: CanvasRenderingContext2D, W: number, hy: number, time: number): void {
  for (let c = 0; c < 4; c++) {
    const span = W + 160;
    const x = ((c * 0.27 * span + time * (4 + c * 1.5)) % span) - 80;
    const y = hy * (0.2 + 0.12 * ((c * 7) % 3));
    const r = 9 + (c % 2) * 4;
    disc(g, x, y, r, CLOUD);
    disc(g, x + r * 1.3, y + 3, r * 0.75, CLOUD);
    disc(g, x - r * 1.1, y + 4, r * 0.6, CLOUD);
  }
  const up = [
    [-3, -2], [-2, -1], [-1, 0], [0, 0], [1, 0], [2, -1], [3, -2],
  ];
  const down = [
    [-3, 0], [-2, 1], [-1, 1], [0, 0], [1, 1], [2, 1], [3, 0],
  ];
  const flap = Math.floor(time * 5) % 2 === 0 ? up : down;
  for (let b = 0; b < 4; b++) {
    const bx = ((W * 0.15 + time * 14 + b * 38) % (W + 60)) - 30;
    const by = hy * 0.12 + b * 4 + Math.sin(time + b) * 2;
    for (const [px, py] of flap) {
      g.fillStyle = INK;
      g.fillRect(snap(bx + px * ART_PX * 0.7), snap(by + py * ART_PX * 0.7), ART_PX, ART_PX);
    }
  }
}

/** A hazy skyline of blocks along the horizon, with a beacon blinking on the tallest one. */
function skyline(g: CanvasRenderingContext2D, W: number, hy: number, time: number): void {
  const haze = shade(SKY_HAZE, 1.05);
  let x = 0;
  let i = 0;
  let tallest = { x: 0, top: hy };
  while (x < W + 30) {
    const w = 14 + ((i * 37) % 13);
    const h = 10 + ((i * 53) % 29);
    const top = hy - h;
    g.fillStyle = i % 2 ? haze : shade(haze, 0.9);
    g.fillRect(snap(x), snap(top), snap(w) + ART_PX, snap(h) + ART_PX);
    if (top < tallest.top) tallest = { x: x + w / 2, top };
    x += w + 4;
    i++;
  }
  if (Math.sin(time * 3) > 0) {
    g.fillStyle = BEACON;
    g.fillRect(snap(tallest.x), snap(tallest.top - 6), ART_PX * 2, ART_PX * 2);
  }
}

/** Sparks and dust from the rear of the kart while boosting, drawn as single art pixels. */
function paintSparks(g: CanvasRenderingContext2D, list: Spark[]): void {
  for (const p of list) {
    g.fillStyle = p.col;
    g.fillRect(snap(p.x), snap(p.y), ART_PX, ART_PX);
  }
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
  feel?: Feel,
): void {
  void dpr;
  const f: Feel = feel ?? { time: 0, dt: 0, boosting: false, hop: 0, shake: 0, sparks: [], street: getStreet(track) };
  const street = f.street;
  const L = track.length;
  CLOCK = f.time;
  pixelPass(ctx, W, H, (g) => {
    // screen shake moves the whole picture; the fill below keeps the edges covered
    const shake = shakeOffset(f.shake, f.time, ART_PX);
    g.translate(shake.x, shake.y);
    g.fillStyle = GROUND[GROUND.length - 1];
    g.fillRect(-12, -12, W + 24, H + 24);

    const hy = H * 0.38;
    backdrop(g, W, H, hy, f.time);

    const F = fwdOf(state.heading);
    const pos: V3 = { x: state.x - F.x * CHASE_BACK, y: state.y - F.y * CHASE_BACK, z: CHASE_HEIGHT };
    const target: V3 = { x: pos.x + F.x * 20, y: pos.y + F.y * 20, z: CHASE_HEIGHT };
    const cam = lookCam(pos, target, H * 0.9, W / 2, hy);

    drawRoad(g, cam, track, state.index);
    groundLayer(g, cam, track, street, f.time, state.metres);

    // scenery is depth sorted; the karts are painted after it so nothing covers them
    const scenery: Item[] = [];
    for (const prop of track.props) {
      if (!nearWindow(prop.d, state.metres, L, 20, 150)) continue;
      propItems(track, cam, prop, scenery);
      if (prop.kind === 'building') roofItems(track, cam, prop, f.time, scenery);
    }
    fixtureItems(track, cam, street, state.metres, scenery);
    for (const a of street.actors) {
      if (nearWindow(a.d, state.metres, L, 20, 120)) actorItems(track, cam, a, scenery);
    }
    paintSorted(g, scenery);
    wireLayer(g, cam, track, street, state.metres);

    const karts: Item[] = [];
    for (const npc of npcs) {
      const ni = carImage(npc.car);
      if (ni) carItems(ni, npc.car, npc.x, npc.y, relFrame(CHASE_FRAME, npc.heading, state.heading), cam, karts);
    }
    const img = carImage(car);
    if (img) carItems(img, car, state.x, state.y, CHASE_FRAME, cam, karts, f.hop);
    if (f.boosting) {
      g.fillStyle = OFFWHITE;
      for (const s of speedStreaks(W, H, f.time, 14)) {
        g.fillRect(snap(Math.min(s.x0, s.x1)), snap(s.y0), Math.abs(s.x0 - s.x1), ART_PX);
      }
    }
    paintSorted(g, karts);

    const kp = project(cam, { x: state.x, y: state.y, z: 0.4 + f.hop });
    if (f.boosting && kp) emitSparks(f.sparks, kp.x + Math.sin(f.time * 91) * 6, kp.y + 4, 2, [ORANGE, WINDOW_LIT, OFFWHITE]);
    stepSparks(f.sparks, f.dt);
    paintSparks(g, f.sparks);

    drawPetals(g, petals);
    edgeFrame(g, W, H);
  });
}

/* ---------- the 2D side view: the street seen flat from the side, dusk light ---------- */

const SIDE_SKY = ['#2b2c66', '#3b3d7c', '#52508a', '#6b5591', '#89598f', '#a95f8e', '#cc6e8c', '#e98a86', '#f7a777'];
const SIDE_CLOUD = '#e9a4b4';
const SIDE_SKYLINE = ['#8e89a8', '#7c7796'];
const SIDE_HILL = '#3f6a44';
const SIDE_HILL_NEAR = '#33593a';
const SIDE_KERB = '#6f7377';
const KERB_CREAM = '#f0dcb0';
const SIDE_ROAD = '#3a3c3f';
const SIDE_BUMP = '#55585c';
const SIDE_BUS = '#3f78c2';
const SIDE_BUS_BODY = '#c94a3a';
const SIDE_PUMP = '#d9513c';
const SIDE_GLASS = '#9fd3cf';
const SIDE_SUN = ['#f2955f', '#ffc98a'];
const SIDE_TILE: Array<[number, number]> = [[28, 34], [22, 22], [34, 48], [20, 30], [26, 40], [30, 26], [24, 54], [18, 28], [32, 38]];
const SIDE_TILE_GAP = 3;
const SIDE_PAVE = '#7a7e83';
const SIDE_GRASS = '#5b8f4a';
const SIDE_GRASS_DARK = '#4a7a3c';
const SIDE_CAFE = '#1f3b2c';
const SHOP_NAMES = ['STORE', 'TEA', 'MART'];
const SHOP_COLOURS = ['#4f8c55', '#c97a92', '#e8c15a'];

/** Maps world distances and lateral offsets onto the side-on screen. */
interface SideMap {
  W: number;
  H: number;
  L: number;
  metres: number;
  /** pixels per metre along the road */
  S: number;
  /** screen x of the player's kart */
  px: number;
  /** screen y of the road's centre line */
  mid: number;
  /** pixels per metre across the road */
  across: number;
  /** pixels per metre of height */
  up: number;
  /** size of small things relative to a 720 px tall screen */
  k: number;
  /** screen y of the top and bottom edges of the asphalt */
  roadTop: number;
  roadBot: number;
}

/** Wraps v into [0, span). */
function modp(v: number, span: number): number {
  return ((v % span) + span) % span;
}

function sideX(m: SideMap, d: number): number {
  return m.px + loopDelta(d, m.metres, m.L) * m.S;
}

function sideY(m: SideMap, lat: number): number {
  return m.mid - lat * m.across;
}

function sideSky(g: CanvasRenderingContext2D, m: SideMap, time: number, horizon: number): void {
  const sh = horizon / SIDE_SKY.length;
  SIDE_SKY.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(0, snap(i * sh), m.W, snap(sh) + ART_PX);
  });
  disc(g, m.W * 0.738, m.H * 0.18, 30 * m.k, SIDE_SUN[0]);
  disc(g, m.W * 0.738, m.H * 0.18, 20 * m.k, SIDE_SUN[1]);
  const span = m.W + 200;
  for (let c = 0; c < 4; c++) {
    const x = modp(c * 0.29 * span + time * (5 + c) - m.metres * 0.4, span) - 100;
    const y = horizon * (0.15 + 0.1 * c);
    disc(g, x, y, 9, SIDE_CLOUD);
    disc(g, x + 14, y + 3, 7, SIDE_CLOUD);
    disc(g, x - 12, y + 4, 6, SIDE_CLOUD);
  }
}

/** A rolling hill line standing `amp` pixels above `base`, moving slowly with `off`. */
function sideHillLine(g: CanvasRenderingContext2D, W: number, base: number, off: number, amp: number, col: string): void {
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(0, base + 4);
  for (let x = 0; x <= W + 8; x += 8) {
    const u = x + off;
    g.lineTo(x, base - amp * (0.55 + 0.3 * Math.sin(u * 0.021) + 0.15 * Math.sin(u * 0.057 + 1)));
  }
  g.lineTo(W + 8, base + 4);
  g.closePath();
  g.fill();
}

/** The lilac city skyline behind the trees, a fixed tile of blocks repeated with a slow scroll. */
function sideSkyline(g: CanvasRenderingContext2D, m: SideMap, base: number, off: number): void {
  const sc = 1.6 * m.k;
  const total = SIDE_TILE.reduce((s, [w]) => s + w * sc + SIDE_TILE_GAP * m.k, 0);
  for (let x0 = -modp(off, total); x0 < m.W; x0 += total) {
    let x = x0;
    SIDE_TILE.forEach(([w0, h0], i) => {
      const w = Math.round(w0 * sc);
      const h = Math.round(h0 * 2.6 * m.k);
      g.fillStyle = SIDE_SKYLINE[i % 2];
      g.fillRect(snap(x), snap(base - h), w, h);
      for (let yy = base - h + 5; yy < base - 4; yy += 6) {
        for (let xx = x + 4; xx < x + w - 4; xx += 6) {
          if ((Math.round(xx + yy) + i) % 5 === 0) {
            g.fillStyle = WINDOW_LIT;
            g.fillRect(snap(xx), snap(yy), ART_PX, ART_PX);
          }
        }
      }
      x += w + SIDE_TILE_GAP * m.k;
    });
  }
}

/** A warm brick block on the far side, with a small MPEB board on some of them. */
function sideBuilding(g: CanvasRenderingContext2D, m: SideMap, prop: Prop, base: number): void {
  const x = sideX(m, prop.d);
  const h = Math.min(prop.h * m.up, m.H * 0.42);
  const img = buildingImage(buildingVariant(prop.seed), 'front');
  if (img && img.naturalHeight > 0) {
    const w = (h * img.naturalWidth) / img.naturalHeight;
    g.drawImage(img, snap(x - w / 2), snap(base - h), Math.round(w), Math.round(h));
  } else {
    const w = Math.max(24 * m.k, prop.w * m.S);
    g.fillStyle = prop.color;
    g.fillRect(snap(x - w / 2), snap(base - h), Math.round(w), Math.round(h));
    g.fillStyle = WINDOW_LIT;
    for (let yy = base - h + 8; yy < base - 8; yy += 14) {
      for (let xx = x - w / 2 + 6; xx < x + w / 2 - 6; xx += 12) g.fillRect(snap(xx), snap(yy), ART_PX * 2, ART_PX * 2);
    }
  }
  if (prop.seed % 3 === 0) {
    const sw = 44 * m.k;
    const sh = 13 * m.k;
    const sy = base - h + 10 * m.k;
    g.fillStyle = ORANGE_DEEP;
    g.fillRect(snap(x - sw / 2), snap(sy), Math.round(sw), Math.round(sh));
    g.fillStyle = CREAM;
    g.font = `bold ${Math.round(9 * m.k)}px monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('MPEB', snap(x), snap(sy + sh / 2));
    g.textAlign = 'start';
    g.textBaseline = 'alphabetic';
  }
  if (prop.seed % 3 === 1) sideShopBoard(g, m, x, base - h, prop.seed);
}

/** A small shop board under the roofline, with a short name in cream letters. */
function sideShopBoard(g: CanvasRenderingContext2D, m: SideMap, x: number, top: number, seed: number): void {
  const sw = 40 * m.k;
  const sh = 11 * m.k;
  const sy = top + 24 * m.k;
  g.fillStyle = SHOP_COLOURS[seed % SHOP_COLOURS.length];
  g.fillRect(snap(x - sw / 2), snap(sy), Math.round(sw), Math.round(sh));
  g.fillStyle = CREAM;
  g.font = `bold ${Math.round(8 * m.k)}px monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(SHOP_NAMES[seed % SHOP_NAMES.length], snap(x), snap(sy + sh / 2));
  g.textAlign = 'start';
  g.textBaseline = 'alphabetic';
}

/** The lake behind the kerb, with glints that slide along it. */
function sideLake(g: CanvasRenderingContext2D, m: SideMap, street: Street, time: number, top: number, bottom: number): void {
  const lake = street.lake;
  const x0 = sideX(m, lake.d0);
  const x1 = sideX(m, lake.d1);
  if (x1 < 0 || x0 > m.W) return;
  const a = Math.max(0, x0);
  const b = Math.min(m.W, x1);
  g.fillStyle = LAKE;
  g.fillRect(snap(a), snap(top), Math.round(b - a), Math.round(bottom - top));
  g.fillStyle = LAKE_GLINT;
  const span = Math.max(1, b - a - 24);
  for (let r = 0; r < 6; r++) {
    const y = top + 6 + r * ((bottom - top - 10) / 6);
    const x = a + 8 + modp(time * (8 + r) + r * 53, span);
    g.fillRect(snap(x), snap(y), ART_PX * 4, ART_PX);
  }
}

/** The kerb with orange and cream stripes, then the asphalt. */
function sideRoad(g: CanvasRenderingContext2D, m: SideMap, span: { behind: number; ahead: number }): void {
  const k = m.k;
  const farKerb = m.roadTop - 13 * k;
  const nearKerbEnd = m.roadBot + 15 * k;
  const grassTop = m.H * 0.8125;
  g.fillStyle = SIDE_PAVE;
  g.fillRect(0, snap(m.H * 0.545), m.W, snap(farKerb - m.H * 0.545) + ART_PX);
  sideKerb(g, m, span, farKerb, m.roadTop - farKerb);
  g.fillStyle = SIDE_ROAD;
  g.fillRect(0, snap(m.roadTop), m.W, snap(m.roadBot - m.roadTop) + ART_PX);
  sideKerb(g, m, span, m.roadBot, nearKerbEnd - m.roadBot);
  g.fillStyle = SIDE_PAVE;
  g.fillRect(0, snap(nearKerbEnd), m.W, snap(grassTop - nearKerbEnd) + ART_PX);
  g.fillStyle = SIDE_GRASS;
  g.fillRect(0, snap(grassTop), m.W, m.H - grassTop + ART_PX);
  // grass specks slide past with the road
  g.fillStyle = SIDE_GRASS_DARK;
  for (let i = 0; i < 40; i++) {
    const x = modp(i * 131 - m.metres * m.S * 0.9, m.W);
    const y = grassTop + 8 * k + modp(i * 67, m.H - grassTop - 8 * k);
    g.fillRect(snap(x), snap(y), ART_PX * 2, ART_PX);
  }
}

/** One striped kerb band, orange and cream, across the screen between y and y + h. */
function sideKerb(g: CanvasRenderingContext2D, m: SideMap, span: { behind: number; ahead: number }, y: number, h: number): void {
  g.fillStyle = SIDE_KERB;
  g.fillRect(0, snap(y), m.W, snap(h) + ART_PX);
  for (let d = Math.floor((m.metres - span.behind) / 2) * 2; d <= m.metres + span.ahead; d += 2) {
    g.fillStyle = Math.abs(d / 2) % 2 ? KERB_CREAM : ORANGE;
    g.fillRect(snap(sideX(m, d)), snap(y), Math.ceil(2 * m.S), snap(h));
  }
}

/** Dashes, tar patches, manholes, drains, bumps and the zebra crossings on the asphalt. */
function sideMarkings(g: CanvasRenderingContext2D, m: SideMap, street: Street, span: { behind: number; ahead: number }): void {
  const roadTop = m.roadTop;
  const roadBot = m.roadBot;
  g.fillStyle = OFFWHITE;
  for (let d = Math.floor((m.metres - span.behind) / 6) * 6; d <= m.metres + span.ahead; d += 6) {
    g.fillRect(snap(sideX(m, d)), snap(m.mid), Math.round(2.6 * m.S), ART_PX);
  }
  for (const p of street.patches) {
    if (!nearWindow(p.d, m.metres, m.L, span.behind, span.ahead)) continue;
    g.fillStyle = PATCH;
    g.fillRect(snap(sideX(m, p.d)), snap(sideY(m, p.lat)), Math.round(p.len * m.S), ART_PX * 2);
  }
  for (const s of street.manholes) {
    if (!nearWindow(s.d, m.metres, m.L, span.behind, span.ahead)) continue;
    ellipse(g, sideX(m, s.d), sideY(m, s.lat), 6 * m.k, 2.4 * m.k, DRAIN);
  }
  for (const s of street.drains) {
    if (!nearWindow(s.d, m.metres, m.L, span.behind, span.ahead)) continue;
    g.fillStyle = DRAIN;
    g.fillRect(snap(sideX(m, s.d) - 3 * m.k), snap(roadTop), Math.round(6 * m.k), ART_PX);
  }
  for (const d of street.bumps) {
    if (!nearWindow(d, m.metres, m.L, span.behind, span.ahead)) continue;
    g.fillStyle = SIDE_BUMP;
    g.fillRect(snap(sideX(m, d) - BUMP_HALF * m.S), snap(roadTop + 2 * m.k), Math.round(2 * BUMP_HALF * m.S), snap(6 * m.k));
  }
  for (const d of street.crossings) {
    if (!nearWindow(d, m.metres, m.L, span.behind, span.ahead)) continue;
    const w = 2.6 * m.S;
    const x0 = sideX(m, d) - w / 2;
    g.fillStyle = OFFWHITE;
    for (let i = 0; i < 8; i++) g.fillRect(snap(x0 + (i * w) / 8), snap(roadTop), Math.round(w / 16), snap(roadBot - roadTop));
  }
}

/** Side-on kart: a painted body, a glass cabin, two wheels and lamps. Its bottom sits on `base`. */
function sideKart(g: CanvasRenderingContext2D, car: CarDef, cx: number, base: number, m: SideMap): void {
  const k = m.k;
  const Lw = Math.round(car.length * m.S);
  const r = 13 * k;
  const x0 = cx - Lw / 2;
  const x1 = cx + Lw / 2;
  const bodyTop = base - r * 3.1;
  const bodyBot = base - r * 0.9;
  const cA = cx + car.cabin[0] * m.S;
  const cB = cx + car.cabin[1] * m.S;
  const inset = (cB - cA) * 0.18;
  const roofY = bodyTop - r * 1.6;
  fillPoly(g, [{ x: cA, y: bodyTop }, { x: cA + inset, y: roofY }, { x: cB - inset, y: roofY }, { x: cB, y: bodyTop }], shade(car.paint, 0.9));
  fillPoly(g, [{ x: cA + 3 * k, y: bodyTop - 2 * k }, { x: cA + inset + 2 * k, y: roofY + 3 * k }, { x: cB - inset - 2 * k, y: roofY + 3 * k }, { x: cB - 3 * k, y: bodyTop - 2 * k }], SIDE_GLASS, false);
  disc(g, (cA + cB) / 2, bodyTop - 4 * k, 3.5 * k, SKIN);
  g.fillStyle = car.paint;
  g.fillRect(snap(x0), snap(bodyTop), Lw, snap(bodyBot - bodyTop));
  g.fillStyle = shade(car.paint, 0.7);
  g.fillRect(snap(x0), snap(bodyBot - 3 * k), Lw, snap(3 * k));
  g.fillStyle = LAMP_LIGHT;
  g.fillRect(snap(x1 - 3 * k), snap(bodyTop + 4 * k), Math.round(3 * k), Math.round(3 * k));
  g.fillStyle = BEACON;
  g.fillRect(snap(x0), snap(bodyTop + 4 * k), Math.round(2 * k), Math.round(3 * k));
  disc(g, cx - Lw * 0.32, base - r, r, INK);
  disc(g, cx + Lw * 0.32, base - r, r, INK);
  disc(g, cx - Lw * 0.32, base - r, r * 0.45, CREAM);
  disc(g, cx + Lw * 0.32, base - r, r * 0.45, CREAM);
}

/** Pixel people, cyclists, scooters, rickshaws and the bus, standing on `base`. */
function sideActor(g: CanvasRenderingContext2D, a: Actor, x: number, base: number, k: number): void {
  if (a.kind === 'bus') {
    g.fillStyle = SIDE_BUS_BODY;
    g.fillRect(snap(x - 34 * k), snap(base - 44 * k), Math.round(68 * k), Math.round(36 * k));
    g.fillStyle = SIDE_GLASS;
    for (let i = 0; i < 5; i++) g.fillRect(snap(x - 30 * k + i * 12 * k), snap(base - 38 * k), Math.round(8 * k), Math.round(10 * k));
    disc(g, x - 20 * k, base - 5 * k, 5 * k, INK);
    disc(g, x + 20 * k, base - 5 * k, 5 * k, INK);
    return;
  }
  if (a.kind === 'pedestrian') {
    disc(g, x, base - 22 * k, 3.5 * k, SKIN);
    g.fillStyle = a.color;
    g.fillRect(snap(x - 3 * k), snap(base - 18 * k), Math.round(6 * k), Math.round(10 * k));
    g.fillStyle = CHARCOAL;
    g.fillRect(snap(x - 3 * k), snap(base - 8 * k), Math.round(2.5 * k), Math.round(8 * k));
    g.fillRect(snap(x + 0.5 * k), snap(base - 8 * k), Math.round(2.5 * k), Math.round(8 * k));
    return;
  }
  if (a.kind === 'cyclist') {
    disc(g, x - 7 * k, base - 5 * k, 5 * k, INK);
    disc(g, x + 7 * k, base - 5 * k, 5 * k, INK);
    g.fillStyle = CHARCOAL;
    g.fillRect(snap(x - 7 * k), snap(base - 12 * k), Math.round(14 * k), Math.round(2 * k));
    disc(g, x, base - 27 * k, 3.5 * k, SKIN);
    g.fillStyle = a.color;
    g.fillRect(snap(x - 3 * k), snap(base - 24 * k), Math.round(6 * k), Math.round(10 * k));
    return;
  }
  if (a.kind === 'scooter') {
    disc(g, x - 7 * k, base - 4 * k, 4 * k, INK);
    disc(g, x + 7 * k, base - 4 * k, 4 * k, INK);
    g.fillStyle = a.color;
    g.fillRect(snap(x - 7 * k), snap(base - 12 * k), Math.round(14 * k), Math.round(4 * k));
    disc(g, x, base - 20 * k, 3.5 * k, SKIN);
    return;
  }
  // rickshaw: a coloured cab under an orange canopy
  disc(g, x - 8 * k, base - 4.5 * k, 4.5 * k, INK);
  disc(g, x + 8 * k, base - 4.5 * k, 4.5 * k, INK);
  g.fillStyle = a.color;
  g.fillRect(snap(x - 12 * k), snap(base - 14 * k), Math.round(24 * k), Math.round(9 * k));
  g.fillStyle = ORANGE;
  g.fillRect(snap(x - 13 * k), snap(base - 20 * k), Math.round(26 * k), Math.round(4 * k));
}

/** The side view: a flat dusk street with the karts in it, drawn in the same pixel style. */
/**
 * Draws a tree sprite bent by the breeze: the foot stays put and the crown moves most.
 * The sprite is cut into thin horizontal slices, each shifted by whole art pixels.
 */
function swayTree(g: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, base: number, w: number, h: number, time: number, phase: number): void {
  const scale = w / img.width;
  const rows = 4;
  for (let sy = 0; sy < img.height; sy += rows) {
    const sh = Math.min(rows, img.height - sy);
    const height = 1 - (sy + sh / 2) / img.height;
    const dx = Math.round(swayOffset(time, phase, height)) * ART_PX;
    const dy = base - h + sy * scale;
    g.drawImage(img, 0, sy, img.width, sh, snap(x - w / 2) + dx, snap(dy), Math.round(w), Math.max(1, Math.round(sh * scale)));
  }
}

/** A small flock of pixel birds drifting across the sky. */
function sideBirds(g: CanvasRenderingContext2D, W: number, H: number, time: number): void {
  for (let i = 0; i < BIRD_COUNT; i++) {
    const b = birdFlight(time, i);
    const cx = snap(b.x * W);
    const cy = snap(b.y * H);
    const tips = b.wing === 0 ? -1 : 1;
    g.fillStyle = INK;
    const cells: Array<[number, number]> = [
      [-2, tips],
      [-1, 0],
      [0, 0],
      [1, 0],
      [2, tips],
    ];
    for (const [dx, dy] of cells) g.fillRect(cx + dx * ART_PX, cy + dy * ART_PX, ART_PX, ART_PX);
  }
}

export function drawSide(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  dpr: number,
  track: Track,
  state: CarState,
  car: CarDef,
  petals: Petal[],
  npcs: Npc[] = [],
  feel?: Feel,
): void {
  void dpr;
  const f: Feel = feel ?? { time: 0, dt: 0, boosting: false, hop: 0, shake: 0, sparks: [], street: getStreet(track) };
  const street = f.street;
  const L = track.length;
  CLOCK = f.time;
  const k = H / 720;
  const roadTop0 = H * 0.608;
  const roadBot0 = H * 0.764;
  const m: SideMap = {
    W,
    H,
    L,
    metres: state.metres,
    S: W / 62,
    px: W * 0.36,
    mid: (roadTop0 + roadBot0) / 2,
    across: (roadBot0 - roadTop0) / (2 * track.halfWidth),
    up: H * 0.0153,
    k,
    roadTop: roadTop0,
    roadBot: roadBot0,
  };
  const span = { behind: m.px / m.S + 10, ahead: (W - m.px) / m.S + 10 };
  const horizon = H * 0.46;
  const roadTop = m.roadTop;
  pixelPass(ctx, W, H, (g) => {
    const shake = shakeOffset(f.shake, f.time, ART_PX);
    g.translate(shake.x, shake.y);
    g.fillStyle = SIDE_ROAD;
    g.fillRect(-12, -12, W + 24, H + 24);

    sideSky(g, m, f.time, horizon);
    sideHillLine(g, W, horizon, state.metres * m.S * 0.1, 110 * k, SIDE_HILL);
    sideSkyline(g, m, horizon, state.metres * m.S * 0.25);
    sideBirds(g, W, H, f.time);
    sideHillLine(g, W, horizon + 4 * k, state.metres * m.S * 0.4, 8 * k, SIDE_HILL_NEAR);

    for (const prop of track.props) {
      if (prop.kind === 'building' && nearWindow(prop.d, m.metres, L, span.behind, span.ahead)) sideBuilding(g, m, prop, horizon);
    }
    sideLake(g, m, street, f.time, horizon, H * 0.545);
    sideRoad(g, m, span);
    sideMarkings(g, m, street, span);

    // everything that stands on or beside the road is depth sorted, nearest painted last
    const scenery: Item[] = [];
    const inView = (d: number) => nearWindow(d, m.metres, L, span.behind, span.ahead);
    for (const prop of track.props) {
      if (!inView(prop.d)) continue;
      const base = sideY(m, prop.lat);
      const x = sideX(m, prop.d);
      if (prop.kind === 'tree' || prop.kind === 'blossom') {
        const img = treeArt(treeKindFor(prop.kind === 'blossom', prop.seed));
        const w = Math.max(24 * k, prop.w * m.S * 1.1);
        const h = (w * img.height) / img.width;
        const phase = prop.seed * 0.9;
        scenery.push({
          depth: -base,
          paint: (gg) => {
            ellipse(gg, x, base, w * 0.42, 3 * k, SHADOW);
            swayTree(gg, img, x, base, w, h, f.time, phase);
          },
        });
      } else if (prop.kind === 'lamp') {
        const top = base - prop.h * m.up;
        scenery.push({
          depth: -base,
          paint: (gg) => {
            gg.fillStyle = INK;
            gg.fillRect(snap(x - ART_PX / 2), snap(top), ART_PX, Math.round(base - top));
            gg.fillStyle = LAMP_LIGHT;
            gg.fillRect(snap(x - 3 * k), snap(top), Math.round(6 * k), ART_PX);
          },
        });
      }
    }
    for (const pole of street.poles) {
      if (!inView(pole.d)) continue;
      const base = sideY(m, pole.lat);
      const x = sideX(m, pole.d);
      const top = base - WIRE_HEIGHT * m.up;
      scenery.push({
        depth: -base,
        paint: (gg) => {
          gg.fillStyle = INK;
          gg.fillRect(snap(x - ART_PX / 2), snap(top), ART_PX, Math.round(base - top));
        },
      });
    }
    for (const hd of street.hoardings) {
      if (!inView(hd.d)) continue;
      const base = sideY(m, hd.lat);
      const x = sideX(m, hd.d);
      scenery.push({
        depth: -base,
        paint: (gg) => {
          gg.fillStyle = INK;
          gg.fillRect(snap(x - 24 * k), snap(base - 22 * k), ART_PX, Math.round(22 * k));
          gg.fillRect(snap(x + 22 * k), snap(base - 22 * k), ART_PX, Math.round(22 * k));
          gg.fillStyle = hd.color;
          gg.fillRect(snap(x - 26 * k), snap(base - 44 * k), Math.round(52 * k), Math.round(22 * k));
        },
      });
    }
    if (inView(street.pump.d)) {
      const base = sideY(m, street.pump.lat);
      const x = sideX(m, street.pump.d);
      scenery.push({
        depth: -base,
        paint: (gg) => {
          // a pump with a lit price panel, a nozzle and a hose hanging down
          gg.fillStyle = INK;
          gg.fillRect(snap(x - 8 * k), snap(base - 1 * k), Math.round(16 * k), ART_PX);
          gg.fillStyle = SIDE_PUMP;
          gg.fillRect(snap(x - 7 * k), snap(base - 34 * k), Math.round(14 * k), Math.round(33 * k));
          gg.fillStyle = CREAM;
          gg.fillRect(snap(x - 7 * k), snap(base - 34 * k), Math.round(14 * k), Math.round(4 * k));
          gg.fillStyle = SIDE_GLASS;
          gg.fillRect(snap(x - 4 * k), snap(base - 27 * k), Math.round(8 * k), Math.round(6 * k));
          gg.fillStyle = INK;
          gg.fillRect(snap(x + 7 * k), snap(base - 18 * k), ART_PX, Math.round(12 * k));
          gg.fillRect(snap(x + 7 * k), snap(base - 6 * k), Math.round(4 * k), ART_PX);
        },
      });
    }
    if (inView(street.busStop.d)) {
      const base = sideY(m, street.busStop.lat);
      const x = sideX(m, street.busStop.d);
      scenery.push({
        depth: -base,
        paint: (gg) => {
          gg.fillStyle = INK;
          gg.fillRect(snap(x - 18 * k), snap(base - 30 * k), ART_PX, Math.round(30 * k));
          gg.fillRect(snap(x + 16 * k), snap(base - 30 * k), ART_PX, Math.round(30 * k));
          gg.fillStyle = SIDE_GLASS;
          gg.fillRect(snap(x - 16 * k), snap(base - 26 * k), Math.round(32 * k), Math.round(16 * k));
          gg.fillStyle = SIDE_BUS;
          gg.fillRect(snap(x - 22 * k), snap(base - 34 * k), Math.round(44 * k), Math.round(4 * k));
          gg.fillStyle = SIDE_BUS_BODY;
          gg.fillRect(snap(x - 24 * k), snap(base - 52 * k), Math.round(48 * k), Math.round(14 * k));
          gg.fillStyle = CREAM;
          gg.font = `bold ${Math.round(9 * k)}px monospace`;
          gg.textAlign = 'center';
          gg.textBaseline = 'middle';
          gg.fillText('BUS', snap(x), snap(base - 45 * k));
          gg.textAlign = 'start';
          gg.textBaseline = 'alphabetic';
        },
      });
    }
    if (inView(street.cafe.d)) {
      const base = sideY(m, street.cafe.lat);
      const x = sideX(m, street.cafe.d);
      scenery.push({
        depth: -base,
        paint: (gg) => {
          gg.fillStyle = INK;
          gg.fillRect(snap(x - 30 * k), snap(base - 40 * k), ART_PX, Math.round(40 * k));
          gg.fillRect(snap(x + 28 * k), snap(base - 40 * k), ART_PX, Math.round(40 * k));
          gg.fillStyle = SIDE_CAFE;
          gg.fillRect(snap(x - 34 * k), snap(base - 62 * k), Math.round(68 * k), Math.round(26 * k));
          gg.fillStyle = CREAM;
          gg.font = `bold ${Math.round(12 * k)}px monospace`;
          gg.textAlign = 'center';
          gg.textBaseline = 'middle';
          gg.fillText('CAFE', snap(x), snap(base - 49 * k));
          gg.textAlign = 'start';
          gg.textBaseline = 'alphabetic';
        },
      });
    }
    for (const a of street.actors) {
      if (!inView(a.d)) continue;
      const base = sideY(m, a.lat);
      const x = sideX(m, a.d);
      scenery.push({ depth: -base, paint: (gg) => sideActor(gg, a, x, base, k) });
    }
    paintSorted(g, scenery);

    // the overhead wires sag between the poles, above the scenery and below the karts
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1, 1.5 * k);
    for (const sp of wireSpans(street)) {
      const ax = sideX(m, sp.a.d);
      const bx = sideX(m, sp.b.d);
      if (Math.abs(ax - bx) < 2 || (ax < -40 && bx < -40) || (ax > W + 40 && bx > W + 40)) continue;
      const ay = sideY(m, sp.a.lat) - WIRE_HEIGHT * m.up;
      const by = sideY(m, sp.b.lat) - WIRE_HEIGHT * m.up;
      g.beginPath();
      for (let s = 0; s <= 8; s++) {
        const t = s / 8;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t + 1.1 * m.up * Math.sin(Math.PI * t);
        if (s === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }

    // karts last, so nothing covers them
    const karts: Item[] = [];
    for (const npc of npcs) {
      if (!inView(npc.metres)) continue;
      const base = sideY(m, npc.lane);
      const cx = sideX(m, npc.metres);
      karts.push({ depth: -base, paint: (gg) => sideKart(gg, npc.car, cx, base, m) });
    }
    const playerBase = sideY(m, state.lateral) - f.hop * m.up * 2;
    karts.push({ depth: -playerBase, paint: (gg) => sideKart(gg, car, m.px, playerBase, m) });
    if (f.boosting) {
      g.fillStyle = OFFWHITE;
      for (const s of speedStreaks(W, H, f.time, 14)) {
        g.fillRect(snap(Math.min(s.x0, s.x1)), snap(s.y0), Math.abs(s.x0 - s.x1), ART_PX);
      }
    }
    paintSorted(g, karts);
    if (f.boosting) emitSparks(f.sparks, m.px - (car.length * m.S) / 2, playerBase - 2 * k, 2, [ORANGE, WINDOW_LIT, OFFWHITE]);
    stepSparks(f.sparks, f.dt);
    paintSparks(g, f.sparks);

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
