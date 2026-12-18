import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';
import {
  ALL_FLOORS_WITH_DLC,
  DLC_FLOOR,
  FLOORS,
  normalizeTowerQuestId,
} from '../data/roadmap';
import {
  BOSS_XP,
  TOWER_QUEST_XP,
  calculateLevelFromXP,
  calculateRoomXP,
  computeNextStreakWithShield,
  diffCalendarDays,
  getTitleForLevel,
  isBossUnlocked,
  isFloorUnlocked,
  isRoomUnlocked,
} from '../game/formulas';
import {
  DEFAULT_WEEKLY_TARGET_HOURS,
  MAX_STUDY_SESSION_MINUTES,
  MAX_STUDY_SESSION_NOTE_LEN,
  MAX_WEEKLY_TARGET_HOURS,
  MIN_WEEKLY_TARGET_HOURS,
  WEEKLY_BONUS_XP,
  getLocalDateKey,
  getWeekStartDateKey,
  isValidFloorNodeId,
  sanitizePersistedState,
  validateAndParseSaveJSON,
} from '../game/campTracker';
import type { StudySession } from '../game/campTracker';
import {
  DOJO_CORRECT_XP,
  DOJO_DAILY_XP_CAP,
  ECHO_BONUS_XP,
  INITIAL_BOSS_POTIONS,
  calculateQuestionWeight,
  calculateRoomCritBonusXP,
  canCompleteTowerQuest,
  canTickTowerStep,
  getActiveRelicEffects,
  getAvatarPerk,
  getFloor6Content,
  getInitialBossPotions,
  getNextBossVariantIndex,
  getTopicContent,
  getTotalBossPhases,
  getTowerQuestById,
  getTowerRelicId,
  normalizeAvatarId,
  recoverBossAfterFaint,
  updateQuestionStat,
} from '../game/spellbookEngine';
import type { BossProgressState, QuestionStat } from '../game/spellbookEngine';
import {
  DEFAULT_INTERVAL_SCALE,
  clampIntervalScale,
  getLessonChunkById,
  scheduleReviewItem,
} from '../game/lessonEngine';
import type {
  LessonChunkProgress,
  LessonReviewItem,
  ReviewQueueEntry,
  ReviewRating,
} from '../game/lessonEngine';
import { ensureFloorContentLoaded, ensureFloorLoaded } from '../game/contentLoader';
import type { PerformanceMode } from '../hooks/usePerformanceMode';

export type { PerformanceMode };

export type ScreenView =
  | 'title'
  | 'dungeon'
  | 'grimoire'
  | 'review'
  | 'camp'
  | 'dashboard'
  | 'inventory'
  | 'tower'
  | 'settings';

export type ReadingFontPreference = 'comfortable' | 'pixel';

export type DailyQuestId = 'chunk' | 'review' | 'battle';

export interface DailyQuestState {
  date: string;
  chunkDone: boolean;
  reviewCount: number;
  battleDone: boolean;
  claimedIds: DailyQuestId[];
}

export interface DailyQuestDisplayItem {
  id: DailyQuestId;
  title: string;
  progress: number;
  target: number;
  completed: boolean;
  claimed: boolean;
  xpReward: number;
}

export interface ReviewDailyXPState {
  date: string;
  xp: number;
  cardsReviewed: number;
  potionProgress: number; // 0..9 due cards toward next +1 reviewMemoryPotion
}

export interface StreakShieldState {
  lastUsedWeek: string | null; // Monday YYYY-MM-DD when shield was consumed
}

export interface PomodoroState {
  status: 'idle' | 'running' | 'paused';
  mode: 'focus' | 'break';
  topicId: string;
  targetMinutes: number;
  startedAt: number | null;
  elapsedSeconds: number;
}

export interface PracticeAttemptOutcome {
  isCorrect: boolean;
  revealedAfterTwoTries?: boolean;
  totalPracticeIds?: string[];
}

export interface ReviewAttemptResult extends ReviewQueueEntry {
  intervalDays: number;
  wasDue: boolean;
  xpAwarded: number;
  dailyReviewXP: number;
  dailyReviewXPCap: number;
  cardsReviewedToday: number;
  potionRefilled: boolean;
  reviewMemoryPotions: number;
  dailyQuestBonusXP: number;
  leveledUp: boolean;
  newLevel: number;
}

export interface LevelUpInfo {
  isOpen: boolean;
  oldLevel: number;
  newLevel: number;
  newTitle: string;
}

export interface LogSessionInput {
  topicId: string;
  durationMinutes: number;
  date: string;
  note?: string;
  source?: 'manual' | 'pomodoro';
}

export const REVIEW_CARD_BASE_XP = 3;
export const REVIEW_DAILY_XP_CAP = 30;
export const REVIEW_CARDS_PER_POTION = 10;
export const MAX_REVIEW_MEMORY_POTIONS = 5;
export const DAILY_QUEST_REWARD_XP = 15;
export const DAILY_QUEST_REVIEW_TARGET = 5;

export function getPomodoroElapsedSeconds(
  pomodoro: PomodoroState,
  nowMs: number = Date.now()
): number {
  const base = Math.max(0, Math.floor(pomodoro.elapsedSeconds || 0));
  if (pomodoro.status === 'running' && typeof pomodoro.startedAt === 'number') {
    const runningDelta = Math.max(0, Math.floor((nowMs - pomodoro.startedAt) / 1000));
    return base + runningDelta;
  }
  return base;
}

export function getDailyQuestSummary(
  dailyQuests: DailyQuestState,
  todayKey: string = getLocalDateKey()
): DailyQuestDisplayItem[] {
  const isToday = dailyQuests?.date === todayKey;
  const chunkDone = isToday ? Boolean(dailyQuests.chunkDone) : false;
  const reviewCount = isToday ? Math.max(0, dailyQuests.reviewCount || 0) : 0;
  const battleDone = isToday ? Boolean(dailyQuests.battleDone) : false;
  const claimedSet = new Set<DailyQuestId>(isToday ? dailyQuests.claimedIds || [] : []);

  return [
    {
      id: 'chunk',
      title: 'Selesaikan 1 Chunk Pelajaran',
      progress: chunkDone ? 1 : 0,
      target: 1,
      completed: chunkDone,
      claimed: claimedSet.has('chunk'),
      xpReward: DAILY_QUEST_REWARD_XP,
    },
    {
      id: 'review',
      title: 'Ulas 5 Kartu Ulasan Harian',
      progress: Math.min(DAILY_QUEST_REVIEW_TARGET, reviewCount),
      target: DAILY_QUEST_REVIEW_TARGET,
      completed: reviewCount >= DAILY_QUEST_REVIEW_TARGET,
      claimed: claimedSet.has('review'),
      xpReward: DAILY_QUEST_REWARD_XP,
    },
    {
      id: 'battle',
      title: 'Selesaikan 1 Pertarungan / Bos / Dojo',
      progress: battleDone ? 1 : 0,
      target: 1,
      completed: battleDone,
      claimed: claimedSet.has('battle'),
      xpReward: DAILY_QUEST_REWARD_XP,
    },
  ];
}

export interface GameState {
  version: number;
  hasStarted: boolean;
  playerName: string;
  avatarId: string;
  xp: number;
  streak: number;
  lastActiveDate: string | null;
  completedRooms: string[];
  defeatedBosses: string[];
  completedTowerQuests: string[];
  towerSteps: Record<string, Record<string, boolean>>;
  towerCompleted: string[];
  reflections: Record<string, string>;
  specialization: string | null;
  certificateIssuedAt: string | null;
  relics: string[];
  badges: string[];
  quizBestScores: Record<string, number>;
  bestScoreByTopic: Record<string, number>;
  quizBonusClaimedRooms: string[];
  echoBonusClaimedRooms: string[];
  spellsUnlocked: string[];
  questionStats: Record<string, QuestionStat>;
  bossProgress: Record<number, BossProgressState>;
  dojoDailyXP: { date: string; xp: number };
  reviewDailyXP: ReviewDailyXPState;
  reviewMemoryPotions: number;
  dailyQuests: DailyQuestState;
  streakShield: StreakShieldState;
  pomodoro: PomodoroState;
  evidenceNotes: Record<string | number, string>;
  studySessions: StudySession[];
  weeklyTargetHours: number;
  claimedWeeklyBonusWeeks: string[];
  activeFloorId: number;
  activeNodeByFloor: Record<number, string>;
  soundEnabled: boolean;
  sfxVolume: number;
  musicEnabled: boolean;
  musicVolume: number;
  reduceMotion: boolean;
  performanceMode: PerformanceMode;
  readingFont: ReadingFontPreference;
  crtScanlines: boolean;
  unlockedDlcPreview: boolean;
  lessonProgress: Record<string, LessonChunkProgress>;
  summaries: Record<string, string>;
  taskDone: Record<string, boolean>;
  reviewQueue: Record<string, ReviewQueueEntry>;
  settings: {
    intervalScale: number;
  };

  // Transient UI state
  currentView: ScreenView;
  selectedTopicId: string | null;
  scrollOnlyTopicId: string | null;
  selectedBossFloorId: number | null;
  levelUpModal: LevelUpInfo | null;
  newlyUnlockedIds: string[];
  storageNotice: string | null;

  // Actions
  startAdventure: (name: string, avatarId: string) => void;
  updateProfile: (name: string, avatarId: string) => void;
  continueAdventure: () => void;
  setView: (view: ScreenView) => void;
  selectFloor: (floorId: number) => void;
  openRoomBattle: (topicId: string) => void;
  closeRoomBattle: () => void;
  openScrollViewer: (topicId: string) => void;
  closeScrollViewer: () => void;
  openBossBattle: (floorId: number) => void;
  closeBossBattle: () => void;
  setEvidenceNote: (topicId: string | number, note: string) => void;
  recordQuizAttempt: (topicId: string, scorePercent: number) => void;
  recordQuestionAnswer: (questionId: string, isCorrect: boolean) => QuestionStat;
  awardDojoAnswerXP: (
    questionId: string,
    isCorrect: boolean
  ) => {
    xpAwarded: number;
    dailyTotal: number;
    newWeight: number;
    leveledUp: boolean;
    newLevel: number;
  };
  defeatRoom: (
    topicId: string,
    correctQuizAnswers?: number,
    quizScorePercent?: number,
    echoCorrect?: boolean
  ) => {
    xpGained: number;
    baseXPGained: number;
    bonusXPGained: number;
    echoXPGained: number;
    unlockedSpellId: string | null;
    leveledUp: boolean;
    newLevel: number;
  };
  useBossPotion: (floorId?: number) => boolean;
  advanceBossPhaseVariant: (floorId: number, phase: number) => 0 | 1;
  completeBossPhase: (floorId: number, phase: number) => void;
  faintBossFight: (floorId: number) => void;
  resetBossFightProgress: (floorId?: number) => void;
  defeatBoss: (floorId: number) => { xpGained: number; leveledUp: boolean; newLevel: number };
  toggleTowerStep: (questId: string, stepId: string) => boolean;
  setSpecialization: (specialization: string | null) => void;
  completeTowerQuest: (questId: string) => {
    xpGained: number;
    relicName: string | null;
    relicId: string | null;
    leveledUp: boolean;
    newLevel: number;
  };
  setReflectionAnswer: (promptId: string, answer: string) => void;
  issueCertificate: () => string;
  logStudySession: (input: LogSessionInput) => {
    session: StudySession;
    bonusXPAwarded: number;
    leveledUp: boolean;
    newLevel: number;
  };
  deleteStudySession: (sessionId: string) => void;
  setWeeklyTargetHours: (hours: number) => {
    bonusXPAwarded: number;
    leveledUp: boolean;
    newLevel: number;
  };
  startPomodoro: (options?: {
    topicId?: string;
    targetMinutes?: number;
    mode?: 'focus' | 'break';
    nowMs?: number;
  }) => void;
  pausePomodoro: (nowMs?: number) => void;
  resetPomodoro: (options?: {
    mode?: 'focus' | 'break';
    targetMinutes?: number;
    topicId?: string;
  }) => void;
  completePomodoroSession: (
    note?: string,
    nowMs?: number
  ) => {
    logged: boolean;
    minutesLogged: number;
    session: StudySession | null;
    bonusXPAwarded: number;
    leveledUp: boolean;
    newLevel: number;
  };
  exportSaveJSON: () => string;
  importSaveJSON: (rawJson: string) => { success: boolean; message: string };
  dismissLevelUpModal: () => void;
  dismissStorageNotice: () => void;
  clearNewlyUnlocked: () => void;
  toggleSound: () => void;
  setSfxVolume: (volume: number) => void;
  toggleMusic: () => void;
  setMusicEnabled: (enabled: boolean) => void;
  setMusicVolume: (volume: number) => void;
  toggleReduceMotion: () => void;
  setPerformanceMode: (mode: PerformanceMode) => void;
  setReadingFont: (font: ReadingFontPreference) => void;
  setCrtScanlines: (enabled: boolean) => void;
  toggleCrtScanlines: () => void;
  setUnlockedDlcPreview: (enabled: boolean) => void;
  recordChunkPracticeAttempt: (
    chunkId: string,
    activityId: string,
    outcome: PracticeAttemptOutcome | string[],
    totalPracticeIds?: string[]
  ) => { accepted: boolean; chunkCompleted: boolean };
  completeLessonChunk: (chunkId: string, reviewItems?: LessonReviewItem[]) => boolean;
  setChunkSummary: (chunkId: string, summary: string) => void;
  toggleChunkRealTaskDone: (chunkId: string, done?: boolean) => void;
  recordReviewAttempt: (itemId: string, rating: ReviewRating, todayKey?: string) => ReviewAttemptResult;
  gradeReviewItem: (itemId: string, rating: ReviewRating) => ReviewAttemptResult;
  setIntervalScale: (scale: number) => void;
  resetProgress: () => void;
}

const STORAGE_KEY = 'dungeon-ml-dl:v1';
const CURRENT_VERSION = 3;

export const INITIAL_FLOOR_BOSS_PROGRESS: BossProgressState = {
  clearedPhases: [],
  potions: INITIAL_BOSS_POTIONS,
  lastVariantByPhase: {},
};

export function createDefaultBossProgressForFloor(floorId: number): BossProgressState {
  return {
    clearedPhases: [],
    potions: getInitialBossPotions(floorId),
    lastVariantByPhase: {},
  };
}

function createInitialBossProgressMap(): Record<number, BossProgressState> {
  return {
    1: createDefaultBossProgressForFloor(1),
    2: createDefaultBossProgressForFloor(2),
    3: createDefaultBossProgressForFloor(3),
    4: createDefaultBossProgressForFloor(4),
    5: createDefaultBossProgressForFloor(5),
    7: createDefaultBossProgressForFloor(7),
  };
}

function createInitialPomodoroState(): PomodoroState {
  return {
    status: 'idle',
    mode: 'focus',
    topicId: 'topic-1',
    targetMinutes: 25,
    startedAt: null,
    elapsedSeconds: 0,
  };
}

function createInitialDailyQuestsState(): DailyQuestState {
  return {
    date: '',
    chunkDone: false,
    reviewCount: 0,
    battleDone: false,
    claimedIds: [],
  };
}

const INITIAL_PERSISTED_STATE = {
  version: CURRENT_VERSION,
  hasStarted: false,
  playerName: 'Petualang Tensor',
  avatarId: 'alchemist',
  xp: 0,
  streak: 0,
  lastActiveDate: null as string | null,
  completedRooms: [] as string[],
  defeatedBosses: [] as string[],
  completedTowerQuests: [] as string[],
  towerSteps: {} as Record<string, Record<string, boolean>>,
  towerCompleted: [] as string[],
  reflections: {} as Record<string, string>,
  specialization: null as string | null,
  certificateIssuedAt: null as string | null,
  relics: [] as string[],
  badges: [] as string[],
  quizBestScores: {} as Record<string, number>,
  bestScoreByTopic: {} as Record<string, number>,
  quizBonusClaimedRooms: [] as string[],
  echoBonusClaimedRooms: [] as string[],
  spellsUnlocked: [] as string[],
  questionStats: {} as Record<string, QuestionStat>,
  bossProgress: createInitialBossProgressMap(),
  dojoDailyXP: { date: '', xp: 0 },
  reviewDailyXP: { date: '', xp: 0, cardsReviewed: 0, potionProgress: 0 } as ReviewDailyXPState,
  reviewMemoryPotions: 0,
  dailyQuests: createInitialDailyQuestsState(),
  streakShield: { lastUsedWeek: null } as StreakShieldState,
  pomodoro: createInitialPomodoroState(),
  evidenceNotes: {} as Record<string | number, string>,
  studySessions: [] as StudySession[],
  weeklyTargetHours: DEFAULT_WEEKLY_TARGET_HOURS,
  claimedWeeklyBonusWeeks: [] as string[],
  activeFloorId: 1,
  activeNodeByFloor: {
    1: 'topic-1',
    2: 'topic-7',
    3: 'topic-12',
    4: 'topic-18',
    5: 'topic-21',
    7: 'topic-29',
  } as Record<number, string>,
  soundEnabled: false,
  sfxVolume: 0.75,
  musicEnabled: false,
  musicVolume: 0.35,
  reduceMotion: false,
  performanceMode: 'auto' as PerformanceMode,
  readingFont: 'comfortable' as ReadingFontPreference,
  crtScanlines: false,
  unlockedDlcPreview: false,
  lessonProgress: {} as Record<string, LessonChunkProgress>,
  summaries: {} as Record<string, string>,
  taskDone: {} as Record<string, boolean>,
  reviewQueue: {} as Record<string, ReviewQueueEntry>,
  settings: {
    intervalScale: DEFAULT_INTERVAL_SCALE,
  },
};

function normalizeSingleBossProgress(raw: unknown, floorId: number = 1): BossProgressState {
  const defaultPotions = getInitialBossPotions(floorId);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      clearedPhases: [],
      potions: defaultPotions,
      lastVariantByPhase: {},
    };
  }
  const obj = raw as Partial<BossProgressState>;
  const normalized: BossProgressState = {
    clearedPhases: Array.isArray(obj.clearedPhases)
      ? Array.from(
          new Set(
            obj.clearedPhases.filter(
              (x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= 20
            )
          )
        )
      : [],
    potions:
      typeof obj.potions === 'number' && Number.isFinite(obj.potions)
        ? Math.max(0, Math.min(20, Math.floor(obj.potions)))
        : defaultPotions,
    lastVariantByPhase:
      obj.lastVariantByPhase && typeof obj.lastVariantByPhase === 'object' && !Array.isArray(obj.lastVariantByPhase)
        ? { ...obj.lastVariantByPhase }
        : {},
  };
  if (typeof obj.perksApplied === 'boolean') {
    normalized.perksApplied = obj.perksApplied;
  }
  return normalized;
}

function applyDailyQuestProgress(
  current: DailyQuestState,
  event: { type: 'chunk' } | { type: 'review'; delta: number } | { type: 'battle' },
  todayKey: string
): { nextDailyQuests: DailyQuestState; questBonusXP: number } {
  const base: DailyQuestState =
    current?.date === todayKey
      ? {
          date: todayKey,
          chunkDone: Boolean(current.chunkDone),
          reviewCount: Math.max(0, current.reviewCount || 0),
          battleDone: Boolean(current.battleDone),
          claimedIds: Array.isArray(current.claimedIds) ? [...current.claimedIds] : [],
        }
      : {
          date: todayKey,
          chunkDone: false,
          reviewCount: 0,
          battleDone: false,
          claimedIds: [],
        };

  let questBonusXP = 0;

  if (event.type === 'chunk') {
    base.chunkDone = true;
    if (!base.claimedIds.includes('chunk')) {
      base.claimedIds.push('chunk');
      questBonusXP += DAILY_QUEST_REWARD_XP;
    }
  } else if (event.type === 'review') {
    base.reviewCount += Math.max(0, event.delta);
    if (base.reviewCount >= DAILY_QUEST_REVIEW_TARGET && !base.claimedIds.includes('review')) {
      base.claimedIds.push('review');
      questBonusXP += DAILY_QUEST_REWARD_XP;
    }
  } else if (event.type === 'battle') {
    base.battleDone = true;
    if (!base.claimedIds.includes('battle')) {
      base.claimedIds.push('battle');
      questBonusXP += DAILY_QUEST_REWARD_XP;
    }
  }

  return { nextDailyQuests: base, questBonusXP };
}

function normalizePerformanceMode(raw: unknown): PerformanceMode {
  if (raw === 'auto' || raw === 'low' || raw === 'high') {
    return raw;
  }
  return INITIAL_PERSISTED_STATE.performanceMode;
}

/**
 * Lossless, strictly sanitized migration from v1 or v2 state to v3:
 * - Routes input through `sanitizePersistedState` (blocks prototype pollution & unallowlisted keys).
 * - Derives unlocked spells (`s1..s34`) from completed rooms (`topic-1..topic-34`).
 * - Migrates flat v2 `bossProgress` into floor-keyed `bossProgress` (`1..5` + DLC `7`).
 * - Normalizes legacy Floor 6 IDs (`master-1..7` & `tower-1..7` -> `m1..m7`).
 * - Mirrors v2 `evidenceNotes` (`'21'` <-> `'topic-21'`).
 */
export function migrateStateToV3(rawState: Record<string, unknown>) {
  const safe = sanitizePersistedState(rawState);

  const completedRooms = Array.isArray(safe.completedRooms)
    ? (safe.completedRooms as string[])
    : [];

  const existingSpells = Array.isArray(safe.spellsUnlocked)
    ? (safe.spellsUnlocked as string[])
    : [];

  const derivedSpells = new Set<string>(existingSpells);
  for (const roomId of completedRooms) {
    const topicContent = getTopicContent(roomId);
    if (topicContent) {
      derivedSpells.add(topicContent.spell.id);
    } else {
      // Derive spell ID deterministically even if floor JSON hasn't lazy-loaded yet
      const numMatch = /^topic-(\d+)$/.exec(roomId);
      if (numMatch) {
        const num = Number(numMatch[1]);
        if (num >= 1 && num <= 34) {
          derivedSpells.add(`s${num}`);
        }
      }
    }
  }

  const prevBestScores =
    safe.bestScoreByTopic && typeof safe.bestScoreByTopic === 'object'
      ? (safe.bestScoreByTopic as Record<string, number>)
      : safe.quizBestScores && typeof safe.quizBestScores === 'object'
      ? (safe.quizBestScores as Record<string, number>)
      : {};

  const rawBoss = safe.bossProgress;
  let bossProgressMap: Record<number, BossProgressState>;

  if (
    rawBoss &&
    typeof rawBoss === 'object' &&
    !Array.isArray(rawBoss) &&
    ('clearedPhases' in rawBoss || 'potions' in rawBoss)
  ) {
    bossProgressMap = {
      1: normalizeSingleBossProgress(rawBoss, 1),
      2: normalizeSingleBossProgress(undefined, 2),
      3: normalizeSingleBossProgress(undefined, 3),
      4: normalizeSingleBossProgress(undefined, 4),
      5: normalizeSingleBossProgress(undefined, 5),
      7: normalizeSingleBossProgress(undefined, 7),
    };
  } else if (rawBoss && typeof rawBoss === 'object' && !Array.isArray(rawBoss)) {
    const rec = rawBoss as Record<string, unknown>;
    bossProgressMap = {
      1: normalizeSingleBossProgress(rec['1'] ?? rec[1], 1),
      2: normalizeSingleBossProgress(rec['2'] ?? rec[2], 2),
      3: normalizeSingleBossProgress(rec['3'] ?? rec[3], 3),
      4: normalizeSingleBossProgress(rec['4'] ?? rec[4], 4),
      5: normalizeSingleBossProgress(rec['5'] ?? rec[5], 5),
      7: normalizeSingleBossProgress(rec['7'] ?? rec[7], 7),
    };
  } else {
    bossProgressMap = createInitialBossProgressMap();
  }

  // Mirror v2 evidenceNotes between numeric key ('21') and roadmap key ('topic-21')
  const normalizedNotes: Record<string, string> = {};
  if (safe.evidenceNotes && typeof safe.evidenceNotes === 'object') {
    for (const [k, v] of Object.entries(safe.evidenceNotes as Record<string, string>)) {
      normalizedNotes[k] = v;
    }
    for (const [k, v] of Object.entries(safe.evidenceNotes as Record<string, string>)) {
      if (/^\d+$/.test(k)) {
        const topicKey = `topic-${k}`;
        if (!(topicKey in normalizedNotes)) {
          normalizedNotes[topicKey] = v;
        }
      } else if (/^topic-(\d+)$/.test(k)) {
        const numKey = k.replace('topic-', '');
        if (!(numKey in normalizedNotes)) {
          normalizedNotes[numKey] = v;
        }
      }
    }
  }

  const normalizedTowerSteps: Record<string, Record<string, boolean>> =
    safe.towerSteps && typeof safe.towerSteps === 'object'
      ? { ...(safe.towerSteps as Record<string, Record<string, boolean>>) }
      : {};

  // Combine & deduplicate normalized towerCompleted + completedTowerQuests
  const towerSet = new Set<string>([
    ...(Array.isArray(safe.towerCompleted) ? (safe.towerCompleted as string[]) : []),
    ...(Array.isArray(safe.completedTowerQuests) ? (safe.completedTowerQuests as string[]) : []),
  ]);
  const floor6Quests = getFloor6Content().quests;
  const normalizedTowerCompleted = Array.from(towerSet).filter((qId) =>
    floor6Quests.some((q) => q.id === qId)
  );

  const existingRelics = Array.isArray(safe.relics) ? (safe.relics as string[]) : [];
  const relicSet = new Set<string>(existingRelics);

  for (const qId of normalizedTowerCompleted) {
    const quest = getTowerQuestById(qId);
    if (quest) {
      normalizedTowerSteps[qId] = normalizedTowerSteps[qId] || {};
      for (const s of quest.steps) {
        normalizedTowerSteps[qId][s.id] = true;
      }
      relicSet.add(getTowerRelicId(qId));
    }
  }

  const normalizedActiveNodeByFloor: Record<number, string> = {
    ...INITIAL_PERSISTED_STATE.activeNodeByFloor,
  };
  if (safe.activeNodeByFloor && typeof safe.activeNodeByFloor === 'object') {
    for (const [fKey, nodeVal] of Object.entries(
      safe.activeNodeByFloor as Record<string, string>
    )) {
      const floorNum = Number(fKey);
      if (isValidFloorNodeId(floorNum, nodeVal)) {
        normalizedActiveNodeByFloor[floorNum] = nodeVal;
      }
    }
  }

  const rawSettings =
    safe.settings && typeof safe.settings === 'object'
      ? (safe.settings as { intervalScale?: number })
      : {};

  return {
    version: CURRENT_VERSION,
    hasStarted:
      typeof safe.hasStarted === 'boolean' ? safe.hasStarted : INITIAL_PERSISTED_STATE.hasStarted,
    playerName:
      typeof safe.playerName === 'string' ? safe.playerName : INITIAL_PERSISTED_STATE.playerName,
    avatarId:
      typeof safe.avatarId === 'string'
        ? normalizeAvatarId(safe.avatarId)
        : INITIAL_PERSISTED_STATE.avatarId,
    xp: typeof safe.xp === 'number' ? safe.xp : INITIAL_PERSISTED_STATE.xp,
    streak: typeof safe.streak === 'number' ? safe.streak : INITIAL_PERSISTED_STATE.streak,
    lastActiveDate:
      safe.lastActiveDate !== undefined
        ? (safe.lastActiveDate as string | null)
        : INITIAL_PERSISTED_STATE.lastActiveDate,
    completedRooms,
    defeatedBosses: Array.isArray(safe.defeatedBosses) ? (safe.defeatedBosses as string[]) : [],
    completedTowerQuests: normalizedTowerCompleted,
    towerSteps: normalizedTowerSteps,
    towerCompleted: normalizedTowerCompleted,
    reflections:
      safe.reflections && typeof safe.reflections === 'object'
        ? { ...(safe.reflections as Record<string, string>) }
        : {},
    specialization:
      safe.specialization !== undefined
        ? (safe.specialization as string | null)
        : INITIAL_PERSISTED_STATE.specialization,
    certificateIssuedAt:
      safe.certificateIssuedAt !== undefined
        ? (safe.certificateIssuedAt as string | null)
        : INITIAL_PERSISTED_STATE.certificateIssuedAt,
    relics: Array.from(relicSet),
    badges: Array.isArray(safe.badges) ? (safe.badges as string[]) : [],
    quizBestScores: { ...prevBestScores },
    bestScoreByTopic: { ...prevBestScores },
    quizBonusClaimedRooms: Array.isArray(safe.quizBonusClaimedRooms)
      ? (safe.quizBonusClaimedRooms as string[])
      : [],
    echoBonusClaimedRooms: Array.isArray(safe.echoBonusClaimedRooms)
      ? (safe.echoBonusClaimedRooms as string[])
      : [],
    spellsUnlocked: Array.from(derivedSpells),
    questionStats:
      safe.questionStats && typeof safe.questionStats === 'object'
        ? { ...(safe.questionStats as Record<string, QuestionStat>) }
        : {},
    bossProgress: bossProgressMap,
    dojoDailyXP:
      safe.dojoDailyXP && typeof safe.dojoDailyXP === 'object'
        ? { ...(safe.dojoDailyXP as { date: string; xp: number }) }
        : { date: '', xp: 0 },
    reviewDailyXP:
      safe.reviewDailyXP && typeof safe.reviewDailyXP === 'object'
        ? { ...(safe.reviewDailyXP as ReviewDailyXPState) }
        : { date: '', xp: 0, cardsReviewed: 0, potionProgress: 0 },
    reviewMemoryPotions:
      typeof safe.reviewMemoryPotions === 'number' ? safe.reviewMemoryPotions : 0,
    dailyQuests:
      safe.dailyQuests && typeof safe.dailyQuests === 'object'
        ? { ...(safe.dailyQuests as DailyQuestState) }
        : createInitialDailyQuestsState(),
    streakShield:
      safe.streakShield && typeof safe.streakShield === 'object'
        ? { ...(safe.streakShield as StreakShieldState) }
        : { lastUsedWeek: null },
    pomodoro:
      safe.pomodoro && typeof safe.pomodoro === 'object'
        ? { ...(safe.pomodoro as PomodoroState) }
        : createInitialPomodoroState(),
    evidenceNotes: normalizedNotes,
    studySessions: Array.isArray(safe.studySessions)
      ? ([...safe.studySessions] as StudySession[])
      : [],
    weeklyTargetHours:
      typeof safe.weeklyTargetHours === 'number'
        ? safe.weeklyTargetHours
        : DEFAULT_WEEKLY_TARGET_HOURS,
    claimedWeeklyBonusWeeks: Array.isArray(safe.claimedWeeklyBonusWeeks)
      ? (safe.claimedWeeklyBonusWeeks as string[])
      : [],
    activeFloorId:
      typeof safe.activeFloorId === 'number'
        ? safe.activeFloorId
        : INITIAL_PERSISTED_STATE.activeFloorId,
    activeNodeByFloor: normalizedActiveNodeByFloor,
    soundEnabled:
      typeof safe.soundEnabled === 'boolean'
        ? safe.soundEnabled
        : INITIAL_PERSISTED_STATE.soundEnabled,
    sfxVolume:
      typeof safe.sfxVolume === 'number' ? safe.sfxVolume : INITIAL_PERSISTED_STATE.sfxVolume,
    musicEnabled:
      typeof safe.musicEnabled === 'boolean'
        ? safe.musicEnabled
        : INITIAL_PERSISTED_STATE.musicEnabled,
    musicVolume:
      typeof safe.musicVolume === 'number' ? safe.musicVolume : INITIAL_PERSISTED_STATE.musicVolume,
    reduceMotion:
      typeof safe.reduceMotion === 'boolean'
        ? safe.reduceMotion
        : INITIAL_PERSISTED_STATE.reduceMotion,
    performanceMode: normalizePerformanceMode(safe.performanceMode),
    readingFont:
      safe.readingFont === 'pixel' || safe.readingFont === 'comfortable'
        ? safe.readingFont
        : INITIAL_PERSISTED_STATE.readingFont,
    crtScanlines:
      typeof safe.crtScanlines === 'boolean'
        ? safe.crtScanlines
        : INITIAL_PERSISTED_STATE.crtScanlines,
    unlockedDlcPreview:
      typeof safe.unlockedDlcPreview === 'boolean'
        ? safe.unlockedDlcPreview
        : INITIAL_PERSISTED_STATE.unlockedDlcPreview,
    lessonProgress:
      safe.lessonProgress && typeof safe.lessonProgress === 'object'
        ? { ...(safe.lessonProgress as Record<string, LessonChunkProgress>) }
        : {},
    summaries:
      safe.summaries && typeof safe.summaries === 'object'
        ? { ...(safe.summaries as Record<string, string>) }
        : {},
    taskDone:
      safe.taskDone && typeof safe.taskDone === 'object'
        ? { ...(safe.taskDone as Record<string, boolean>) }
        : {},
    reviewQueue:
      safe.reviewQueue && typeof safe.reviewQueue === 'object'
        ? { ...(safe.reviewQueue as Record<string, ReviewQueueEntry>) }
        : {},
    settings: {
      intervalScale: clampIntervalScale(
        typeof rawSettings.intervalScale === 'number'
          ? rawSettings.intervalScale
          : DEFAULT_INTERVAL_SCALE
      ),
    },
  };
}

export const migrateV1ToV2State = migrateStateToV3;

// Tracks storage recovery / quota notices raised during synchronous hydration or writes
let pendingStorageNotice: string | null = null;
let storeRef: { setState: (partial: Partial<GameState>) => void } | null = null;

function surfaceStorageNotice(message: string): void {
  if (pendingStorageNotice === message) return;
  pendingStorageNotice = message;
  if (storeRef) {
    try {
      storeRef.setState({ storageNotice: message });
    } catch {
      // Ignore if called mid-init
    }
  }
}

const STORAGE_WRITE_DEBOUNCE_MS = 250;
const pendingStorageWrites = new Map<string, string>();
let pendingStorageTimer: ReturnType<typeof setTimeout> | null = null;
let attachedFlushWindow: unknown = null;
let storageDebounceOverrideMs: number | null = null;

function isNodeTestRuntime(): boolean {
  const maybeProcess = (
    globalThis as { process?: { versions?: { node?: string } } }
  ).process;
  return Boolean(maybeProcess?.versions?.node);
}

function getEffectiveStorageDebounceMs(): number {
  if (storageDebounceOverrideMs !== null) {
    return storageDebounceOverrideMs;
  }
  // Automatically bypass debouncing in Node test environments so unit tests remain instant & deterministic
  if (isNodeTestRuntime()) {
    return 0;
  }
  return STORAGE_WRITE_DEBOUNCE_MS;
}

/**
 * Overrides localStorage write debounce delay for unit tests (`null` restores automatic mode).
 */
export function setStorageDebounceMsForTesting(ms: number | null): void {
  flushPendingStorageWrites();
  storageDebounceOverrideMs = ms;
}

function writeToLocalStorageNow(name: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(name, value);
  } catch (err) {
    const errLike = err as { name?: string; code?: number } | null;
    const isQuota =
      (typeof DOMException !== 'undefined' &&
        err instanceof DOMException &&
        (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014)) ||
      errLike?.name === 'QuotaExceededError';
    surfaceStorageNotice(
      isQuota
        ? 'Penyimpanan browser penuh (QuotaExceededError). Progres terbaru mungkin tidak tersimpan — silakan ekspor cadangan JSON di Pengaturan.'
        : 'Gagal menulis ke penyimpanan lokal browser. Silakan ekspor cadangan JSON di Pengaturan agar progres tetap aman.'
    );
  }
}

/**
 * Synchronously flushes any pending debounced `localStorage` writes.
 * Automatically invoked on `visibilitychange` (when `document.hidden === true`),
 * `pagehide`, `beforeunload`, `importSaveJSON`, and `resetProgress`.
 */
export function flushPendingStorageWrites(): void {
  if (pendingStorageTimer !== null) {
    clearTimeout(pendingStorageTimer);
    pendingStorageTimer = null;
  }
  if (pendingStorageWrites.size === 0) return;

  const entries = Array.from(pendingStorageWrites.entries());
  pendingStorageWrites.clear();
  for (const [name, value] of entries) {
    writeToLocalStorageNow(name, value);
  }
}

function attachStorageFlushListeners(): void {
  if (typeof window === 'undefined' || attachedFlushWindow === window) return;
  attachedFlushWindow = window;

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        flushPendingStorageWrites();
      }
    });
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', flushPendingStorageWrites);
    window.addEventListener('beforeunload', flushPendingStorageWrites);
  }
}

/**
 * Safe storage wrapper that catches corrupt saves, rejects `parsed.state === null`,
 * debounces browser writes (~250ms trailing + lifecycle flush) to avoid eMMC jank on low-end devices,
 * and surfaces `storageNotice` on corrupt-save recovery or `QuotaExceededError`.
 */
const safeLocalStorage: StateStorage = {
  getItem: (name: string): string | null => {
    try {
      if (pendingStorageWrites.has(name)) {
        flushPendingStorageWrites();
      }
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(name);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed) ||
        !parsed.state ||
        typeof parsed.state !== 'object' ||
        Array.isArray(parsed.state)
      ) {
        try {
          window.localStorage.removeItem(name);
        } catch {
          // Ignore remove error
        }
        surfaceStorageNotice(
          'Simpanan lokal tidak valid atau kosong sehingga dipulihkan ke kondisi awal. Jika kamu memiliki file cadangan JSON, silakan impor di Pengaturan.'
        );
        return null;
      }
      return raw;
    } catch {
      try {
        window.localStorage?.removeItem(name);
      } catch {
        // Ignore remove errors
      }
      surfaceStorageNotice(
        'Simpanan lokal rusak dan telah dipulihkan otomatis agar aplikasi tetap berjalan. Kamu bisa memulihkan progres dari cadangan JSON di Pengaturan.'
      );
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === 'undefined' || !window.localStorage) return;

    const delayMs = getEffectiveStorageDebounceMs();
    if (delayMs <= 0) {
      pendingStorageWrites.delete(name);
      writeToLocalStorageNow(name, value);
      return;
    }

    attachStorageFlushListeners();
    pendingStorageWrites.set(name, value);
    if (pendingStorageTimer !== null) {
      clearTimeout(pendingStorageTimer);
    }
    pendingStorageTimer = setTimeout(() => {
      pendingStorageTimer = null;
      flushPendingStorageWrites();
    }, delayMs);
  },
  removeItem: (name: string): void => {
    pendingStorageWrites.delete(name);
    if (pendingStorageWrites.size === 0 && pendingStorageTimer !== null) {
      clearTimeout(pendingStorageTimer);
      pendingStorageTimer = null;
    }
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.removeItem(name);
    } catch {
      // Ignore errors
    }
  },
};

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
      ...INITIAL_PERSISTED_STATE,

      currentView: 'title',
      selectedTopicId: null,
      scrollOnlyTopicId: null,
      selectedBossFloorId: null,
      levelUpModal: null,
      newlyUnlockedIds: [],
      storageNotice: pendingStorageNotice,

      startAdventure: (name: string, avatarId: string) => {
        const cleanName = name.trim().slice(0, 28) || 'Petualang Tensor';
        set({
          hasStarted: true,
          playerName: cleanName,
          avatarId: normalizeAvatarId(avatarId),
          currentView: 'dungeon',
        });
      },

      updateProfile: (name: string, avatarId: string) => {
        const cleanName = name.trim().slice(0, 28) || 'Petualang Tensor';
        set({
          playerName: cleanName,
          avatarId: normalizeAvatarId(avatarId),
        });
      },

      continueAdventure: () => {
        set({
          hasStarted: true,
          currentView: 'dungeon',
        });
      },

      setView: (view: ScreenView) => {
        if (view === 'tower') {
          void ensureFloorLoaded(6);
        }
        set({
          currentView: view,
          selectedTopicId: null,
          scrollOnlyTopicId: null,
          selectedBossFloorId: null,
        });
      },

      selectFloor: (floorId: number) => {
        const state = get();
        if (floorId === 6) {
          void ensureFloorLoaded(6);
          set({
            activeFloorId: 6,
            currentView: 'tower',
            selectedTopicId: null,
            scrollOnlyTopicId: null,
            selectedBossFloorId: null,
          });
          return;
        }
        if (
          !isFloorUnlocked(floorId, state.defeatedBosses, {
            freeExploreDlc: state.unlockedDlcPreview,
          })
        ) {
          return;
        }
        void ensureFloorContentLoaded(floorId);
        set({
          activeFloorId: floorId,
          currentView: 'dungeon',
          selectedTopicId: null,
          scrollOnlyTopicId: null,
          selectedBossFloorId: null,
        });
      },

      openRoomBattle: (topicId: string) => {
        const state = get();
        const floor = ALL_FLOORS_WITH_DLC.find((f) => f.topics.some((t) => t.id === topicId));
        const topic = floor?.topics.find((t) => t.id === topicId);
        if (!floor || !topic) return;

        if (
          !isRoomUnlocked(topic, floor.topics, state.completedRooms, state.defeatedBosses, {
            freeExploreDlc: state.unlockedDlcPreview,
          })
        ) {
          return;
        }

        void ensureFloorLoaded(floor.id);
        set({
          selectedTopicId: topicId,
          scrollOnlyTopicId: null,
          activeNodeByFloor: {
            ...state.activeNodeByFloor,
            [floor.id]: topicId,
          },
        });
      },

      closeRoomBattle: () => {
        set({ selectedTopicId: null });
      },

      openScrollViewer: (topicId: string) => {
        const floor = ALL_FLOORS_WITH_DLC.find((f) => f.topics.some((t) => t.id === topicId));
        if (floor) {
          void ensureFloorLoaded(floor.id);
        }
        set({ scrollOnlyTopicId: topicId });
      },

      closeScrollViewer: () => {
        set({ scrollOnlyTopicId: null });
      },

      openBossBattle: (floorId: number) => {
        const state = get();
        const floor = ALL_FLOORS_WITH_DLC.find((f) => f.id === floorId);
        if (!floor) return;

        if (
          !isBossUnlocked(floorId, floor.topics, state.completedRooms, state.defeatedBosses, {
            freeExploreDlc: state.unlockedDlcPreview,
          })
        ) {
          return;
        }

        void ensureFloorContentLoaded(floorId);

        const fp = state.bossProgress[floorId] ?? createDefaultBossProgressForFloor(floorId);
        let nextBossProgress = state.bossProgress;

        // Grant Avatar + Relic extra Memory Potions once when starting a fresh boss attempt
        if (fp.clearedPhases.length === 0 && !fp.perksApplied) {
          const perkBonus = getAvatarPerk(state.avatarId).extraBossPotions;
          const relicBonus = getActiveRelicEffects(state.relics).extraMemoryPotions;
          const boostedPotions = getInitialBossPotions(floorId) + perkBonus + relicBonus;
          nextBossProgress = {
            ...state.bossProgress,
            [floorId]: {
              ...fp,
              potions: Math.max(fp.potions, boostedPotions),
              perksApplied: true,
            },
          };
        }

        set({
          selectedBossFloorId: floorId,
          bossProgress: nextBossProgress,
          activeNodeByFloor: {
            ...state.activeNodeByFloor,
            [floorId]: floor.boss.id,
          },
        });
      },

      closeBossBattle: () => {
        set({ selectedBossFloorId: null });
      },

      setEvidenceNote: (topicId: string | number, note: string) => {
        const state = get();
        const safeNote = String(note ?? '').slice(0, 300);
        const keyStr = String(topicId);
        const nextNotes: Record<string | number, string> = {
          ...state.evidenceNotes,
          [keyStr]: safeNote,
        };
        if (typeof topicId === 'number') {
          nextNotes[`topic-${topicId}`] = safeNote;
        } else if (/^topic-(\d+)$/.test(keyStr)) {
          const numPart = keyStr.replace('topic-', '');
          nextNotes[numPart] = safeNote;
        } else if (/^\d+$/.test(keyStr)) {
          nextNotes[`topic-${keyStr}`] = safeNote;
        }
        set({
          evidenceNotes: nextNotes,
        });
      },

      recordQuizAttempt: (topicId: string, scorePercent: number) => {
        const state = get();
        const prevBest = state.bestScoreByTopic[topicId] ?? state.quizBestScores[topicId];
        const clampedScore = Math.max(0, Math.min(100, Math.round(scorePercent)));
        const nextBest = prevBest === undefined ? clampedScore : Math.max(prevBest, clampedScore);
        set({
          quizBestScores: {
            ...state.quizBestScores,
            [topicId]: nextBest,
          },
          bestScoreByTopic: {
            ...state.bestScoreByTopic,
            [topicId]: nextBest,
          },
        });
      },

      recordQuestionAnswer: (questionId: string, isCorrect: boolean) => {
        const state = get();
        const prevStat = state.questionStats[questionId];
        const nextStat = updateQuestionStat(prevStat, isCorrect);
        set({
          questionStats: {
            ...state.questionStats,
            [questionId]: nextStat,
          },
        });
        return nextStat;
      },

      awardDojoAnswerXP: (questionId: string, isCorrect: boolean) => {
        const state = get();
        const prevStat = state.questionStats[questionId];
        const nextStat = updateQuestionStat(prevStat, isCorrect);
        const newWeight = calculateQuestionWeight(nextStat);

        const todayKey = getLocalDateKey();
        const currentDailyXP =
          state.dojoDailyXP.date === todayKey ? state.dojoDailyXP.xp : 0;

        let xpAwarded = 0;
        if (isCorrect && currentDailyXP < DOJO_DAILY_XP_CAP) {
          xpAwarded = Math.min(DOJO_CORRECT_XP, DOJO_DAILY_XP_CAP - currentDailyXP);
        }

        const { nextDailyQuests, questBonusXP } = isCorrect
          ? applyDailyQuestProgress(state.dailyQuests, { type: 'battle' }, todayKey)
          : { nextDailyQuests: state.dailyQuests, questBonusXP: 0 };

        const nextDailyTotal = currentDailyXP + xpAwarded;
        const totalGain = xpAwarded + questBonusXP;
        const oldLevel = calculateLevelFromXP(state.xp);
        const newXP = state.xp + totalGain;
        const newLevel = calculateLevelFromXP(newXP);
        const leveledUp = newLevel > oldLevel;

        const relicShield = getActiveRelicEffects(state.relics).streakShieldEnabled;
        const nextStreakInfo =
          totalGain > 0
            ? computeNextStreakWithShield(
                state.streak,
                state.lastActiveDate,
                state.streakShield.lastUsedWeek,
                relicShield,
                todayKey
              )
            : {
                streak: state.streak,
                lastActiveDate: state.lastActiveDate,
                lastUsedWeek: state.streakShield.lastUsedWeek,
              };

        set({
          questionStats: {
            ...state.questionStats,
            [questionId]: nextStat,
          },
          dojoDailyXP: {
            date: todayKey,
            xp: nextDailyTotal,
          },
          dailyQuests: nextDailyQuests,
          xp: newXP,
          streak: nextStreakInfo.streak,
          lastActiveDate: nextStreakInfo.lastActiveDate,
          streakShield: { lastUsedWeek: nextStreakInfo.lastUsedWeek },
          levelUpModal: leveledUp
            ? {
                isOpen: true,
                oldLevel,
                newLevel,
                newTitle: getTitleForLevel(newLevel),
              }
            : state.levelUpModal,
        });

        return {
          xpAwarded: totalGain,
          dailyTotal: nextDailyTotal,
          newWeight,
          leveledUp,
          newLevel,
        };
      },

      defeatRoom: (
        topicId: string,
        correctQuizAnswers: number = 0,
        quizScorePercent?: number,
        echoCorrect: boolean = false
      ) => {
        const state = get();
        const floor = ALL_FLOORS_WITH_DLC.find((f) => f.topics.some((t) => t.id === topicId));
        const topic = floor?.topics.find((t) => t.id === topicId);
        if (
          !floor ||
          !topic ||
          !isRoomUnlocked(topic, floor.topics, state.completedRooms, state.defeatedBosses, {
            freeExploreDlc: state.unlockedDlcPreview,
          })
        ) {
          return {
            xpGained: 0,
            baseXPGained: 0,
            bonusXPGained: 0,
            echoXPGained: 0,
            unlockedSpellId: null,
            leveledUp: false,
            newLevel: calculateLevelFromXP(state.xp),
          };
        }

        const alreadyCompleted = state.completedRooms.includes(topicId);
        const alreadyClaimedBonus = state.quizBonusClaimedRooms.includes(topicId);
        const alreadyClaimedEcho = state.echoBonusClaimedRooms.includes(topicId);

        const baseRoomXP = calculateRoomXP(topic.weeks);
        const baseXPGained = alreadyCompleted ? 0 : baseRoomXP;

        const bonusXPGained =
          correctQuizAnswers > 0
            ? calculateRoomCritBonusXP(baseRoomXP, alreadyClaimedBonus)
            : 0;

        const echoXPGained = echoCorrect && !alreadyClaimedEcho ? ECHO_BONUS_XP : 0;

        const todayKey = getLocalDateKey();
        const { nextDailyQuests, questBonusXP } = applyDailyQuestProgress(
          state.dailyQuests,
          { type: 'battle' },
          todayKey
        );

        const xpGained = baseXPGained + bonusXPGained + echoXPGained + questBonusXP;

        const oldLevel = calculateLevelFromXP(state.xp);
        const newXP = state.xp + xpGained;
        const newLevel = calculateLevelFromXP(newXP);
        const leveledUp = newLevel > oldLevel;

        const nextCompletedRooms = alreadyCompleted
          ? state.completedRooms
          : [...state.completedRooms, topicId];

        const nextBonusClaimedRooms =
          correctQuizAnswers > 0 && !alreadyClaimedBonus
            ? [...state.quizBonusClaimedRooms, topicId]
            : state.quizBonusClaimedRooms;

        const nextEchoClaimedRooms =
          echoCorrect && !alreadyClaimedEcho
            ? [...state.echoBonusClaimedRooms, topicId]
            : state.echoBonusClaimedRooms;

        const spellbookContent = getTopicContent(topicId);
        const unlockedSpellId = spellbookContent ? spellbookContent.spell.id : `s${topic.number}`;
        const nextSpellsUnlocked =
          unlockedSpellId && !state.spellsUnlocked.includes(unlockedSpellId)
            ? [...state.spellsUnlocked, unlockedSpellId]
            : state.spellsUnlocked;

        const prevBest = state.bestScoreByTopic[topicId] ?? state.quizBestScores[topicId];
        const nextBestScore =
          quizScorePercent !== undefined
            ? prevBest === undefined
              ? quizScorePercent
              : Math.max(prevBest, quizScorePercent)
            : prevBest;

        const nextBestScores =
          nextBestScore !== undefined
            ? {
                ...state.quizBestScores,
                ...state.bestScoreByTopic,
                [topicId]: nextBestScore,
              }
            : state.bestScoreByTopic;

        const unlockOpts = { freeExploreDlc: state.unlockedDlcPreview };
        const newlyUnlocked: string[] = [];
        for (const t of floor.topics) {
          const wasUnlocked = isRoomUnlocked(
            t,
            floor.topics,
            state.completedRooms,
            state.defeatedBosses,
            unlockOpts
          );
          const nowUnlocked = isRoomUnlocked(
            t,
            floor.topics,
            nextCompletedRooms,
            state.defeatedBosses,
            unlockOpts
          );
          if (!wasUnlocked && nowUnlocked) {
            newlyUnlocked.push(t.id);
          }
        }
        const bossWasUnlocked = floor.topics.every((t) => state.completedRooms.includes(t.id));
        const bossNowUnlocked = floor.topics.every((t) => nextCompletedRooms.includes(t.id));
        if (!bossWasUnlocked && bossNowUnlocked) {
          newlyUnlocked.push(floor.boss.id);
        }

        const nextRelics =
          topic.relic && !state.relics.includes(topic.relic.id)
            ? [...state.relics, topic.relic.id]
            : state.relics;

        const relicShield = getActiveRelicEffects(nextRelics).streakShieldEnabled;
        const nextStreakInfo = computeNextStreakWithShield(
          state.streak,
          state.lastActiveDate,
          state.streakShield.lastUsedWeek,
          relicShield,
          todayKey
        );

        const nextTargetTopic = floor.topics.find(
          (t) =>
            !nextCompletedRooms.includes(t.id) &&
            isRoomUnlocked(t, floor.topics, nextCompletedRooms, state.defeatedBosses, unlockOpts)
        );
        const nextNodeId = nextTargetTopic
          ? nextTargetTopic.id
          : bossNowUnlocked
          ? floor.boss.id
          : topicId;

        set({
          xp: newXP,
          completedRooms: nextCompletedRooms,
          quizBonusClaimedRooms: nextBonusClaimedRooms,
          echoBonusClaimedRooms: nextEchoClaimedRooms,
          spellsUnlocked: nextSpellsUnlocked,
          quizBestScores: nextBestScores,
          bestScoreByTopic: nextBestScores,
          relics: nextRelics,
          dailyQuests: nextDailyQuests,
          streak: nextStreakInfo.streak,
          lastActiveDate: nextStreakInfo.lastActiveDate,
          streakShield: { lastUsedWeek: nextStreakInfo.lastUsedWeek },
          newlyUnlockedIds: newlyUnlocked,
          activeNodeByFloor: {
            ...state.activeNodeByFloor,
            [floor.id]: nextNodeId,
          },
          levelUpModal: leveledUp
            ? {
                isOpen: true,
                oldLevel,
                newLevel,
                newTitle: getTitleForLevel(newLevel),
              }
            : state.levelUpModal,
        });

        return {
          xpGained,
          baseXPGained,
          bonusXPGained,
          echoXPGained,
          unlockedSpellId,
          leveledUp,
          newLevel,
        };
      },

      useBossPotion: (floorId: number = 1) => {
        const state = get();
        const fp = state.bossProgress[floorId] ?? createDefaultBossProgressForFloor(floorId);
        if (fp.potions > 0) {
          set({
            bossProgress: {
              ...state.bossProgress,
              [floorId]: {
                ...fp,
                potions: fp.potions - 1,
              },
            },
          });
          return true;
        }
        // Fallback to bonus Memory Potions earned from Daily Review!
        if (state.reviewMemoryPotions > 0) {
          set({
            reviewMemoryPotions: state.reviewMemoryPotions - 1,
          });
          return true;
        }
        return false;
      },

      advanceBossPhaseVariant: (floorId: number, phase: number) => {
        const state = get();
        const fp = state.bossProgress[floorId] ?? createDefaultBossProgressForFloor(floorId);
        const prevIdx = fp.lastVariantByPhase[phase];
        const nextIdx = getNextBossVariantIndex(prevIdx);
        set({
          bossProgress: {
            ...state.bossProgress,
            [floorId]: {
              ...fp,
              lastVariantByPhase: {
                ...fp.lastVariantByPhase,
                [phase]: nextIdx,
              },
            },
          },
        });
        return nextIdx;
      },

      completeBossPhase: (floorId: number, phase: number) => {
        const state = get();
        const fp = state.bossProgress[floorId] ?? createDefaultBossProgressForFloor(floorId);
        if (fp.clearedPhases.includes(phase)) return;
        set({
          bossProgress: {
            ...state.bossProgress,
            [floorId]: {
              ...fp,
              clearedPhases: [...fp.clearedPhases, phase],
            },
          },
        });
      },

      faintBossFight: (floorId: number) => {
        const state = get();
        const fp = state.bossProgress[floorId] ?? createDefaultBossProgressForFloor(floorId);
        const recoveredPhases = recoverBossAfterFaint(fp.clearedPhases);
        set({
          bossProgress: {
            ...state.bossProgress,
            [floorId]: {
              ...fp,
              clearedPhases: recoveredPhases,
            },
          },
        });
      },

      resetBossFightProgress: (floorId?: number) => {
        const state = get();
        if (floorId !== undefined) {
          set({
            bossProgress: {
              ...state.bossProgress,
              [floorId]: createDefaultBossProgressForFloor(floorId),
            },
          });
        } else {
          set({
            bossProgress: createInitialBossProgressMap(),
          });
        }
      },

      defeatBoss: (floorId: number) => {
        const state = get();
        const floor = ALL_FLOORS_WITH_DLC.find((f) => f.id === floorId);
        if (
          !floor ||
          !isBossUnlocked(floorId, floor.topics, state.completedRooms, state.defeatedBosses, {
            freeExploreDlc: state.unlockedDlcPreview,
          })
        ) {
          return { xpGained: 0, leveledUp: false, newLevel: calculateLevelFromXP(state.xp) };
        }

        const bossId = floor.boss.id;
        const alreadyDefeated = state.defeatedBosses.includes(bossId);
        const todayKey = getLocalDateKey();
        const { nextDailyQuests, questBonusXP } = applyDailyQuestProgress(
          state.dailyQuests,
          { type: 'battle' },
          todayKey
        );

        const xpGained = (alreadyDefeated ? 0 : BOSS_XP) + questBonusXP;
        const oldLevel = calculateLevelFromXP(state.xp);
        const newXP = state.xp + xpGained;
        const newLevel = calculateLevelFromXP(newXP);
        const leveledUp = newLevel > oldLevel;

        const nextDefeatedBosses = alreadyDefeated
          ? state.defeatedBosses
          : [...state.defeatedBosses, bossId];

        const nextBadges = !state.badges.includes(floor.boss.badge.id)
          ? [...state.badges, floor.boss.badge.id]
          : state.badges;

        const nextRelics = !state.relics.includes(floor.boss.relic.id)
          ? [...state.relics, floor.boss.relic.id]
          : state.relics;

        const relicShield = getActiveRelicEffects(nextRelics).streakShieldEnabled;
        const nextStreakInfo = computeNextStreakWithShield(
          state.streak,
          state.lastActiveDate,
          state.streakShield.lastUsedWeek,
          relicShield,
          todayKey
        );
        const fp = state.bossProgress[floorId] ?? createDefaultBossProgressForFloor(floorId);
        const totalPhases = getTotalBossPhases(floorId);
        const allPhaseNumbers = Array.from({ length: totalPhases }, (_, idx) => idx + 1);

        const supportsBossProgress = (floorId >= 1 && floorId <= 5) || floorId === DLC_FLOOR.id;

        set({
          xp: newXP,
          defeatedBosses: nextDefeatedBosses,
          badges: nextBadges,
          relics: nextRelics,
          dailyQuests: nextDailyQuests,
          bossProgress: supportsBossProgress
            ? {
                ...state.bossProgress,
                [floorId]: {
                  ...fp,
                  clearedPhases: allPhaseNumbers,
                },
              }
            : state.bossProgress,
          streak: nextStreakInfo.streak,
          lastActiveDate: nextStreakInfo.lastActiveDate,
          streakShield: { lastUsedWeek: nextStreakInfo.lastUsedWeek },
          levelUpModal: leveledUp
            ? {
                isOpen: true,
                oldLevel,
                newLevel,
                newTitle: getTitleForLevel(newLevel),
              }
            : state.levelUpModal,
        });

        return { xpGained, leveledUp, newLevel };
      },

      toggleTowerStep: (questId: string, stepId: string) => {
        const state = get();
        const normId = normalizeTowerQuestId(questId) || questId;
        if (state.towerCompleted.includes(normId)) {
          return false;
        }
        const quest = getTowerQuestById(normId);
        if (!quest || !quest.steps.some((s) => s.id === stepId)) {
          return false;
        }
        const currentQuestSteps = state.towerSteps[normId] || {};
        const isCurrentlyTicked = Boolean(currentQuestSteps[stepId]);

        if (!isCurrentlyTicked && !canTickTowerStep(normId, stepId, state.specialization)) {
          return false;
        }

        const nextQuestSteps = { ...currentQuestSteps };
        if (isCurrentlyTicked) {
          delete nextQuestSteps[stepId];
        } else {
          nextQuestSteps[stepId] = true;
        }

        set({
          towerSteps: {
            ...state.towerSteps,
            [normId]: nextQuestSteps,
          },
        });
        return !isCurrentlyTicked;
      },

      setSpecialization: (specialization: string | null) => {
        const state = get();
        const cleanSpec =
          typeof specialization === 'string' && specialization.trim().length > 0
            ? specialization.trim().slice(0, 120)
            : null;

        let nextTowerSteps = state.towerSteps;
        if (!cleanSpec && !state.towerCompleted.includes('m6') && state.towerSteps.m6?.m6s3) {
          const m6Steps = { ...state.towerSteps.m6 };
          delete m6Steps.m6s3;
          nextTowerSteps = {
            ...state.towerSteps,
            m6: m6Steps,
          };
        }

        set({
          specialization: cleanSpec,
          towerSteps: nextTowerSteps,
        });
      },

      completeTowerQuest: (questId: string) => {
        const state = get();
        const normId = normalizeTowerQuestId(questId) || questId;
        const quest = getTowerQuestById(normId);
        if (
          !isFloorUnlocked(6, state.defeatedBosses) ||
          !quest ||
          !canCompleteTowerQuest(
            normId,
            state.towerSteps,
            state.towerCompleted,
            state.specialization
          )
        ) {
          return {
            xpGained: 0,
            relicName: null,
            relicId: null,
            leveledUp: false,
            newLevel: calculateLevelFromXP(state.xp),
          };
        }

        const xpGained = quest.xp || TOWER_QUEST_XP;
        const oldLevel = calculateLevelFromXP(state.xp);
        const newXP = state.xp + xpGained;
        const newLevel = calculateLevelFromXP(newXP);
        const leveledUp = newLevel > oldLevel;

        const relicId = getTowerRelicId(quest.id);
        const nextRelics = state.relics.includes(relicId)
          ? state.relics
          : [...state.relics, relicId];

        const nextCompleted = state.towerCompleted.includes(quest.id)
          ? state.towerCompleted
          : [...state.towerCompleted, quest.id];

        const todayKey = getLocalDateKey();
        const relicShield = getActiveRelicEffects(nextRelics).streakShieldEnabled;
        const nextStreakInfo = computeNextStreakWithShield(
          state.streak,
          state.lastActiveDate,
          state.streakShield.lastUsedWeek,
          relicShield,
          todayKey
        );

        set({
          xp: newXP,
          towerCompleted: nextCompleted,
          completedTowerQuests: nextCompleted,
          relics: nextRelics,
          streak: nextStreakInfo.streak,
          lastActiveDate: nextStreakInfo.lastActiveDate,
          streakShield: { lastUsedWeek: nextStreakInfo.lastUsedWeek },
          levelUpModal: leveledUp
            ? {
                isOpen: true,
                oldLevel,
                newLevel,
                newTitle: getTitleForLevel(newLevel),
              }
            : state.levelUpModal,
        });

        return {
          xpGained,
          relicName: quest.relic,
          relicId,
          leveledUp,
          newLevel,
        };
      },

      setReflectionAnswer: (promptId: string, answer: string) => {
        const state = get();
        const safeAnswer = String(answer ?? '').slice(0, 500);
        set({
          reflections: {
            ...state.reflections,
            [promptId]: safeAnswer,
          },
        });
      },

      issueCertificate: () => {
        const state = get();
        if (state.certificateIssuedAt) {
          return state.certificateIssuedAt;
        }
        const nowIso = new Date().toISOString();
        set({
          certificateIssuedAt: nowIso,
        });
        return nowIso;
      },

      logStudySession: (input: LogSessionInput) => {
        const state = get();
        const durationMinutes = Math.max(
          1,
          Math.min(MAX_STUDY_SESSION_MINUTES, Math.round(input.durationMinutes))
        );
        const todayKey = getLocalDateKey();
        const dateKey =
          typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())
            ? input.date.trim()
            : todayKey;

        const newSession: StudySession = {
          id: `ses-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          topicId: input.topicId || 'topic-1',
          durationMinutes,
          date: dateKey,
          note: input.note?.trim().slice(0, MAX_STUDY_SESSION_NOTE_LEN) || undefined,
          source: input.source || 'manual',
          createdAt: Date.now(),
        };

        const nextSessions = [newSession, ...state.studySessions];
        const sessionWeekKey = getWeekStartDateKey(dateKey);
        const currentWeekKey = getWeekStartDateKey(todayKey);
        const dayDiffFromToday = diffCalendarDays(dateKey, todayKey);

        // Anti-exploit: Weekly XP bonus is ONLY eligible when logging within the current ISO week
        // (and within the last 7 days, never future-dated or backdated to 2020/2099!).
        const isEligibleForWeeklyBonus =
          sessionWeekKey === currentWeekKey && dayDiffFromToday >= 0 && dayDiffFromToday <= 6;

        const weekMinutes = nextSessions
          .filter((s) => getWeekStartDateKey(s.date) === sessionWeekKey)
          .reduce((sum, s) => sum + s.durationMinutes, 0);
        const weekHours = weekMinutes / 60;

        const alreadyClaimedWeek = state.claimedWeeklyBonusWeeks.includes(sessionWeekKey);
        const meetsWeeklyTarget = weekHours >= state.weeklyTargetHours;
        const bonusXPAwarded =
          isEligibleForWeeklyBonus && !alreadyClaimedWeek && meetsWeeklyTarget
            ? WEEKLY_BONUS_XP
            : 0;

        const nextClaimedWeeks =
          bonusXPAwarded > 0
            ? [...state.claimedWeeklyBonusWeeks, sessionWeekKey]
            : state.claimedWeeklyBonusWeeks;

        const oldLevel = calculateLevelFromXP(state.xp);
        const newXP = state.xp + bonusXPAwarded;
        const newLevel = calculateLevelFromXP(newXP);
        const leveledUp = newLevel > oldLevel;

        const relicShield = getActiveRelicEffects(state.relics).streakShieldEnabled;
        const nextStreakInfo =
          dateKey === todayKey
            ? computeNextStreakWithShield(
                state.streak,
                state.lastActiveDate,
                state.streakShield.lastUsedWeek,
                relicShield,
                todayKey
              )
            : {
                streak: state.streak,
                lastActiveDate: state.lastActiveDate,
                lastUsedWeek: state.streakShield.lastUsedWeek,
              };

        set({
          studySessions: nextSessions,
          claimedWeeklyBonusWeeks: nextClaimedWeeks,
          xp: newXP,
          streak: nextStreakInfo.streak,
          lastActiveDate: nextStreakInfo.lastActiveDate,
          streakShield: { lastUsedWeek: nextStreakInfo.lastUsedWeek },
          levelUpModal: leveledUp
            ? {
                isOpen: true,
                oldLevel,
                newLevel,
                newTitle: getTitleForLevel(newLevel),
              }
            : state.levelUpModal,
        });

        return { session: newSession, bonusXPAwarded, leveledUp, newLevel };
      },

      deleteStudySession: (sessionId: string) => {
        set((s) => ({
          studySessions: s.studySessions.filter((item) => item.id !== sessionId),
        }));
      },

      setWeeklyTargetHours: (hours: number) => {
        const state = get();
        const safeHours = Math.max(
          MIN_WEEKLY_TARGET_HOURS,
          Math.min(MAX_WEEKLY_TARGET_HOURS, Math.round(hours * 10) / 10)
        );
        // Anti-exploit: lowering target hours NEVER triggers retroactive weekly bonus XP!
        set({
          weeklyTargetHours: safeHours,
        });
        return {
          bonusXPAwarded: 0,
          leveledUp: false,
          newLevel: calculateLevelFromXP(state.xp),
        };
      },

      startPomodoro: (options) => {
        const state = get();
        const nowMs = options?.nowMs ?? Date.now();
        const current = state.pomodoro;
        const nextMode = options?.mode ?? current.mode;
        const defaultTarget = nextMode === 'break' ? 5 : 25;
        const nextTarget =
          options?.targetMinutes !== undefined
            ? Math.max(5, Math.min(60, Math.round(options.targetMinutes)))
            : current.status === 'idle' && options?.mode && options.mode !== current.mode
            ? defaultTarget
            : current.targetMinutes;
        const nextTopicId = options?.topicId ?? current.topicId;

        if (current.status === 'running') {
          if (options?.topicId && options.topicId !== current.topicId) {
            set({
              pomodoro: {
                ...current,
                topicId: nextTopicId,
              },
            });
          }
          return;
        }

        if (current.status === 'paused' && (!options?.mode || options.mode === current.mode)) {
          set({
            pomodoro: {
              ...current,
              status: 'running',
              topicId: nextTopicId,
              startedAt: nowMs,
            },
          });
          return;
        }

        set({
          pomodoro: {
            status: 'running',
            mode: nextMode,
            topicId: nextTopicId,
            targetMinutes: nextTarget,
            startedAt: nowMs,
            elapsedSeconds: 0,
          },
        });
      },

      pausePomodoro: (nowMs = Date.now()) => {
        const state = get();
        const current = state.pomodoro;
        if (current.status !== 'running') return;
        const totalElapsed = getPomodoroElapsedSeconds(current, nowMs);
        set({
          pomodoro: {
            ...current,
            status: 'paused',
            startedAt: null,
            elapsedSeconds: totalElapsed,
          },
        });
      },

      resetPomodoro: (options) => {
        const state = get();
        const current = state.pomodoro;
        const nextMode = options?.mode ?? current.mode;
        const nextTarget =
          options?.targetMinutes !== undefined
            ? Math.max(5, Math.min(60, Math.round(options.targetMinutes)))
            : options?.mode
            ? nextMode === 'break'
              ? 5
              : 25
            : current.targetMinutes;
        set({
          pomodoro: {
            status: 'idle',
            mode: nextMode,
            topicId: options?.topicId ?? current.topicId,
            targetMinutes: nextTarget,
            startedAt: null,
            elapsedSeconds: 0,
          },
        });
      },

      completePomodoroSession: (note?: string, nowMs = Date.now()) => {
        const state = get();
        const current = state.pomodoro;
        const totalElapsedSec = getPomodoroElapsedSeconds(current, nowMs);
        const actualMinutes = Math.floor(totalElapsedSec / 60);
        // Never allow logging more than targetMinutes or logging < 1 actual elapsed minute!
        const minutesLogged = Math.min(current.targetMinutes, actualMinutes);

        const resetTimer = () => {
          set({
            pomodoro: {
              status: 'idle',
              mode: current.mode,
              topicId: current.topicId,
              targetMinutes: current.targetMinutes,
              startedAt: null,
              elapsedSeconds: 0,
            },
          });
        };

        if (current.mode === 'break' || minutesLogged < 1) {
          resetTimer();
          return {
            logged: false,
            minutesLogged: 0,
            session: null,
            bonusXPAwarded: 0,
            leveledUp: false,
            newLevel: calculateLevelFromXP(state.xp),
          };
        }

        const logRes = get().logStudySession({
          topicId: current.topicId,
          durationMinutes: minutesLogged,
          date: getLocalDateKey(new Date(nowMs)),
          note: note?.trim() || `Fokus Pomodoro (${minutesLogged} menit)`,
          source: 'pomodoro',
        });

        resetTimer();

        return {
          logged: true,
          minutesLogged,
          session: logRes.session,
          bonusXPAwarded: logRes.bonusXPAwarded,
          leveledUp: logRes.leveledUp,
          newLevel: logRes.newLevel,
        };
      },

      exportSaveJSON: () => {
        const s = get();
        const payload = {
          version: CURRENT_VERSION,
          exportedAt: new Date().toISOString(),
          state: {
            version: s.version,
            hasStarted: s.hasStarted,
            playerName: s.playerName,
            avatarId: s.avatarId,
            xp: s.xp,
            streak: s.streak,
            lastActiveDate: s.lastActiveDate,
            completedRooms: s.completedRooms,
            defeatedBosses: s.defeatedBosses,
            completedTowerQuests: s.completedTowerQuests,
            towerSteps: s.towerSteps,
            towerCompleted: s.towerCompleted,
            reflections: s.reflections,
            specialization: s.specialization,
            certificateIssuedAt: s.certificateIssuedAt,
            relics: s.relics,
            badges: s.badges,
            quizBestScores: s.quizBestScores,
            bestScoreByTopic: s.bestScoreByTopic,
            quizBonusClaimedRooms: s.quizBonusClaimedRooms,
            echoBonusClaimedRooms: s.echoBonusClaimedRooms,
            spellsUnlocked: s.spellsUnlocked,
            questionStats: s.questionStats,
            bossProgress: s.bossProgress,
            dojoDailyXP: s.dojoDailyXP,
            reviewDailyXP: s.reviewDailyXP,
            reviewMemoryPotions: s.reviewMemoryPotions,
            dailyQuests: s.dailyQuests,
            streakShield: s.streakShield,
            pomodoro: s.pomodoro,
            evidenceNotes: s.evidenceNotes,
            studySessions: s.studySessions,
            weeklyTargetHours: s.weeklyTargetHours,
            claimedWeeklyBonusWeeks: s.claimedWeeklyBonusWeeks,
            activeFloorId: s.activeFloorId,
            activeNodeByFloor: s.activeNodeByFloor,
            soundEnabled: s.soundEnabled,
            sfxVolume: s.sfxVolume,
            musicEnabled: s.musicEnabled,
            musicVolume: s.musicVolume,
            reduceMotion: s.reduceMotion,
            performanceMode: s.performanceMode,
            readingFont: s.readingFont,
            crtScanlines: s.crtScanlines,
            unlockedDlcPreview: s.unlockedDlcPreview,
            lessonProgress: s.lessonProgress,
            summaries: s.summaries,
            taskDone: s.taskDone,
            reviewQueue: s.reviewQueue,
            settings: s.settings,
          },
        };
        return JSON.stringify(payload, null, 2);
      },

      importSaveJSON: (rawJson: string) => {
        const result = validateAndParseSaveJSON(rawJson);
        if (!result.valid) {
          return { success: false, message: result.error };
        }
        const migrated = migrateStateToV3(result.data);
        set((prev) => ({
          ...prev,
          ...migrated,
          hasStarted: true,
          version: CURRENT_VERSION,
          // Reset transient modals so stale overlays never linger after importing a new save
          selectedTopicId: null,
          scrollOnlyTopicId: null,
          selectedBossFloorId: null,
          levelUpModal: null,
          newlyUnlockedIds: [],
          storageNotice: null,
        }));
        flushPendingStorageWrites();
        return {
          success: true,
          message: 'Data simpanan berhasil diimpor! Seluruh progres telah dipulihkan.',
        };
      },

      dismissLevelUpModal: () => {
        set({ levelUpModal: null });
      },

      dismissStorageNotice: () => {
        pendingStorageNotice = null;
        set({ storageNotice: null });
      },

      clearNewlyUnlocked: () => {
        set({ newlyUnlockedIds: [] });
      },

      toggleSound: () => {
        set((s) => ({ soundEnabled: !s.soundEnabled }));
      },

      setSfxVolume: (volume: number) => {
        const clamped =
          typeof volume === 'number' && Number.isFinite(volume)
            ? Math.max(0, Math.min(1, Number(volume.toFixed(2))))
            : 0.75;
        set({ sfxVolume: clamped });
      },

      toggleMusic: () => {
        set((s) => ({ musicEnabled: !s.musicEnabled }));
      },

      setMusicEnabled: (enabled: boolean) => {
        set({ musicEnabled: Boolean(enabled) });
      },

      setMusicVolume: (volume: number) => {
        const clamped =
          typeof volume === 'number' && Number.isFinite(volume)
            ? Math.max(0, Math.min(1, Number(volume.toFixed(2))))
            : 0.35;
        set({ musicVolume: clamped });
      },

      toggleReduceMotion: () => {
        set((s) => ({ reduceMotion: !s.reduceMotion }));
      },

      setPerformanceMode: (mode: PerformanceMode) => {
        if (mode !== 'auto' && mode !== 'low' && mode !== 'high') return;
        set({ performanceMode: mode });
      },

      setReadingFont: (font: ReadingFontPreference) => {
        if (font !== 'comfortable' && font !== 'pixel') return;
        set({ readingFont: font });
      },

      setCrtScanlines: (enabled: boolean) => {
        set({ crtScanlines: Boolean(enabled) });
      },

      toggleCrtScanlines: () => {
        set((s) => ({ crtScanlines: !s.crtScanlines }));
      },

      setUnlockedDlcPreview: (enabled: boolean) => {
        set({ unlockedDlcPreview: Boolean(enabled) });
      },

      recordChunkPracticeAttempt: (
        chunkId: string,
        activityId: string,
        outcome: PracticeAttemptOutcome | string[],
        totalPracticeIds?: string[]
      ) => {
        const state = get();
        const prev = state.lessonProgress[chunkId] || {
          done: false,
          attempts: 0,
          attemptedActivities: [],
        };

        // Anti-spam check: only accept an activity when `isCorrect: true` OR `revealedAfterTwoTries: true`.
        // Legacy array-only calls without an explicit outcome object are treated as NOT accepted.
        const isOutcomeObj = Boolean(outcome && !Array.isArray(outcome) && typeof outcome === 'object');
        const accepted = isOutcomeObj
          ? Boolean(
              (outcome as PracticeAttemptOutcome).isCorrect ||
                (outcome as PracticeAttemptOutcome).revealedAfterTwoTries
            )
          : false;

        const practiceIdsList = isOutcomeObj
          ? (outcome as PracticeAttemptOutcome).totalPracticeIds ?? totalPracticeIds
          : Array.isArray(outcome)
          ? outcome
          : totalPracticeIds;

        const completedSet = new Set(prev.attemptedActivities || []);
        if (accepted) {
          completedSet.add(activityId);
        }

        const foundChunk = getLessonChunkById(chunkId);

        let allCompleted = prev.done;
        if (!allCompleted && accepted) {
          if (foundChunk) {
            allCompleted =
              foundChunk.practice.length === 0 ||
              foundChunk.practice.every((act) => completedSet.has(act.id));
          } else if (Array.isArray(practiceIdsList) && practiceIdsList.length > 0) {
            allCompleted = practiceIdsList.every((id) => completedSet.has(id));
          }
        }

        const justCompleted = !prev.done && allCompleted;
        const todayKey = getLocalDateKey();
        const nextReviewQueue = { ...state.reviewQueue };
        if (allCompleted && foundChunk) {
          for (const item of foundChunk.reviewItems || []) {
            if (!nextReviewQueue[item.id]) {
              nextReviewQueue[item.id] = {
                box: 0,
                due: todayKey,
              };
            }
          }
        }

        const { nextDailyQuests, questBonusXP } = justCompleted
          ? applyDailyQuestProgress(state.dailyQuests, { type: 'chunk' }, todayKey)
          : { nextDailyQuests: state.dailyQuests, questBonusXP: 0 };

        const oldLevel = calculateLevelFromXP(state.xp);
        const newXP = state.xp + questBonusXP;
        const newLevel = calculateLevelFromXP(newXP);
        const leveledUp = newLevel > oldLevel;

        set({
          lessonProgress: {
            ...state.lessonProgress,
            [chunkId]: {
              done: allCompleted,
              attempts: prev.attempts + 1,
              attemptedActivities: Array.from(completedSet),
            },
          },
          reviewQueue: nextReviewQueue,
          dailyQuests: nextDailyQuests,
          xp: newXP,
          levelUpModal: leveledUp
            ? {
                isOpen: true,
                oldLevel,
                newLevel,
                newTitle: getTitleForLevel(newLevel),
              }
            : state.levelUpModal,
        });

        return { accepted, chunkCompleted: allCompleted };
      },

      completeLessonChunk: (chunkId: string, reviewItems?: LessonReviewItem[]) => {
        const state = get();
        const prev = state.lessonProgress[chunkId] || {
          done: false,
          attempts: 0,
          attemptedActivities: [],
        };
        const completedSet = new Set(prev.attemptedActivities || []);

        // Works across Floors 1-5, Floor 6 (m1c1..m7c2), and DLC Floor 7 (d1c1..)!
        const foundChunk = getLessonChunkById(chunkId);
        let allCompleted = prev.done;
        if (!allCompleted && foundChunk) {
          allCompleted =
            foundChunk.practice.length === 0 ||
            foundChunk.practice.every((act) => completedSet.has(act.id));
        }

        // Anti-bypass: NEVER mark chunk done or enqueue review items if practices aren't completed!
        if (!allCompleted) {
          return false;
        }

        const justCompleted = !prev.done;
        const todayKey = getLocalDateKey();
        const nextReviewQueue = { ...state.reviewQueue };
        const itemsToEnqueue =
          reviewItems && reviewItems.length > 0 ? reviewItems : foundChunk?.reviewItems || [];

        for (const item of itemsToEnqueue) {
          if (!nextReviewQueue[item.id]) {
            nextReviewQueue[item.id] = {
              box: 0,
              due: todayKey,
            };
          }
        }

        const { nextDailyQuests, questBonusXP } = justCompleted
          ? applyDailyQuestProgress(state.dailyQuests, { type: 'chunk' }, todayKey)
          : { nextDailyQuests: state.dailyQuests, questBonusXP: 0 };

        const oldLevel = calculateLevelFromXP(state.xp);
        const newXP = state.xp + questBonusXP;
        const newLevel = calculateLevelFromXP(newXP);
        const leveledUp = newLevel > oldLevel;

        set({
          lessonProgress: {
            ...state.lessonProgress,
            [chunkId]: {
              ...prev,
              done: true,
              attempts: Math.max(1, prev.attempts),
            },
          },
          reviewQueue: nextReviewQueue,
          dailyQuests: nextDailyQuests,
          xp: newXP,
          levelUpModal: leveledUp
            ? {
                isOpen: true,
                oldLevel,
                newLevel,
                newTitle: getTitleForLevel(newLevel),
              }
            : state.levelUpModal,
        });

        return true;
      },

      setChunkSummary: (chunkId: string, summary: string) => {
        const state = get();
        const cleanSummary = String(summary ?? '').slice(0, 400);
        set({
          summaries: {
            ...state.summaries,
            [chunkId]: cleanSummary,
          },
        });
      },

      toggleChunkRealTaskDone: (chunkId: string, done?: boolean) => {
        const state = get();
        const nextVal = typeof done === 'boolean' ? done : !state.taskDone[chunkId];
        const nextTaskDone = { ...state.taskDone };
        if (nextVal) {
          nextTaskDone[chunkId] = true;
        } else {
          delete nextTaskDone[chunkId];
        }
        set({ taskDone: nextTaskDone });
      },

      recordReviewAttempt: (
        itemId: string,
        rating: ReviewRating,
        todayKey: string = getLocalDateKey()
      ) => {
        const state = get();
        const currentEntry = state.reviewQueue[itemId];
        const wasDue = Boolean(currentEntry && currentEntry.due <= todayKey);
        const nextEntry = scheduleReviewItem(
          currentEntry,
          rating,
          state.settings?.intervalScale ?? DEFAULT_INTERVAL_SCALE,
          todayKey
        );

        const perk = getAvatarPerk(state.avatarId);
        const relicEffects = getActiveRelicEffects(state.relics);
        const xpMultiplier = perk.reviewXpMultiplier * (1 + relicEffects.bonusReviewXpPct / 100);
        const dailyCap = Math.round(REVIEW_DAILY_XP_CAP * xpMultiplier);
        const cardXP = Math.round(REVIEW_CARD_BASE_XP * xpMultiplier);

        const prevReviewDaily =
          state.reviewDailyXP?.date === todayKey
            ? state.reviewDailyXP
            : {
                date: todayKey,
                xp: 0,
                cardsReviewed: 0,
                potionProgress: state.reviewDailyXP?.potionProgress ?? 0,
              };

        let xpAwarded = 0;
        let potionRefilled = false;
        let nextPotionProgress = prevReviewDaily.potionProgress;
        let nextReviewPotions = state.reviewMemoryPotions;
        let nextCardsToday = prevReviewDaily.cardsReviewed;

        if (wasDue) {
          nextCardsToday += 1;
          if (prevReviewDaily.xp < dailyCap) {
            xpAwarded = Math.min(cardXP, dailyCap - prevReviewDaily.xp);
          }

          nextPotionProgress += 1;
          if (nextPotionProgress >= REVIEW_CARDS_PER_POTION) {
            nextPotionProgress -= REVIEW_CARDS_PER_POTION;
            if (nextReviewPotions < MAX_REVIEW_MEMORY_POTIONS) {
              nextReviewPotions += 1;
              potionRefilled = true;
            }
          }
        }

        const { nextDailyQuests, questBonusXP } = wasDue
          ? applyDailyQuestProgress(state.dailyQuests, { type: 'review', delta: 1 }, todayKey)
          : { nextDailyQuests: state.dailyQuests, questBonusXP: 0 };

        const totalGain = xpAwarded + questBonusXP;
        const oldLevel = calculateLevelFromXP(state.xp);
        const newXP = state.xp + totalGain;
        const newLevel = calculateLevelFromXP(newXP);
        const leveledUp = newLevel > oldLevel;

        const nextStreakInfo = computeNextStreakWithShield(
          state.streak,
          state.lastActiveDate,
          state.streakShield.lastUsedWeek,
          relicEffects.streakShieldEnabled,
          todayKey
        );

        set({
          reviewQueue: {
            ...state.reviewQueue,
            [itemId]: { box: nextEntry.box, due: nextEntry.due },
          },
          reviewDailyXP: {
            date: todayKey,
            xp: prevReviewDaily.xp + xpAwarded,
            cardsReviewed: nextCardsToday,
            potionProgress: nextPotionProgress,
          },
          reviewMemoryPotions: nextReviewPotions,
          dailyQuests: nextDailyQuests,
          xp: newXP,
          streak: nextStreakInfo.streak,
          lastActiveDate: nextStreakInfo.lastActiveDate,
          streakShield: { lastUsedWeek: nextStreakInfo.lastUsedWeek },
          levelUpModal: leveledUp
            ? {
                isOpen: true,
                oldLevel,
                newLevel,
                newTitle: getTitleForLevel(newLevel),
              }
            : state.levelUpModal,
        });

        return {
          ...nextEntry,
          wasDue,
          xpAwarded,
          dailyReviewXP: prevReviewDaily.xp + xpAwarded,
          dailyReviewXPCap: dailyCap,
          cardsReviewedToday: nextCardsToday,
          potionRefilled,
          reviewMemoryPotions: nextReviewPotions,
          dailyQuestBonusXP: questBonusXP,
          leveledUp,
          newLevel,
        };
      },

      gradeReviewItem: (itemId: string, rating: ReviewRating) => {
        return get().recordReviewAttempt(itemId, rating);
      },

      setIntervalScale: (scale: number) => {
        const state = get();
        const safeScale = clampIntervalScale(scale);
        set({
          settings: {
            ...state.settings,
            intervalScale: safeScale,
          },
        });
      },

      resetProgress: () => {
        set({
          ...INITIAL_PERSISTED_STATE,
          bossProgress: createInitialBossProgressMap(),
          dailyQuests: createInitialDailyQuestsState(),
          pomodoro: createInitialPomodoroState(),
          currentView: 'title',
          selectedTopicId: null,
          scrollOnlyTopicId: null,
          selectedBossFloorId: null,
          levelUpModal: null,
          newlyUnlockedIds: [],
          storageNotice: null,
        });
        flushPendingStorageWrites();
      },
    }),
    {
      name: STORAGE_KEY,
      version: CURRENT_VERSION,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        version: state.version,
        hasStarted: state.hasStarted,
        playerName: state.playerName,
        avatarId: state.avatarId,
        xp: state.xp,
        streak: state.streak,
        lastActiveDate: state.lastActiveDate,
        completedRooms: state.completedRooms,
        defeatedBosses: state.defeatedBosses,
        completedTowerQuests: state.completedTowerQuests,
        towerSteps: state.towerSteps,
        towerCompleted: state.towerCompleted,
        reflections: state.reflections,
        specialization: state.specialization,
        certificateIssuedAt: state.certificateIssuedAt,
        relics: state.relics,
        badges: state.badges,
        quizBestScores: state.quizBestScores,
        bestScoreByTopic: state.bestScoreByTopic,
        quizBonusClaimedRooms: state.quizBonusClaimedRooms,
        echoBonusClaimedRooms: state.echoBonusClaimedRooms,
        spellsUnlocked: state.spellsUnlocked,
        questionStats: state.questionStats,
        bossProgress: state.bossProgress,
        dojoDailyXP: state.dojoDailyXP,
        reviewDailyXP: state.reviewDailyXP,
        reviewMemoryPotions: state.reviewMemoryPotions,
        dailyQuests: state.dailyQuests,
        streakShield: state.streakShield,
        pomodoro: state.pomodoro,
        evidenceNotes: state.evidenceNotes,
        studySessions: state.studySessions,
        weeklyTargetHours: state.weeklyTargetHours,
        claimedWeeklyBonusWeeks: state.claimedWeeklyBonusWeeks,
        activeFloorId: state.activeFloorId,
        activeNodeByFloor: state.activeNodeByFloor,
        soundEnabled: state.soundEnabled,
        sfxVolume: state.sfxVolume,
        musicEnabled: state.musicEnabled,
        musicVolume: state.musicVolume,
        reduceMotion: state.reduceMotion,
        performanceMode: state.performanceMode,
        readingFont: state.readingFont,
        crtScanlines: state.crtScanlines,
        unlockedDlcPreview: state.unlockedDlcPreview,
        lessonProgress: state.lessonProgress,
        summaries: state.summaries,
        taskDone: state.taskDone,
        reviewQueue: state.reviewQueue,
        settings: state.settings,
      }),
      migrate: (persistedState: unknown, _version: number) => {
        try {
          if (!persistedState || typeof persistedState !== 'object' || Array.isArray(persistedState)) {
            return {
              ...INITIAL_PERSISTED_STATE,
              bossProgress: createInitialBossProgressMap(),
              dailyQuests: createInitialDailyQuestsState(),
              pomodoro: createInitialPomodoroState(),
            };
          }
          return migrateStateToV3(persistedState as Record<string, unknown>);
        } catch {
          return {
            ...INITIAL_PERSISTED_STATE,
            bossProgress: createInitialBossProgressMap(),
            dailyQuests: createInitialDailyQuestsState(),
            pomodoro: createInitialPomodoroState(),
          };
        }
      },
      merge: (persistedState: unknown, currentState: GameState) => {
        if (!persistedState || typeof persistedState !== 'object' || Array.isArray(persistedState)) {
          return currentState;
        }
        const normalized = migrateStateToV3(persistedState as Record<string, unknown>);
        return {
          ...currentState,
          ...normalized,
          storageNotice: currentState.storageNotice ?? pendingStorageNotice,
        };
      },
    }
  )
);

storeRef = useGameStore;
