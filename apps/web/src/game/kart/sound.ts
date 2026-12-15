/**
 * Kart sound. An engine hum that rises with speed, a checkpoint chime, a countdown beep, a finish
 * jingle (CC0 files in public/kart/sfx, see CREDITS), plus a horn, a tyre skid, the engine and a spray can rattle made in code.
 * Audio only starts after a player gesture (the race is started by a click), and nothing plays
 * while sound is muted. This module touches the page only inside functions, so tests can import it.
 */

export type SfxName = 'pickup' | 'countdown' | 'finish';
const FILES: Record<SfxName, string> = {
  pickup: 'pickup',
  countdown: 'countdown',
  finish: 'finish',
};

/** Seconds between two skid sounds, so a long hard turn gives a few squeals, not a drone. */
export const SKID_COOLDOWN = 0.6;
const MASTER_LEVEL = 0.8;
/** Engine pitch at rest, in hertz; it rises with speed. */
const ENGINE_BASE_HZ = 46;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let loading: Promise<void> | null = null;
const buffers = new Map<string, AudioBuffer>();
let engineOsc: OscillatorNode | null = null;
let engineGain: GainNode | null = null;
let skidBuf: AudioBuffer | null = null;
let muted = false;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Engine loop speed-up for a speed fraction (0 at rest, 1 at top speed). */
export function engineRate(speedFrac: number): number {
  return 0.55 + 1.05 * clamp01(speedFrac);
}

/** Engine loudness: quiet at rest, louder with speed and with the gas pressed. */
export function engineLevel(speedFrac: number, gas: boolean): number {
  return (0.12 + 0.2 * clamp01(speedFrac)) * (gas ? 1 : 0.7);
}

/** A tyre squeal when the wheel is turned all the way at a fair pace (speed in metres per second). */
export function isHardTurn(steer: number, speed: number): boolean {
  return Math.abs(steer) >= 1 && speed >= 12;
}

/** Creates the audio context and loads the sound files. Call it from a click or key press. */
export async function unlockSound(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_LEVEL;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') await ctx.resume();
  if (!loading) {
    const audio = ctx;
    loading = Promise.all(
      (Object.keys(FILES) as Array<keyof typeof FILES>).map(async (name) => {
        const res = await fetch(`/kart/sfx/${FILES[name]}.ogg`);
        buffers.set(name, await audio.decodeAudioData(await res.arrayBuffer()));
      }),
    )
      .then(() => undefined)
      .catch(() => {
        loading = null;
      });
  }
  await loading;
}

/** Mutes or unmutes everything; the engine keeps running silently so it can come back at once. */
export function setSoundMuted(m: boolean): void {
  muted = m;
  if (ctx && master) master.gain.setTargetAtTime(m ? 0 : MASTER_LEVEL, ctx.currentTime, 0.05);
}

export function playSfx(name: SfxName, volume = 0.7): void {
  if (!ctx || !master || muted) return;
  const buf = buffers.get(name);
  if (!buf) return;
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = buf;
  g.gain.value = volume;
  src.connect(g).connect(master);
  src.start();
}

/** Engine hum: a low sawtooth through a low-pass filter, made in code (no sample, no licence). */
export function startEngine(): void {
  if (!ctx || !master || engineOsc) return;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.value = ENGINE_BASE_HZ;
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  g.gain.value = 0;
  osc.connect(filter).connect(g).connect(master);
  osc.start();
  engineOsc = osc;
  engineGain = g;
}

/** Follows the car: pitch and loudness track the speed fraction and the gas pedal. */
export function updateEngine(speedFrac: number, gas: boolean): void {
  if (!ctx || !engineOsc || !engineGain) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(ENGINE_BASE_HZ * engineRate(speedFrac), t, 0.08);
  engineGain.gain.setTargetAtTime(engineLevel(speedFrac, gas), t, 0.1);
}

export function stopEngine(): void {
  try {
    engineOsc?.stop();
  } catch {
    // already stopped
  }
  engineOsc?.disconnect();
  engineGain?.disconnect();
  engineOsc = null;
  engineGain = null;
}

/** A two-note car horn, made from two square waves. */
export function playHorn(): void {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
  g.gain.setValueAtTime(0.16, t + 0.42);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  g.connect(master);
  for (const freq of [392, 494]) {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq;
    osc.connect(g);
    osc.start(t);
    osc.stop(t + 0.5);
  }
}

/** One knock of a spray can rattle: when it happens (seconds from the start) and how hard. */
export interface Knock {
  at: number;
  gain: number;
}

/**
 * The knocks of a spray can being shaken: ten to fourteen hard taps, close together and a little
 * uneven, the last ones softer. The whole rattle lasts under half a second.
 */
export function shakeKnocks(rnd: () => number = Math.random): Knock[] {
  const n = 10 + Math.floor(rnd() * 5);
  const out: Knock[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += 0.02 + rnd() * 0.014;
    const fade = 1 - i / (n * 1.6);
    out.push({ at: t, gain: (0.45 + 0.55 * rnd()) * fade });
  }
  return out;
}

let rattleBuf: AudioBuffer | null = null;

/** A spray can rattling: a run of short metallic clicks, made from noise in code (no sample). */
export function playShake(volume = 0.5): void {
  if (!ctx || !master || muted) return;
  if (!rattleBuf) {
    rattleBuf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.03), ctx.sampleRate);
    const data = rattleBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }
  const t0 = ctx.currentTime + 0.01;
  for (const k of shakeKnocks()) {
    const t = t0 + k.at;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    src.buffer = rattleBuf;
    filter.type = 'bandpass';
    filter.frequency.value = 2600 + Math.random() * 1400;
    filter.Q.value = 3;
    g.gain.setValueAtTime(volume * k.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    src.connect(filter).connect(g).connect(master);
    src.start(t);
    src.stop(t + 0.035);
  }
}

/** A short squeal: band-passed noise that fades out. */
export function playSkid(): void {
  if (!ctx || !master || muted) return;
  if (!skidBuf) {
    skidBuf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = skidBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = skidBuf;
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  filter.Q.value = 1.2;
  g.gain.setValueAtTime(0.22, t);
  g.gain.setTargetAtTime(0.0001, t + 0.15, 0.08);
  src.connect(filter).connect(g).connect(master);
  src.start(t);
  src.stop(t + 0.5);
}
