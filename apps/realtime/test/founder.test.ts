import { describe, expect, it } from 'vitest';
import { FounderSlots } from '../src/founder';

describe('FounderSlots', () => {
  it('numbers the first claims in order and stops at the cap', () => {
    const f = new FounderSlots(2);
    expect(f.claim('a')).toBe(1);
    expect(f.claim('b')).toBe(2);
    expect(f.claim('c')).toBeNull();
    expect(f.remaining).toBe(0);
  });

  it('gives the same account the same number when it claims again', () => {
    const f = new FounderSlots(3);
    expect(f.claim('a')).toBe(1);
    expect(f.claim('b')).toBe(2);
    expect(f.claim('a')).toBe(1);
    expect(f.remaining).toBe(1);
  });
});
