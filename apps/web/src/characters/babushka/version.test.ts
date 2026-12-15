import { describe, expect, it } from 'vitest';
import { versionFor } from './version';

describe('which Babushka a scene shows', () => {
  it('uses the close-up in cutscenes', () => {
    expect(versionFor('cutscene')).toBe('closeup');
  });

  it('keeps the pixel sprite in the corner guide and on the map', () => {
    expect(versionFor('corner')).toBe('sprite');
    expect(versionFor('map')).toBe('sprite');
  });
});
