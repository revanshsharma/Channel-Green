'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CARS, SPORTSCAR_IDS, carById, type CarDef } from '@/game/kart/cars';
import { closeKart, kartStore, recordLap, setCarIndex, setKartMuted, useKart } from '@/game/kart/store';
import { getTrack, type Track } from '@/game/kart/track';
import { getStreet, stepActors } from '@/game/kart/street';
import { boostTune, hopHeight, loopDelta, stepBoost, stepShake, type Spark } from '@/game/kart/feel';
import { PaintYard } from './PaintYard';
import { powerTune } from '@/game/kart/power';
import { loadPet } from '@/pet/store';
import { powerFor } from '@channel-green/shared';
import { NO_INPUT, startState, stepCar, tuning, type CarState, type Input } from '@/game/kart/physics';
import { COUNTDOWN_SECONDS, formatLap, newRace, passProgress, tickRace, type Race, type Phase } from '@/game/kart/race';
import { drawCarPreview, drawChase, drawSide, drawTop, makePetals, stepPetals, type Petal, type View } from '@/game/kart/render';
import { makeNpcs, stepNpcs, type Npc } from '@/game/kart/npc';
import {
  SKID_COOLDOWN,
  isHardTurn,
  playHorn,
  playSfx,
  playSkid,
  setSoundMuted,
  startEngine,
  stopEngine,
  unlockSound,
  updateEngine,
} from '@/game/kart/sound';

/** How many NPC karts drive the track with the player: five rivals, six karts in all. */
const NPC_COUNT = 5;
/** Laps in one race. */
const RACE_LAPS = 3;

/** The Kart screen: a garage to pick a car, then one lap of the MPEB Road loop. */
export function KartOverlay() {
  const kart = useKart();
  const [mode, setMode] = useState<'garage' | 'race' | 'paint'>('garage');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeKart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-forest-deep text-cream" role="dialog" aria-modal="true" aria-label="Kart mode">
      {mode === 'garage' && <Garage carIndex={kart.carIndex} bestLap={kart.bestLap} onRace={() => setMode('race')} onPaint={() => setMode('paint')} />}
      {mode === 'race' && (
        <Race carIndex={kart.carIndex} bestLap={kart.bestLap} muted={kart.muted} onGarage={() => setMode('garage')} />
      )}
      {mode === 'paint' && <PaintYard muted={kart.muted} onGarage={() => setMode('garage')} />}
    </div>
  );
}

function StatBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-24 shrink-0">{label}</span>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={value}
        aria-valuetext={`${value} out of 10`}
        className="h-3 flex-1 overflow-hidden rounded-sm border border-moss bg-forest"
      >
        <div className="h-full bg-orange" style={{ width: `${value * 10}%` }} />
      </div>
      <span className="w-6 text-right font-mono text-olive-soft">{value}</span>
    </div>
  );
}

function Garage({ carIndex, bestLap, onRace, onPaint }: { carIndex: number; bestLap: number | null; onRace: () => void; onPaint: () => void }) {
  const car = CARS[carIndex];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const carRef = useRef<CarDef>(car);

  useEffect(() => {
    carRef.current = car;
  }, [car]);

  // Turn the chosen car slowly on the canvas. The canvas is resized to its box on each frame.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = performance.now();
    let yaw = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      yaw += dt * 0.7;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      if (W > 0 && H > 0) {
        const pw = Math.round(W * dpr);
        const ph = Math.round(H * dpr);
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
        drawCarPreview(ctx, W, H, dpr, carRef.current, yaw);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') setCarIndex(carIndex - 1);
      else if (k === 'arrowright' || k === 'd') setCarIndex(carIndex + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [carIndex]);

  return (
    <>
      <div className="relative min-h-0 flex-1">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" role="img" aria-label={`${car.name} in the garage`} />
        <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-col items-center gap-1 text-center">
          <p className="font-pixel text-sm text-olive-soft">Garage</p>
          <div className="panel px-6 py-2" data-testid="kart-nameplate">
            <h2 className="font-pixel text-3xl text-neon">{car.name}</h2>
            <p className="text-xs uppercase tracking-widest text-olive-soft">
              {car.tag} class - car {carIndex + 1} of {CARS.length}
            </p>
          </div>
        </div>
        <div className="absolute inset-y-0 left-2 flex items-center">
          <button type="button" className="btn btn-sm" aria-label="Previous car" onClick={() => setCarIndex(carIndex - 1)}>
            <span aria-hidden="true">{'<'}</span>
          </button>
        </div>
        <div className="absolute inset-y-0 right-2 flex items-center">
          <button type="button" className="btn btn-sm" aria-label="Next car" onClick={() => setCarIndex(carIndex + 1)}>
            <span aria-hidden="true">{'>'}</span>
          </button>
        </div>
      </div>

      <div className="panel m-3 space-y-3 p-3">
        <StatBar label="Speed" value={car.stats.speed} />
        <StatBar label="Handling" value={car.stats.handling} />
        <StatBar label="Acceleration" value={car.stats.accel} />
        <p className="text-xs text-olive-soft">Best lap on this device: <span className="font-mono text-cream">{formatLap(bestLap)}</span></p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-olive-soft">Left and right arrows change the car. Escape leaves.</p>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => closeKart()}>Leave</button>
            <button type="button" className="btn" onClick={onPaint}>Paint yard</button>
            <button type="button" className="btn btn-primary" autoFocus onClick={onRace}>Race</button>
          </div>
        </div>
      </div>
    </>
  );
}

interface Dot {
  x: number;
  y: number;
  me: boolean;
}

interface Hud {
  phase: Phase;
  t: number;
  lapTime: number | null;
  lap: number;
  laps: number;
  speed: number;
  heading: number;
  offroad: boolean;
  boost: number;
  place: number;
  total: number;
  dots: Dot[];
}

/** The view names, in the order the C key moves through them. */
const NEXT_VIEW: Record<View, View> = { side: 'chase', chase: 'top', top: 'side' };
const VIEW_LABEL: Record<View, string> = { side: '2D side (C)', chase: 'Chase view (C)', top: 'Top view (C)' };
const VIEW_NAME: Record<View, string> = { side: '2D side', chase: 'chase', top: 'top' };

function ordinal(n: number): string {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffix[(v - 20) % 10] || suffix[v] || 'th'}`;
}

/** How many karts are ahead of the player on the loop: a kart ahead has a positive gap. */
function placeOf(state: CarState, npcs: Npc[], length: number): number {
  let ahead = 0;
  for (const n of npcs) if (loopDelta(n.metres, state.metres, length) > 0) ahead++;
  return ahead + 1;
}

interface MapBox {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

function mapBox(track: Track): MapBox {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of track.points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.06;
  return { x0: x0 - pad, y0: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

/** The track as a small map in the top-right corner, with the karts as dots. */
function MiniMap({ track, dots }: { track: Track; dots: Dot[] }) {
  const box = useMemo(() => mapBox(track), [track]);
  const line = useMemo(() => [...track.points, track.points[0]].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '), [track]);
  const r = box.w / 45;
  return (
    <svg viewBox={`${box.x0} ${box.y0} ${box.w} ${box.h}`} className="h-24 w-32 text-cream" aria-hidden="true">
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth={r * 0.9} strokeLinejoin="round" />
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.me ? r * 1.7 : r} fill={d.me ? '#e8955a' : '#5a7fb0'} />
      ))}
    </svg>
  );
}

interface Touch {
  gas: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
}

function Race({ carIndex, bestLap, muted, onGarage }: { carIndex: number; bestLap: number | null; muted: boolean; onGarage: () => void }) {
  const car = CARS[carIndex];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View>('side');
  const touchRef = useRef<Touch>({ gas: false, brake: false, left: false, right: false, boost: false });
  // held keys live outside the race effect so a restart does not forget keys still pressed
  const heldRef = useRef<Set<string>>(new Set());
  const [view, setView] = useState<View>('side');
  const [restartKey, setRestartKey] = useState(0);
  const [hud, setHud] = useState<Hud>({
    phase: 'countdown',
    t: 0,
    lapTime: null,
    lap: 1,
    laps: RACE_LAPS,
    speed: 0,
    heading: 0,
    offroad: false,
    boost: 1,
    place: 1,
    total: NPC_COUNT + 1,
    dots: [],
  });

  useEffect(() => {
    setSoundMuted(muted);
  }, [muted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    (document.activeElement as HTMLElement | null)?.blur?.();

    const track = getTrack();
    const tune = tuning(car.stats);
    // the doodle pet's power, if the player has made a pet (only quick start is wired so far)
    const petRecord = loadPet();
    const petPowerId = petRecord ? powerFor(petRecord.seed).id : null;
    let state: CarState = startState(track);
    let race: Race = newRace(RACE_LAPS);
    // the AI field is a fresh random pick of sportscars, re-coloured, on every race start
    const rivals = SPORTSCAR_IDS.map((id) => carById(id)).filter((c): c is CarDef => !!c && c.id !== car.id);
    const npcs: Npc[] = makeNpcs(track, rivals.length > 0 ? rivals : CARS, NPC_COUNT);
    let alive = true;
    let lastSkid = -1;
    let lastSecond = -1;
    void unlockSound().then(() => {
      if (alive) startEngine();
    });
    const W0 = canvas.clientWidth || 800;
    const H0 = canvas.clientHeight || 600;
    const petals: Petal[] = makePetals(90, W0, H0);
    const keys = heldRef.current;
    const street = getStreet(track);
    const sparks: Spark[] = [];
    let boostMeter = 1;
    let shake = 0;
    let hudClock = 0;
    let raf = 0;
    let last = performance.now();
    let clock = 0;

    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === 'c' && !e.repeat) {
        const next = NEXT_VIEW[viewRef.current];
        viewRef.current = next;
        setView(next);
      } else if (k === 'r' && !e.repeat) {
        setRestartKey((n) => n + 1);
      } else if (k === 'h' && !e.repeat) {
        playHorn();
      } else if (k === 'm' && !e.repeat) {
        setKartMuted(!kartStore.get().muted);
      }
      keys.add(k);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    // a key released while the window or tab has no focus never sends keyup, so forget every held key and pad
    const release = () => {
      keys.clear();
      touchRef.current = { gas: false, brake: false, left: false, right: false, boost: false };
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') release();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', onVisibility);

    const readInput = (): Input => {
      const t = touchRef.current;
      const left = keys.has('arrowleft') || keys.has('a') || t.left;
      const right = keys.has('arrowright') || keys.has('d') || t.right;
      return {
        gas: keys.has('arrowup') || keys.has('w') || t.gas,
        brake: keys.has('arrowdown') || keys.has('s') || keys.has(' ') || t.brake,
        steer: (right ? 1 : 0) - (left ? 1 : 0),
      };
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock += dt;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      if (W > 0 && H > 0) {
        const pw = Math.round(W * dpr);
        const ph = Math.round(H * dpr);
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }

        const before = race.phase;
        const hadCp1 = race.cp1;
        const hadCp2 = race.cp2;
        const input = race.phase === 'running' ? readInput() : NO_INPUT;
        // boost: Shift, B or the boost pad, while gas is held and the meter has charge
        const wantBoost = race.phase === 'running' && (keys.has('shift') || keys.has('b') || touchRef.current.boost);
        const boost = stepBoost(boostMeter, wantBoost, input.gas, dt);
        boostMeter = boost.meter;
        state = stepCar(state, input, boostTune(powerTune(tune, petPowerId, race.phase, race.raceTime), boost.active), track, dt);
        shake = stepShake(shake, boost.active, dt);
        const hop = hopHeight(state.metres, street.bumps, track.length);
        tickRace(race, dt);
        passProgress(race, state.metres, track.length);
        if (before !== 'finished' && race.phase === 'finished' && race.lapTime !== null) recordLap(race.lapTime);
        stepNpcs(npcs, track, dt);

        // sound: countdown beeps, checkpoint chime, finish jingle, engine pitch, skids
        const speed = Math.abs(state.v);
        if (race.phase === 'countdown') {
          const sec = Math.ceil(COUNTDOWN_SECONDS - race.t);
          if (sec !== lastSecond) {
            lastSecond = sec;
            playSfx('countdown');
          }
        }
        if ((!hadCp1 && race.cp1) || (!hadCp2 && race.cp2)) playSfx('pickup');
        if (before !== 'finished' && race.phase === 'finished') playSfx('finish');
        updateEngine(speed / tune.topSpeed, input.gas);
        if (race.phase === 'running' && isHardTurn(input.steer, speed) && clock - lastSkid > SKID_COOLDOWN) {
          lastSkid = clock;
          playSkid();
        }

        stepPetals(petals, dt, W, H, now / 1000, speed);
        stepActors(street.actors, track.length, dt);
        const feel = { time: clock, dt, boosting: boost.active, hop, shake, sparks, street };
        if (viewRef.current === 'side') drawSide(ctx, W, H, dpr, track, state, car, petals, npcs, feel);
        else if (viewRef.current === 'chase') drawChase(ctx, W, H, dpr, track, state, car, petals, npcs, feel);
        else drawTop(ctx, W, H, dpr, track, state, car, petals, npcs);

        hudClock += dt;
        if (hudClock > 0.1 || before !== race.phase) {
          hudClock = 0;
          setHud({
            phase: race.phase,
            t: race.t,
            lapTime: race.lapTime,
            lap: race.lap,
            laps: race.laps,
            speed: Math.round(Math.abs(state.v) * 3.6),
            heading: state.heading,
            offroad: state.offroad,
            boost: boostMeter,
            place: placeOf(state, npcs, track.length),
            total: npcs.length + 1,
            dots: [
              { x: state.x, y: state.y, me: true },
              ...npcs.map((n) => ({ x: n.x, y: n.y, me: false })),
            ],
          });
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', onVisibility);
      touchRef.current = { gas: false, brake: false, left: false, right: false, boost: false };
      alive = false;
      stopEngine();
    };
  }, [car, restartKey]);

  const press = (key: keyof Touch, on: boolean) => {
    touchRef.current = { ...touchRef.current, [key]: on };
  };
  const pad = (key: keyof Touch, label: string, text: string) => (
    <button
      type="button"
      className="touch-pad"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        press(key, true);
      }}
      onPointerUp={() => press(key, false)}
      onPointerCancel={() => press(key, false)}
      onLostPointerCapture={() => press(key, false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span aria-hidden="true">{text}</span>
    </button>
  );

  const lapShown = hud.phase === 'finished' ? hud.lapTime : hud.t;
  const track = useMemo(() => getTrack(), []);
  const banner =
    hud.phase === 'countdown' ? String(Math.max(1, Math.ceil(COUNTDOWN_SECONDS - hud.t))) : hud.phase === 'running' && hud.t < 0.6 ? 'GO!' : null;

  return (
    <div className="relative min-h-0 flex-1">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" role="img" aria-label={`${car.name} on the cherry blossom road, ${VIEW_NAME[view]} view`} />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
        <div className="panel px-3 py-1.5" data-testid="kart-place">
          <p className="font-pixel text-neon">{ordinal(hud.place)}/{hud.total}</p>
          <p className="text-xs text-olive-soft" data-testid="kart-lap-count">Lap {Math.min(hud.lap, hud.laps)}/{hud.laps}</p>
          <p className="font-mono text-xl" data-testid="kart-lap">{formatLap(lapShown)}</p>
          <p className="text-xs text-olive-soft">Best {formatLap(bestLap)}</p>
        </div>
        <div className="panel p-2">
          <MiniMap track={track} dots={hud.dots} />
        </div>
      </div>

      {banner && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="font-pixel text-7xl text-neon" style={{ textShadow: '4px 4px 0 #2a1d1a' }} aria-live="assertive" data-testid="kart-banner">{banner}</span>
        </div>
      )}

      {hud.phase === 'finished' && (
        <div className="absolute inset-0 grid place-items-center bg-forest-deep/70 p-4">
          <div className="panel max-w-sm p-4 text-center" role="alert">
            <h2 className="font-pixel text-2xl text-orange">Lap done</h2>
            <p className="mt-2 font-mono text-2xl">{formatLap(hud.lapTime)}</p>
            <p className="mt-1 text-sm text-olive-soft">Best on this device: {formatLap(bestLap)}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-primary" onClick={() => setRestartKey((n) => n + 1)}>Race again</button>
              <button type="button" className="btn" onClick={onGarage}>Garage</button>
              <button type="button" className="btn btn-quiet" onClick={() => closeKart()}>Leave</button>
            </div>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-3">
        <div className="pointer-events-auto flex items-end gap-2">
          <div className="grid h-14 w-14 place-items-center panel rounded-full" aria-hidden="true" data-testid="kart-compass">
            <div className="relative h-10 w-10" style={{ transform: `rotate(${-hud.heading}rad)` }}>
              <span className="absolute left-1/2 top-0 -translate-x-1/2 font-pixel text-[10px] text-orange">N</span>
            </div>
          </div>
          <div className="panel flex items-center gap-3 rounded-full px-4 py-1.5">
            <p className="font-mono text-lg" data-testid="kart-speed">{hud.speed} km/h</p>
            <div className="h-2 w-20 border border-ink bg-charcoal" aria-label="Boost meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hud.boost * 100)} data-testid="kart-boost">
              <div className="h-full bg-neon" style={{ width: `${Math.round(hud.boost * 100)}%` }} />
            </div>
          </div>
          <p className="max-w-xs text-[11px] text-olive-soft">{car.name}{hud.offroad ? ' - off the road' : ''}. Arrows steer, Up gas, Down brake, Shift boost.</p>
        </div>
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-sm" onClick={() => { const n = NEXT_VIEW[viewRef.current]; viewRef.current = n; setView(n); }}>
              {VIEW_LABEL[view]}
            </button>
            <button type="button" className="btn btn-sm btn-quiet" aria-pressed={muted} onClick={() => setKartMuted(!muted)}>
              {muted ? 'Sound off [M]' : 'Sound on [M]'}
            </button>
            <button type="button" className="btn btn-sm" onClick={onGarage}>Garage</button>
          </div>
          <p className="text-[10px] text-olive-soft">Restart [R] - Horn [H] - Leave [Esc]</p>
        </div>
        <div className="touch-ui pointer-events-auto items-end gap-2">
          <div className="grid grid-cols-2 gap-1">
            {pad('left', 'Steer left', '◀')}
            {pad('right', 'Steer right', '▶')}
          </div>
          <div className="flex flex-col gap-1">
            {pad('gas', 'Gas', 'Gas')}
            {pad('brake', 'Brake', 'Brk')}
            {pad('boost', 'Boost', 'Boost')}
          </div>
        </div>
      </div>
    </div>
  );
}
