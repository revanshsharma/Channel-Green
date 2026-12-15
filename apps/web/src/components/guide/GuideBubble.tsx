'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { BEAT_HOLD_MS, TYPE_MS_PER_CHAR, guide, typedLength } from '@/characters/babushka';

/** How long a finished line stays up before it clears itself. */
const HIDE_AFTER_MS = BEAT_HOLD_MS * 6;

/** Babushka's speech bubble. Types the current line out, then clears after a short pause. */
export function GuideBubble({ className = '' }: { className?: string }) {
  const say = useSyncExternalStore(guide.subscribe, guide.current, guide.current);
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    if (!say) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const total = say.text.length;
    let timer = 0;
    const tick = () => {
      const n = still ? total : typedLength(say.text, performance.now() - start);
      setTyped(n);
      timer = n < total ? window.setTimeout(tick, TYPE_MS_PER_CHAR) : window.setTimeout(() => guide.clear(), HIDE_AFTER_MS);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [say]);

  if (!say) return null;
  return (
    <div role="status" aria-live="polite" className={`panel relative max-w-[18rem] p-3 pr-8 text-sm leading-snug ${className}`}>
      <p className="font-pixel text-[10px] uppercase tracking-wide text-orange">Babushka</p>
      <p className="mt-1">{say.text.slice(0, typed)}</p>
      <button type="button" className="btn btn-quiet btn-sm absolute right-1 top-1 px-2" aria-label="Hide Babushka's message" onClick={() => guide.clear()}>
        x
      </button>
    </div>
  );
}
