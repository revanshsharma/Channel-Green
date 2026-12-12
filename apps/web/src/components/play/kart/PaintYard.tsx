'use client';
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { closeKart, setKartMuted } from '@/game/kart/store';
import { ART_PX } from '@/game/kart/render';
import { drawPaintYard } from '@/game/kart/paintyard-draw';
import { CAN_COLOURS, SPRAY_RADIUS, cellAt, clearWall, currentWall, pickColour, stepColour, sprayCells, wallLayout } from '@/game/kart/paintyard';
import { playShake, setSoundMuted, unlockSound } from '@/game/kart/sound';

/** How long the can rattles after a colour pick or a press, in seconds. */
const SHAKE_TIME = 0.5;

/**
 * The paint yard: a graffiti wall seen in first person, and a spray can. Hold the mouse (or a
 * finger) on the wall to spray; pick a colour from the can's row or with the keys 1 to 5.
 * The wall is kept for the page visit, so leaving and coming back keeps the paint.
 */
export function PaintYard({ muted, onGarage }: { muted: boolean; onGarage: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wall = useRef(currentWall()).current;
  const [colour, setColour] = useState(0);
  const colourRef = useRef(0);
  const shakeRef = useRef(0);
  const cursorRef = useRef<{ x: number; y: number } | null>(null);
  const sprayingRef = useRef(false);
  const [painted, setPainted] = useState(0);

  useEffect(() => {
    setSoundMuted(muted);
  }, [muted]);

  const choose = (next: number) => {
    const c = pickColour(colourRef.current, next);
    colourRef.current = c;
    setColour(c);
    shakeRef.current = SHAKE_TIME;
    void unlockSound().then(() => playShake());
  };

  // the paint yard frame loop: spray while held, then draw
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = performance.now();
    let paintedShown = -1;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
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
        const L = wallLayout(W, H, ART_PX);
        const cur = cursorRef.current;
        const hit = cur ? cellAt(L, cur.x, cur.y) : null;
        if (sprayingRef.current && hit) {
          sprayCells(wall, hit.col, hit.row, colourRef.current, SPRAY_RADIUS);
        }
        shakeRef.current = Math.max(0, shakeRef.current - dt);
        drawPaintYard(ctx, W, H, wall, colourRef.current, shakeRef.current, cur, sprayingRef.current && !!hit, now / 1000);
        let n = 0;
        for (let i = 0; i < wall.length; i++) if (wall[i] >= 0) n++;
        if (n !== paintedShown) {
          paintedShown = n;
          setPainted(n);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (k >= '1' && k <= String(CAN_COLOURS.length)) {
        choose(Number(k) - 1);
      } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault();
        choose(stepColour(colourRef.current, k === 'ArrowLeft' ? -1 : 1));
      }
    };
    window.addEventListener('keydown', onKey);
    const stop = () => {
      sprayingRef.current = false;
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      sprayingRef.current = false;
      cursorRef.current = null;
    };
    // choose reads only refs, so the loop is set up once
  }, [wall]);

  const locate = (e: RPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    cursorRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  return (
    <>
      <div className="relative min-h-0 flex-1">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          style={{ touchAction: 'none', cursor: 'crosshair' }}
          role="img"
          aria-label={`Graffiti wall, first person view. ${painted === 0 ? 'Bare wall' : 'Painted'}. Spray colour: ${CAN_COLOURS[colour].name}.`}
          onPointerDown={(e) => {
            locate(e);
            e.currentTarget.setPointerCapture?.(e.pointerId);
            sprayingRef.current = true;
            shakeRef.current = SHAKE_TIME;
            void unlockSound().then(() => playShake());
          }}
          onPointerMove={(e) => locate(e)}
          onPointerLeave={() => {
            if (!sprayingRef.current) cursorRef.current = null;
          }}
          onContextMenu={(e) => e.preventDefault()}
        />

        <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-col items-center gap-1 text-center">
          <p className="font-pixel text-sm text-olive-soft">Paint yard</p>
          <div className="panel px-6 py-2">
            <h2 className="font-pixel text-2xl text-neon">Graffiti wall</h2>
            <p className="text-xs text-olive-soft">Hold the mouse on the wall to spray. Keys 1 to 5 or the arrows pick a colour.</p>
          </div>
        </div>
      </div>

      <div className="panel m-3 space-y-3 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="radiogroup" aria-label="Spray colour" className="flex flex-wrap gap-2">
            {CAN_COLOURS.map((c, i) => (
              <button
                key={c.name}
                type="button"
                role="radio"
                aria-checked={colour === i}
                aria-label={`${c.name}, key ${i + 1}`}
                className="btn btn-sm flex items-center gap-2"
                onClick={() => choose(i)}
              >
                <span aria-hidden="true" className="inline-block h-4 w-4 border border-ink" style={{ background: c.hex }} />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-quiet" onClick={() => { clearWall(); setPainted(0); }}>Clear wall</button>
            <button type="button" className="btn" onClick={() => onGarage()}>Garage</button>
            <button type="button" className="btn btn-quiet" aria-pressed={muted} onClick={() => setKartMuted(!muted)}>
              {muted ? 'Sound off' : 'Sound on'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => closeKart()}>Leave</button>
          </div>
        </div>
        <p className="text-xs text-olive-soft">The can rattles when you pick a colour or start spraying.</p>
        <span className="sr-only" data-testid="paint-count">{painted} cells painted</span>
      </div>
    </>
  );
}
