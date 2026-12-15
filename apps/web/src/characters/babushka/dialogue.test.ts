import { describe, expect, it } from 'vitest';
import { createGuideBus, pickLine } from './index';
import { LINES, MOMENTS } from './lines';

const seq = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe('guide lines', () => {
  it('has at least one line for every moment, all short plain text', () => {
    for (const m of MOMENTS) {
      expect(LINES[m].length).toBeGreaterThan(0);
      for (const line of LINES[m]) {
        expect(line.trim()).toBe(line);
        expect(line.length).toBeGreaterThan(10);
        expect(line.length).toBeLessThanOrEqual(120);
        expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(line)).toBe(false);
      }
    }
  });

  it('gives the intro cutscene four lines', () => {
    expect(LINES.intro.length).toBe(4);
  });
});

describe('pickLine', () => {
  it('returns the first line with no previous pick', () => {
    const pick = pickLine('welcome', undefined, () => 0);
    expect(pick).toEqual({ index: 0, text: LINES.welcome[0] });
  });

  it('never repeats the previous line for the same moment', () => {
    const pool = LINES.tip.length;
    for (let last = 0; last < pool; last++) {
      for (const r of [0, 0.3, 0.6, 0.999]) {
        const pick = pickLine('tip', last, () => r);
        expect(pick.index).not.toBe(last);
        expect(pick.text).toBe(LINES.tip[pick.index]);
      }
    }
  });

  it('can reach every line other than the last one', () => {
    const seen = new Set<number>();
    const rolls = seq([0, 0.34, 0.67, 0.99]);
    for (let i = 0; i < 12; i++) seen.add(pickLine('welcome', 1, rolls).index);
    expect([...seen].sort()).toEqual([0, 2]);
  });

  it('clamps an out-of-range roll', () => {
    const pick = pickLine('finished', undefined, () => 1);
    expect(pick.index).toBeLessThan(LINES.finished.length);
  });
});

describe('guide bus', () => {
  it('starts empty and stores the line it says', () => {
    const bus = createGuideBus(() => 0);
    expect(bus.current()).toBeNull();
    const said = bus.say('encourage');
    expect(said.moment).toBe('encourage');
    expect(bus.current()).toEqual(said);
  });

  it('gives each new line a new id and tells subscribers', () => {
    const bus = createGuideBus(() => 0);
    let calls = 0;
    const off = bus.subscribe(() => calls++);
    const a = bus.say('tip');
    const b = bus.say('tip');
    expect(b.id).toBeGreaterThan(a.id);
    expect(calls).toBe(2);
    off();
    bus.say('tip');
    expect(calls).toBe(2);
  });

  it('clears the bubble and only notifies when something was showing', () => {
    const bus = createGuideBus(() => 0);
    let calls = 0;
    bus.subscribe(() => calls++);
    bus.clear();
    expect(calls).toBe(0);
    bus.say('warning');
    bus.clear();
    expect(bus.current()).toBeNull();
    expect(calls).toBe(2);
  });
});
