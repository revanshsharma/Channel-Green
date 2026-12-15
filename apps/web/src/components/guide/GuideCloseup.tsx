'use client';
import { useEffect, useRef, useState } from 'react';
import { renderBabushkaCloseup } from '@/characters/babushka';
import { bufToCanvas } from '@/lib/art';

interface Props {
  /** Pixel size of one drawn pixel on screen. */
  scale?: number;
  /** While she is speaking, the mouth opens and closes. Reduced motion keeps the mouth closed. */
  talking?: boolean;
  className?: string;
}

/**
 * The close-up Babushka for cutscenes: a 64-bit style bust, drawn from her model.
 * Two frames (mouth closed and open) swap while she talks; reduced motion holds the closed frame.
 */
export function GuideCloseup({ scale = 2, talking = false, className = '' }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const frames = useRef<HTMLCanvasElement[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const made = [false, true].map((mouthOpen) => {
      const c = bufToCanvas(renderBabushkaCloseup({ mouthOpen }), scale);
      c.style.display = 'none';
      c.style.imageRendering = 'pixelated';
      c.setAttribute('aria-hidden', 'true');
      el.appendChild(c);
      return c;
    });
    frames.current = made;
    made[0].style.display = 'block';
    return () => {
      for (const c of made) c.remove();
      frames.current = [];
    };
  }, [scale]);

  useEffect(() => {
    const [closed, mouth] = frames.current;
    if (!closed || !mouth) return;
    closed.style.display = talking && open ? 'none' : 'block';
    mouth.style.display = talking && open ? 'block' : 'none';
  }, [open, talking, scale]);

  useEffect(() => {
    if (!talking) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) return;
    const timer = window.setInterval(() => setOpen((o) => !o), 150);
    return () => {
      window.clearInterval(timer);
      setOpen(false);
    };
  }, [talking]);

  return <div ref={host} role="img" aria-label="Shotgun Babushka, close up" className={`inline-block leading-none ${className}`} />;
}
