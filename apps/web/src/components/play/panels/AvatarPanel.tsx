'use client';
import { useState, useSyncExternalStore } from 'react';
import { Gate } from '../Gate';
import { useGame } from '@/game/useSession';
import { guide } from '@/characters/babushka';
import { loadPet, subscribePet } from '@/pet/store';
import { rarityFor } from '@channel-green/shared';

export function AvatarPanel() {
  const game = useGame();
  const [saved, setSaved] = useState(false);
  const pet = useSyncExternalStore(subscribePet, loadPet, () => null);
  return (
    <div>
      {saved && <p className="mb-2 text-neon" role="status">Saved. Stepping back in.</p>}
      <div className="mb-4 flex items-center gap-3 border-2 border-olive-soft p-3">
        {pet ? (
          <>
            {/* The doodle is a PNG data URL made in this browser. */}
            <img src={pet.drawing} alt="" className="h-14 w-14 shrink-0 border border-olive-soft bg-[#fffdf5] object-contain" />
            <p className="min-w-0 flex-1 text-sm text-cream">
              <span className="font-pixel text-neon">{pet.name}</span> is your pet. Rarity: {rarityFor({ founderNumber: pet.founderNumber, seed: pet.seed })}.
            </p>
          </>
        ) : (
          <p className="flex-1 text-sm text-cream">You have no pet yet. Draw one in the doodle book.</p>
        )}
        <button type="button" className="btn shrink-0 px-3 py-1 text-sm" onClick={() => game.openPanel('pet')}>
          {pet ? 'Pet card' : 'Doodle book'}
        </button>
      </div>
      <Gate
        compact
        initial={game.profile}
        title="Your look"
        cta="Save"
        onDone={(p) => {
          setSaved(true);
          void game.changeAvatar(p);
          guide.say('finished');
          game.closePanel();
        }}
      />
    </div>
  );
}
