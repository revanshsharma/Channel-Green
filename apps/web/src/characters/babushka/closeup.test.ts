import { describe, expect, it } from 'vitest';
import { CLOSEUP_COLOURS, CLOSEUP_H, CLOSEUP_W, renderBabushkaCloseup } from './closeup';

const hexOf = (data: Uint8ClampedArray, i: number) =>
  `#${data[i].toString(16).padStart(2, '0')}${data[i + 1].toString(16).padStart(2, '0')}${data[i + 2].toString(16).padStart(2, '0')}`;

/** The colours used by opaque pixels, lower case. */
function coloursIn(data: Uint8ClampedArray): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 255) seen.add(hexOf(data, i));
  return seen;
}

/** Lighting scales each surface by one of four bands, so a palette colour shows up lit at one of these levels. */
const LIGHT_BANDS = [0.62, 0.8, 0.93, 1.06];

/** True when a palette colour appears in the image, at any light band (within a small tolerance). */
function hasPaletteColour(colours: Set<string>, hex: string): boolean {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return [...colours].some((c) => {
    const got = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    return LIGHT_BANDS.some((f) => rgb.every((v, k) => Math.abs(Math.min(255, v * f) - got[k]) <= 2));
  });
}

describe('Shotgun Babushka close-up', () => {
  it('draws at the fixed close-up size', () => {
    const buf = renderBabushkaCloseup();
    expect(buf.w).toBe(CLOSEUP_W);
    expect(buf.h).toBe(CLOSEUP_H);
    expect(buf.data.length).toBe(CLOSEUP_W * CLOSEUP_H * 4);
  });

  it('is deterministic, and the cached frame matches a fresh one', () => {
    const a = renderBabushkaCloseup().data;
    const b = renderBabushkaCloseup().data;
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('leaves the background transparent and fills the head and body', () => {
    const { data } = renderBabushkaCloseup();
    const at = (x: number, y: number) => (y * CLOSEUP_W + x) * 4;
    expect(data[at(0, 0) + 3]).toBe(0);
    expect(data[at(CLOSEUP_W - 1, 0) + 3]).toBe(0);
    expect(data[at(48, 30) + 3]).toBe(255); // the face
    expect(data[at(48, CLOSEUP_H - 4) + 3]).toBe(255); // the cardigan at the bottom edge
  });

  it('shows the headscarf, the cardigan, skin and the shopping bag', () => {
    const colours = coloursIn(renderBabushkaCloseup().data);
    for (const key of ['scarf', 'scarfDot', 'skin', 'cardi', 'bag'] as const) {
      expect(hasPaletteColour(colours, CLOSEUP_COLOURS[key]), key).toBe(true);
    }
    // the outline is not lit, so it is an exact colour
    expect(colours.has(CLOSEUP_COLOURS.ink.toLowerCase())).toBe(true);
  });

  it('opens the mouth in the talking frame, and only the mouth changes', () => {
    const closed = renderBabushkaCloseup({ mouthOpen: false }).data;
    const open = renderBabushkaCloseup({ mouthOpen: true }).data;
    expect(hasPaletteColour(coloursIn(open), CLOSEUP_COLOURS.mouthInside)).toBe(true);
    expect(hasPaletteColour(coloursIn(closed), CLOSEUP_COLOURS.mouthInside)).toBe(false);
    let changed = 0;
    for (let i = 0; i < closed.length; i += 4) if (hexOf(closed, i) !== hexOf(open, i)) changed++;
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThan(CLOSEUP_W * CLOSEUP_H * 0.05);
  });
});
