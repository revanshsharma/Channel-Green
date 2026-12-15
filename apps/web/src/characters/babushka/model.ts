import { PixelBuffer } from '@channel-green/shared';

/**
 * Shotgun Babushka, the guide. A stylised pixel figure drawn in code from simple shapes:
 * a patterned headscarf, a broad cardigan, a sturdy build, a dark skirt and a shopping tote.
 * It is not based on any photo or real face; the look is only the description above.
 *
 * Shapes are tested pixel by pixel, drawn back to front, then a one pixel ink outline is added
 * to every empty pixel that touches the figure. Idle and walk poses share the same shapes.
 */

export const BABUSHKA_W = 28;
export const BABUSHKA_H = 40;

export type BabushkaPose = 'idle0' | 'idle1' | 'walk0' | 'walk1';
export const BABUSHKA_POSES: readonly BabushkaPose[] = ['idle0', 'idle1', 'walk0', 'walk1'];

export const BABUSHKA_COLOURS = {
  ink: '#2a1d1a',
  scarf: '#b8473d',
  scarfDot: '#e8955a',
  skin: '#d9a077',
  skinShade: '#b97f58',
  mouth: '#7a4a33',
  cardi: '#6f7d3c',
  cardiShade: '#56612d',
  skirt: '#264a30',
  skirtDot: '#3f6d4a',
  tights: '#5b4a3f',
  boot: '#2a2c28',
  bootHi: '#43463f',
  bag: '#e8955a',
  bagShade: '#c9683a',
} as const;

type Colour = (typeof BABUSHKA_COLOURS)[keyof typeof BABUSHKA_COLOURS];
/** Pixel index test: x and y are pixel indexes (0 at the top-left), the centre is sampled at +0.5. */
type Test = (x: number, y: number) => boolean;
interface Part {
  colour: Colour;
  test: Test;
}

/** Vertical lift for the upper body (breathing) and for the feet (a step). */
interface Motion {
  bob: number;
  leftLift: number;
  rightLift: number;
}

const MOTION: Record<BabushkaPose, Motion> = {
  idle0: { bob: 0, leftLift: 0, rightLift: 0 },
  idle1: { bob: 1, leftLift: 0, rightLift: 0 },
  walk0: { bob: 0, leftLift: 1, rightLift: 0 },
  walk1: { bob: 0, leftLift: 0, rightLift: 1 },
};

const CX = 14; // figure centre, in continuous pixel coordinates (the middle of the 28 wide sprite)
const inEllipse = (px: number, py: number, cx: number, cy: number, rx: number, ry: number) => ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1;
const box = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

/** The figure's parts, back to front, for one pose. */
export function babushkaParts(pose: BabushkaPose): Part[] {
  const m = MOTION[pose];
  // Upper body moves up by `bob` pixels; the feet lift by their own amount.
  const up = (t: Test): Test => (x, y) => t(x, y + m.bob);
  const leftFoot = (dx: number, dy: number, t: Test): Test => (x, y) => t(x - dx, y - dy);
  const lift = m.leftLift;
  const rlift = m.rightLift;

  const legsLeft = (x: number, y: number) => box(x, y, 10, 33, 13, 35);
  const legsRight = (x: number, y: number) => box(x, y, 14, 33, 17, 35);
  const bootLeft = (x: number, y: number) => box(x, y, 9, 36, 13, 38);
  const bootRight = (x: number, y: number) => box(x, y, 14, 36, 18, 38);

  const skirt = (x: number, y: number) => {
    const px = x + 0.5;
    const half = 7.5 + Math.max(0, y - 25) * 0.15;
    return y >= 25 && y <= 33 && Math.abs(px - CX) <= half;
  };
  const torso = (x: number, y: number) => {
    const px = x + 0.5;
    const half = y <= 20 ? 8 : 7;
    return y >= 16 && y <= 24 && Math.abs(px - CX) <= half;
  };
  const armLeft = (x: number, y: number) => box(x, y, 3, 17, 5, 25);
  const armRight = (x: number, y: number) => box(x, y, 22, 17, 24, 25);
  const handLeft = (x: number, y: number) => box(x, y, 3, 26, 5, 27);
  const handRight = (x: number, y: number) => box(x, y, 22, 26, 24, 27);
  const neck = (x: number, y: number) => box(x, y, 12, 15, 15, 17);
  const scarfHead = (x: number, y: number) => inEllipse(x + 0.5, y + 0.5, CX, 8, 7, 7.5);
  const face = (x: number, y: number) => y >= 7 && inEllipse(x + 0.5, y + 0.5, CX, 10.5, 4.5, 4.5);
  const scarfTail = (x: number, y: number) => box(x, y, 18, 14, 20, 18) && !face(x, y);
  const bag = (x: number, y: number) => box(x, y, 21, 30, 25, 36);
  const bagHandle = (x: number, y: number) => (y === 28 && x >= 22 && x <= 24) || ((x === 22 || x === 24) && y === 29);
  const brows = (x: number, y: number) => (y === 8 && (x === 10 || x === 11 || x === 16 || x === 17)) || ((x === 12 || x === 15) && y === 9);
  const eyes = (x: number, y: number) => y === 10 && (x === 11 || x === 16);
  const nose = (x: number, y: number) => y === 12 && (x === 13 || x === 14);
  const mouth = (x: number, y: number) => y === 14 && x >= 12 && x <= 15;

  const scarfPattern = (x: number, y: number) => (x * 3 + y * 2) % 6 === 0;
  const skirtPattern = (x: number, y: number) => (x + y) % 4 === 0;

  return [
    // legs and boots, the back layer
    { colour: BABUSHKA_COLOURS.tights, test: leftFoot(0, lift, legsLeft) },
    { colour: BABUSHKA_COLOURS.tights, test: leftFoot(0, rlift, legsRight) },
    { colour: BABUSHKA_COLOURS.boot, test: leftFoot(0, lift, bootLeft) },
    { colour: BABUSHKA_COLOURS.boot, test: leftFoot(0, rlift, bootRight) },
    { colour: BABUSHKA_COLOURS.bootHi, test: leftFoot(0, lift, (x, y) => bootLeft(x, y) && y === 36) },
    { colour: BABUSHKA_COLOURS.bootHi, test: leftFoot(0, rlift, (x, y) => bootRight(x, y) && y === 36) },
    // skirt, then the cardigan
    { colour: BABUSHKA_COLOURS.skirt, test: up(skirt) },
    { colour: BABUSHKA_COLOURS.skirtDot, test: up((x, y) => skirt(x, y) && skirtPattern(x, y)) },
    { colour: BABUSHKA_COLOURS.cardi, test: up(torso) },
    { colour: BABUSHKA_COLOURS.cardiShade, test: up((x, y) => torso(x, y) && (x === 13 || x === 14) && y >= 17) },
    { colour: BABUSHKA_COLOURS.cardiShade, test: up(armLeft) },
    { colour: BABUSHKA_COLOURS.cardiShade, test: up(armRight) },
    // hands and the shopping tote on the right
    { colour: BABUSHKA_COLOURS.skin, test: up(handLeft) },
    { colour: BABUSHKA_COLOURS.skin, test: up(handRight) },
    { colour: BABUSHKA_COLOURS.bag, test: up(bag) },
    { colour: BABUSHKA_COLOURS.bagShade, test: up((x, y) => bag(x, y) && y === 36) },
    { colour: BABUSHKA_COLOURS.bagShade, test: up(bagHandle) },
    // neck, headscarf and face
    { colour: BABUSHKA_COLOURS.skinShade, test: up(neck) },
    { colour: BABUSHKA_COLOURS.scarf, test: up(scarfHead) },
    { colour: BABUSHKA_COLOURS.scarfDot, test: up((x, y) => scarfHead(x, y) && scarfPattern(x, y)) },
    { colour: BABUSHKA_COLOURS.scarf, test: up(scarfTail) },
    { colour: BABUSHKA_COLOURS.skin, test: up(face) },
    { colour: BABUSHKA_COLOURS.skinShade, test: up(nose) },
    // a stern, fond face
    { colour: BABUSHKA_COLOURS.ink, test: up(brows) },
    { colour: BABUSHKA_COLOURS.ink, test: up(eyes) },
    { colour: BABUSHKA_COLOURS.mouth, test: up(mouth) },
  ];
}

/** Which pixels are part of the figure (before the outline), for tests and for drawing. */
function coverage(pose: BabushkaPose): (Colour | null)[] {
  const out: (Colour | null)[] = new Array(BABUSHKA_W * BABUSHKA_H).fill(null);
  for (const part of babushkaParts(pose)) {
    for (let y = 0; y < BABUSHKA_H; y++) {
      for (let x = 0; x < BABUSHKA_W; x++) {
        if (part.test(x, y)) out[y * BABUSHKA_W + x] = part.colour;
      }
    }
  }
  return out;
}

/** Draws one pose of Shotgun Babushka into a pixel buffer, with a one pixel ink outline. */
export function renderBabushka(pose: BabushkaPose = 'idle0'): PixelBuffer {
  const body = coverage(pose);
  const buf = new PixelBuffer(BABUSHKA_W, BABUSHKA_H);
  for (let y = 0; y < BABUSHKA_H; y++) {
    for (let x = 0; x < BABUSHKA_W; x++) {
      const i = y * BABUSHKA_W + x;
      const c = body[i];
      if (c) {
        buf.set(x, y, c);
        continue;
      }
      const touches = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ].some(([nx, ny]) => nx >= 0 && ny >= 0 && nx < BABUSHKA_W && ny < BABUSHKA_H && body[ny * BABUSHKA_W + nx] !== null);
      if (touches) buf.set(x, y, BABUSHKA_COLOURS.ink);
    }
  }
  return buf;
}
