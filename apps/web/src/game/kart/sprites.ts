import type { CarDef } from './cars';

/**
 * Car sprites: each car is one top-down pixel sprite (40 by 70 px, nose up) from public/kart/cars
 * (CC0, see CREDITS). The image loads once; nothing is drawn until it is ready.
 */
/** Sprite size relative to the car's length: the drawn car fills about three quarters of its cell. */
export const SPRITE_SCALE = 1.1;

const IMAGES = new Map<string, HTMLImageElement>();

/** The loaded sprite for a car, or null while it is still loading. */
export function carImage(car: CarDef): HTMLImageElement | null {
  let img = IMAGES.get(car.id);
  if (!img) {
    img = new Image();
    img.src = car.sprite;
    IMAGES.set(car.id, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
