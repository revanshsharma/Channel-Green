import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARS, carById } from './cars';
import { NO_INPUT, startState, stepCar, tuning } from './physics';
import { COUNTDOWN_SECONDS, formatLap, newRace, passProgress, tickRace } from './race';
import { makeNpcs, NPC_LANES, stepNpcs } from './npc';
import { engineLevel, engineRate, isHardTurn, shakeKnocks, SKID_COOLDOWN } from './sound';
import { BARE, CAN_COLOURS, GRAFFITI_SHAPES, GRAFFITI_WHITE, SPRAY_RADIUS, TAG_FONT, TAG_WORDS, WALL_COLS, WALL_ROWS, cellAt, clearWall, currentWall, graffitiPieces, newWall, paintedCount, pickColour, stepColour, sprayCells, validColour, wallLayout } from './paintyard';
import { PAINT_COLORS } from '@channel-green/shared';
import { closeKart, openKart, recordLap, kartStore, setCarIndex, setKartEnabled, setKartMuted } from './store';
import { START_CLEAR, buildTrack, nearest, nearStart, type Prop } from './track';
import { BUILDING_VARIANTS, buildingVariant } from './buildings';
import { PINE_VARIANTS, TREE_VARIANTS, treeVariant } from './trees';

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

  it('has an eight-frame PNG sheet on disk for each car, eight 64 px frames side by side', () => {
    for (const c of CARS) {
      const file = join(process.cwd(), 'public', c.sprite);
      expect(existsSync(file)).toBe(true);
      const head = readFileSync(file).subarray(0, 24);
      expect(head.subarray(1, 4).toString('ascii')).toBe('PNG');
      const w = head.readUInt32BE(16);
      const h = head.readUInt32BE(20);
      expect(w).toBe(8 * 64);
      expect(h).toBe(64);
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

  it('runs three laps, counting each and keeping the best lap', () => {
    const r = newRace(3);
    expect(r.laps).toBe(3);
    tickRace(r, COUNTDOWN_SECONDS + 0.01);
    passProgress(r, 0, L);
    const lapTimes = [30, 25, 28];
    lapTimes.forEach((t, i) => {
      tickRace(r, t);
      for (const m of [100, 250, 330, 400, 500, 620, 660, 700, 800, 900, 950, 30]) passProgress(r, m, L);
      if (i < 2) {
        expect(r.phase).toBe('running');
        expect(r.lap).toBe(i + 2);
      }
    });
    expect(r.phase).toBe('finished');
    expect(r.bestLap).toBeCloseTo(25, 1);
    expect(r.lapTime).toBeCloseTo(83, 1);
  });

  it('keeps one lap as the default', () => {
    const r = newRace();
    expect(r.laps).toBe(1);
    expect(r.lap).toBe(1);
    expect(r.bestLap).toBeNull();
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

describe('kart npcs', () => {
  const track = buildTrack();

  it('starts the NPC karts on the track, in the two lanes', () => {
    const npcs = makeNpcs(track, CARS, 3);
    expect(npcs.length).toBe(3);
    for (const n of npcs) {
      expect(n.metres).toBeGreaterThanOrEqual(0);
      expect(n.metres).toBeLessThan(track.length);
      expect(NPC_LANES).toContain(n.lane);
      const near = nearest(track, n.x, n.y, 0);
      expect(Math.abs(near.lateral - n.lane)).toBeLessThan(0.5);
    }
  });

  it('moves forward along the track and wraps at the lap length', () => {
    const [npc] = makeNpcs(track, CARS, 1);
    npc.metres = track.length - 1;
    const x0 = npc.x;
    const y0 = npc.y;
    stepNpcs([npc], track, 0.5);
    expect(npc.metres).toBeGreaterThanOrEqual(0);
    expect(npc.metres).toBeLessThan(track.length);
    expect(npc.metres).toBeCloseTo((track.length - 1 + npc.speed * 0.5) % track.length, 6);
    expect(npc.x !== x0 || npc.y !== y0).toBe(true);
  });

  it('keeps each NPC on its own lane while it drives', () => {
    const npcs = makeNpcs(track, CARS, 2);
    for (let i = 0; i < 200; i++) stepNpcs(npcs, track, 0.1);
    for (const n of npcs) {
      const near = nearest(track, n.x, n.y, 0);
      expect(Math.abs(near.lateral - n.lane)).toBeLessThan(0.5);
    }
  });
});

describe('kart sound helpers', () => {
  it('raises the engine pitch with speed, never below or above its range', () => {
    expect(engineRate(0)).toBeCloseTo(0.55, 6);
    expect(engineRate(1)).toBeCloseTo(1.6, 6);
    expect(engineRate(2)).toBeCloseTo(1.6, 6);
    expect(engineRate(0.5)).toBeGreaterThan(engineRate(0.2));
  });

  it('plays the engine louder with the gas pressed and with speed', () => {
    expect(engineLevel(0.5, true)).toBeGreaterThan(engineLevel(0.5, false));
    expect(engineLevel(1, true)).toBeGreaterThan(engineLevel(0, true));
    expect(engineLevel(-1, true)).toBeGreaterThanOrEqual(0);
  });

  it('squeals only on a full lock at a fair pace', () => {
    expect(isHardTurn(1, 15)).toBe(true);
    expect(isHardTurn(-1, 15)).toBe(true);
    expect(isHardTurn(0.5, 15)).toBe(false);
    expect(isHardTurn(1, 3)).toBe(false);
    expect(SKID_COOLDOWN).toBeGreaterThan(0);
  });

  it('remembers the mute choice', () => {
    setKartMuted(true);
    expect(kartStore.get().muted).toBe(true);
    setKartMuted(false);
    expect(kartStore.get().muted).toBe(false);
  });
});

describe('kart paint yard', () => {
  it('has five can colours, each a named hex colour from the town palette', () => {
    expect(CAN_COLOURS.length).toBe(5);
    for (const c of CAN_COLOURS) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.hex).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
    expect(new Set(CAN_COLOURS.map((c) => c.hex)).size).toBe(5);
  });

  it('accepts only colours on the can and wraps the colour picker at both ends', () => {
    expect(validColour(0)).toBe(true);
    expect(validColour(4)).toBe(true);
    expect(validColour(5)).toBe(false);
    expect(validColour(-1)).toBe(false);
    expect(validColour(1.5)).toBe(false);
    expect(stepColour(4, 1)).toBe(0);
    expect(stepColour(0, -1)).toBe(4);
    expect(stepColour(2, 1)).toBe(3);
    expect(pickColour(2, 3)).toBe(3);
    expect(pickColour(2, 9)).toBe(2);
  });

  it('lays the wall inside the view, on the pixel grid, with every cell reachable by a point', () => {
    for (const [W, H] of [
      [800, 600],
      [390, 844],
      [1920, 1080],
    ]) {
      const L = wallLayout(W, H, 3);
      expect(L.cols).toBe(WALL_COLS);
      expect(L.rows).toBe(WALL_ROWS);
      expect(L.x0 % 3).toBe(0);
      expect(L.y0 % 3).toBe(0);
      expect(L.x0).toBeGreaterThanOrEqual(0);
      expect(L.x0 + L.cell * L.cols).toBeLessThanOrEqual(W);
      expect(L.y0 + L.cell * L.rows).toBeLessThanOrEqual(H);
      const hit = cellAt(L, L.x0 + L.cell * 3 + 1, L.y0 + L.cell * 5 + 1);
      expect(hit).toEqual({ col: 3, row: 5 });
      expect(cellAt(L, L.x0 - 1, L.y0 + 1)).toBeNull();
      expect(cellAt(L, L.x0 + L.cell * L.cols, L.y0 + 1)).toBeNull();
    }
  });

  it('sprays a solid middle and a speckled edge, and counts the cells it changes', () => {
    const w = newWall();
    expect(paintedCount(w)).toBe(0);
    const changed = sprayCells(w, 10, 10, 1, SPRAY_RADIUS, () => 0);
    expect(changed).toBeGreaterThan(0);
    expect(w[10 * WALL_COLS + 10]).toBe(1);
    expect(paintedCount(w)).toBe(changed);
    // a random value of 0.99 never skips an outer cell (full disc); 0 skips them all (solid core only)
    const dense = newWall();
    const denseCount = sprayCells(dense, 10, 10, 1, SPRAY_RADIUS, () => 0.99);
    const sparse = newWall();
    const sparseCount = sprayCells(sparse, 10, 10, 1, SPRAY_RADIUS, () => 0);
    expect(sparseCount).toBeLessThan(denseCount);
    expect(sparseCount).toBeGreaterThan(0);
    // spraying the same colour again changes nothing
    expect(sprayCells(w, 10, 10, 1, SPRAY_RADIUS, () => 0)).toBe(0);
  });

  it('keeps spray inside the wall at the corners and ignores colours not on the can', () => {
    const w = newWall();
    sprayCells(w, 0, 0, 2, SPRAY_RADIUS, () => 0);
    sprayCells(w, WALL_COLS - 1, WALL_ROWS - 1, 3, SPRAY_RADIUS, () => 0);
    expect(w[0]).toBe(2);
    expect(w[WALL_ROWS * WALL_COLS - 1]).toBe(3);
    expect(sprayCells(w, 5, 5, 7, SPRAY_RADIUS, () => 0)).toBe(0);
    expect(w[5 * WALL_COLS + 5]).toBe(BARE);
  });

  it('clears the wall back to bare concrete', () => {
    const w = currentWall();
    sprayCells(w, 4, 4, 0, SPRAY_RADIUS, () => 0);
    expect(paintedCount(w)).toBeGreaterThan(0);
    clearWall();
    expect(paintedCount(currentWall())).toBe(0);
  });
});

describe('kart spray can rattle', () => {
  it('makes ten to fourteen knocks, in order, all within half a second, with gains between 0 and 1', () => {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const knocks = shakeKnocks(() => r);
      expect(knocks.length).toBeGreaterThanOrEqual(10);
      expect(knocks.length).toBeLessThanOrEqual(14);
      for (let i = 1; i < knocks.length; i++) expect(knocks[i].at).toBeGreaterThan(knocks[i - 1].at);
      expect(knocks[knocks.length - 1].at).toBeLessThan(0.5);
      for (const k of knocks) {
        expect(k.gain).toBeGreaterThan(0);
        expect(k.gain).toBeLessThanOrEqual(1);
      }
    }
  });

  it('makes the last knocks softer than the first', () => {
    const knocks = shakeKnocks(() => 0.5);
    expect(knocks[knocks.length - 1].gain).toBeLessThan(knocks[0].gain);
  });
});

describe('kart graffiti wall', () => {
  it('places the same old graffiti every time: fourteen shapes and one tag per word', () => {
    const a = graffitiPieces();
    expect(JSON.stringify(a)).toBe(JSON.stringify(graffitiPieces()));
    expect(a.filter((p) => p.kind === 'shape').length).toBe(14);
    expect(a.filter((p) => p.kind === 'tag').length).toBe(TAG_WORDS.length);
  });

  it('keeps every piece on the wall with valid shape and paint indexes', () => {
    for (const p of graffitiPieces()) {
      expect(p.u).toBeGreaterThanOrEqual(0);
      expect(p.u).toBeLessThan(1);
      expect(p.v).toBeGreaterThanOrEqual(0);
      expect(p.v).toBeLessThan(1);
      const paintOk = p.paint === GRAFFITI_WHITE || (p.paint >= 0 && p.paint < PAINT_COLORS.length);
      expect(paintOk).toBe(true);
      if (p.kind === 'shape') expect(p.shape >= 0 && p.shape < GRAFFITI_SHAPES.length).toBe(true);
    }
  });

  it('has a letter for every letter in the tag words, each five rows of three', () => {
    for (const word of TAG_WORDS) {
      for (const ch of word) {
        const rows = TAG_FONT[ch];
        expect(rows).toBeDefined();
        expect(rows.length).toBe(5);
        for (const r of rows) expect(r).toMatch(/^[01]{3}$/);
      }
    }
  });

  it('has a graffiti PNG on disk for each shape, the size the table says', () => {
    for (const s of GRAFFITI_SHAPES) {
      const file = join(process.cwd(), 'public', 'kart', 'graffiti', `${s.id}.png`);
      expect(existsSync(file)).toBe(true);
      const head = readFileSync(file).subarray(0, 24);
      expect(head.subarray(1, 4).toString('ascii')).toBe('PNG');
      expect(head.readUInt32BE(16)).toBe(s.w);
      expect(head.readUInt32BE(20)).toBe(s.h);
    }
  });
});

describe('kart buildings', () => {
  it('maps every block seed to one of the pixel facade variants, stable and in range', () => {
    const seen = new Set<number>();
    for (let seed = -20; seed <= 40; seed++) {
      const v = buildingVariant(seed);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(BUILDING_VARIANTS);
      expect(buildingVariant(seed)).toBe(v);
      seen.add(v);
    }
    expect(seen.size).toBe(BUILDING_VARIANTS);
  });

  it('ships a facade and a plan picture for every variant', () => {
    const dir = join(process.cwd(), 'public', 'kart', 'buildings');
    for (let v = 1; v <= BUILDING_VARIANTS; v++) {
      for (const view of ['front', 'top']) {
        expect(existsSync(join(dir, `b${v}-${view}.png`))).toBe(true);
      }
    }
  });
});

describe('kart trees', () => {
  it('maps pines to the pine variants and blossom trees to the blossom variants, stable across seeds', () => {
    for (let seed = -20; seed <= 40; seed++) {
      const pine = treeVariant(false, seed);
      const blossom = treeVariant(true, seed);
      expect(pine).toBeGreaterThanOrEqual(0);
      expect(pine).toBeLessThan(PINE_VARIANTS);
      expect(blossom).toBeGreaterThanOrEqual(PINE_VARIANTS);
      expect(blossom).toBeLessThan(TREE_VARIANTS);
      expect(treeVariant(false, seed)).toBe(pine);
      expect(treeVariant(true, seed)).toBe(blossom);
    }
  });

  it('ships a side and a plan picture for every tree variant, at the size the renderer expects', () => {
    const dir = join(process.cwd(), 'public', 'kart', 'trees');
    const sizes: Record<string, [number, number]> = { side: [40, 52], top: [34, 34] };
    for (let v = 1; v <= TREE_VARIANTS; v++) {
      for (const view of ['side', 'top']) {
        const file = join(dir, `tree${v}-${view}.png`);
        expect(existsSync(file)).toBe(true);
        const head = readFileSync(file).subarray(0, 24);
        expect(head.subarray(1, 4).toString('ascii')).toBe('PNG');
        expect(head.readUInt32BE(16)).toBe(sizes[view][0]);
        expect(head.readUInt32BE(20)).toBe(sizes[view][1]);
      }
    }
  });
});

describe('kart town density', () => {
  const track = buildTrack();
  const scenery = track.props.filter((p) => p.kind !== 'lamp');
  const trees = track.props.filter((p) => p.kind === 'tree' || p.kind === 'blossom');
  const blocks = track.props.filter((p) => p.kind === 'building');
  // counts of the town before the last density step: 358 trees and 185 blocks
  const BEFORE_TREES = 358;
  const BEFORE_BLOCKS = 185;

  it('has about half again as many trees and more blocks than before', () => {
    expect(trees.length).toBeGreaterThan(BEFORE_TREES * 1.4);
    expect(blocks.length).toBeGreaterThan(BEFORE_BLOCKS * 1.25);
  });

  it('never stacks two blocks on the same side of the road', () => {
    // blocks in one row sit on the same side and distance from the road, so each pair must clear its neighbour
    const rows = new Map<string, Prop[]>();
    for (const b of blocks) {
      const key = `${Math.sign(b.lat)}:${Math.abs(b.lat) < 30 ? 'inner' : 'outer'}`;
      rows.set(key, [...(rows.get(key) ?? []), b]);
    }
    for (const row of rows.values()) {
      const sorted = [...row].sort((a, b) => a.d - b.d);
      for (let i = 0; i < sorted.length - 1; i++) {
        const gap = sorted[i + 1].d - sorted[i].d;
        expect(gap).toBeGreaterThanOrEqual((sorted[i].w + sorted[i + 1].w) / 2);
      }
    }
  });

  it('keeps about a third of the trees as cherry blossoms', () => {
    const blossom = track.props.filter((p) => p.kind === 'blossom').length;
    const share = blossom / trees.length;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.42);
  });

  it('keeps every tree and block off the road: its picture clears the asphalt and kerb', () => {
    for (const p of scenery) {
      // a tree picture is 1.6 times its canopy radius to each side; a block footprint is 3.5 m to each side
      const reach = p.kind === 'building' ? 3.5 : 1.6 * p.w;
      expect(Math.abs(p.lat) - reach).toBeGreaterThanOrEqual(track.halfWidth);
    }
  });

  it('keeps trees and blocks out of the start and finish area', () => {
    for (const p of scenery) {
      expect(nearStart(p.d, track.length)).toBe(false);
      const m = ((p.d % track.length) + track.length) % track.length;
      expect(Math.min(m, track.length - m)).toBeGreaterThanOrEqual(START_CLEAR);
    }
  });

  it('lays out the same trees and blocks on every run, from the same seed', () => {
    const again = buildTrack();
    expect(again.props).toEqual(track.props);
    expect(again.length).toBe(track.length);
  });
});
