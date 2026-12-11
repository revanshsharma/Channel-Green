import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARS, carById } from './cars';
import { NO_INPUT, startState, stepCar, tuning } from './physics';
import { COUNTDOWN_SECONDS, formatLap, newRace, passProgress, tickRace } from './race';
import { closeKart, openKart, recordLap, kartStore, setCarIndex, setKartEnabled } from './store';
import { buildTrack, nearest } from './track';

describe('kart cars', () => {
  it('offers four to six original cars with unique ids and stats from 1 to 10', () => {
    expect(CARS.length).toBeGreaterThanOrEqual(4);
    expect(CARS.length).toBeLessThanOrEqual(6);
    expect(new Set(CARS.map((c) => c.id)).size).toBe(CARS.length);
    for (const c of CARS) {
      for (const v of [c.stats.speed, c.stats.handling, c.stats.accel]) {
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(10);
      }
      expect(c.sprite).toBe(`/kart/cars/${c.id}.png`);
    }
  });

  it('has a sprite sheet on disk for each car, eight 64 px frames wide', () => {
    for (const c of CARS) {
      const file = join(process.cwd(), 'public', c.sprite);
      expect(existsSync(file)).toBe(true);
      const ihdr = readFileSync(file).subarray(16, 24);
      expect(ihdr.readUInt32BE(0)).toBe(512);
      expect(ihdr.readUInt32BE(4)).toBe(64);
    }
  });

  it('finds a car by id', () => {
    expect(carById(CARS[0].id)?.name).toBe(CARS[0].name);
    expect(carById('no-such-car')).toBeUndefined();
  });

  it('gives different cars different stat profiles', () => {
    const profiles = new Set(CARS.map((c) => `${c.stats.speed}-${c.stats.handling}-${c.stats.accel}`));
    expect(profiles.size).toBeGreaterThan(1);
  });
});

describe('kart track', () => {
  const track = buildTrack();

  it('is a closed loop of evenly spaced points', () => {
    const n = track.points.length;
    expect(track.length).toBeGreaterThan(500);
    expect(track.spacing * n).toBeCloseTo(track.length, 6);
    for (let i = 0; i < n; i++) {
      const a = track.points[i];
      const b = track.points[(i + 1) % n];
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(track.spacing, 2);
    }
  });

  it('finds the centre line point with zero sideways offset', () => {
    const p = track.points[10];
    const hit = nearest(track, p.x, p.y);
    expect(hit.index).toBe(10);
    expect(Math.abs(hit.lateral)).toBeLessThan(1e-6);
  });

  it('reports sideways offset on the correct side', () => {
    const i = 20;
    const p = track.points[i];
    const hd = track.heading[i];
    // right of travel is (-sin, cos) in this map
    const rx = -Math.sin(hd);
    const ry = Math.cos(hd);
    const hit = nearest(track, p.x + rx * 3, p.y + ry * 3, i);
    expect(hit.lateral).toBeCloseTo(3, 3);
  });
});

describe('kart physics', () => {
  const track = buildTrack();
  const tune = tuning(CARS[0].stats);
  const dt = 1 / 60;

  it('speeds up with the gas and never exceeds the top speed', () => {
    let s = startState(track);
    for (let i = 0; i < 60 * 1.5; i++) s = stepCar(s, { gas: true, brake: false, steer: 0 }, tune, track, dt);
    expect(s.v).toBeGreaterThan(10);
    for (let i = 0; i < 60 * 10; i++) s = stepCar(s, { gas: true, brake: false, steer: 0 }, tune, track, dt);
    expect(s.v).toBeLessThanOrEqual(tune.topSpeed + 1e-9);
  });

  it('an automatic driver that steers back to the centre line finishes one lap on the road', () => {
    let s = startState(track);
    let race = newRace();
    let maxLat = 0;
    let finished = false;
    for (let i = 0; i < 60 * 400 && !finished; i++) {
      const herr = Math.atan2(Math.sin(track.heading[s.index] - s.heading), Math.cos(track.heading[s.index] - s.heading));
      const steer = Math.max(-1, Math.min(1, herr * 2 - s.lateral * 0.2));
      const input = race.phase === 'running' ? { gas: true, brake: s.v > 25 && Math.abs(herr) > 0.3, steer } : NO_INPUT;
      s = stepCar(s, input, tune, track, dt);
      tickRace(race, dt);
      passProgress(race, s.metres, track.length);
      maxLat = Math.max(maxLat, Math.abs(s.lateral));
      finished = race.phase === 'finished';
    }
    expect(finished).toBe(true);
    expect(maxLat).toBeLessThan(track.halfWidth + 4.5);
  });

  it('slows down when braking', () => {
    let s = startState(track);
    for (let i = 0; i < 60 * 5; i++) s = stepCar(s, { gas: true, brake: false, steer: 0 }, tune, track, dt);
    const before = s.v;
    for (let i = 0; i < 60; i++) s = stepCar(s, { gas: false, brake: true, steer: 0 }, tune, track, dt);
    expect(s.v).toBeLessThan(before);
  });

  it('does not turn while standing still', () => {
    const s0 = startState(track);
    const s1 = stepCar(s0, { gas: false, brake: false, steer: 1 }, tune, track, dt);
    expect(s1.heading).toBe(s0.heading);
  });

  it('turns when moving and steering', () => {
    let s = startState(track);
    for (let i = 0; i < 60 * 2; i++) s = stepCar(s, { gas: true, brake: false, steer: 0 }, tune, track, dt);
    const h0 = s.heading;
    for (let i = 0; i < 30; i++) s = stepCar(s, { gas: true, brake: false, steer: 1 }, tune, track, dt);
    expect(s.heading).not.toBeCloseTo(h0, 3);
  });

  it('keeps a straight drive on the road', () => {
    let s = startState(track);
    for (let i = 0; i < 60 * 3; i++) s = stepCar(s, { gas: true, brake: false, steer: 0 }, tune, track, dt);
    expect(Math.abs(s.lateral)).toBeLessThan(track.halfWidth);
  });

  it('stays still when nothing is pressed from rest', () => {
    const s0 = startState(track);
    const s1 = stepCar(s0, NO_INPUT, tune, track, dt);
    expect(s1.v).toBe(0);
  });
});

describe('kart race', () => {
  const L = 1000;

  it('counts down before the clock starts', () => {
    const r = newRace();
    tickRace(r, COUNTDOWN_SECONDS - 0.1);
    expect(r.phase).toBe('countdown');
    tickRace(r, 0.2);
    expect(r.phase).toBe('running');
  });

  it('finishes a lap through both checkpoints and the start line', () => {
    const r = newRace();
    tickRace(r, COUNTDOWN_SECONDS + 0.01);
    tickRace(r, 40);
    // first update sets the starting point
    passProgress(r, 0, L);
    for (const m of [100, 200, 300, 400, 500, 600, 700, 800, 900, 950, 30]) passProgress(r, m, L);
    expect(r.cp1).toBe(true);
    expect(r.cp2).toBe(true);
    expect(r.phase).toBe('finished');
    expect(r.lapTime).toBeCloseTo(40, 1);
  });

  it('ignores driving backwards', () => {
    const r = newRace();
    tickRace(r, COUNTDOWN_SECONDS + 0.01);
    passProgress(r, 0, L);
    for (const m of [400, 300, 200, 100, 30]) passProgress(r, m, L);
    expect(r.cp1).toBe(false);
    expect(r.phase).toBe('running');
  });

  it('does not finish without checkpoints', () => {
    const r = newRace();
    tickRace(r, COUNTDOWN_SECONDS + 0.01);
    passProgress(r, 0, L);
    for (const m of [100, 200, 300, 400, 950, 30]) passProgress(r, m, L);
    expect(r.phase).toBe('running');
  });

  it('formats lap times', () => {
    expect(formatLap(null)).toBe('--:--.--');
    expect(formatLap(62.5)).toBe('1:02.50');
    expect(formatLap(9.126)).toBe('0:09.13');
  });
});

describe('kart store', () => {
  it('turns the option on and off and closes the screen when off', () => {
    setKartEnabled(true);
    expect(kartStore.get().enabled).toBe(true);
    openKart();
    expect(kartStore.get().open).toBe(true);
    setKartEnabled(false);
    expect(kartStore.get().open).toBe(false);
    openKart();
    expect(kartStore.get().open).toBe(false);
  });

  it('wraps the car index in both directions', () => {
    setCarIndex(-1);
    expect(kartStore.get().carIndex).toBe(CARS.length - 1);
    setCarIndex(CARS.length);
    expect(kartStore.get().carIndex).toBe(0);
  });

  it('keeps the best lap only', () => {
    recordLap(70);
    recordLap(80);
    expect(kartStore.get().bestLap).toBe(70);
    recordLap(65);
    expect(kartStore.get().bestLap).toBe(65);
    closeKart();
    expect(kartStore.get().open).toBe(false);
  });
});
