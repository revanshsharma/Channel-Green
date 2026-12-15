/** Remembers, in this browser only, that the first-visit intro has been seen. No account data is stored. */
export const INTRO_SEEN_KEY = 'channel-green.babushka.introSeen';

interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function storage(): KeyValue | null {
  try {
    const s = (globalThis as { localStorage?: KeyValue }).localStorage;
    return s ?? null;
  } catch {
    // Some browsers throw when storage is blocked.
    return null;
  }
}

export function hasSeenIntro(store: KeyValue | null = storage()): boolean {
  if (!store) return false;
  try {
    return store.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(store: KeyValue | null = storage()): void {
  if (!store) return;
  try {
    store.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Storage full or blocked: the intro simply shows again next time.
  }
}
