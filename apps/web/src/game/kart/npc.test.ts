import { describe, expect, it } from 'vitest';
import { AI_NAMES, AI_PAINTS, makeNpcs, pickField, seededRandom } from './npc';
import { CARS, SPORTSCAR_IDS, carById } from './cars';
import { getTrack } from './track';

const SPORTS = SPORTSCAR_IDS.map((id) => carById(id)).filter((c) => c !== undefined);

describe('seededRandom', () => {
  it('gives the same numbers for the same seed, each in [0, 1)', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    for (let i = 0; i < 50; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('pickField', () => {
  it('returns the requested count, every car from the pool, with a paint and a name from the lists', () => {
    const field = pickField(SPORTS, 8, seededRandom(3));
    expect(field).toHaveLength(8);
    for (const c of field) {
      expect(SPORTS.map((s) => s.id)).toContain(c.id);
      expect(AI_PAINTS).toContain(c.paint);
      const [stem, num] = c.name.split(' ');
      expect(AI_NAMES).toContain(stem);
      expect(Number(num)).toBeGreaterThanOrEqual(1);
      expect(Number(num)).toBeLessThanOrEqual(99);
    }
  });

  it('is the same for the same seed and differs between seeds', () => {
    const a = pickField(SPORTS, 6, seededRandom(11)).map((c) => `${c.id}|${c.paint}|${c.name}`);
    const b = pickField(SPORTS, 6, seededRandom(11)).map((c) => `${c.id}|${c.paint}|${c.name}`);
    const c = pickField(SPORTS, 6, seededRandom(12)).map((x) => `${x.id}|${x.paint}|${x.name}`);
    expect(a).toEqual(b);
    expect(c).not.toEqual(a);
  });

  it('spreads picks over the whole sportscar set and the paint list across many races', () => {
    const field = pickField(SPORTS, 300, seededRandom(99));
    expect(new Set(field.map((c) => c.id)).size).toBe(SPORTS.length);
    expect(new Set(field.map((c) => c.paint)).size).toBeGreaterThan(AI_PAINTS.length / 2);
  });

  it('returns nothing from an empty pool and does not change the pool cars', () => {
    expect(pickField([], 4, seededRandom(1))).toEqual([]);
    const before = JSON.stringify(SPORTS);
    pickField(SPORTS, 5, seededRandom(2));
    expect(JSON.stringify(SPORTS)).toBe(before);
  });
});

describe('makeNpcs with a random field', () => {
  it('places the requested number of AI karts from the sportscar pool', () => {
    const track = getTrack();
    const npcs = makeNpcs(track, SPORTS, 5, seededRandom(4));
    expect(npcs).toHaveLength(5);
    for (const n of npcs) expect(SPORTS.map((s) => s.id)).toContain(n.car.id);
  });

  it('keeps the garage list unchanged and still works with the full garage', () => {
    const track = getTrack();
    expect(makeNpcs(track, CARS, 3, seededRandom(5))).toHaveLength(3);
    expect(CARS).toHaveLength(6);
  });
});
