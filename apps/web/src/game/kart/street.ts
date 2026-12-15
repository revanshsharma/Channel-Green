import type { Track } from './track';
import { loopDelta } from './feel';

/**
 * The street life along the kart road: crossings, speed bumps, manholes, a lake, roadside
 * petrol pump, bus stop and hoardings, power poles with wires, and moving traffic and people.
 * Positions are distances along the road (metres from the start line) and lateral offsets
 * (metres from the centre line, right is positive), like the track props. This module only
 * decides where things are; render.ts draws them.
 */

export type ActorKind = 'rickshaw' | 'bus' | 'scooter' | 'cyclist' | 'pedestrian';

export interface Actor {
  kind: ActorKind;
  d: number;
  lat: number;
  /** metres per second along the road; negative means travelling the other way */
  speed: number;
  color: string;
  seed: number;
}

export interface Spot {
  d: number;
  lat: number;
}

export interface Street {
  crossings: number[];
  bumps: number[];
  manholes: Spot[];
  lake: { d0: number; d1: number; lat: number; width: number };
  poles: Spot[];
  pump: Spot;
  busStop: Spot;
  /** a cafe sign on the near pavement */
  cafe: Spot;
  hoardings: Array<Spot & { color: string }>;
  drains: Spot[];
  patches: Array<Spot & { len: number }>;
  actors: Actor[];
}

/** Small seeded generator, so the street is the same on every visit. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOARDING_COLOURS = ['#e8955a', '#f1e3c1', '#4f8c55', '#c97a92', '#e8c15a'];
const RICKSHAW_COLOURS = ['#f2c230', '#4fb07a', '#f2c230'];
const SHIRTS = ['#e8955a', '#4f8c55', '#c97a92', '#f1e3c1', '#5a7fb0', '#e8c15a'];

export const POLE_EVERY = 45;
export const POLE_LAT = 5.5;
/** Height of the wires above the road, metres. */
export const WIRE_HEIGHT = 6.4;

function build(track: Track): Street {
  const L = track.length;
  const hw = track.halfWidth;
  const kb = hw + track.kerb;
  const rand = rng(20261215);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length) % arr.length];
  // spread features over the loop, keeping the start line clear for the banner and grid
  const at = (k: number, n: number) => (k / n) * L;

  const crossings = [at(0.18, 1), at(0.52, 1), at(0.81, 1)].map((d) => Math.round(d / 2) * 2);
  const bumps: number[] = [];
  for (let k = 0; k < 6; k++) bumps.push(Math.round(((k + 0.5 + rand() * 0.3) * L) / 6 / 2) * 2);
  const manholes: Spot[] = [];
  for (let k = 0; k < 8; k++) {
    manholes.push({ d: Math.round(((k + rand()) * L) / 8 / 2) * 2, lat: rand() < 0.5 ? -hw * 0.45 : hw * 0.4 });
  }

  const lakeD0 = Math.round((L * 0.36) / 2) * 2;
  const lake = { d0: lakeD0, d1: lakeD0 + 240, lat: kb + 2, width: 9 };

  const poles: Spot[] = [];
  for (let d = 10; d < L - 10; d += POLE_EVERY) {
    poles.push({ d: Math.round(d / 2) * 2, lat: -(hw + POLE_LAT) });
    poles.push({ d: Math.round(d / 2) * 2, lat: hw + POLE_LAT });
  }

  const pump = { d: Math.round((L * 0.66) / 2) * 2, lat: kb + 4 };
  const busStop = { d: Math.round((L * 0.07) / 2) * 2, lat: kb + 2 };
  const cafe = { d: Math.round((L * 0.44) / 2) * 2, lat: -(kb + 2.5) };
  const hoardings: Array<Spot & { color: string }> = [];
  for (let k = 0; k < 6; k++) {
    hoardings.push({ d: Math.round(((k + 0.3) * L) / 6 / 2) * 2, lat: kb + 9, color: pick(HOARDING_COLOURS) });
  }

  const drains: Spot[] = [];
  for (let k = 0; k < 24; k++) {
    drains.push({ d: Math.round(((k + 0.5) * L) / 24 / 2) * 2, lat: k % 2 ? -(hw + 0.45) : hw + 0.45 });
  }
  // patches of newer tar on the asphalt
  const patches: Array<Spot & { len: number }> = [];
  for (let k = 0; k < 14; k++) {
    patches.push({ d: Math.round((rand() * L) / 2) * 2, lat: (rand() - 0.5) * hw * 1.4, len: 4 + rand() * 5 });
  }

  const actors: Actor[] = [];
  // traffic runs on the pavements, the road stays clear for the karts
  const traffic = 9;
  for (let k = 0; k < traffic; k++) {
    const dir = k % 2 === 0 ? 1 : -1;
    const kind: ActorKind = k % 3 === 0 ? 'rickshaw' : k % 3 === 1 ? 'scooter' : 'cyclist';
    actors.push({
      kind,
      d: Math.round((rand() * L) / 2) * 2,
      lat: dir * (kb + 1.2 + rand() * 0.8),
      speed: dir * (kind === 'rickshaw' ? 7 + rand() * 3 : 5 + rand() * 3),
      color: kind === 'rickshaw' ? pick(RICKSHAW_COLOURS) : pick(SHIRTS),
      seed: k,
    });
  }
  for (let k = 0; k < 14; k++) {
    const side = k % 2 === 0 ? 1 : -1;
    actors.push({
      kind: 'pedestrian',
      d: Math.round((rand() * L) / 2) * 2,
      lat: side * (kb + 1 + rand() * 1.5),
      speed: (rand() < 0.5 ? -1 : 1) * (0.8 + rand() * 0.6),
      color: pick(SHIRTS),
      seed: 60 + k,
    });
  }
  // one bus runs the other way along the far kerb, after the rest so their spots stay the same
  actors.push({
    kind: 'bus',
    d: Math.round((rand() * L) / 2) * 2,
    lat: -(kb + 2.6),
    speed: 6 + rand() * 2,
    color: '#3f78c2',
    seed: 80,
  });
  return { crossings, bumps, manholes, lake, poles, pump, busStop, cafe, hoardings, drains, patches, actors };
}

const CACHE = new WeakMap<Track, Street>();

/** The street for a track. Built once per track and reused for every frame and race. */
export function getStreet(track: Track): Street {
  const hit = CACHE.get(track);
  if (hit) return hit;
  const s = build(track);
  CACHE.set(track, s);
  return s;
}

/** Moves the travelling actors along the road by dt seconds. Mutates the list. */
export function stepActors(actors: Actor[], length: number, dt: number): void {
  for (const a of actors) {
    if (a.speed === 0) continue;
    a.d = ((a.d + a.speed * dt) % length + length) % length;
  }
}

/** Height of a wire at a point along its span, metres, sagging in the middle. */
export function wireHeight(t: number): number {
  return WIRE_HEIGHT - 1.1 * Math.sin(Math.PI * t);
}

export interface Span {
  a: Spot;
  b: Spot;
}

/**
 * The wires: one span across the road at each pole distance, and a span along each side
 * between neighbouring poles. Both sag in the middle.
 */
export function wireSpans(street: Street): Span[] {
  const out: Span[] = [];
  const ds = Array.from(new Set(street.poles.map((p) => p.d))).sort((x, y) => x - y);
  const left = street.poles.filter((p) => p.lat < 0).sort((x, y) => x.d - y.d);
  const right = street.poles.filter((p) => p.lat > 0).sort((x, y) => x.d - y.d);
  for (const d of ds) {
    const l = left.find((p) => p.d === d);
    const r = right.find((p) => p.d === d);
    if (l && r) out.push({ a: l, b: r });
  }
  for (const side of [left, right]) {
    for (let i = 0; i + 1 < side.length; i++) {
      if (side[i + 1].d - side[i].d <= POLE_EVERY + 2) out.push({ a: side[i], b: side[i + 1] });
    }
  }
  return out;
}

/** True when a distance is within the drawing window around the player. */
export function nearWindow(d: number, centre: number, length: number, behind: number, ahead: number): boolean {
  const delta = loopDelta(d, centre, length);
  return delta >= -behind && delta <= ahead;
}
