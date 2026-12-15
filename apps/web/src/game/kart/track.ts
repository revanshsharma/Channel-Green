/**
 * A closed city road loop in the town's look, loosely styled after a wide road in Jabalpur:
 * kerbs, tree rows, blossom trees, street lamps and blocks of buildings with warm windows.
 * All of it is generated from plain numbers here. Units are metres.
 */
export interface Vec2 {
  x: number;
  y: number;
}

export interface Prop {
  /** distance along the road, metres from the start line */
  d: number;
  /** signed distance from the centre line, metres (right is positive) */
  lat: number;
  kind: 'blossom' | 'tree' | 'building' | 'lamp';
  /** along-road size for buildings, canopy radius for trees, height for buildings and lamps */
  w: number;
  h: number;
  color: string;
  seed: number;
}

export interface Track {
  name: string;
  points: Vec2[];
  /** direction of travel at each point, radians */
  heading: number[];
  /** metres between points; points are exactly this far apart */
  spacing: number;
  length: number;
  /** half the width of the driving lanes */
  halfWidth: number;
  /** width of the kerb / pavement beyond the lanes */
  kerb: number;
  props: Prop[];
}

export interface Hit {
  index: number;
  dist: number;
  /** signed distance from the centre line, metres, right is positive */
  lateral: number;
  /** distance along the road, metres */
  metres: number;
}

const CONTROL: Vec2[] = [
  { x: 0, y: 0 },
  { x: 180, y: -30 },
  { x: 340, y: 0 },
  { x: 430, y: 90 },
  { x: 440, y: 210 },
  { x: 380, y: 300 },
  { x: 250, y: 320 },
  { x: 120, y: 300 },
  { x: 40, y: 330 },
  { x: -40, y: 280 },
  { x: -50, y: 150 },
  { x: -30, y: 40 },
];

function catmullRomLoop(ctrl: Vec2[], steps: number): Vec2[] {
  const n = ctrl.length;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n];
    const p3 = ctrl[(i + 2) % n];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

/** Resample a closed polyline at exact even spacing so that index * spacing is the distance. */
function resample(pts: Vec2[], spacing: number): { points: Vec2[]; length: number } {
  const dense = [...pts, pts[0]];
  const cum: number[] = [0];
  for (let i = 1; i < dense.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
  }
  const total = cum[cum.length - 1];
  const n = Math.round(total / spacing);
  const step = total / n;
  const points: Vec2[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const target = k * step;
    while (j < cum.length - 2 && cum[j + 1] < target) j++;
    const seg = cum[j + 1] - cum[j] || 1;
    const t = (target - cum[j]) / seg;
    points.push({ x: dense[j].x + (dense[j + 1].x - dense[j].x) * t, y: dense[j].y + (dense[j + 1].y - dense[j].y) * t });
  }
  return { points, length: n * step };
}

/** Small seeded generator so the town looks the same every time. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BUILDING_COLOURS = ['#6b4a35', '#7d5a3f', '#8c6a4d', '#5e4536', '#94704f'];

/** Metres either side of the start line kept free of trees and blocks (the start line and the grid). */
export const START_CLEAR = 40;

/** True when a distance along the road is within START_CLEAR metres of the start line, either side. */
export function nearStart(d: number, length: number): boolean {
  const m = ((d % length) + length) % length;
  return m < START_CLEAR || length - m < START_CLEAR;
}

function treeAt(r: () => number, d: number, lat: number): Prop {
  const blossom = r() < 0.33;
  return { d, lat, kind: blossom ? 'blossom' : 'tree', w: 2.4 + r() * 1.0, h: 3.2 + r() * 0.8, color: blossom ? '#e8a0b0' : '#2f6b45', seed: Math.floor(r() * 1e6) };
}

function blockAt(r: () => number, d: number, lat: number): Prop {
  return {
    d,
    lat,
    kind: 'building',
    w: 12 + r() * 7,
    h: 12 + r() * 18,
    color: BUILDING_COLOURS[Math.floor(r() * BUILDING_COLOURS.length)],
    seed: Math.floor(r() * 1e6),
  };
}

function buildProps(length: number, halfWidth: number, seed: number): Prop[] {
  const r = rng(seed);
  const props: Prop[] = [];
  const keep = (p: Prop) => {
    if (!nearStart(p.d, length)) props.push(p);
  };
  for (const side of [-1, 1]) {
    // a dense row of trees along the kerb
    let d = 3 + r() * 3;
    while (d < length) {
      if (r() < 0.95) keep(treeAt(r, d, side * (halfWidth + 5.5 + r() * 1.5)));
      d += 5 + r() * 3;
    }
    // the first row of blocks, just beyond the trees
    // (spaced so that neighbouring blocks never overlap along the road)
    for (let b = 0; b < length; b += 21) {
      keep(blockAt(r, b + r() * 2, side * (halfWidth + 10 + r() * 3)));
    }
    // a second row of blocks behind the first, with gaps between them
    for (let b = 11; b < length; b += 23) {
      const d2 = b + r() * 4;
      const lat = side * (halfWidth + 22 + r() * 3);
      if (r() < 0.95) keep(blockAt(r, d2, lat));
    }
    // scattered trees further out, between and beyond the blocks
    let far = 6 + r() * 6;
    while (far < length) {
      if (r() < 0.6) keep(treeAt(r, far, side * (halfWidth + 30 + r() * 4)));
      far += 9 + r() * 5;
    }
    for (let l = 15; l < length; l += 30) {
      props.push({ d: l, lat: side * (halfWidth + 3.4), kind: 'lamp', w: 0.3, h: 7, color: '#2b2118', seed: Math.floor(r() * 1e6) });
    }
  }
  return props;
}

export function buildTrack(): Track {
  const smooth = catmullRomLoop(CONTROL, 24);
  const { points, length } = resample(smooth, 2);
  const n = points.length;
  const spacing = length / n;
  const heading = points.map((_, i) => {
    const a = points[(i - 1 + n) % n];
    const b = points[(i + 1) % n];
    return Math.atan2(b.y - a.y, b.x - a.x);
  });
  const halfWidth = 9;
  return {
    name: 'MPEB Road loop',
    points,
    heading,
    spacing,
    length,
    halfWidth,
    kerb: 3,
    props: buildProps(length, halfWidth, 20261211),
  };
}

const CACHE: { track: Track | null } = { track: null };
export function getTrack(): Track {
  if (!CACHE.track) CACHE.track = buildTrack();
  return CACHE.track;
}

/** Index of the centre-line point nearest to (x, y), searched near `hint` first. */
export function nearest(track: Track, x: number, y: number, hint?: number): Hit {
  const n = track.points.length;
  const scan = (start: number, count: number) => {
    let best = -1;
    let bestD2 = Infinity;
    for (let k = 0; k < count; k++) {
      const i = (((start + k) % n) + n) % n;
      const dx = track.points[i].x - x;
      const dy = track.points[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return { best, bestD2 };
  };
  let res = hint === undefined ? scan(0, n) : scan(hint - 40, 81);
  if (res.bestD2 > 30 * 30) res = scan(0, n);
  const i = res.best;
  const p = track.points[i];
  const hd = track.heading[i];
  const rx = -Math.sin(hd);
  const ry = Math.cos(hd);
  return {
    index: i,
    dist: Math.sqrt(res.bestD2),
    lateral: (x - p.x) * rx + (y - p.y) * ry,
    metres: i * track.spacing,
  };
}
