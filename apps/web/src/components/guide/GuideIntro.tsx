'use client';
import { useEffect, useRef, useState } from 'react';
import { INTRO_BEATS, beatAt, beatStart, hasSeenIntro, markIntroSeen, typedLength, versionFor } from '@/characters/babushka';
import { GuideCloseup } from './GuideCloseup';
import { GuideSprite } from './GuideSprite';

/**
 * The first-visit cutscene on the home page. It never runs over the game: the play page has no intro.
 * It plays once per browser; Skip, Escape or the last Next button all mark it seen.
 */
export function GuideIntro() {
  const [open, setOpen] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [still, setStill] = useState(false);
  const [wide, setWide] = useState(false);
  const startRef = useRef(0);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!hasSeenIntro()) setOpen(true);
    setStill(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setWide(window.matchMedia('(min-width: 640px)').matches);
  }, []);

  useEffect(() => {
    if (!open) return;
    startRef.current = performance.now();
    let raf = 0;
    const tick = () => {
      const t = performance.now() - startRef.current;
      setElapsed(t);
      if (beatAt(INTRO_BEATS, t).done) {
        markIntroSeen();
        setOpen(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        markIntroSeen();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    nextRef.current?.focus();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;

  const pos = beatAt(INTRO_BEATS, elapsed);
  const beat = INTRO_BEATS[pos.index];
  const shown = beat.text.slice(0, still ? beat.text.length : typedLength(beat.text, pos.into));
  const last = pos.index === INTRO_BEATS.length - 1;
  const talking = !still && shown.length < beat.text.length;
  // The cutscene always uses the close-up; the sprite stays for the corner guide and the map.
  const figure =
    versionFor('cutscene') === 'closeup' ? (
      <GuideCloseup scale={wide ? 3 : 2} talking={talking} className="shrink-0" />
    ) : (
      <GuideSprite scale={5} className="shrink-0" />
    );

  const close = () => {
    markIntroSeen();
    setOpen(false);
  };
  const next = () => {
    if (last) return close();
    const to = beatStart(INTRO_BEATS, pos.index + 1);
    startRef.current = performance.now() - to;
    setElapsed(to);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Meet Babushka" className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/80 p-4">
      <div className="panel flex w-full max-w-xl flex-col items-center gap-4 p-5 sm:flex-row sm:items-end">
        {figure}
        <div className="flex w-full flex-col gap-3">
          <p className="min-h-[4.5rem] text-base leading-relaxed" aria-live="polite">
            {shown}
          </p>
          <div className="flex items-center justify-between gap-2">
            <button type="button" className="btn btn-quiet btn-sm" onClick={close}>
              Skip
            </button>
            <span className="text-xs opacity-70">
              {pos.index + 1} / {INTRO_BEATS.length}
            </span>
            <button ref={nextRef} type="button" className="btn btn-primary btn-sm" onClick={next}>
              {last ? 'Let us go' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
