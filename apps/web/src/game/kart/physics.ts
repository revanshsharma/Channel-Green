import { nearest, type Track } from './track';
import type { Stats } from './cars';

/** Speed, metres per second. Turning in radians per second. */
export interface Tuning {
  topSpeed: number;
  accel: number;
  turnRate: number;
}

export function tuning(s: Stats): Tuning {
  return {
    topSpeed: 18 + s.speed * 3.6,
    accel: 6 + s.accel * 1.1,
    turnRate: 1.3 + s.handling * 0.12,
  };
}

export interface CarState {
  x: number;
  y: number;
  heading: number;
  /** forward speed in metres per second, negative when reversing */
  v: number;
  index: number;
  lateral: number;
  metres: number;
  offroad: boolean;
}

export interface Input {
  gas: boolean;
  brake: boolean;
  /** -1 for left, 1 for right */
  steer: number;
}

export const NO_INPUT: Input = { gas: false, brake: false, steer: 0 };

export function startState(track: Track): CarState {
  const p = track.points[0];
  const hit = nearest(track, p.x, p.y);
  return { x: p.x, y: p.y, heading: track.heading[0], v: 0, index: hit.index, lateral: 0, metres: 0, offroad: false };
}

const BRAKE = 26;
const REVERSE_BRAKE = 9;
const MAX_REVERSE = 12;

/** One physics step. Pure: takes the previous state and returns the next one. */
export function stepCar(prev: CarState, input: Input, tune: Tuning, track: Track, dt: number): CarState {
  const offroad = Math.abs(prev.lateral) > track.halfWidth;
  const top = tune.topSpeed * (offroad ? 0.55 : 1);
  const accel = tune.accel * (offroad ? 0.6 : 1);
  let v = prev.v;

  if (input.brake) {
    v = v > 0.5 ? Math.max(0, v - BRAKE * dt) : Math.max(-MAX_REVERSE, v - REVERSE_BRAKE * dt);
  } else if (input.gas) {
    v = v < top ? Math.min(top, v + accel * dt) : Math.max(top, v - 4 * dt);
  } else {
    v -= v * Math.min(1, 0.6 * dt);
    if (offroad) v -= v * Math.min(1, 1.2 * dt);
  }

  let heading = prev.heading;
  if (Math.abs(v) > 0.05 && input.steer !== 0) {
    const lowSpeed = Math.min(1, Math.abs(v) / 8);
    const highSpeedCut = 1 - 0.35 * Math.min(1, Math.abs(v) / tune.topSpeed);
    const grip = offroad ? 0.8 : 1;
    const direction = v >= 0 ? 1 : -1;
    heading += input.steer * tune.turnRate * lowSpeed * highSpeedCut * grip * dt * direction;
  }

  let x = prev.x + Math.cos(heading) * v * dt;
  let y = prev.y + Math.sin(heading) * v * dt;

  // A kerb-and-grass limit: the car can cross the kerb but not drive through the trees.
  const limit = track.halfWidth + 4.5;
  let hit = nearest(track, x, y, prev.index);
  if (Math.abs(hit.lateral) > limit) {
    const push = Math.sign(hit.lateral) * (Math.abs(hit.lateral) - limit);
    const hd = track.heading[hit.index];
    x -= -Math.sin(hd) * push;
    y -= Math.cos(hd) * push;
    v *= 0.7;
    hit = nearest(track, x, y, hit.index);
  }

  return {
    x,
    y,
    heading,
    v,
    index: hit.index,
    lateral: hit.lateral,
    metres: hit.metres,
    offroad: Math.abs(hit.lateral) > track.halfWidth,
  };
}
