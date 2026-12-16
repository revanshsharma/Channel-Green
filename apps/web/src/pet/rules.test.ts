import { describe, expect, it } from 'vitest';
import { FOUNDER_SLOTS, PET_POWERS, powerFor, rarityFor, validatePetName } from '@channel-green/shared';

describe('rarityFor', () => {
  it('gives the Founder look to the first FOUNDER_SLOTS claims', () => {
    for (let n = 1; n <= FOUNDER_SLOTS; n++) {
      expect(rarityFor({ founderNumber: n, seed: 7 })).toBe('Founder');
    }
  });

  it('does not give Founder after the slots are full or without a claim', () => {
    expect(rarityFor({ founderNumber: FOUNDER_SLOTS + 1, seed: 7 })).not.toBe('Founder');
    expect(rarityFor({ founderNumber: null, seed: 7 })).not.toBe('Founder');
    expect(rarityFor({ founderNumber: 0, seed: 7 })).not.toBe('Founder');
  });

  it('is deterministic for the same seed', () => {
    for (const seed of [1, 99, 123456, 987654321]) {
      expect(rarityFor({ founderNumber: null, seed })).toBe(rarityFor({ founderNumber: null, seed }));
    }
  });

  it('spreads seeds across Common, Uncommon and Rare roughly 60/30/10', () => {
    const counts = { Common: 0, Uncommon: 0, Rare: 0 };
    const total = 10000;
    for (let seed = 1; seed <= total; seed++) {
      const r = rarityFor({ founderNumber: null, seed });
      if (r === 'Founder') throw new Error('founder without a claim');
      counts[r]++;
    }
    expect(counts.Rare / total).toBeGreaterThan(0.07);
    expect(counts.Rare / total).toBeLessThan(0.13);
    expect(counts.Uncommon / total).toBeGreaterThan(0.25);
    expect(counts.Uncommon / total).toBeLessThan(0.35);
    expect(counts.Common / total).toBeGreaterThan(0.55);
    expect(counts.Common / total).toBeLessThan(0.65);
  });
});

describe('powerFor', () => {
  it('always returns one of the fixed powers, and only quick-start is wired', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const p = powerFor(seed);
      expect(PET_POWERS).toContain(p);
      seen.add(p.id);
    }
    expect(seen.size).toBe(PET_POWERS.length);
    expect(PET_POWERS.find((p) => p.id === 'quick-start')?.wired).toBe(true);
    expect(PET_POWERS.find((p) => p.id === 'steady-hands')?.wired).toBe(false);
  });
});

describe('validatePetName', () => {
  it('accepts plain names and trims spaces', () => {
    expect(validatePetName('  Biscuit ')).toEqual({ ok: true, name: 'Biscuit' });
    expect(validatePetName("Mrs O'Brien-2")).toEqual({ ok: true, name: "Mrs O'Brien-2" });
    expect(validatePetName('Zoë Ñu')).toEqual({ ok: true, name: 'Zoë Ñu' });
  });

  it('rejects names that are too short or too long', () => {
    expect(validatePetName('a').ok).toBe(false);
    expect(validatePetName('   ').ok).toBe(false);
    expect(validatePetName('x'.repeat(20)).ok).toBe(true);
    expect(validatePetName('x'.repeat(21)).ok).toBe(false);
  });

  it('rejects links and web addresses', () => {
    for (const bad of ['www.example.com', 'example.com', 'http://x', 'https://x', 'a@b', 'buy/now', 'a:b']) {
      expect(validatePetName(bad).ok, bad).toBe(false);
    }
  });

  it('rejects emoji and symbols', () => {
    expect(validatePetName('Rex 🐶').ok).toBe(false);
    expect(validatePetName('<b>Rex</b>').ok).toBe(false);
    expect(validatePetName('Rex!').ok).toBe(false);
  });
});
