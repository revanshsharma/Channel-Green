/**
 * Building sprites for the kart town. Each variant is a pixel-art facade (road-side view) and a
 * plan view, rendered from the Building pack by Pasha (CC Attribution 4.0, see CREDITS) and kept
 * in public/kart/buildings. Images load once; until one is ready the town keeps its drawn blocks.
 */
export const BUILDING_VARIANTS = 6;

export type BuildingView = 'front' | 'top';

const IMAGES = new Map<string, HTMLImageElement>();

/** Variant for a building from its seed, so each block keeps the same look every race. */
export function buildingVariant(seed: number): number {
  return ((Math.floor(seed) % BUILDING_VARIANTS) + BUILDING_VARIANTS) % BUILDING_VARIANTS;
}

/** The loaded sprite for a variant and view, or null while it is still loading. */
export function buildingImage(variant: number, view: BuildingView): HTMLImageElement | null {
  const src = `/kart/buildings/b${variant + 1}-${view}.png`;
  let img = IMAGES.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    IMAGES.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
