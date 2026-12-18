import { useGameStore } from '../store/useGameStore';
import { unlockSharedAudioContext } from '../audio/instruments';

export interface UseSoundReturn {
  playClick: () => void;
  playAttack: () => void;
  playPlayerHit: () => void;
  playDefeat: () => void;
  playLevelUp: () => void;
  playBossAppear: () => void;
  playCast: () => void;
  playSpellCast: () => void;
  playVictory: () => void;
  playFizzle: () => void;
  playBossSegmentBreak: () => void;
}

const ATTACK_RAMP_SECONDS = 0.005; // Smooth 5ms attack to eliminate harsh clicks
const DEFAULT_LOWPASS_HZ = 2600;

function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = 'square',
  startDelayMs = 0,
  gainValue = 0.08,
  cutoffHz = DEFAULT_LOWPASS_HZ
): void {
  const state = useGameStore.getState();
  const soundEnabled = state.soundEnabled;
  const sfxVolume = state.sfxVolume ?? 0.75;
  if (!soundEnabled || sfxVolume <= 0) return;

  const ctx = unlockSharedAudioContext();
  if (!ctx) return;

  try {
    const scaledGain = Math.max(0.0015, gainValue * (sfxVolume / 0.75));
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    filter.type = 'lowpass';

    const startTime = ctx.currentTime + Math.max(0, startDelayMs) / 1000;
    const durationSec = Math.max(0.02, durationMs / 1000);
    const attackEnd = Math.min(startTime + ATTACK_RAMP_SECONDS, startTime + durationSec * 0.4);
    const endTime = startTime + durationSec;

    osc.frequency.setValueAtTime(freq, startTime);
    filter.frequency.setValueAtTime(cutoffHz, startTime);
    filter.Q.setValueAtTime(0.7, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(scaledGain, attackEnd);
    gain.gain.exponentialRampToValueAtTime(0.0005, endTime);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
        filter.disconnect();
      } catch {
        // Ignore disconnect errors if audio context was closed
      }
    };

    osc.start(startTime);
    osc.stop(endTime + 0.005);
  } catch {
    // Ignore audio errors in restricted environments
  }
}

const playClick = (): void => {
  playTone(520, 45, 'square', 0, 0.055, 2400);
};

const playAttack = (): void => {
  playTone(220, 60, 'sawtooth', 0, 0.085, 2200);
  playTone(440, 80, 'square', 50, 0.085, 2600);
  playTone(660, 90, 'square', 110, 0.075, 2800);
};

const playPlayerHit = (): void => {
  // Stagger slightly (25ms) with warm cutoff so simultaneous playFizzle + playPlayerHit never clips at t=0
  playTone(155, 115, 'sawtooth', 25, 0.085, 1600);
  playTone(108, 165, 'sawtooth', 120, 0.085, 1400);
};

const playDefeat = (): void => {
  playTone(330, 80, 'square', 0, 0.075, 2500);
  playTone(440, 80, 'square', 80, 0.075, 2600);
  playTone(554, 90, 'square', 160, 0.075, 2800);
  playTone(660, 180, 'square', 250, 0.085, 3000);
};

const playVictory = (): void => {
  // Triumphant heroic fanfare arpeggio (C5 -> E5 -> G5 -> C6 -> E6)
  const fanfare: Array<[number, number, number, OscillatorType]> = [
    [523.25, 95, 0, 'square'],
    [659.25, 95, 85, 'square'],
    [783.99, 110, 170, 'square'],
    [1046.5, 150, 275, 'triangle'],
    [1318.5, 240, 395, 'triangle'],
  ];
  for (const [freq, dur, delay, wave] of fanfare) {
    playTone(freq, dur, wave, delay, 0.085, 3200);
  }
};

const playLevelUp = (): void => {
  const notes = [262, 330, 392, 523, 659, 784];
  notes.forEach((n, idx) => {
    playTone(n, 95, 'square', idx * 75, 0.085, 2900);
  });
};

const playBossAppear = (): void => {
  playTone(130, 140, 'sawtooth', 0, 0.085, 1800);
  playTone(123, 140, 'sawtooth', 140, 0.085, 1700);
  playTone(110, 260, 'sawtooth', 280, 0.095, 1500);
};

const playCast = (): void => {
  playTone(392, 65, 'triangle', 0, 0.08, 2800);
  playTone(523, 75, 'square', 55, 0.075, 2600);
  playTone(784, 115, 'square', 115, 0.08, 3000);
};

const playSpellCast = (): void => {
  // Rich arcane chime sweep used by Menara Master & high-tier spell rituals
  playTone(440, 70, 'triangle', 0, 0.08, 2800);
  playTone(587.33, 80, 'triangle', 55, 0.08, 3000);
  playTone(880, 110, 'square', 115, 0.075, 3000);
  playTone(1174.66, 160, 'triangle', 190, 0.08, 3200);
};

const playFizzle = (): void => {
  playTone(310, 80, 'sawtooth', 0, 0.08, 1900);
  playTone(233, 95, 'sawtooth', 75, 0.08, 1600);
  playTone(146, 150, 'sawtooth', 160, 0.085, 1300);
};

const playBossSegmentBreak = (): void => {
  playTone(196, 70, 'sawtooth', 0, 0.09, 2000);
  playTone(440, 80, 'square', 65, 0.085, 2600);
  playTone(587, 90, 'square', 135, 0.085, 2800);
  playTone(880, 160, 'square', 210, 0.09, 3100);
};

const STABLE_SOUND_RETURN: UseSoundReturn = Object.freeze({
  playClick,
  playAttack,
  playPlayerHit,
  playDefeat,
  playLevelUp,
  playBossAppear,
  playCast,
  playSpellCast,
  playVictory,
  playFizzle,
  playBossSegmentBreak,
});

/**
 * Retro 8-bit Web Audio API sound effects synthesizer.
 * OFF by default, never creates an AudioContext while sound is disabled or volume is 0.
 * Reads `soundEnabled` and `sfxVolume` directly from `useGameStore.getState()` so callers
 * never re-render when volume/toggle state changes and all `play*` callbacks remain permanently stable.
 */
export function useSound(): UseSoundReturn {
  return STABLE_SOUND_RETURN;
}
