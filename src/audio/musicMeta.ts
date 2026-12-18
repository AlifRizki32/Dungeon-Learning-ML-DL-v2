/**
 * Lightweight background music theme metadata & pure state resolver (< 2 KB).
 * Kept separate from the 256-step chiptune track arrays in `musicTracks.ts` so
 * UI components (Settings, HUD) and `musicManager.ts` stay tiny on initial load
 * while `musicEnabled` defaults to false.
 */

export type MusicThemeId =
  | 'title'
  | 'dungeon_explore'
  | 'guild_hall'
  | 'boss_battle'
  | 'master_tower'
  | 'campfire_focus'
  | 'boss_victory';

export interface MusicTrackMeta {
  id: MusicThemeId;
  titleId: string;
  subtitleId: string;
  bpm: number;
  stepsPerBeat: number; // 4 = 16th notes (16 steps per bar, 256 steps = 16 bars)
}

export interface MusicResolveInput {
  currentView: string;
  activeFloorId: number;
  selectedBossFloorId: number | null;
  defeatedBosses?: string[];
  selectedTopicId?: string | null;
  scrollOnlyTopicId?: string | null;
  isBossVictory?: boolean;
}

const THEME_ALIASES: Record<string, MusicThemeId> = {
  title: 'title',
  dungeon_explore: 'dungeon_explore',
  dungeon_map: 'dungeon_explore',
  guild_hall: 'guild_hall',
  battle: 'guild_hall',
  boss_battle: 'boss_battle',
  master_tower: 'master_tower',
  tower_summit: 'master_tower',
  campfire_focus: 'campfire_focus',
  boss_victory: 'boss_victory',
};

/**
 * Normalizes a canonical theme ID or friendly alias to a valid MusicThemeId.
 */
export function normalizeMusicThemeId(id: string | null | undefined): MusicThemeId | null {
  if (!id) return null;
  return THEME_ALIASES[id.trim()] ?? null;
}

/**
 * Resolves the appropriate background music theme from the current game state.
 * Pure function — deterministic and unit-testable.
 */
export function resolveMusicThemeForState(state: MusicResolveInput): MusicThemeId {
  // 1. Boss Modal overrides any floor or screen while open
  if (state.selectedBossFloorId !== null && state.selectedBossFloorId !== undefined) {
    const bossId = `boss-${state.selectedBossFloorId}`;
    const isVictory =
      state.isBossVictory === true ||
      Boolean(state.defeatedBosses && state.defeatedBosses.includes(bossId));
    return isVictory ? 'boss_victory' : 'boss_battle';
  }

  // 2. Main Menu / Title Screen
  if (state.currentView === 'title') {
    return 'title';
  }

  // 3. Standalone Lesson Scroll reading (always calm lo-fi focus music)
  if (state.scrollOnlyTopicId !== null && state.scrollOnlyTopicId !== undefined) {
    return 'campfire_focus';
  }

  // 4. Camp Api Unggun, Daily Review, and Grimoire study screens -> warm lo-fi focus
  if (
    state.currentView === 'camp' ||
    state.currentView === 'review' ||
    state.currentView === 'grimoire'
  ) {
    return 'campfire_focus';
  }

  // 5. Menara Master (Floor 6 or Tower view)
  if (state.currentView === 'tower' || state.activeFloorId === 6) {
    return 'master_tower';
  }

  // 6. Guild Hall (Floor 5)
  if (state.activeFloorId === 5) {
    return 'guild_hall';
  }

  // 7. Default Dungeon Exploration (Floors 1–4, optional DLC Floor 7, Dashboard, Inventory, Settings)
  return 'dungeon_explore';
}

export const MUSIC_THEME_META: Record<MusicThemeId, MusicTrackMeta> = {
  title: {
    id: 'title',
    titleId: 'Gerbang Katakomba Kuno',
    subtitleId: 'Layar Judul & Menu Utama',
    bpm: 86,
    stepsPerBeat: 4,
  },
  dungeon_explore: {
    id: 'dungeon_explore',
    titleId: 'Lorong Rune & Algoritma',
    subtitleId: 'Eksplorasi Dungeon (Lantai 1–4 & DLC)',
    bpm: 108,
    stepsPerBeat: 4,
  },
  guild_hall: {
    id: 'guild_hall',
    titleId: 'Aula Guild Petualang',
    subtitleId: 'Aula Guild (Lantai 5) & Misi Proyek',
    bpm: 122,
    stepsPerBeat: 4,
  },
  boss_battle: {
    id: 'boss_battle',
    titleId: 'Amarah Penjaga Segel',
    subtitleId: 'Pertarungan Boss Penjaga Lantai',
    bpm: 148,
    stepsPerBeat: 4,
  },
  master_tower: {
    id: 'master_tower',
    titleId: 'Puncak Menara Master',
    subtitleId: 'Menara Master (Lantai 6)',
    bpm: 98,
    stepsPerBeat: 4,
  },
  campfire_focus: {
    id: 'campfire_focus',
    titleId: 'Api Unggun Fokus',
    subtitleId: 'Camp, Ulasan Harian, Grimoire & Baca Materi',
    bpm: 76,
    stepsPerBeat: 4,
  },
  boss_victory: {
    id: 'boss_victory',
    titleId: 'Fanfare Kemenangan Penjaga',
    subtitleId: 'Selebrasi Kemenangan Boss & Relik',
    bpm: 116,
    stepsPerBeat: 4,
  },
};

export const MUSIC_THEME_META_LIST: MusicTrackMeta[] = [
  MUSIC_THEME_META.title,
  MUSIC_THEME_META.dungeon_explore,
  MUSIC_THEME_META.campfire_focus,
  MUSIC_THEME_META.guild_hall,
  MUSIC_THEME_META.boss_battle,
  MUSIC_THEME_META.boss_victory,
  MUSIC_THEME_META.master_tower,
];
