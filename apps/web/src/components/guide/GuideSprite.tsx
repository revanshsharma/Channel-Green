'use client';
import { useEffect, useRef } from 'react';
import { renderBabushka, type BabushkaPose } from '@/characters/babushka';
import { bufToCanvas } from '@/lib/art';

interface Props {
  /** Pixel size of one drawn pixel on screen. */
  scale?: number;
  /** Use the walk frames (faster step) instead of the idle breathing frames. */
  walking?: boolean;
  className?: string;
}

/** Shotgun Babushka drawn from her pixel model. Two frames swap on a timer; reduced motion holds the first frame. */
export function GuideSprite({ scale = 4, walking = false, className = '' }: Props) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const poses: BabushkaPose[] = walking ? ['walk0', 'walk1'] : ['idle0', 'idle1'];
    const frames = poses.map((pose) => {
      const c = bufToCanvas(renderBabushka(pose), scale);
      c.style.display = 'none';
      c.style.imageRendering = 'pixelated';
      c.setAttribute('aria-hidden', 'true');
      el.appendChild(c);
      return c;
    });
    frames[0].style.display = 'block';

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let i = 0;
    const timer = still
      ? null
      : window.setInterval(
          () => {
            frames[i].style.display = 'none';
            i = (i + 1) % frames.length;
            frames[i].style.display = 'block';
          },
          walking ? 180 : 700,
        );
    return () => {
      if (timer !== null) window.clearInterval(timer);
      for (const c of frames) c.remove();
    };
  }, [scale, walking]);

  return <div ref={host} role="img" aria-label="Shotgun Babushka, your guide" className={`inline-block leading-none ${className}`} />;
}
