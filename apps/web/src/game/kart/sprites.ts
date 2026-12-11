import type { CarDef } from './cars';

/**
 * Car sprites: each car is one sheet of eight 64 px frames, turning in 45 degree steps. The sheets
 * are CC0 pixel art (see CREDITS) kept in public/kart/cars. A sheet loads once; nothing is drawn
 * until it is ready.
 */
export const FRAME_PX = 64;
export const FRAMES = 8;
/** Frame drawn in the chase view. */
export const CHASE_FRAME = 3;
/** Frame drawn in the top view. */
export const TOP_FRAME = 3;
/** Sprite size relative to the car's length: the drawn car fills about three quarters of its cell. */
export const SPRITE_SCALE = 1.35;

const IMAGES = new Map<string, HTMLImageElement>();

/** The loaded sheet for a car, or null while it is still loading. */
export function carImage(car: CarDef): HTMLImageElement | null {
  let img = IMAGES.get(car.id);
  if (!img) {
    img = new Image();
    img.src = car.sprite;
    IMAGES.set(car.id, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** Frame for a heading in radians: eight steps round the full turn. */
export function frameFor(angle: number): number {
  const steps = Math.round(angle / (Math.PI / 4));
  return ((steps % FRAMES) + FRAMES) % FRAMES;
}
