'use client';
import { PET_COLOUR_HEX, powerFor, rarityFor, type PetRarity } from '@channel-green/shared';
import type { PetRecord } from '@/pet/store';

const RARITY_CLASS: Record<PetRarity, string> = {
  Founder: 'text-orange border-orange',
  Rare: 'text-neon border-neon',
  Uncommon: 'text-cream border-cream',
  Common: 'text-olive-soft border-olive-soft',
};

const SHAPE_CLASS: Record<PetRecord['shape'], string> = {
  Round: 'rounded-full',
  Square: 'rounded-none',
  Star: '',
  Blob: '',
};

const SHAPE_STYLE: Partial<Record<PetRecord['shape'], React.CSSProperties>> = {
  Star: { clipPath: 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)' },
  Blob: { borderRadius: '42% 58% 55% 45% / 50% 40% 60% 50%' },
};

/** The pet card: drawing, name, traits, rarity label and the pet's power. */
export function PetCard({ pet }: { pet: PetRecord }) {
  const rarity = rarityFor({ founderNumber: pet.founderNumber, seed: pet.seed });
  const power = powerFor(pet.seed);
  return (
    <article aria-label={`${pet.name}, ${rarity} pet card`} className={`border-2 bg-forest-deep p-4 ${RARITY_CLASS[rarity]}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-pixel text-xl text-cream">{pet.name}</h3>
        <span className={`border px-2 py-0.5 font-pixel text-xs uppercase ${RARITY_CLASS[rarity]}`} data-rarity={rarity}>
          {rarity}
        </span>
      </div>
      <div className="mt-3 flex justify-center">
        <div
          className={`flex h-40 w-40 items-center justify-center overflow-hidden border-2 border-olive-soft ${SHAPE_CLASS[pet.shape]}`}
          style={{ ...SHAPE_STYLE[pet.shape], boxShadow: `inset 0 0 0 6px ${PET_COLOUR_HEX[pet.colour]}` }}
        >
          {/* The doodle is a PNG data URL made in this browser. */}
          <img src={pet.drawing} alt={`${pet.name}'s doodle`} className="h-full w-full object-contain bg-[#fffdf5]" />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm text-cream">
        <dt className="text-olive-soft">Shape</dt>
        <dd>{pet.shape}</dd>
        <dt className="text-olive-soft">Colour</dt>
        <dd className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 border border-cream" style={{ background: PET_COLOUR_HEX[pet.colour] }} aria-hidden="true" />
          {pet.colour}
        </dd>
        <dt className="text-olive-soft">Accessory</dt>
        <dd>{pet.accessory}</dd>
        <dt className="text-olive-soft">Power</dt>
        <dd>
          {power.label}
          <span className="block text-xs text-olive-soft">{power.wired ? power.text : `${power.text} Not wired yet.`}</span>
        </dd>
      </dl>
      {rarity === 'Founder' && pet.founderNumber !== null && (
        <p className="mt-2 text-xs text-orange">Founder number {pet.founderNumber}</p>
      )}
      <p className="mt-3 text-xs text-olive-soft">Rarity is a label for this card. It has no cash or trade value.</p>
    </article>
  );
}
