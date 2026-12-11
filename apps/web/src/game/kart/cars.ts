/**
 * Kart cars. Names, colours, stats and sizes are picked here. Each car is one top-down pixel sprite
 * from public/kart/cars (CC0 Kenney Racing Pack, see CREDITS). The five sprites are five different
 * car models, so no two cars in the pick screen look alike.
 * Stats run 1 to 10.
 */

export interface Stats {
  speed: number;
  handling: number;
  accel: number;
}

/** A box in car space, used for track props. x = right, y = up, z = forward (nose at +z), metres. */
export interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  kind: 'paint' | 'glass' | 'tyre' | 'light' | 'trim';
}

export interface CarDef {
  id: string;
  name: string;
  tag: string;
  paint: string;
  stats: Stats;
  length: number;
  width: number;
  /** cabin start and end along the car, metres from the centre */
  cabin: [number, number];
  /** public path of the car's top-down sprite (40 by 70 px, nose up) */
  sprite: string;
}

interface Spec {
  id: string;
  name: string;
  tag: string;
  paint: string;
  stats: Stats;
  length: number;
  width: number;
  cabin: [number, number];
}

const SPECS: Spec[] = [
  { id: 'marigold', name: 'Marigold', tag: 'Hatch', paint: '#e8c15a', stats: { speed: 6, handling: 7, accel: 6 }, length: 3.9, width: 1.8, cabin: [-0.7, 1.2] },
  { id: 'cherrywood', name: 'Cherrywood', tag: 'Coupe', paint: '#e07a5f', stats: { speed: 7, handling: 5, accel: 6 }, length: 4.2, width: 1.85, cabin: [-0.5, 1.0] },
  { id: 'forest-dart', name: 'Forest Dart', tag: 'Sport', paint: '#4f8c55', stats: { speed: 7, handling: 6, accel: 8 }, length: 4.0, width: 1.8, cabin: [-0.3, 0.9] },
  { id: 'harbour-van', name: 'Harbour Van', tag: 'Van', paint: '#3d8fd1', stats: { speed: 9, handling: 3, accel: 4 }, length: 4.6, width: 1.9, cabin: [-1.2, 1.3] },
  { id: 'dustline-wagon', name: 'Dustline Wagon', tag: 'Wagon', paint: '#2f302d', stats: { speed: 4, handling: 9, accel: 5 }, length: 4.4, width: 1.85, cabin: [-1.4, 1.2] },
];

export const CARS: CarDef[] = SPECS.map((s) => {
  return {
    id: s.id,
    name: s.name,
    tag: s.tag,
    paint: s.paint,
    stats: s.stats,
    length: s.length,
    width: s.width,
    cabin: s.cabin,
    sprite: `/kart/cars/${s.id}.png`,
  };
});

export function carById(id: string): CarDef | undefined {
  return CARS.find((c) => c.id === id);
}
