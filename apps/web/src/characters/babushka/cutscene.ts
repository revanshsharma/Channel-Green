import { INTRO_LINES } from './lines';

export interface Beat {
  text: string;
  /** How long the beat stays on screen once the text has finished typing. */
  holdMs: number;
}

export const TYPE_MS_PER_CHAR = 32;
export const BEAT_HOLD_MS = 1400;

export const INTRO_BEATS: readonly Beat[] = INTRO_LINES.map((text) => ({ text, holdMs: BEAT_HOLD_MS }));

/** Time one beat takes: the typing time for its text, then the hold. */
export function beatDuration(beat: Beat): number {
  return beat.text.length * TYPE_MS_PER_CHAR + beat.holdMs;
}

export function totalDuration(beats: readonly Beat[]): number {
  return beats.reduce((sum, b) => sum + beatDuration(b), 0);
}

export interface BeatPosition {
  index: number;
  /** Milliseconds into this beat. */
  into: number;
  done: boolean;
}

/** Which beat is showing after `elapsedMs` since the cutscene started. Done once every beat has finished. */
export function beatAt(beats: readonly Beat[], elapsedMs: number): BeatPosition {
  if (beats.length === 0) return { index: 0, into: 0, done: true };
  let t = Math.max(0, elapsedMs);
  for (let i = 0; i < beats.length; i++) {
    const d = beatDuration(beats[i]);
    if (t < d) return { index: i, into: t, done: false };
    t -= d;
  }
  const last = beats.length - 1;
  return { index: last, into: beatDuration(beats[last]), done: true };
}

/** How many characters of a beat are visible `into` ms after the beat started. */
export function typedLength(text: string, into: number): number {
  const shown = Math.floor(Math.max(0, into) / TYPE_MS_PER_CHAR);
  return Math.min(text.length, shown);
}

/** Milliseconds from the start of the cutscene to the start of beat `index`. */
export function beatStart(beats: readonly Beat[], index: number): number {
  let t = 0;
  for (let i = 0; i < Math.min(index, beats.length); i++) t += beatDuration(beats[i]);
  return t;
}
