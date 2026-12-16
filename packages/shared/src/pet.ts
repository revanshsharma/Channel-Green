import { mulberry32 } from './pixel';

/**
 * Doodle pet rules. Pure functions only: no storage, no network, no money.
 * Rarity is a label for a collectible card, nothing more.
 */

/** The first this-many accounts to claim a pet get the Founder look. */
export const FOUNDER_SLOTS = 10;

export const PET_NAME_MIN = 2;
export const PET_NAME_MAX = 20;

export const PET_SHAPES = ['Round', 'Square', 'Star', 'Blob'] as const;
export const PET_COLOURS = ['Red', 'Blue', 'Green', 'Yellow', 'Purple'] as const;
export const PET_ACCESSORIES = ['None', 'Hat', 'Bow', 'Scarf'] as const;

export type PetShape = (typeof PET_SHAPES)[number];
export type PetColour = (typeof PET_COLOURS)[number];
export type PetAccessory = (typeof PET_ACCESSORIES)[number];

export const PET_RARITIES = ['Founder', 'Rare', 'Uncommon', 'Common'] as const;
export type PetRarity = (typeof PET_RARITIES)[number];

export interface PetPower {
  id: 'quick-start' | 'steady-hands';
  label: string;
  /** What the power does, in plain words. */
  text: string;
  /** Whether the kart game applies this power yet. */
  wired: boolean;
}

export const PET_POWERS: readonly PetPower[] = [
  { id: 'quick-start', label: 'Quick start', text: 'Gives a little extra speed for the first two seconds of a kart race.', wired: true },
  { id: 'steady-hands', label: 'Steady hands', text: 'Keeps the kart a little steadier in corners.', wired: false },
];

/** Result of the rarity rule. `founderNumber` is the 1-based claim order, or null when not a founder. */
export function rarityFor(input: { founderNumber: number | null; seed: number }): PetRarity {
  const n = input.founderNumber;
  if (n !== null && Number.isInteger(n) && n >= 1 && n <= FOUNDER_SLOTS) return 'Founder';
  const roll = mulberry32(input.seed)();
  if (roll < 0.1) return 'Rare';
  if (roll < 0.4) return 'Uncommon';
  return 'Common';
}

/** The power is picked from the seed, so one pet always keeps the same power. */
export function powerFor(seed: number): PetPower {
  const roll = mulberry32(seed)();
  return PET_POWERS[Math.floor(roll * PET_POWERS.length)] ?? PET_POWERS[0];
}

export type NameCheck = { ok: true; name: string } | { ok: false; reason: string };

/**
 * Pet names: 2 to 20 characters, letters, numbers, spaces, apostrophes and hyphens only.
 * No dots, slashes, colons or @ signs, so no links can get through. No emoji.
 */
export function validatePetName(raw: string): NameCheck {
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (name.length < PET_NAME_MIN) return { ok: false, reason: `Give your pet a name of at least ${PET_NAME_MIN} letters.` };
  if (name.length > PET_NAME_MAX) return { ok: false, reason: `Keep the name to ${PET_NAME_MAX} characters or fewer.` };
  if (/https?:|www\.|@|\/|\.|:/i.test(name)) return { ok: false, reason: 'Names cannot contain links or web addresses.' };
  if (!/^[\p{L}\p{N}' -]+$/u.test(name)) return { ok: false, reason: 'Use letters, numbers, spaces, apostrophes or hyphens only.' };
  return { ok: true, name };
}

/** Fixed colour values for the pet drawing and card. */
export const PET_COLOUR_HEX: Record<PetColour, string> = {
  Red: '#ff4d5e',
  Blue: '#4da3ff',
  Green: '#42d17a',
  Yellow: '#ffd23f',
  Purple: '#b377ff',
};
