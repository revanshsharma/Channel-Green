'use client';
import { useSyncExternalStore } from 'react';
import { CARS } from './cars';

/**
 * Kart mode state. It lives outside React so the world loop and the HUD can read it
 * without re-rendering the whole town. The on/off switch is remembered on this device.
 */
export interface KartState {
  /** the Kart option is switched on for this player */
  enabled: boolean;
  /** the Kart screen (garage or race) is showing; world walking is paused */
  open: boolean;
  carIndex: number;
  bestLap: number | null;
  /** sound is off; remembered on this device */
  muted: boolean;
}

const STORAGE_KEY = 'channel-green-kart';
const MUTE_KEY = 'channel-green-kart-muted';

function loadEnabled(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

function loadMuted(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(MUTE_KEY) === 'on';
  } catch {
    return false;
  }
}

function saveMuted(on: boolean) {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(MUTE_KEY, on ? 'on' : 'off');
  } catch {
    // storage blocked: the mute still works for this visit
  }
}

function saveEnabled(on: boolean) {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // private mode or storage blocked: the switch still works for this visit
  }
}

let state: KartState = { enabled: loadEnabled(), open: false, carIndex: 0, bestLap: null, muted: loadMuted() };
const listeners = new Set<() => void>();

function set(patch: Partial<KartState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const kartStore = {
  get: (): KartState => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export function useKart(): KartState {
  return useSyncExternalStore(kartStore.subscribe, kartStore.get, kartStore.get);
}

export function setKartEnabled(on: boolean) {
  saveEnabled(on);
  // switching the option off closes the Kart screen straight away
  set({ enabled: on, open: on ? state.open : false });
}

export function openKart() {
  if (state.enabled) set({ open: true });
}

export function closeKart() {
  set({ open: false });
}

export function setCarIndex(i: number) {
  const n = CARS.length;
  set({ carIndex: ((i % n) + n) % n });
}

export function setKartMuted(on: boolean) {
  saveMuted(on);
  set({ muted: on });
}

export function recordLap(seconds: number) {
  if (state.bestLap === null || seconds < state.bestLap) set({ bestLap: seconds });
}
