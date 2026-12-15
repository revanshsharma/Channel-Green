import { pickLine } from './dialogue';
import type { Moment } from './lines';

/** The line currently in the guide bubble. `id` changes on every new line so the view can restart its animation. */
export interface Say {
  id: number;
  moment: Moment;
  text: string;
}

type Listener = () => void;

export interface GuideBus {
  say(moment: Moment): Say;
  clear(): void;
  current(): Say | null;
  subscribe(listener: Listener): () => void;
}

/** A small store the guide view reads with useSyncExternalStore. Only one line is shown at a time. */
export function createGuideBus(random: () => number = Math.random): GuideBus {
  let current: Say | null = null;
  let nextId = 1;
  const lastIndex: Partial<Record<Moment, number>> = {};
  const listeners = new Set<Listener>();
  const emit = () => {
    for (const l of listeners) l();
  };
  return {
    say(moment) {
      const pick = pickLine(moment, lastIndex[moment], random);
      lastIndex[moment] = pick.index;
      current = { id: nextId++, moment, text: pick.text };
      emit();
      return current;
    },
    clear() {
      if (current === null) return;
      current = null;
      emit();
    },
    current() {
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
