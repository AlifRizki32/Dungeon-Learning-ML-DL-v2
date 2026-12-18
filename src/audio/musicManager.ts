import {
  getSharedAudioContext,
  isAudioInteractionUnlocked,
  markUserInteractionUnlocked,
  resumeSharedAudioContext,
  suspendSharedAudioContext,
  unlockSharedAudioContext,
} from './instruments';
import {
  MUSIC_THEME_META,
  MUSIC_THEME_META_LIST,
  normalizeMusicThemeId,
  resolveMusicThemeForState,
} from './musicMeta';
import type {
  MusicResolveInput,
  MusicThemeId,
  MusicTrackMeta,
} from './musicMeta';
import type { ChiptuneTrackSequencer } from './musicSequencer';
import type { MusicTrackDefinition } from './musicTracks';

export {
  MUSIC_THEME_META,
  MUSIC_THEME_META_LIST,
  normalizeMusicThemeId,
  resolveMusicThemeForState,
};
export type {
  MusicResolveInput,
  MusicThemeId,
  MusicTrackMeta,
};

export const DEFAULT_MUSIC_VOLUME = 0.35;
export const DEFAULT_SFX_VOLUME = 0.75;
const CROSSFADE_DURATION_SEC = 0.45;
const DEFAULT_PREVIEW_DURATION_MS = 12000;

export function clampVolume(value: number, fallback = DEFAULT_MUSIC_VOLUME): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.max(0, Math.min(1, Number(value.toFixed(2))));
}

interface LoadedMusicEngine {
  MUSIC_TRACKS: Record<MusicThemeId, MusicTrackDefinition>;
  ChiptuneTrackSequencer: typeof ChiptuneTrackSequencer;
}

let cachedMusicEngine: LoadedMusicEngine | null = null;
let pendingMusicEngineLoad: Promise<LoadedMusicEngine> | null = null;

/**
 * Returns true once `musicTracks.ts` and `musicSequencer.ts` have been dynamically loaded.
 * Stays false while BGM is disabled so ~45 KB of 256-step track arrays never load at startup.
 */
export function isMusicEngineLoaded(): boolean {
  return cachedMusicEngine !== null;
}

/**
 * Resets the cached lazy-loaded audio engine (intended strictly for unit tests).
 */
export function resetMusicEngineCacheForTest(): void {
  cachedMusicEngine = null;
  pendingMusicEngineLoad = null;
}

/**
 * Dynamically loads the heavy 16-bar track definitions and sequencer on demand.
 */
export function loadMusicEngine(): Promise<LoadedMusicEngine> {
  if (cachedMusicEngine) {
    return Promise.resolve(cachedMusicEngine);
  }
  if (!pendingMusicEngineLoad) {
    pendingMusicEngineLoad = Promise.all([
      import('./musicTracks'),
      import('./musicSequencer'),
    ])
      .then(([tracksMod, seqMod]) => {
        cachedMusicEngine = {
          MUSIC_TRACKS: tracksMod.MUSIC_TRACKS,
          ChiptuneTrackSequencer: seqMod.ChiptuneTrackSequencer,
        };
        return cachedMusicEngine;
      })
      .catch((err) => {
        pendingMusicEngineLoad = null;
        throw err;
      });
  }
  return pendingMusicEngineLoad;
}

export interface MusicManagerSnapshot {
  currentThemeId: MusicThemeId;
  currentTrack: MusicTrackMeta;
  musicEnabled: boolean;
  musicVolume: number;
  isPlaying: boolean;
  hasUserInteracted: boolean;
  previewThemeId: MusicThemeId | null;
  isPausedByVisibility: boolean;
}

type Listener = (snapshot: MusicManagerSnapshot) => void;

export class BackgroundMusicManager {
  private currentThemeId: MusicThemeId = 'title';
  private previewThemeId: MusicThemeId | null = null;
  private previewTimerId: ReturnType<typeof setTimeout> | null = null;
  private previewDurationMs = DEFAULT_PREVIEW_DURATION_MS;
  private musicEnabled = false;
  private sfxEnabled = false;
  private musicVolume = DEFAULT_MUSIC_VOLUME;
  private masterGain: GainNode | null = null;
  private activeSequencer: ChiptuneTrackSequencer | null = null;
  private activeSequencerTheme: MusicThemeId | null = null;
  private fadingOutSequencers: Set<ChiptuneTrackSequencer> = new Set();
  private savedStepByTheme: Partial<Record<MusicThemeId, number>> = {};
  private listeners: Set<Listener> = new Set();

  private interactionListenersAttached = false;
  private gestureHandler: (() => void) | null = null;
  private visibilityListenerAttached = false;
  private visibilityHandler: (() => void) | null = null;
  private isHidden = false;
  private pausedByVisibility = false;
  private disposed = false;
  private playbackRequestId = 0;
  private pendingStartPromise: Promise<void> | null = null;

  constructor() {
    this.isHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
    this.attachGlobalInteractionListeners();
    this.attachVisibilityListener();
  }

  private attachGlobalInteractionListeners(): void {
    if (typeof window === 'undefined' || this.interactionListenersAttached) return;
    this.interactionListenersAttached = true;

    const onFirstGesture = () => {
      this.detachGlobalInteractionListeners();
      this.notifyUserInteraction(false);
    };
    this.gestureHandler = onFirstGesture;

    window.addEventListener('pointerdown', onFirstGesture, { passive: true, once: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true, once: true });
  }

  private detachGlobalInteractionListeners(): void {
    if (typeof window === 'undefined' || !this.gestureHandler) {
      this.interactionListenersAttached = false;
      this.gestureHandler = null;
      return;
    }
    window.removeEventListener('pointerdown', this.gestureHandler);
    window.removeEventListener('keydown', this.gestureHandler);
    this.gestureHandler = null;
    this.interactionListenersAttached = false;
  }

  private attachVisibilityListener(): void {
    if (typeof document === 'undefined' || this.visibilityListenerAttached) return;
    this.visibilityListenerAttached = true;

    const onVisibilityChange = () => {
      this.handleVisibilityChange(Boolean(document.hidden));
    };
    this.visibilityHandler = onVisibilityChange;
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  /**
   * Resolves once any in-flight lazy engine load triggered by playback finishes.
   */
  public async whenReady(): Promise<void> {
    if (this.pendingStartPromise) {
      await this.pendingStartPromise;
    }
  }

  /**
   * Automatically pauses BGM & suspends AudioContext when the browser tab becomes hidden,
   * and smoothly resumes playback when visible again (if music/preview is still active).
   */
  public handleVisibilityChange(hidden?: boolean): void {
    const nextHidden =
      typeof hidden === 'boolean'
        ? hidden
        : typeof document !== 'undefined'
        ? Boolean(document.hidden)
        : false;

    if (nextHidden === this.isHidden) return;
    this.isHidden = nextHidden;

    if (nextHidden) {
      const shouldPause =
        Boolean(this.activeSequencer && this.activeSequencer.isRunning()) ||
        this.musicEnabled ||
        this.previewThemeId !== null;

      if (shouldPause) {
        this.playbackRequestId++;
        this.pausedByVisibility = true;
        if (this.activeSequencer) {
          if (this.activeSequencerTheme) {
            this.savedStepByTheme[this.activeSequencerTheme] = this.activeSequencer.getStep();
          }
          this.activeSequencer.pause();
        }
        if (this.previewTimerId !== null) {
          clearTimeout(this.previewTimerId);
          this.previewTimerId = null;
        }
        // Only suspend if an AudioContext already exists (never create one eagerly)
        suspendSharedAudioContext();
        this.emitChange();
      }
      return;
    }

    // Tab became visible again
    if (this.pausedByVisibility) {
      this.pausedByVisibility = false;
      const desiredTheme = this.previewThemeId ?? this.currentThemeId;
      const shouldResume =
        (this.previewThemeId !== null || this.musicEnabled) && isAudioInteractionUnlocked();

      if (shouldResume) {
        resumeSharedAudioContext();
        this.applyMasterVolume();
        if (this.activeSequencer && this.activeSequencerTheme === desiredTheme) {
          this.activeSequencer.resume(0.25);
        } else {
          this.startOrCrossfadeTo(desiredTheme, this.previewThemeId !== null);
        }
        if (this.previewThemeId !== null && this.previewDurationMs > 0) {
          this.schedulePreviewAutoStop(this.previewDurationMs);
        }
      } else if (this.activeSequencer) {
        this.stopActiveSequencer(0.15);
      }
      this.emitChange();
    }
  }

  /**
   * Records user interaction and cleans up global unlock listeners immediately.
   * Only creates/resumes AudioContext if music or SFX is active (or explicitly requested).
   */
  public notifyUserInteraction(forceAudioContext = false): void {
    const wasUnlocked = isAudioInteractionUnlocked();
    this.detachGlobalInteractionListeners();
    markUserInteractionUnlocked();

    const needsAudioContext =
      forceAudioContext ||
      this.musicEnabled ||
      this.sfxEnabled ||
      this.previewThemeId !== null;

    if (!needsAudioContext) {
      if (!wasUnlocked) {
        this.emitChange();
      }
      return;
    }

    const ctx = unlockSharedAudioContext();
    if (!ctx) return;

    if (this.isHidden) {
      this.pausedByVisibility = this.musicEnabled || this.previewThemeId !== null;
      if (!wasUnlocked) {
        this.emitChange();
      }
      return;
    }

    const targetTheme = this.previewThemeId ?? this.currentThemeId;
    if ((this.musicEnabled || this.previewThemeId !== null) && !this.activeSequencer) {
      this.startOrCrossfadeTo(targetTheme, this.previewThemeId !== null);
    } else if (!wasUnlocked) {
      this.emitChange();
    }
  }

  public syncState(opts: {
    themeId: MusicThemeId;
    musicEnabled: boolean;
    musicVolume: number;
    sfxEnabled?: boolean;
  }): void {
    const nextVolume = clampVolume(opts.musicVolume, DEFAULT_MUSIC_VOLUME);
    const volumeChanged = Math.abs(this.musicVolume - nextVolume) > 0.001;
    const enabledChanged = this.musicEnabled !== opts.musicEnabled;
    const themeChanged = this.currentThemeId !== opts.themeId;

    this.musicVolume = nextVolume;
    this.musicEnabled = opts.musicEnabled;
    if (typeof opts.sfxEnabled === 'boolean') {
      this.sfxEnabled = opts.sfxEnabled;
    }
    this.currentThemeId = opts.themeId;

    // If navigating to another game context while previewing, gracefully stop preview
    if (themeChanged && this.previewThemeId !== null) {
      this.clearPreviewStateOnly();
    }

    if (volumeChanged || enabledChanged) {
      this.applyMasterVolume();
    }

    // If preview is actively running (and we stayed on the same screen, e.g. Settings), let it play
    if (this.previewThemeId !== null) {
      if (enabledChanged || volumeChanged || themeChanged) {
        this.emitChange();
      }
      return;
    }

    if (!this.musicEnabled) {
      this.pausedByVisibility = false;
      this.playbackRequestId++;
      this.stopActiveSequencer(0.25);
      if (enabledChanged || volumeChanged || themeChanged) {
        this.emitChange();
      }
      return;
    }

    if (this.isHidden) {
      this.pausedByVisibility = true;
      if (enabledChanged || volumeChanged || themeChanged) {
        this.emitChange();
      }
      return;
    }

    // Only start/crossfade if the user has already interacted with the page
    if (isAudioInteractionUnlocked()) {
      unlockSharedAudioContext();
      if (!this.activeSequencer || this.activeSequencerTheme !== this.currentThemeId) {
        this.startOrCrossfadeTo(this.currentThemeId);
      } else if (enabledChanged || volumeChanged || themeChanged) {
        this.emitChange();
      }
    } else if (enabledChanged || volumeChanged || themeChanged) {
      this.emitChange();
    }
  }

  public setTheme(themeId: MusicThemeId): void {
    if (this.currentThemeId === themeId && this.activeSequencerTheme === themeId) {
      return;
    }
    this.currentThemeId = themeId;
    if (this.previewThemeId !== null) {
      this.clearPreviewStateOnly();
    }
    if (this.musicEnabled && isAudioInteractionUnlocked() && !this.isHidden) {
      this.startOrCrossfadeTo(themeId);
    } else {
      this.emitChange();
    }
  }

  public setMusicEnabled(enabled: boolean): void {
    if (this.musicEnabled === enabled) return;
    this.musicEnabled = enabled;
    if (!enabled) {
      this.pausedByVisibility = false;
      this.playbackRequestId++;
      if (this.previewThemeId === null) {
        this.stopActiveSequencer(0.25);
      }
    } else {
      // Clicking the music toggle ON itself is a user interaction
      this.detachGlobalInteractionListeners();
      unlockSharedAudioContext();
      if (this.isHidden) {
        this.pausedByVisibility = true;
      } else if (this.previewThemeId === null) {
        this.startOrCrossfadeTo(this.currentThemeId);
      }
    }
    this.emitChange();
  }

  public setMusicVolume(volume: number): void {
    this.musicVolume = clampVolume(volume, DEFAULT_MUSIC_VOLUME);
    this.applyMasterVolume();
    this.emitChange();
  }

  /**
   * Plays a live preview of the specified track (e.g. from SettingsPage track cards).
   * Clicking the same track while previewing toggles the preview off.
   * Returns true if preview started, false if toggled off or invalid trackId.
   */
  public previewTrack(
    trackId: MusicThemeId | string,
    durationMs = DEFAULT_PREVIEW_DURATION_MS
  ): boolean {
    const resolved = normalizeMusicThemeId(trackId);
    if (!resolved || !MUSIC_THEME_META[resolved]) return false;

    if (this.previewThemeId === resolved) {
      this.stopPreview();
      return false;
    }

    this.detachGlobalInteractionListeners();
    this.clearPreviewStateOnly();
    this.previewThemeId = resolved;
    this.previewDurationMs = durationMs;

    unlockSharedAudioContext();

    if (this.isHidden) {
      this.pausedByVisibility = true;
      this.emitChange();
      return true;
    }

    this.startOrCrossfadeTo(resolved, true);
    if (durationMs > 0) {
      this.schedulePreviewAutoStop(durationMs);
    }
    this.emitChange();
    return true;
  }

  public stopPreview(): void {
    if (this.previewThemeId === null) return;
    this.clearPreviewStateOnly();
    this.applyMasterVolume();

    if (this.musicEnabled && isAudioInteractionUnlocked() && !this.isHidden) {
      this.startOrCrossfadeTo(this.currentThemeId);
    } else {
      this.playbackRequestId++;
      this.stopActiveSequencer(0.25);
    }
    this.emitChange();
  }

  private clearPreviewStateOnly(): void {
    if (this.previewTimerId !== null) {
      clearTimeout(this.previewTimerId);
      this.previewTimerId = null;
    }
    this.previewThemeId = null;
  }

  private schedulePreviewAutoStop(durationMs: number): void {
    if (this.previewTimerId !== null) {
      clearTimeout(this.previewTimerId);
    }
    this.previewTimerId = setTimeout(() => {
      this.previewTimerId = null;
      this.stopPreview();
    }, durationMs);
  }

  private getEffectiveGain(): number {
    if (this.previewThemeId !== null) {
      return Math.max(0.0001, this.musicVolume > 0 ? this.musicVolume : DEFAULT_MUSIC_VOLUME);
    }
    return this.musicEnabled ? Math.max(0.0001, this.musicVolume) : 0.0001;
  }

  private ensureMasterGain(ctx: AudioContext): GainNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.getEffectiveGain(), ctx.currentTime);
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  private applyMasterVolume(): void {
    const ctx = getSharedAudioContext(false);
    if (!ctx || !this.masterGain) return;
    try {
      const now = ctx.currentTime;
      const targetGain = this.getEffectiveGain();
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value || targetGain, now);
      this.masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.06);
    } catch {
      // Ignore gain errors
    }
  }

  private launchSequencer(
    engine: LoadedMusicEngine,
    themeId: MusicThemeId,
    forceStepZero: boolean
  ): void {
    const ctx = getSharedAudioContext(true);
    if (!ctx) return;

    const master = this.ensureMasterGain(ctx);
    this.applyMasterVolume();

    // Fade out any previous active sequencer and save its step position
    if (this.activeSequencer && this.activeSequencerTheme) {
      const prevSeq = this.activeSequencer;
      const prevTheme = this.activeSequencerTheme;
      this.savedStepByTheme[prevTheme] = prevSeq.getStep();
      this.fadingOutSequencers.add(prevSeq);
      prevSeq.fadeOutAndDispose(CROSSFADE_DURATION_SEC, (lastStep) => {
        this.savedStepByTheme[prevTheme] = lastStep;
        this.fadingOutSequencers.delete(prevSeq);
      });
      this.activeSequencer = null;
      this.activeSequencerTheme = null;
    }

    const track = engine.MUSIC_TRACKS[themeId] || engine.MUSIC_TRACKS.dungeon_explore;
    // Boss battle, boss victory fanfare, and previews always begin cleanly at step 0
    const resumeStep =
      forceStepZero || themeId === 'boss_battle' || themeId === 'boss_victory'
        ? 0
        : (this.savedStepByTheme[themeId] ?? 0);

    const nextSeq = new engine.ChiptuneTrackSequencer(ctx, master, track, resumeStep);
    this.activeSequencer = nextSeq;
    this.activeSequencerTheme = themeId;
    nextSeq.start(CROSSFADE_DURATION_SEC);

    this.emitChange();
  }

  private startOrCrossfadeTo(themeId: MusicThemeId, forceStepZero = false): void {
    // Do not restart if the exact same theme is already playing (unless explicitly restarting preview)
    if (
      !forceStepZero &&
      this.activeSequencer &&
      this.activeSequencer.isRunning() &&
      this.activeSequencerTheme === themeId
    ) {
      return;
    }

    // Ensure AudioContext is unlocked synchronously inside the user gesture stack
    const ctx = getSharedAudioContext(true);
    if (!ctx) return;

    const requestId = ++this.playbackRequestId;

    // Fast path: engine already loaded — start synchronously with zero extra latency
    if (cachedMusicEngine) {
      this.launchSequencer(cachedMusicEngine, themeId, forceStepZero);
      return;
    }

    // Lazy path: dynamically import musicTracks.ts (~38 KB) + musicSequencer.ts on first play
    const loadTask = loadMusicEngine()
      .then((engine) => {
        if (this.disposed || requestId !== this.playbackRequestId) return;
        if (this.isHidden) {
          this.pausedByVisibility = this.musicEnabled || this.previewThemeId !== null;
          return;
        }
        const stillWanted = this.previewThemeId !== null || this.musicEnabled;
        if (!stillWanted || !isAudioInteractionUnlocked()) return;

        this.launchSequencer(engine, themeId, forceStepZero);
      })
      .catch(() => {
        // Ignore dynamic import failures in restricted/offline environments
      });

    this.pendingStartPromise = loadTask;
  }

  private stopActiveSequencer(fadeOutSec = 0.25): void {
    if (!this.activeSequencer) return;
    const prevSeq = this.activeSequencer;
    const prevTheme = this.activeSequencerTheme;
    if (prevTheme) {
      this.savedStepByTheme[prevTheme] = prevSeq.getStep();
    }
    this.activeSequencer = null;
    this.activeSequencerTheme = null;
    this.fadingOutSequencers.add(prevSeq);
    prevSeq.fadeOutAndDispose(fadeOutSec, (lastStep) => {
      if (prevTheme) {
        this.savedStepByTheme[prevTheme] = lastStep;
      }
      this.fadingOutSequencers.delete(prevSeq);
    });
  }

  public getSnapshot(): MusicManagerSnapshot {
    const displayedThemeId = this.previewThemeId ?? this.currentThemeId;
    const track = MUSIC_THEME_META[displayedThemeId] || MUSIC_THEME_META.title;
    return {
      currentThemeId: displayedThemeId,
      currentTrack: track,
      musicEnabled: this.musicEnabled,
      musicVolume: this.musicVolume,
      isPlaying: Boolean(
        !this.isHidden &&
          !this.pausedByVisibility &&
          (this.musicEnabled || this.previewThemeId !== null) &&
          this.activeSequencer &&
          this.activeSequencer.isRunning() &&
          isAudioInteractionUnlocked()
      ),
      hasUserInteracted: isAudioInteractionUnlocked(),
      previewThemeId: this.previewThemeId,
      isPausedByVisibility: this.pausedByVisibility,
    };
  }

  public hasInteractionListenersAttached(): boolean {
    return this.interactionListenersAttached;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.playbackRequestId++;
    this.detachGlobalInteractionListeners();
    if (typeof document !== 'undefined' && this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
      this.visibilityListenerAttached = false;
    }
    this.clearPreviewStateOnly();
    if (this.activeSequencer) {
      this.activeSequencer.disposeImmediate();
      this.activeSequencer = null;
      this.activeSequencerTheme = null;
    }
    for (const seq of this.fadingOutSequencers) {
      seq.disposeImmediate();
    }
    this.fadingOutSequencers.clear();
  }

  private emitChange(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

export const musicManager = new BackgroundMusicManager();

/**
 * Convenience helper exported for SettingsPage / MusicControls to preview any track card.
 * Clicking the currently previewing track toggles the preview off.
 */
export function previewMusicTrack(
  trackId: MusicThemeId | string,
  durationMs = DEFAULT_PREVIEW_DURATION_MS
): boolean {
  return musicManager.previewTrack(trackId, durationMs);
}

/**
 * Stops any active track preview and returns to context BGM (if enabled) or silence.
 */
export function stopMusicPreview(): void {
  musicManager.stopPreview();
}
