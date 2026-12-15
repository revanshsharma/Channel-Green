import { describe, expect, it } from 'vitest';
import { INTRO_BEATS, beatAt, beatDuration, beatStart, totalDuration, typedLength, type Beat } from './index';
import { BEAT_HOLD_MS, TYPE_MS_PER_CHAR } from './cutscene';

const beats: Beat[] = [
  { text: 'abcd', holdMs: 100 },
  { text: 'xy', holdMs: 50 },
];

describe('cutscene timing', () => {
  it('adds the typing time and the hold for each beat', () => {
    expect(beatDuration(beats[0])).toBe(4 * TYPE_MS_PER_CHAR + 100);
    expect(beatDuration(beats[1])).toBe(2 * TYPE_MS_PER_CHAR + 50);
    expect(totalDuration(beats)).toBe(beatDuration(beats[0]) + beatDuration(beats[1]));
  });

  it('starts on the first beat and moves on at the boundary', () => {
    const first = beatDuration(beats[0]);
    expect(beatAt(beats, 0)).toMatchObject({ index: 0, into: 0, done: false });
    expect(beatAt(beats, first - 1)).toMatchObject({ index: 0, done: false });
    expect(beatAt(beats, first)).toMatchObject({ index: 1, into: 0, done: false });
  });

  it('is done once every beat has finished, and stays done', () => {
    const total = totalDuration(beats);
    expect(beatAt(beats, total - 1).done).toBe(false);
    const end = beatAt(beats, total);
    expect(end.done).toBe(true);
    expect(end.index).toBe(beats.length - 1);
    expect(beatAt(beats, total * 10).done).toBe(true);
  });

  it('treats negative time as the start', () => {
    expect(beatAt(beats, -500)).toMatchObject({ index: 0, into: 0, done: false });
  });

  it('is done straight away with no beats', () => {
    expect(beatAt([], 0).done).toBe(true);
  });

  it('types the text one character at a time and stops at the end', () => {
    expect(typedLength('hello', 0)).toBe(0);
    expect(typedLength('hello', TYPE_MS_PER_CHAR)).toBe(1);
    expect(typedLength('hello', TYPE_MS_PER_CHAR * 3 + 5)).toBe(3);
    expect(typedLength('hello', 10_000)).toBe(5);
    expect(typedLength('hello', -10)).toBe(0);
  });

  it('gives the intro a sensible length (under 30 seconds, every beat held)', () => {
    expect(INTRO_BEATS.length).toBe(4);
    for (const b of INTRO_BEATS) expect(b.holdMs).toBe(BEAT_HOLD_MS);
    expect(totalDuration(INTRO_BEATS)).toBeLessThan(30_000);
    expect(totalDuration(INTRO_BEATS)).toBeGreaterThan(8_000);
  });
});

describe('beatStart', () => {
  it('gives the start time of each beat', () => {
    expect(beatStart(beats, 0)).toBe(0);
    expect(beatStart(beats, 1)).toBe(beatDuration(beats[0]));
    expect(beatStart(beats, 2)).toBe(totalDuration(beats));
    expect(beatStart(beats, 9)).toBe(totalDuration(beats));
  });
});
