import {
  ALL_TOPICS,
  CORE_BOSS_IDS,
  DLC_FLOOR,
  FLOORS,
  ROADMAP_ASSUMPTIONS,
} from '../data/roadmap';
import type { TopicItem } from '../data/roadmap';
import { getLocalDateKey, getWeekStartDateKey } from './campTracker';

export const BOSS_XP = 300;
export const TOWER_QUEST_XP = 150;

export interface LevelTitleBracket {
  minLevel: number;
  maxLevel: number | null;
  title: string;
}

/**
 * Re-balanced progression titles aligned with cumulative XP across Floors 1-6:
 * - Lv 1-2  (0-239 XP):      Penjelajah Angka     (Awal Lantai 1)
 * - Lv 3-4  (240-959 XP):    Pembaca Rumus        (Pertengahan Lantai 1)
 * - Lv 5    (960-1,499 XP):  Pengukir Matriks     (Akhir Lantai 1 ~1,300 XP)
 * - Lv 6-7  (1,500-2,939):   Pelatih Model Klasik (Lantai 2)
 * - Lv 8-9  (2,940-4,859):   Neural Knight        (Lantai 3)
 * - Lv 10   (4,860-5,999):   Arsitek Edge         (Lantai 4)
 * - Lv 11   (6,000-7,259):   Penjaga Guild        (Lantai 5)
 * - Lv 12+  (7,260+ XP):     Grandmaster ML/DL    (Lantai 6 Menara Master)
 */
export const LEVEL_TITLES: readonly LevelTitleBracket[] = [
  { minLevel: 1, maxLevel: 2, title: 'Penjelajah Angka' },
  { minLevel: 3, maxLevel: 4, title: 'Pembaca Rumus' },
  { minLevel: 5, maxLevel: 5, title: 'Pengukir Matriks' },
  { minLevel: 6, maxLevel: 7, title: 'Pelatih Model Klasik' },
  { minLevel: 8, maxLevel: 9, title: 'Neural Knight' },
  { minLevel: 10, maxLevel: 10, title: 'Arsitek Edge' },
  { minLevel: 11, maxLevel: 11, title: 'Penjaga Guild' },
  { minLevel: 12, maxLevel: null, title: 'Grandmaster ML/DL' },
] as const;

export interface FloorUnlockOptions {
  freeExploreDlc?: boolean;
}

/**
 * Room XP = round(((min + max) / 2) * 50)
 */
export function calculateRoomXP(weeks: { min: number; max: number }): number {
  const min = Number.isFinite(weeks.min) ? weeks.min : 0;
  const max = Number.isFinite(weeks.max) ? weeks.max : 0;
  return Math.round(((min + max) / 2) * 50);
}

/**
 * XP needed to reach level L = 60 * (L - 1)^2
 * L1 = 0, L2 = 60, L3 = 240, L10 = 4860
 */
export function xpRequiredForLevel(level: number): number {
  if (!Number.isFinite(level) || level <= 1) return 0;
  const safeLevel = Math.floor(level);
  return 60 * Math.pow(safeLevel - 1, 2);
}

/**
 * Derive current level from total XP (no level cap).
 * Guards against NaN, Infinity, or negative XP -> returns level 1.
 */
export function calculateLevelFromXP(xp: number): number {
  if (typeof xp !== 'number' || !Number.isFinite(xp) || xp <= 0) return 1;
  return Math.floor(Math.sqrt(xp / 60)) + 1;
}

/**
 * Returns the adventurer title for a given level from LEVEL_TITLES.
 */
export function getTitleForLevel(level: number): string {
  const safeLevel = !Number.isFinite(level) || level < 1 ? 1 : Math.floor(level);
  for (const bracket of LEVEL_TITLES) {
    if (
      safeLevel >= bracket.minLevel &&
      (bracket.maxLevel === null || safeLevel <= bracket.maxLevel)
    ) {
      return bracket.title;
    }
  }
  return LEVEL_TITLES[LEVEL_TITLES.length - 1].title;
}

export function getLevelProgress(xp: number) {
  const safeXP = typeof xp === 'number' && Number.isFinite(xp) ? Math.max(0, xp) : 0;
  const level = calculateLevelFromXP(safeXP);
  const currentLevelXP = xpRequiredForLevel(level);
  const nextLevelXP = xpRequiredForLevel(level + 1);
  const xpInCurrentLevel = safeXP - currentLevelXP;
  const xpNeededForNextLevel = nextLevelXP - currentLevelXP;
  const progressPercent =
    xpNeededForNextLevel > 0
      ? Math.min(100, Math.max(0, Math.round((xpInCurrentLevel / xpNeededForNextLevel) * 100)))
      : 100;

  return {
    level,
    title: getTitleForLevel(level),
    currentLevelXP,
    nextLevelXP,
    xpInCurrentLevel,
    xpNeededForNextLevel,
    progressPercent,
  };
}

/**
 * Floor unlock logic (computed dynamically from FLOORS / DLC_FLOOR):
 * - Floor 1: unlocked from start
 * - Floor 5 (Guild Hall): unlocked from start of the game
 * - Floors 2-4: unlocked when previous floor's boss is defeated
 * - Floor 6 (Menara Master): unlocked when all 5 core bosses are defeated (never blocked by DLC Floor 7)
 * - Floor 7 (Optional DLC Wing): unlocked when Floor 3 boss is defeated OR freeExploreDlc is enabled
 */
export function isFloorUnlocked(
  floorId: number,
  defeatedBosses: string[],
  options?: FloorUnlockOptions
): boolean {
  if (floorId === 1 || floorId === 5) return true;

  if (floorId === DLC_FLOOR.id) {
    if (options?.freeExploreDlc) return true;
    const floor3BossId = FLOORS.find((f) => f.id === 3)?.boss.id;
    return Boolean(floor3BossId && defeatedBosses.includes(floor3BossId));
  }

  if (floorId >= 2 && floorId <= 4) {
    const prevFloorBossId = FLOORS.find((f) => f.id === floorId - 1)?.boss.id;
    return Boolean(prevFloorBossId && defeatedBosses.includes(prevFloorBossId));
  }

  if (floorId === 6) {
    return CORE_BOSS_IDS.every((id) => defeatedBosses.includes(id));
  }

  return false;
}

/**
 * Room unlock logic:
 * - Must be on an unlocked floor.
 * - Rooms flagged `parallel: true` (Topic 6 on Floor 1, Topics 21-28 on Floor 5)
 *   are unlocked from the start of that floor.
 * - Non-parallel rooms are unlocked sequentially when the previous non-parallel
 *   room on the same floor is defeated.
 */
export function isRoomUnlocked(
  topic: TopicItem,
  floorTopics: TopicItem[],
  completedRooms: string[],
  defeatedBosses: string[],
  options?: FloorUnlockOptions
): boolean {
  if (!isFloorUnlocked(topic.floorId, defeatedBosses, options)) {
    return false;
  }
  if (topic.parallel) {
    return true;
  }
  const sequentialTopics = floorTopics.filter((t) => !t.parallel);
  const idx = sequentialTopics.findIndex((t) => t.id === topic.id);
  if (idx <= 0) return true;
  const prevTopic = sequentialTopics[idx - 1];
  return completedRooms.includes(prevTopic.id);
}

/**
 * Boss unlocks when all rooms of that floor are defeated
 * (Floor 5 boss: when all 8 guild quests are defeated; Floor 7 DLC boss: all 6 DLC rooms).
 */
export function isBossUnlocked(
  floorId: number,
  floorTopics: TopicItem[],
  completedRooms: string[],
  defeatedBosses: string[],
  options?: FloorUnlockOptions
): boolean {
  if (!isFloorUnlocked(floorId, defeatedBosses, options)) {
    return false;
  }
  return floorTopics.length > 0 && floorTopics.every((t) => completedRooms.includes(t.id));
}

/**
 * Format local calendar date as YYYY-MM-DD (canonical implementation lives in campTracker.ts).
 */
export const formatLocalDate = getLocalDateKey;

/**
 * Difference in calendar days between two YYYY-MM-DD strings (b - a)
 */
export function diffCalendarDays(dateStrA: string, dateStrB: string): number {
  const [yA, mA, dA] = dateStrA.split('-').map(Number);
  const [yB, mB, dB] = dateStrB.split('-').map(Number);
  const utcA = Date.UTC(yA, mA - 1, dA);
  const utcB = Date.UTC(yB, mB - 1, dB);
  return Math.round((utcB - utcA) / (1000 * 60 * 60 * 24));
}

/**
 * Streak: +1 for each calendar day (local time) with at least one room, boss, or quest completed;
 * resets if a day is skipped.
 */
export function computeNextStreak(
  currentStreak: number,
  lastActiveDate: string | null,
  todayDateStr: string = getLocalDateKey()
): { streak: number; lastActiveDate: string } {
  if (!lastActiveDate) {
    return { streak: 1, lastActiveDate: todayDateStr };
  }
  const dayDiff = diffCalendarDays(lastActiveDate, todayDateStr);
  if (dayDiff === 0) {
    return { streak: Math.max(1, currentStreak), lastActiveDate: todayDateStr };
  }
  if (dayDiff === 1) {
    return { streak: Math.max(0, currentStreak) + 1, lastActiveDate: todayDateStr };
  }
  // If dayDiff > 1 (skipped at least a day) or negative clock shift, reset to 1 for today's activity
  return { streak: 1, lastActiveDate: todayDateStr };
}

export interface StreakShieldComputation {
  streak: number;
  lastActiveDate: string;
  shieldConsumed: boolean;
  lastUsedWeek: string | null;
}

/**
 * Streak computation with Weekly Streak Shield protection:
 * - Once per ISO week, missing 1 day (dayDiff === 2) preserves and advances the streak
 *   when the player has an active streak (>= 2 days, or >= 1 day with a Shield Relic).
 * - With a Shield Relic (`relicShieldEnabled`), even a 2-day gap (dayDiff <= 3) is protected once per week!
 */
export function computeNextStreakWithShield(
  currentStreak: number,
  lastActiveDate: string | null,
  lastShieldUsedWeek: string | null,
  relicShieldEnabled: boolean,
  todayDateStr: string = getLocalDateKey()
): StreakShieldComputation {
  if (!lastActiveDate || currentStreak <= 0) {
    return {
      streak: 1,
      lastActiveDate: todayDateStr,
      shieldConsumed: false,
      lastUsedWeek: lastShieldUsedWeek,
    };
  }

  const dayDiff = diffCalendarDays(lastActiveDate, todayDateStr);
  if (dayDiff === 0) {
    return {
      streak: Math.max(1, currentStreak),
      lastActiveDate: todayDateStr,
      shieldConsumed: false,
      lastUsedWeek: lastShieldUsedWeek,
    };
  }
  if (dayDiff === 1) {
    return {
      streak: currentStreak + 1,
      lastActiveDate: todayDateStr,
      shieldConsumed: false,
      lastUsedWeek: lastShieldUsedWeek,
    };
  }

  const currentWeekKey = getWeekStartDateKey(todayDateStr);
  const shieldAvailableThisWeek = lastShieldUsedWeek !== currentWeekKey;
  const maxProtectedGap = relicShieldEnabled ? 3 : 2;
  const minStreakForShield = relicShieldEnabled ? 1 : 2;

  if (
    shieldAvailableThisWeek &&
    dayDiff > 1 &&
    dayDiff <= maxProtectedGap &&
    currentStreak >= minStreakForShield
  ) {
    return {
      streak: currentStreak + 1,
      lastActiveDate: todayDateStr,
      shieldConsumed: true,
      lastUsedWeek: currentWeekKey,
    };
  }

  return {
    streak: 1,
    lastActiveDate: todayDateStr,
    shieldConsumed: false,
    lastUsedWeek: lastShieldUsedWeek,
  };
}

export function getDisplayStreak(
  currentStreak: number,
  lastActiveDate: string | null,
  todayDateStr: string = getLocalDateKey(),
  options?: { lastShieldUsedWeek?: string | null; relicShieldEnabled?: boolean }
): number {
  if (!lastActiveDate || currentStreak <= 0) return 0;
  const dayDiff = diffCalendarDays(lastActiveDate, todayDateStr);
  if (dayDiff === 0 || dayDiff === 1) {
    return currentStreak;
  }
  if (options) {
    const currentWeekKey = getWeekStartDateKey(todayDateStr);
    const shieldAvailable = options.lastShieldUsedWeek !== currentWeekKey;
    const maxProtectedGap = options.relicShieldEnabled ? 3 : 2;
    const minStreakForShield = options.relicShieldEnabled ? 1 : 2;
    if (
      shieldAvailable &&
      dayDiff > 1 &&
      dayDiff <= maxProtectedGap &&
      currentStreak >= minStreakForShield
    ) {
      return currentStreak;
    }
  }
  return 0;
}

/**
 * Calculate core weeks conquered vs total estimated core weeks (Floors 1-5 only).
 * Effective bounds are read dynamically from ROADMAP_ASSUMPTIONS.totalEffective.
 */
export function calculateWeeksConquered(completedRooms: string[]) {
  let conqueredMin = 0;
  let conqueredMax = 0;

  for (const topic of ALL_TOPICS) {
    if (completedRooms.includes(topic.id)) {
      conqueredMin += topic.weeks.min;
      conqueredMax += topic.weeks.max;
    }
  }

  const rawTotalMin = FLOORS.reduce((acc, f) => acc + f.weeks.min, 0);
  const rawTotalMax = FLOORS.reduce((acc, f) => acc + f.weeks.max, 0);
  const effectiveTotalMin = ROADMAP_ASSUMPTIONS.totalEffective.min;
  const effectiveTotalMax = ROADMAP_ASSUMPTIONS.totalEffective.max;

  const ratioMin = rawTotalMin > 0 ? conqueredMin / rawTotalMin : 0;
  const ratioMax = rawTotalMax > 0 ? conqueredMax / rawTotalMax : 0;

  const effectiveConqueredMin = Math.round(ratioMin * effectiveTotalMin);
  const effectiveConqueredMax = Math.round(ratioMax * effectiveTotalMax);
  const denom = rawTotalMin + rawTotalMax;

  return {
    conqueredMin,
    conqueredMax,
    rawTotalMin,
    rawTotalMax,
    effectiveConqueredMin,
    effectiveConqueredMax,
    effectiveTotalMin,
    effectiveTotalMax,
    percentConquered: denom > 0 ? Math.round(((conqueredMin + conqueredMax) / denom) * 100) : 0,
  };
}
