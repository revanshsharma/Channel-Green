'use client';
import { useEffect, useRef, useState, type PointerEvent as PointerEv } from 'react';

/** Drawing area, in pixels. The saved PNG is this size. */
export const DOODLE_SIZE = 256;
const PAPER = '#fffdf5';
const UNDO_LIMIT = 30;
const PEN_WIDTH = 5;
const ERASER_WIDTH = 18;

const SWATCHES = ['#1d1b1a', '#ff4d5e', '#ff9f1c', '#ffd23f', '#42d17a', '#4da3ff', '#b377ff'];

type Tool = 'pen' | 'eraser';

interface Props {
  /** A drawing to start from (the pet's current doodle), as a PNG data URL. */
  initial?: string;
  /** Called with the PNG data URL when the player keeps the doodle. */
  onKeep: (dataUrl: string) => void;
  keepLabel?: string;
}

/**
 * The doodle book: a small drawing page with pen, colour, eraser, undo and clear.
 * Everything stays in the browser until the player presses keep.
 */
export function DoodleBook({ initial, onKeep, keepLabel = 'Keep this doodle' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const undoStack = useRef<ImageData[]>([]);
  const [tool, setTool] = useState<Tool>('pen');
  const [colour, setColour] = useState('#1d1b1a');
  const [inked, setInked] = useState(Boolean(initial));
  const [undoCount, setUndoCount] = useState(0);

  const ctx = () => canvasRef.current?.getContext('2d') ?? null;

  const paperFill = () => {
    const c = ctx();
    if (!c) return;
    c.fillStyle = PAPER;
    c.fillRect(0, 0, DOODLE_SIZE, DOODLE_SIZE);
  };

  // Set up the page once, then load any existing doodle onto it.
  useEffect(() => {
    paperFill();
    if (!initial) return;
    const img = new Image();
    img.onload = () => {
      const c = ctx();
      if (!c) return;
      c.drawImage(img, 0, 0, DOODLE_SIZE, DOODLE_SIZE);
    };
    img.src = initial;
    // Runs once on mount. Later changes come from the player's own strokes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushUndo = () => {
    const c = ctx();
    if (!c) return;
    undoStack.current.push(c.getImageData(0, 0, DOODLE_SIZE, DOODLE_SIZE));
    if (undoStack.current.length > UNDO_LIMIT) undoStack.current.shift();
    setUndoCount(undoStack.current.length);
  };

  const pointAt = (e: PointerEv<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * DOODLE_SIZE,
      y: ((e.clientY - rect.top) / rect.height) * DOODLE_SIZE,
    };
  };

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const c = ctx();
    if (!c) return;
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.lineTo(to.x, to.y);
    c.strokeStyle = tool === 'eraser' ? PAPER : colour;
    c.lineWidth = tool === 'eraser' ? ERASER_WIDTH : PEN_WIDTH;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke();
  };

  const onDown = (e: PointerEv<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pushUndo();
    drawing.current = true;
    const p = pointAt(e);
    last.current = p;
    stroke(p, { x: p.x + 0.01, y: p.y });
    if (tool === 'pen') setInked(true);
  };

  const onMove = (e: PointerEv<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const p = pointAt(e);
    stroke(last.current, p);
    last.current = p;
  };

  const onUp = () => {
    drawing.current = false;
    last.current = null;
  };

  const undo = () => {
    const c = ctx();
    const prev = undoStack.current.pop();
    if (!c || !prev) return;
    c.putImageData(prev, 0, 0);
    setUndoCount(undoStack.current.length);
  };

  const clear = () => {
    pushUndo();
    paperFill();
    setInked(false);
  };

  const keep = () => {
    const canvas = canvasRef.current;
    if (!canvas || !inked) return;
    onKeep(canvas.toDataURL('image/png'));
  };

  const toolBtn = (id: Tool, label: string) => (
    <button
      type="button"
      aria-pressed={tool === id}
      onClick={() => setTool(id)}
      className={`btn px-3 py-1 text-sm ${tool === id ? 'btn-primary' : ''}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <canvas
        ref={canvasRef}
        width={DOODLE_SIZE}
        height={DOODLE_SIZE}
        aria-label="Doodle book page"
        role="img"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="w-full max-w-[256px] touch-none self-center border-2 border-olive-soft bg-[#fffdf5]"
        style={{ aspectRatio: '1 / 1', cursor: tool === 'eraser' ? 'cell' : 'crosshair' }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {toolBtn('pen', 'Pen')}
        {toolBtn('eraser', 'Eraser')}
        <label className="flex items-center gap-2 text-sm text-cream">
          <span className="sr-only">Colour</span>
          <input
            type="color"
            aria-label="Pen colour"
            value={colour}
            onChange={(e) => {
              setColour(e.target.value);
              setTool('pen');
            }}
            className="h-8 w-10 cursor-pointer border border-olive-soft bg-transparent"
          />
        </label>
        <div className="flex gap-1" role="group" aria-label="Quick colours">
          {SWATCHES.map((s) => (
            <button
              key={s}
              type="button"
              aria-label={`Colour ${s}`}
              onClick={() => {
                setColour(s);
                setTool('pen');
              }}
              className="h-6 w-6 border border-olive-soft"
              style={{ background: s }}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn px-3 py-1 text-sm" onClick={undo} disabled={undoCount === 0}>
          Undo
        </button>
        <button type="button" className="btn px-3 py-1 text-sm" onClick={clear}>
          Clear
        </button>
        <button type="button" className="btn btn-primary px-3 py-1 text-sm" onClick={keep} disabled={!inked}>
          {keepLabel}
        </button>
      </div>
      {!inked && <p className="text-sm text-olive-soft">Draw your pet first. Then keep it.</p>}
    </div>
  );
}
