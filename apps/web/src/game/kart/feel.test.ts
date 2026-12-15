import { describe, expect, it } from 'vitest';
import { getTrack } from './track';
import { getStreet, nearWindow, stepActors, wireHeight, wireSpans, POLE_EVERY } from './street';
import {
  BIRD_COUNT,
  birdFlight,
  swayOffset,
  BOOST_ACCEL,
  BOOST_SPEED,
  BUMP_HEIGHT,
  boostTune,
  emitSparks,
  hopHeight,
  loopDelta,
  shakeOffset,
  speedStreaks,
  stepBoost,
  stepShake,
  stepSparks,
  type Spark,
} from './feel';
import { tuning } from './physics';
import { CARS } from './cars';

describe('boost meter', () => {
  it('drains only while wanted, gassed and charged', () => {
    const on = stepBoost(1, true, true, 1);
    expect(on.active).toBe(true);
    expect(on.meter).toBeCloseTo(1 - 1 / 3, 6);
    expect(stepBoost(1, false, true, 1).active).toBe(false);
    expect(stepBoost(1, true, false, 1).active).toBe(false);
    expect(stepBoost(0, true, true, 1).active).toBe(false);
  });

  it('refills when not boosting and never passes full or empty', () => {
    const idle = stepBoost(0.5, false, false, 1);
    expect(idle.meter).toBeCloseTo(0.62, 6);
    expect(stepBoost(0.99, false, false, 10).meter).toBe(1);
    expect(stepBoost(0.01, true, true, 10).meter).toBe(0);
  });

  it('a full bar lasts about three seconds', () => {
    let m = 1;
    let t = 0;
    while (stepBoost(m, true, true, 0.05).active && t < 10) {
      m = stepBoost(m, true, true, 0.05).meter;
      t += 0.05;
    }
    expect(t).toBeGreaterThan(2.8);
    expect(t).toBeLessThan(3.2);
  });
});

describe('boostTune', () => {
  const base = tuning(CARS[0].stats);
  it('returns the same tuning when not boosting', () => {
    expect(boostTune(base, false)).toBe(base);
  });
  it('scales top speed and acceleration when boosting', () => {
    const b = boostTune(base, true);
    expect(b.topSpeed).toBeCloseTo(base.topSpeed * BOOST_SPEED, 6);
    expect(b.accel).toBeCloseTo(base.accel * BOOST_ACCEL, 6);
    expect(base.topSpeed).toBe(tuning(CARS[0].stats).topSpeed);
  });
});

describe('loopDelta and bumps', () => {
  it('gives the shortest signed distance on a loop', () => {
    expect(loopDelta(10, 5, 100)).toBe(5);
    expect(loopDelta(5, 10, 100)).toBe(-5);
    expect(loopDelta(98, 2, 100)).toBeCloseTo(-4, 6);
    expect(loopDelta(2, 98, 100)).toBeCloseTo(4, 6);
  });

  it('lifts the kart only near a bump and never above the bump height', () => {
    const bumps = [50, 120];
    expect(hopHeight(0, bumps, 200)).toBe(0);
    for (let m = 0; m < 200; m += 0.1) {
      const h = hopHeight(m, bumps, 200);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(BUMP_HEIGHT + 1e-9);
    }
    expect(hopHeight(50, bumps, 200)).toBeCloseTo(BUMP_HEIGHT, 6);
  });
});

describe('shake', () => {
  it('rises while boosting and settles when not', () => {
    expect(stepShake(0, true, 0.1)).toBeGreaterThan(0);
    expect(stepShake(1, true, 1)).toBe(1);
    expect(stepShake(0.5, false, 1)).toBeLessThan(0.5);
    expect(stepShake(0, false, 1)).toBe(0);
  });

  it('gives a snapped offset that stays small and is zero at rest', () => {
    expect(shakeOffset(0, 1.3, 3)).toEqual({ x: 0, y: 0 });
    for (let t = 0; t < 5; t += 0.013) {
      const o = shakeOffset(1, t, 3);
      expect(Math.abs(o.x)).toBeLessThanOrEqual(6);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(6);
      expect(Math.abs(o.x % 3)).toBeCloseTo(0, 9);
      expect(Math.abs(o.y % 3)).toBeCloseTo(0, 9);
    }
  });
});

describe('sparks', () => {
  it('emits the requested count with a seeded random source and expires them', () => {
    const list: Spark[] = [];
    let k = 0;
    const seq = () => (k = (k + 0.37) % 1);
    emitSparks(list, 10, 20, 6, ['#fff', '#f00'], seq);
    expect(list).toHaveLength(6);
    expect(list.every((p) => p.x === 10 && p.y === 20)).toBe(true);
    stepSparks(list, 0.1);
    expect(list.length).toBeLessThanOrEqual(6);
    stepSparks(list, 5);
    expect(list).toHaveLength(0);
  });
});

describe('speedStreaks', () => {
  it('keeps every streak on screen and returns the requested count', () => {
    for (const t of [0, 0.3, 1.7, 42.5]) {
      const s = speedStreaks(800, 500, t, 12);
      expect(s).toHaveLength(12);
      for (const k of s) {
        expect(k.x0).toBeGreaterThanOrEqual(0);
        // streaks enter from just off the right edge, so x0 may sit up to one streak length past W
        expect(k.x0).toBeLessThanOrEqual(800 * 1.15);
        expect(k.y0).toBeGreaterThanOrEqual(0);
        expect(k.y0).toBeLessThanOrEqual(500);
      }
    }
  });
});

describe('street', () => {
  const track = getTrack();
  it('is the same on every call for the same track', () => {
    const a = getStreet(track);
    expect(getStreet(track)).toBe(a);
    expect(JSON.stringify(getStreet(track).crossings)).toBe(JSON.stringify(a.crossings));
  });

  it('places fixed features within the loop length', () => {
    const s = getStreet(track);
    const L = track.length;
    for (const d of [...s.crossings, ...s.bumps, s.lake.d0, s.lake.d1, s.pump.d, s.busStop.d]) {
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(L);
    }
    for (const a of s.actors) expect(a.d).toBeGreaterThanOrEqual(0);
    expect(s.hoardings.length).toBeGreaterThan(0);
  });

  it('keeps the start line clear of crossings and bumps', () => {
    const s = getStreet(track);
    const L = track.length;
    for (const d of [...s.crossings, ...s.bumps]) {
      const from = Math.min(d, L - d);
      expect(from).toBeGreaterThan(5);
    }
  });

  it('moves travelling actors and wraps them around the loop', () => {
    const actors = [{ kind: 'scooter' as const, d: 1, lat: 0, speed: -4, color: '#000', seed: 1 }];
    stepActors(actors, 100, 1);
    expect(actors[0].d).toBeCloseTo(97, 6);
    const parked = [{ kind: 'bus' as const, d: 30, lat: 0, speed: 0, color: '#000', seed: 2 }];
    stepActors(parked, 100, 5);
    expect(parked[0].d).toBe(30);
  });

  it('runs one bus the other way along the far kerb', () => {
    const s = getStreet(track);
    const buses = s.actors.filter((a) => a.kind === 'bus');
    expect(buses.length).toBe(1);
    const bus = buses[0];
    expect(Math.abs(bus.lat)).toBeGreaterThan(track.halfWidth + track.kerb);
    expect(Math.sign(bus.speed)).toBe(-Math.sign(s.actors.find((a) => a.kind === 'scooter')!.speed));
    expect(bus.d).toBeGreaterThanOrEqual(0);
    expect(bus.d).toBeLessThan(track.length);
  });

  it('sags wires in the middle and builds spans between poles', () => {
    expect(wireHeight(0)).toBeGreaterThan(wireHeight(0.5));
    const s = getStreet(track);
    const spans = wireSpans(s);
    expect(spans.length).toBeGreaterThan(0);
    for (const sp of spans) expect(sp.b.d - sp.a.d).toBeLessThanOrEqual(POLE_EVERY + 2 + 1e-9 + 1000);
  });

  it('nearWindow keeps things just around the player', () => {
    expect(nearWindow(100, 100, 1000, 20, 150)).toBe(true);
    expect(nearWindow(200, 100, 1000, 20, 150)).toBe(true);
    expect(nearWindow(500, 100, 1000, 20, 150)).toBe(false);
    expect(nearWindow(70, 100, 1000, 20, 150)).toBe(false);
  });
});

describe('tree sway and birds', () => {
  it('keeps the trunk foot still and bends the crown more than the middle', () => {
    for (const t of [0, 1.3, 7.9]) {
      expect(swayOffset(t, 2, 0)).toBeCloseTo(0, 9);
      expect(Math.abs(swayOffset(t, 2, 1))).toBeLessThanOrEqual(1.5 + 1e-9);
    }
    let mid = 0;
    let top = 0;
    for (let t = 0; t < 20; t += 0.05) {
      mid = Math.max(mid, Math.abs(swayOffset(t, 0, 0.5)));
      top = Math.max(top, Math.abs(swayOffset(t, 0, 1)));
    }
    expect(top).toBeGreaterThan(mid);
    expect(top).toBeGreaterThan(0.5);
  });

  it('moves the sway over time and differs between trees', () => {
    expect(swayOffset(0, 0, 1)).not.toBeCloseTo(swayOffset(0.6, 0, 1), 3);
    expect(swayOffset(1, 0, 1)).not.toBeCloseTo(swayOffset(1, 2, 1), 3);
  });

  it('flies a small flock across the sky, inside the frame, and wraps around', () => {
    expect(BIRD_COUNT).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < BIRD_COUNT; i++) {
      for (const t of [0, 4, 90, 333.3]) {
        const b = birdFlight(t, i);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x).toBeLessThan(1);
        expect(b.y).toBeGreaterThan(0);
        expect(b.y).toBeLessThan(0.3);
        expect([0, 1]).toContain(b.wing);
      }
      expect(birdFlight(0, i).x).not.toBeCloseTo(birdFlight(1, i).x, 3);
    }
    const before = birdFlight(10, 0).x;
    const later = birdFlight(10.01, 0).x;
    expect(later).toBeGreaterThan(before);
  });
});

