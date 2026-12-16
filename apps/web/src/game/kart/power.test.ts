import { describe, expect, it } from 'vitest';
import { PET_POWERS } from '@channel-green/shared';
import { powerTune, QUICK_START_ACCEL, QUICK_START_SECONDS } from './power';
import type { Tuning } from './physics';

const base: Tuning = { topSpeed: 30, accel: 10, turnRate: 2 };

describe('powerTune', () => {
  it('boosts acceleration for quick start in the first two seconds of a race', () => {
    const t = powerTune(base, 'quick-start', 'running', 0.5);
    expect(t.accel).toBeCloseTo(10 * QUICK_START_ACCEL);
    expect(t.topSpeed).toBe(base.topSpeed);
    expect(t.turnRate).toBe(base.turnRate);
  });

  it('stops after the window and does nothing during the countdown', () => {
    expect(powerTune(base, 'quick-start', 'running', QUICK_START_SECONDS)).toBe(base);
    expect(powerTune(base, 'quick-start', 'countdown', 0)).toBe(base);
    expect(powerTune(base, 'quick-start', 'finished', 1)).toBe(base);
  });

  it('leaves the tuning alone without a pet or for powers that are not wired', () => {
    expect(powerTune(base, null, 'running', 0)).toBe(base);
    expect(powerTune(base, 'steady-hands', 'running', 0)).toBe(base);
  });

  it('only wires the power the shared rules mark as wired', () => {
    const wired = PET_POWERS.filter((p) => p.wired).map((p) => p.id);
    expect(wired).toEqual(['quick-start']);
  });
});
