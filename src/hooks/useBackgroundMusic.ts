import { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { musicManager, resolveMusicThemeForState } from '../audio/musicManager';
import type { MusicManagerSnapshot } from '../audio/musicManager';

/**
 * Top-level hook that synchronizes Zustand game state (currentView, activeFloorId,
 * selectedBossFloorId, defeatedBosses, selectedTopicId, scrollOnlyTopicId,
 * musicEnabled, musicVolume, soundEnabled) with the BackgroundMusicManager.
 *
 * Uses an imperative store subscription and does NOT subscribe to `musicManager` snapshots,
 * so root `App.tsx` never re-renders on audio manager events or volume slider drags.
 */
export function useBackgroundMusic(): void {
  useEffect(() => {
    const syncFromState = (state: ReturnType<typeof useGameStore.getState>) => {
      const themeId = resolveMusicThemeForState({
        currentView: state.currentView,
        activeFloorId: state.activeFloorId,
        selectedBossFloorId: state.selectedBossFloorId,
        defeatedBosses: state.defeatedBosses,
        selectedTopicId: state.selectedTopicId,
        scrollOnlyTopicId: state.scrollOnlyTopicId,
      });

      musicManager.syncState({
        themeId,
        musicEnabled: state.musicEnabled ?? false,
        musicVolume: state.musicVolume ?? 0.35,
        sfxEnabled: state.soundEnabled ?? false,
      });
    };

    let prev = useGameStore.getState();
    syncFromState(prev);

    return useGameStore.subscribe((next) => {
      if (
        next.currentView === prev.currentView &&
        next.activeFloorId === prev.activeFloorId &&
        next.selectedBossFloorId === prev.selectedBossFloorId &&
        next.defeatedBosses === prev.defeatedBosses &&
        next.selectedTopicId === prev.selectedTopicId &&
        next.scrollOnlyTopicId === prev.scrollOnlyTopicId &&
        next.musicEnabled === prev.musicEnabled &&
        next.musicVolume === prev.musicVolume &&
        next.soundEnabled === prev.soundEnabled
      ) {
        prev = next;
        return;
      }
      prev = next;
      syncFromState(next);
    });
  }, []);
}

/**
 * Lightweight hook for UI components to observe the current music theme & state.
 */
export function useMusicSnapshot(): MusicManagerSnapshot {
  const [snapshot, setSnapshot] = useState<MusicManagerSnapshot>(() =>
    musicManager.getSnapshot()
  );

  useEffect(() => {
    setSnapshot(musicManager.getSnapshot());
    return musicManager.subscribe(setSnapshot);
  }, []);

  return snapshot;
}
