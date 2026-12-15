import { describe, expect, it } from 'vitest';
import { INTRO_SEEN_KEY, hasSeenIntro, markIntroSeen } from './index';

function memory() {
  const m = new Map<string, string>();
  return {
    map: m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe('intro seen flag', () => {
  it('is false until the intro is marked seen', () => {
    const store = memory();
    expect(hasSeenIntro(store)).toBe(false);
    markIntroSeen(store);
    expect(hasSeenIntro(store)).toBe(true);
    expect(store.map.get(INTRO_SEEN_KEY)).toBe('1');
  });

  it('shows the intro when storage is missing or throws', () => {
    expect(hasSeenIntro(null)).toBe(false);
    expect(() => markIntroSeen(null)).not.toThrow();
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(hasSeenIntro(broken)).toBe(false);
    expect(() => markIntroSeen(broken)).not.toThrow();
  });
});
