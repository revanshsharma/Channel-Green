'use client';
import { useState } from 'react';
import {
  PET_ACCESSORIES,
  PET_COLOURS,
  PET_NAME_MAX,
  PET_SHAPES,
  validatePetName,
  type PetAccessory,
  type PetColour,
  type PetShape,
} from '@channel-green/shared';
import { DoodleBook } from './DoodleBook';
import { claimFounder } from '@/pet/claim';
import { newSeed, savePet, type PetRecord } from '@/pet/store';

interface Props {
  /** The pet being edited, or null when making the first one. */
  existing: PetRecord | null;
  onSaved: (pet: PetRecord) => void;
  onCancel?: () => void;
}

const selectClass = 'w-full border-2 border-olive-soft bg-ink px-2 py-1 text-cream';

/** Make or edit the doodle pet: the drawing, the name and the fixed traits. */
export function PetForm({ existing, onSaved, onCancel }: Props) {
  const [name, setName] = useState(existing?.name ?? '');
  const [shape, setShape] = useState<PetShape>(existing?.shape ?? PET_SHAPES[0]);
  const [colour, setColour] = useState<PetColour>(existing?.colour ?? PET_COLOURS[0]);
  const [accessory, setAccessory] = useState<PetAccessory>(existing?.accessory ?? PET_ACCESSORIES[0]);
  const [drawing, setDrawing] = useState<string | null>(existing?.drawing ?? null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const checked = validatePetName(name);
    if (!checked.ok) return setMessage(checked.reason);
    if (!drawing) return setMessage('Draw your pet in the book and keep it first.');
    setBusy(true);
    setMessage(null);
    try {
      // The Founder claim is only made once, when the pet is first created.
      const founderNumber = existing ? existing.founderNumber : await claimFounder();
      const pet: PetRecord = {
        name: checked.name,
        shape,
        colour,
        accessory,
        drawing,
        seed: existing?.seed ?? newSeed(),
        founderNumber,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      savePet(pet);
      onSaved(pet);
    } catch {
      setMessage('Could not reach the server just now, so your pet is not made yet. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" aria-label={existing ? 'Edit pet' : 'Make your pet'}>
      <DoodleBook
        initial={existing?.drawing}
        keepLabel="Keep this drawing"
        onKeep={(url) => {
          setDrawing(url);
          setMessage('Drawing kept. Now name your pet below.');
        }}
      />
      <label className="block">
        <span className="font-pixel text-sm text-orange">Name</span>
        <input
          className="mt-1 w-full border-2 border-olive-soft bg-ink px-3 py-2 text-cream"
          value={name}
          maxLength={PET_NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          placeholder="Biscuit"
          autoComplete="off"
        />
        <span className="text-xs text-olive-soft">Letters, numbers, spaces, apostrophes and hyphens. Up to {PET_NAME_MAX}.</span>
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label className="block">
          <span className="font-pixel text-xs text-orange">Shape</span>
          <select className={selectClass} value={shape} onChange={(e) => setShape(e.target.value as PetShape)}>
            {PET_SHAPES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-pixel text-xs text-orange">Colour</span>
          <select className={selectClass} value={colour} onChange={(e) => setColour(e.target.value as PetColour)}>
            {PET_COLOURS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-pixel text-xs text-orange">Accessory</span>
          <select className={selectClass} value={accessory} onChange={(e) => setAccessory(e.target.value as PetAccessory)}>
            {PET_ACCESSORIES.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </div>
      {message && <p role="status" className="text-sm text-neon">{message}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary px-4 py-2" disabled={busy}>
          {existing ? 'Save pet' : 'Make my pet'}
        </button>
        {onCancel && (
          <button type="button" className="btn px-4 py-2" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
