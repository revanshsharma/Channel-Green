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

/** Places NPC karts on the grid behind the start line, alternating lanes, with varied paces. */
export function makeNpcs(track: Track, cars: CarDef[], count: number): Npc[] {
  const out: Npc[] = [];
  for (let i = 0; i < count && cars.length > 0; i++) {
    const car = cars[i % cars.length];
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
