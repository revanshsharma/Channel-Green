import type { CarDef } from './cars';
import type { Track } from './track';

/**
 * NPC karts: cars that drive the centre line of the track at their own steady pace, in a lane
 * either side of the middle. They do not collide with the player; they are scenery that moves.
 */
export interface Npc {
  car: CarDef;
  /** distance along the track, metres, wrapped to the lap length */
  metres: number;
  /** lateral offset from the centre line, metres (negative is left of the track direction) */
  lane: number;
  /** speed in metres per second */
  speed: number;
  /** world position and heading, kept up to date by stepNpcs */
  x: number;
  y: number;
  heading: number;
}

/** Lane offsets used by the NPCs, metres from the centre line. */
export const NPC_LANES = [-3.2, 3.2];

/** Paints the AI sportscars are re-coloured with each race. */
export const AI_PAINTS = ['#e8c15a', '#e07a5f', '#4f8c55', '#e8955a', '#9dff6a', '#5b8fd1', '#d94f5c', '#f1e3c1', '#2a2c28', '#b56cc9'];

/** Name stems for AI drivers; a random number from 1 to 99 is added after the stem. */
export const AI_NAMES = ['Vale', 'Kestrel', 'Rook', 'Juno', 'Blaze', 'Nova', 'Sable', 'Fenn', 'Orla', 'Dash', 'Quill', 'Tanka'];

/** A small seeded random source (mulberry32), so a race field can be reproduced from its seed. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickIndex(length: number, rand: () => number): number {
  return Math.min(length - 1, Math.floor(rand() * length));
}

/**
 * Builds the AI field for one race: `count` cars drawn at random from `pool` (repeats allowed),
 * each with a random paint and a random driver name plus number. Pure apart from `rand`.
 */
export function pickField(pool: CarDef[], count: number, rand: () => number): CarDef[] {
  if (pool.length === 0) return [];
  const out: CarDef[] = [];
  for (let i = 0; i < count; i++) {
    const base = pool[pickIndex(pool.length, rand)];
    const paint = AI_PAINTS[pickIndex(AI_PAINTS.length, rand)];
    const stem = AI_NAMES[pickIndex(AI_NAMES.length, rand)];
    const number = 1 + pickIndex(99, rand);
    out.push({ ...base, paint, name: `${stem} ${number}` });
  }
  return out;
}

/**
 * Places NPC karts on the grid behind the start line, alternating lanes, with varied paces.
 * The cars are drawn at random from `cars` each call, so every race has a new field.
 */
export function makeNpcs(track: Track, cars: CarDef[], count: number, rand: () => number = Math.random): Npc[] {
  const out: Npc[] = [];
  const field = pickField(cars, count, rand);
  for (let i = 0; i < count && i < field.length; i++) {
    const car = field[i];
    const lane = NPC_LANES[i % NPC_LANES.length];
    const npc: Npc = { car, metres: 0, lane, speed: 0, x: 0, y: 0, heading: 0 };
    npc.metres = wrap(track.length - 25 - i * 22, track.length);
    npc.speed = 12.5 + ((i * 1.7) % 3);
    placeNpc(track, npc);
    out.push(npc);
  }
  return out;
}

/** Moves every NPC along the track by its speed and updates its position. */
export function stepNpcs(npcs: Npc[], track: Track, dt: number): void {
  for (const npc of npcs) {
    npc.metres = wrap(npc.metres + npc.speed * dt, track.length);
    placeNpc(track, npc);
  }
}

function wrap(m: number, length: number): number {
  return ((m % length) + length) % length;
}

/** Sets the NPC's world position from its distance and lane, on the nearest track point. */
function placeNpc(track: Track, npc: Npc): void {
  const n = track.points.length;
  const i = Math.round(npc.metres / track.spacing) % n;
  const p = track.points[i];
  const h = track.heading[i];
  npc.x = p.x - Math.sin(h) * npc.lane;
  npc.y = p.y + Math.cos(h) * npc.lane;
  npc.heading = h;
}
