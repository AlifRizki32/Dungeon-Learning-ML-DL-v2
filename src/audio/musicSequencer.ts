import {
  playBassVoice,
  playHarmonyVoice,
  playLeadVoice,
  playPercussionVoice,
} from './instruments';
import { noteToFreq } from './musicTracks';
import type { MusicTrackDefinition } from './musicTracks';

export const LOOKAHEAD_INTERVAL_MS = 75;
export const SCHEDULE_AHEAD_TIME_SEC = 0.22;

/**
 * Counts how many consecutive steps a note is held via '~' ties starting at `stepIndex`.
 */
export function countTiedSteps(pattern: (string | null)[], stepIndex: number): number {
  const len = pattern.length;
  if (len === 0) return 1;
  let count = 1;
  for (let offset = 1; offset < len; offset++) {
    const nextCell = pattern[(stepIndex + offset) % len];
    if (nextCell === '~') {
      count++;
    } else {
      break;
    }
  }
  return count;
}

export class ChiptuneTrackSequencer {
  private ctx: AudioContext;
  private track: MusicTrackDefinition;
  private trackGain: GainNode;
  private leadFilter: BiquadFilterNode;
  private harmonyFilter: BiquadFilterNode;
  private bassFilter: BiquadFilterNode;
  private percFilter: BiquadFilterNode;
  private currentStep: number;
  private nextNoteTime: number;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private cleanupTimerId: ReturnType<typeof setTimeout> | null = null;
  private running = false;

  constructor(
    ctx: AudioContext,
    masterDestination: AudioNode,
    track: MusicTrackDefinition,
    initialStep = 0
  ) {
    this.ctx = ctx;
    this.track = track;
    this.currentStep = initialStep % Math.max(1, track.lead.length);
    const now = ctx.currentTime;
    this.nextNoteTime = now + 0.03;

    this.trackGain = ctx.createGain();
    this.trackGain.gain.setValueAtTime(0.0001, now);
    this.trackGain.connect(masterDestination);

    // 4 persistent per-channel BiquadFilterNode buses (0 per-note filter allocations!)
    this.leadFilter = ctx.createBiquadFilter();
    this.leadFilter.type = 'lowpass';
    this.leadFilter.frequency.setValueAtTime(track.leadCutoff ?? 3200, now);
    this.leadFilter.Q.setValueAtTime(0.7, now);
    this.leadFilter.connect(this.trackGain);

    this.harmonyFilter = ctx.createBiquadFilter();
    this.harmonyFilter.type = 'lowpass';
    this.harmonyFilter.frequency.setValueAtTime(track.harmonyCutoff ?? 2400, now);
    this.harmonyFilter.Q.setValueAtTime(0.7, now);
    this.harmonyFilter.connect(this.trackGain);

    this.bassFilter = ctx.createBiquadFilter();
    this.bassFilter.type = 'lowpass';
    this.bassFilter.frequency.setValueAtTime(950, now);
    this.bassFilter.Q.setValueAtTime(0.7, now);
    this.bassFilter.connect(this.trackGain);

    this.percFilter = ctx.createBiquadFilter();
    this.percFilter.type = 'highpass';
    this.percFilter.frequency.setValueAtTime(2200, now);
    this.percFilter.Q.setValueAtTime(0.7, now);
    this.percFilter.connect(this.trackGain);
  }

  public getStep(): number {
    return this.currentStep;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public start(fadeInSec = 0.45): void {
    if (this.running) return;
    this.running = true;

    const now = this.ctx.currentTime;
    this.nextNoteTime = now + 0.025;

    try {
      this.trackGain.gain.cancelScheduledValues(now);
      this.trackGain.gain.setValueAtTime(0.0001, now);
      this.trackGain.gain.linearRampToValueAtTime(1.0, now + Math.max(0.05, fadeInSec));
    } catch {
      // Ignore gain ramp errors
    }

    this.scheduleAhead();
    this.timerId = setInterval(() => {
      this.scheduleAhead();
    }, LOOKAHEAD_INTERVAL_MS);
  }

  /**
   * Temporarily pauses scheduling (e.g. when browser tab is hidden) while keeping step position.
   */
  public pause(): void {
    if (!this.running) return;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.running = false;
    const now = this.ctx.currentTime;
    try {
      this.trackGain.gain.cancelScheduledValues(now);
      this.trackGain.gain.setValueAtTime(0.0001, now);
    } catch {
      // Ignore gain errors
    }
  }

  public resume(fadeInSec = 0.25): void {
    this.start(fadeInSec);
  }

  public fadeOutAndDispose(fadeOutSec = 0.4, onDisposed?: (lastStep: number) => void): void {
    const savedStep = this.currentStep;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.running = false;

    const now = this.ctx.currentTime;
    try {
      this.trackGain.gain.cancelScheduledValues(now);
      const currentVal = Math.max(0.0001, this.trackGain.gain.value || 1.0);
      this.trackGain.gain.setValueAtTime(currentVal, now);
      this.trackGain.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.04, fadeOutSec));
    } catch {
      // Ignore gain ramp errors
    }

    this.cleanupTimerId = setTimeout(() => {
      this.disposeImmediate();
      if (onDisposed) onDisposed(savedStep);
    }, Math.ceil(fadeOutSec * 1000) + 60);
  }

  public disposeImmediate(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.cleanupTimerId !== null) {
      clearTimeout(this.cleanupTimerId);
      this.cleanupTimerId = null;
    }
    this.running = false;
    for (const node of [
      this.leadFilter,
      this.harmonyFilter,
      this.bassFilter,
      this.percFilter,
      this.trackGain,
    ]) {
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  }

  private getStepDurationSec(): number {
    const beatsPerSec = this.track.bpm / 60;
    return 1 / (beatsPerSec * this.track.stepsPerBeat);
  }

  private scheduleAhead(): void {
    if (!this.running) return;
    if (
      this.ctx.state === 'suspended' ||
      (typeof document !== 'undefined' && document.hidden)
    ) {
      // Keep nextNoteTime aligned with currentTime while suspended/hidden so it doesn't burst when resumed
      this.nextNoteTime = this.ctx.currentTime + 0.03;
      return;
    }

    const stepDur = this.getStepDurationSec();
    const totalSteps = this.track.lead.length;

    // Guard against huge time jumps (e.g. background tab throttling)
    if (this.nextNoteTime < this.ctx.currentTime - 0.3) {
      this.nextNoteTime = this.ctx.currentTime + 0.02;
    }

    while (this.nextNoteTime < this.ctx.currentTime + SCHEDULE_AHEAD_TIME_SEC) {
      this.scheduleStep(this.currentStep, this.nextNoteTime, stepDur);
      this.nextNoteTime += stepDur;
      this.currentStep = (this.currentStep + 1) % totalSteps;
    }
  }

  private scheduleStep(stepIndex: number, startTime: number, stepDur: number): void {
    const {
      lead,
      harmony,
      bass,
      percussion,
      leadWaveform,
      harmonyWaveform,
      bassWaveform,
      leadVolume,
      harmonyVolume,
      bassVolume,
      percussionVolume,
      leadCutoff,
      harmonyCutoff,
    } = this.track;

    // 1. Lead Channel (routed into persistent leadFilter bus)
    const leadCell = lead[stepIndex];
    const leadFreq = noteToFreq(leadCell);
    if (leadFreq !== null) {
      const tied = countTiedSteps(lead, stepIndex);
      playLeadVoice(this.ctx, this.leadFilter, {
        freq: leadFreq,
        startTime,
        duration: stepDur * tied * 0.94,
        waveform: leadWaveform,
        volume: leadVolume,
        cutoffFreq: leadCutoff,
        skipFilter: true,
      });
    }

    // 2. Harmony / Arpeggio Channel (routed into persistent harmonyFilter bus)
    const harmonyCell = harmony[stepIndex];
    const harmonyFreq = noteToFreq(harmonyCell);
    if (harmonyFreq !== null) {
      const tied = countTiedSteps(harmony, stepIndex);
      playHarmonyVoice(this.ctx, this.harmonyFilter, {
        freq: harmonyFreq,
        startTime,
        duration: stepDur * tied * 0.92,
        waveform: harmonyWaveform,
        volume: harmonyVolume,
        cutoffFreq: harmonyCutoff,
        skipFilter: true,
      });
    }

    // 3. Bass Channel (routed into persistent bassFilter bus)
    const bassCell = bass[stepIndex];
    const bassFreq = noteToFreq(bassCell);
    if (bassFreq !== null) {
      const tied = countTiedSteps(bass, stepIndex);
      playBassVoice(this.ctx, this.bassFilter, {
        freq: bassFreq,
        startTime,
        duration: stepDur * tied * 0.9,
        waveform: bassWaveform,
        volume: bassVolume,
        skipFilter: true,
      });
    }

    // 4. Percussion Channel (tonal perc -> trackGain, noise perc -> persistent percFilter bus)
    const percCell = percussion[stepIndex];
    if (percCell) {
      playPercussionVoice(
        this.ctx,
        this.trackGain,
        percCell,
        startTime,
        percussionVolume,
        { noiseFilterBus: this.percFilter }
      );
    }
  }
}
