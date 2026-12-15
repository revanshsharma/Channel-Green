'use client';
import { useEffect, useRef } from 'react';
import { guide } from '@/characters/babushka';
import { useKart } from '@/game/kart/store';
import { useSnap } from '@/game/useSession';
import { GuideBubble } from './GuideBubble';
import { GuideSprite } from './GuideSprite';

/**
 * Babushka on the play page: a small figure with a speech bubble in the bottom-left corner.
 * She is hidden while the kart game or the paint yard is running, and until the world is ready,
 * so she never appears in the middle of a game.
 */
export function PlayGuide() {
  const snap = useSnap();
  const kart = useKart();
  const hidden = kart.open || snap.paint.inYard || snap.status !== 'ready';
  const greeted = useRef(false);
  const sat = useRef(false);

  useEffect(() => {
    if (hidden) {
      guide.clear();
      return;
    }
    if (!greeted.current) {
      greeted.current = true;
      guide.say('welcome');
    }
  }, [hidden]);

  useEffect(() => {
    if (snap.seated && !sat.current && !hidden) {
      sat.current = true;
      guide.say('encourage');
    }
  }, [snap.seated, hidden]);

  useEffect(() => () => guide.clear(), []);

  if (hidden) return null;
  return (
    <div className="guide-dock pointer-events-none absolute left-2 z-20 flex items-end gap-2">
      <div className="pointer-events-auto shrink-0">
        <GuideSprite scale={2} />
      </div>
      <div className="pointer-events-auto">
        <GuideBubble />
      </div>
    </div>
  );
}
