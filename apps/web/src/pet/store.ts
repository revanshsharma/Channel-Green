import { PET_ACCESSORIES, PET_COLOURS, PET_SHAPES, type PetAccessory, type PetColour, type PetShape } from '@channel-green/shared';

/**
 * The player's doodle pet lives in this browser only, the same way the avatar profile does.
 * The drawing is stored as a PNG data URL inside the record.
 */
export const PET_KEY = 'cg.pet.v1';

export interface PetRecord {
  name: string;
  shape: PetShape;
  colour: PetColour;
  accessory: PetAccessory;
  /** PNG data URL of the doodle. */
  drawing: string;
  /** Picks the rarity tier and the power for a pet that is not a founder. */
  seed: number;
  /** 1-based claim order when the pet got the Founder look, otherwise null. */
  founderNumber: number | null;
  createdAt: string;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let cache: PetRecord | null | undefined;

function parse(raw: string | null): PetRecord | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PetRecord>;
    if (typeof v.name !== 'string' || typeof v.drawing !== 'string' || typeof v.seed !== 'number') return null;
    if (!(PET_SHAPES as readonly string[]).includes(v.shape as string)) return null;
    if (!(PET_COLOURS as readonly string[]).includes(v.colour as string)) return null;
    if (!(PET_ACCESSORIES as readonly string[]).includes(v.accessory as string)) return null;
    if (!v.drawing.startsWith('data:image/png;base64,')) return null;
    return {
      name: v.name,
      shape: v.shape as PetShape,
      colour: v.colour as PetColour,
      accessory: v.accessory as PetAccessory,
      drawing: v.drawing,
      seed: v.seed,
      founderNumber: typeof v.founderNumber === 'number' ? v.founderNumber : null,
      createdAt: typeof v.createdAt === 'string' ? v.createdAt : '',
    };
  } catch {
    return null;
  }
}

/** The saved pet, or null. Reads storage once and then answers from memory. */
export function loadPet(): PetRecord | null {
  if (cache !== undefined) return cache;
  if (typeof window === 'undefined') return null;
  try {
    cache = parse(window.localStorage.getItem(PET_KEY));
  } catch {
    cache = null;
  }
  return cache;
}

export function savePet(pet: PetRecord): void {
  cache = pet;
  try {
    window.localStorage.setItem(PET_KEY, JSON.stringify(pet));
  } catch {
    // Storage full or blocked. The pet still works for this visit.
  }
  listeners.forEach((fn) => fn());
}

export function clearPet(): void {
  cache = null;
  try {
    window.localStorage.removeItem(PET_KEY);
  } catch {
    // Nothing to do: the in-memory copy is already cleared.
  }
  listeners.forEach((fn) => fn());
}

export function subscribePet(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** A random seed that fits in 32 bits, made when a pet is created. */
export function newSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0];
}
