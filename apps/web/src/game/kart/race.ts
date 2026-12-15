/**
 * A race of one or more laps with a simple timer. Three seconds of countdown, then the clock runs.
 * A lap counts when the car passes checkpoint one, then checkpoint two, then the start line
 * again, all going forwards. Going backwards does not count. The race finishes after the last lap.
 */
export type Phase = 'countdown' | 'running' | 'finished';

export interface Race {
  phase: Phase;
  /** seconds in the current phase; during running it is the lap time so far */
  t: number;
  lapTime: number | null;
  cp1: boolean;
  cp2: boolean;
  /** fraction of the lap at the last update, 0 to 1, or -1 before the first update */
  lastFrac: number;
  /** how many laps make the race */
  laps: number;
  /** the lap being driven, 1 to laps */
  lap: number;
  /** seconds since the clock started, across all laps */
  raceTime: number;
  /** fastest completed lap so far, or null before the first lap is done */
  bestLap: number | null;
}

export const COUNTDOWN_SECONDS = 3;

export function newRace(laps = 1): Race {
  return {
    phase: 'countdown',
    t: 0,
    lapTime: null,
    cp1: false,
    cp2: false,
    lastFrac: -1,
    laps: Math.max(1, Math.floor(laps)),
    lap: 1,
    raceTime: 0,
    bestLap: null,
  };
}

export function tickRace(r: Race, dt: number): void {
  if (r.phase === 'countdown') {
    r.t += dt;
    if (r.t >= COUNTDOWN_SECONDS) {
      r.phase = 'running';
      r.t = 0;
    }
  } else if (r.phase === 'running') {
    r.t += dt;
    r.raceTime += dt;
  }
}

/** Feed the car's distance into the race. `metres` is along the road, `length` is the loop. */
export function passProgress(r: Race, metres: number, length: number): void {
  const frac = metres / length;
  if (r.lastFrac < 0) {
    r.lastFrac = frac;
    return;
  }
  const prev = r.lastFrac;
  r.lastFrac = frac;
  if (r.phase !== 'running') return;
  const forward = frac - prev;
  if (forward <= 0 || forward > 0.2) {
    // going backwards, or a jump too big to be a real step: the start line is wrapped only when forward
    const wrapped = prev > 0.9 && frac < 0.1;
    if (!wrapped) return;
  }
  if (!r.cp1 && prev < 0.33 && frac >= 0.33) {
    r.cp1 = true;
    return;
  }
  if (r.cp1 && !r.cp2 && prev < 0.66 && frac >= 0.66) {
    r.cp2 = true;
    return;
  }
  if (r.cp1 && r.cp2 && prev > 0.9 && frac < 0.1) {
    r.bestLap = r.bestLap === null ? r.t : Math.min(r.bestLap, r.t);
    if (r.lap >= r.laps) {
      r.phase = 'finished';
      r.lapTime = r.raceTime;
      return;
    }
    // next lap: the clock for the lap restarts, the race clock keeps running
    r.lap += 1;
    r.t = 0;
    r.cp1 = false;
    r.cp2 = false;
  }
}

export function formatLap(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
