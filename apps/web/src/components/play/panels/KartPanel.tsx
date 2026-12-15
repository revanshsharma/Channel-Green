'use client';
import { useGame } from '@/game/useSession';
import { formatLap } from '@/game/kart/race';
import { openKart, setKartEnabled, useKart } from '@/game/kart/store';

/** Kart mode switch. Off by default; the choice is remembered on this device. */
export function KartPanel() {
  const game = useGame();
  const kart = useKart();
  return (
    <div className="space-y-3 text-sm">
      <p className="text-cream">
        Kart mode is an optional mini race inside Channel Green. Pick a car in the garage, then drive one lap of the cherry blossom road. Walking around is unchanged when it is off.
      </p>
      <button type="button" className={`btn ${kart.enabled ? 'btn-primary' : ''}`} aria-pressed={kart.enabled} onClick={() => setKartEnabled(!kart.enabled)}>
        Kart mode: {kart.enabled ? 'on' : 'off'}
      </button>
      {kart.enabled && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            game.closePanel();
            openKart();
          }}
        >
          Open the garage
        </button>
      )}
      <p className="text-olive-soft">
        Best lap on this device: <span className="font-mono text-cream">{formatLap(kart.bestLap)}</span>
      </p>
      <div className="text-xs text-olive-soft">
        <p className="font-pixel text-sm text-neon">Keys</p>
        <p>Up or W gas, Down or S brake, Left and Right steer, C switches camera, R restarts, Escape leaves.</p>
      </div>
    </div>
  );
}
