import { describe, expect, it } from 'vitest';
import { BABUSHKA_COLOURS, BABUSHKA_H, BABUSHKA_POSES, BABUSHKA_W, renderBabushka } from './model';

const hexOf = (data: Uint8ClampedArray, i: number) => {
  const r = data[i].toString(16).padStart(2, '0');
  const g = data[i + 1].toString(16).padStart(2, '0');
  const b = data[i + 2].toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
};

const hexColours = new Set(Object.values(BABUSHKA_COLOURS).map((c) => c.toLowerCase()));

describe('Shotgun Babushka model', () => {
  it('draws every pose at the fixed size', () => {
    for (const pose of BABUSHKA_POSES) {
      const buf = renderBabushka(pose);
      expect(buf.w).toBe(BABUSHKA_W);
      expect(buf.h).toBe(BABUSHKA_H);
      expect(buf.data.length).toBe(BABUSHKA_W * BABUSHKA_H * 4);
    }
  });

  it('is deterministic for the same pose', () => {
    const a = renderBabushka('idle0').data;
    const b = renderBabushka('idle0').data;
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('gives the idle and walk frames different pixels', () => {
    const idle0 = Array.from(renderBabushka('idle0').data).join(',');
    const idle1 = Array.from(renderBabushka('idle1').data).join(',');
    const walk0 = Array.from(renderBabushka('walk0').data).join(',');
    const walk1 = Array.from(renderBabushka('walk1').data).join(',');
    expect(idle1).not.toBe(idle0);
    expect(walk0).not.toBe(walk1);
    expect(walk0).not.toBe(idle0);
  });

  it('only uses the palette colours, plus transparent pixels', () => {
    for (const pose of BABUSHKA_POSES) {
      const { data } = renderBabushka(pose);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        expect(data[i + 3]).toBe(255);
        expect(hexColours.has(hexOf(data, i))).toBe(true);
      }
    }
  });

  it('has a headscarf, a shopping tote and an ink outline', () => {
    const { data } = renderBabushka('idle0');
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] !== 0) seen.add(hexOf(data, i));
    }
    expect(seen.has(BABUSHKA_COLOURS.scarf)).toBe(true);
    expect(seen.has(BABUSHKA_COLOURS.bag)).toBe(true);
    expect(seen.has(BABUSHKA_COLOURS.ink)).toBe(true);
  });

  it('keeps the figure inside the frame with a clear margin on the sides', () => {
    const { data } = renderBabushka('walk0');
    let minX = BABUSHKA_W;
    let maxX = -1;
    for (let y = 0; y < BABUSHKA_H; y++) {
      for (let x = 0; x < BABUSHKA_W; x++) {
        if (data[(y * BABUSHKA_W + x) * 4 + 3] !== 0) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
        }
      }
    }
    expect(minX).toBeGreaterThan(0);
    expect(maxX).toBeLessThan(BABUSHKA_W - 1);
  });
});
