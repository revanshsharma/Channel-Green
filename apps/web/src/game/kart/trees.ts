/**
 * Tree sprites for the kart town. Four pine variants and two cherry blossom variants are pixel
 * pictures rendered from the Pine Forest model by Jagobo (CC Attribution, see CREDITS) and kept in
 * public/kart/trees. Each has a side picture for the chase view and a plan picture for the top view.
 * Images load once; until one is ready the town keeps its drawn canopies.
 */
export const PINE_VARIANTS = 4;
export const BLOSSOM_VARIANTS = 2;
export const TREE_VARIANTS = PINE_VARIANTS + BLOSSOM_VARIANTS;

export type TreeView = 'side' | 'top';

const IMAGES = new Map<string, HTMLImageElement>();

/**
 * Variant for a tree from its kind and seed, so each tree keeps the same look every race.
 * Pines use the first variants and blossom trees the rest.
 */
export function treeVariant(blossom: boolean, seed: number): number {
  const n = blossom ? BLOSSOM_VARIANTS : PINE_VARIANTS;
  const v = ((Math.floor(seed) % n) + n) % n;
  return blossom ? PINE_VARIANTS + v : v;
}

/** The loaded picture for a variant and view, or null while it is still loading. */
export function treeImage(variant: number, view: TreeView): HTMLImageElement | null {
  const src = `/kart/trees/tree${variant + 1}-${view}.png`;
  let img = IMAGES.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    IMAGES.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
