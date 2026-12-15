/**
 * Original kart cars. Names, colours, stats and sizes are picked here. Each car is drawn with a
 * pixel sprite sheet from public/kart/cars (CC0, see CREDITS).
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
  /** public path of the car's sprite sheet: eight 64 px frames side by side */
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
  { id: 'marigold', name: 'Marigold', tag: 'Hatch', paint: '#e8c15a', stats: { speed: 6, handling: 7, accel: 6 }, length: 4.0, width: 1.8, cabin: [-0.7, 1.2] },
  { id: 'cherrywood', name: 'Cherrywood', tag: 'Coupe', paint: '#e07a5f', stats: { speed: 7, handling: 5, accel: 6 }, length: 4.2, width: 1.85, cabin: [-0.5, 1.0] },
  { id: 'forest-dart', name: 'Forest Dart', tag: 'Sport', paint: '#4f8c55', stats: { speed: 7, handling: 6, accel: 8 }, length: 4.1, width: 1.9, cabin: [-0.3, 0.9] },
  { id: 'ember-gt', name: 'Ember GT', tag: 'Wedge', paint: '#e8955a', stats: { speed: 9, handling: 4, accel: 7 }, length: 4.3, width: 2.0, cabin: [-0.2, 0.7] },
  { id: 'dustline-wagon', name: 'Dustline Wagon', tag: 'Wagon', paint: '#a8794d', stats: { speed: 4, handling: 9, accel: 5 }, length: 4.6, width: 1.9, cabin: [-1.6, 1.5] },
  { id: 'lime-bolt', name: 'Lime Bolt', tag: 'Pocket', paint: '#9dff6a', stats: { speed: 5, handling: 8, accel: 9 }, length: 3.8, width: 1.7, cabin: [-0.4, 0.6] },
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

/** The sportscar set the AI field is drawn from each race (Coupe, Sport and Wedge bodies). */
export const SPORTSCAR_IDS = ['cherrywood', 'forest-dart', 'ember-gt'];

export function carById(id: string): CarDef | undefined {
  return CARS.find((c) => c.id === id);
}
