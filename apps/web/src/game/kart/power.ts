import type { Tuning } from './physics';
import type { Phase } from './race';

/** How long the quick-start power helps, counted from the green light. */
export const QUICK_START_SECONDS = 2;
/** Extra acceleration while quick start is active. */
export const QUICK_START_ACCEL = 1.35;

/**
 * Applies a doodle pet power to the kart tuning. Only quick-start is wired so far, and only for
 * the first two seconds of a running race. Every other case returns the tuning unchanged.
 */
export function powerTune(t: Tuning, powerId: string | null, phase: Phase, raceTime: number): Tuning {
  if (powerId !== 'quick-start') return t;
  if (phase !== 'running' || raceTime >= QUICK_START_SECONDS) return t;
  return { ...t, accel: t.accel * QUICK_START_ACCEL };
}
