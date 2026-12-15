import type { Tuning } from './physics';

/**
 * Game feel for the kart race: a boost meter, speed bumps that lift the kart, screen shake
 * while boosting, speed streaks and small sparks or dust. Everything here is pure (no canvas,
 * no DOM) so the rules can be tested; render.ts draws the results.
 */

/** Boost multipliers applied to the car's tuning while boosting. */
export const BOOST_SPEED = 1.35;
export const BOOST_ACCEL = 1.3;
/** Meter change per second: a full bar lasts about three seconds of boosting. */
const BOOST_DRAIN = 1 / 3;
const BOOST_FILL = 0.12;

/** Speed bumps: half-width of the bump in metres and the height it lifts the kart. */
export const BUMP_HALF = 1.4;
export const BUMP_HEIGHT = 0.45;

export interface BoostStep {
  meter: number;
  active: boolean;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Boost needs the boost key or pad held, the gas held, and some meter left. */
export function stepBoost(meter: number, want: boolean, gas: boolean, dt: number): BoostStep {
  const m = clamp01(meter);
  if (want && gas && m > 0) {
    return { meter: Math.max(0, m - BOOST_DRAIN * dt), active: true };
  }
  return { meter: Math.min(1, m + BOOST_FILL * dt), active: false };
}

/** The car's tuning with boost applied. Returns the same object when not boosting. */
export function boostTune(t: Tuning, active: boolean): Tuning {
  if (!active) return t;
  return { ...t, topSpeed: t.topSpeed * BOOST_SPEED, accel: t.accel * BOOST_ACCEL };
}

/** Shortest signed distance from a to b on a loop of the given length. */
export function loopDelta(a: number, b: number, length: number): number {
  let d = (a - b) % length;
  if (d < -length / 2) d += length;
  if (d > length / 2) d -= length;
  return d;
}

/** How far the kart is lifted by the speed bump it is crossing, in metres (0 on flat road). */
export function hopHeight(metres: number, bumps: number[], length: number): number {
  let best = 0;
  for (const d of bumps) {
    const a = Math.abs(loopDelta(metres, d, length));
    if (a >= BUMP_HALF) continue;
    const lift = BUMP_HEIGHT * (0.5 + 0.5 * Math.cos((Math.PI * a) / BUMP_HALF));
    if (lift > best) best = lift;
  }
  return best;
}

/** Shake strength from 0 to 1: rises while boosting, settles quickly when not. */
export function stepShake(level: number, boosting: boolean, dt: number): number {
  const l = clamp01(level);
  return boosting ? Math.min(1, l + dt * 2.5) : Math.max(0, l - dt * 3);
}

/** A whole-pixel screen offset for the shake, in logical pixels, snapped to the art grid. */
export function shakeOffset(level: number, time: number, artPx: number): { x: number; y: number } {
  if (level <= 0) return { x: 0, y: 0 };
  const amp = level * 2 * artPx;
  return {
    x: Math.round((Math.sin(time * 53) * amp) / artPx) * artPx,
    y: Math.round((Math.cos(time * 67) * amp) / artPx) * artPx,
  };
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  col: string;
}

/** Adds n particles at (x, y). rand gives values in [0, 1) and can be swapped for tests. */
export function emitSparks(list: Spark[], x: number, y: number, n: number, cols: string[], rand: () => number = Math.random): void {
  for (let i = 0; i < n; i++) {
    const life = 0.25 + rand() * 0.35;
    list.push({
      x,
      y,
      vx: (rand() - 0.5) * 60,
      vy: -10 - rand() * 40,
      life,
      max: life,
      col: cols[Math.floor(rand() * cols.length) % cols.length],
    });
  }
}

/** Moves particles on and drops the ones that have expired. Mutates the list in place. */
export function stepSparks(list: Spark[], dt: number): void {
  let w = 0;
  for (let r = 0; r < list.length; r++) {
    const p = list[r];
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 90 * dt;
    list[w++] = p;
  }
  list.length = w;
}

export interface Streak {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Speed streaks for the boost: short lines that stream past at the edges of the screen.
 * Each streak is placed from a fixed seed and moved by time, so the pattern is repeatable.
 */
export function speedStreaks(W: number, H: number, time: number, count: number): Streak[] {
  const out: Streak[] = [];
  for (let i = 0; i < count; i++) {
    const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    const f = s - Math.floor(s);
    const s2 = Math.sin(i * 39.3468 + 11.135) * 43758.5453;
    const f2 = s2 - Math.floor(s2);
    const len = W * (0.06 + 0.08 * f2);
    const speed = W * (0.9 + 0.6 * f);
    const x = (f * W + time * speed) % (W + len);
    const y = H * (0.42 + 0.5 * f2);
    out.push({ x0: x, y0: y, x1: x - len, y1: y });
  }
  return out;
}

/**
 * Sideways bend of a tree at a point on its height, in art pixels.
 * 0 at the trunk foot (the trunk stays put), growing towards the crown.
 * `height` runs from 0 (foot) to 1 (top of the crown).
 */
export function swayOffset(time: number, phase: number, height: number): number {
  const h = Math.min(1, Math.max(0, height));
  return Math.sin(time * 1.6 + phase + h * 0.7) * 1.5 * h * h;
}

export interface Bird {
  /** across the sky, 0 at the left edge to 1 at the right */
  x: number;
  /** down the sky, 0 at the top to 1 at the bottom */
  y: number;
  /** 0 wings up, 1 wings down */
  wing: 0 | 1;
}

/** Where bird `index` of a small flock is, at `time` seconds. Birds drift left to right and wrap. */
export function birdFlight(time: number, index: number): Bird {
  const speed = 0.012 + (index % 3) * 0.005;
  const x = (((index * 0.37 + time * speed) % 1) + 1) % 1;
  const y = 0.1 + ((index * 0.173) % 1) * 0.16;
  const wing = (Math.floor(time * 3 + index) % 2 === 0 ? 0 : 1) as 0 | 1;
  return { x, y, wing };
}

/** How many birds fly in the sky. */
export const BIRD_COUNT = 5;
