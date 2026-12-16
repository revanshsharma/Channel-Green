'use client';
import { useState, useSyncExternalStore } from 'react';
import { PetCard } from '../pet/PetCard';
import { PetForm } from '../pet/PetForm';
import { loadPet, subscribePet } from '@/pet/store';
import { guide } from '@/characters/babushka';

/** The doodle book panel: make your pet once, then see its card. Edit any time. */
export function PetPanel() {
  const pet = useSyncExternalStore(subscribePet, loadPet, () => null);
  const [editing, setEditing] = useState(false);
  const [justMade, setJustMade] = useState(false);
  const making = !pet || editing;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-cream">
        Draw your pet in the doodle book, then name it and pick its look. Your pet is saved in this browser and only you can see its card.
      </p>
      {justMade && <p className="text-neon" role="status">Your pet is ready. Here is its card.</p>}
      {making ? (
        <PetForm
          existing={pet}
          onCancel={pet ? () => setEditing(false) : undefined}
          onSaved={() => {
            if (!pet) guide.say('pet');
            setEditing(false);
            setJustMade(true);
          }}
        />
      ) : (
        <>
          <PetCard pet={pet} />
          <button type="button" className="btn self-start px-4 py-2" onClick={() => setEditing(true)}>
            Edit pet
          </button>
        </>
      )}
    </div>
  );
}
