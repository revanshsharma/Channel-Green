import { LINES, type Moment } from './lines';

export interface LinePick {
  index: number;
  text: string;
}

/**
 * Picks a line for a moment. It never repeats the line picked last time for the same moment,
 * unless the moment has only one line. `random` returns a number in [0, 1) and is injectable for tests.
 */
export function pickLine(moment: Moment, last: number | undefined, random: () => number = Math.random): LinePick {
  const pool = LINES[moment];
  if (pool.length === 1) return { index: 0, text: pool[0] };
  const candidates: number[] = [];
  for (let i = 0; i < pool.length; i++) if (i !== last) candidates.push(i);
  const roll = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  const index = candidates[Math.max(0, roll)];
  return { index, text: pool[index] };
}
