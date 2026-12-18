import {
  ALL_BADGES_WITH_DLC,
  ALL_BOSS_IDS_WITH_DLC,
  ALL_FLOORS_WITH_DLC,
  ALL_RELICS_WITH_DLC,
  ALL_TOPICS,
  ALL_TOPICS_WITH_DLC,
  CANONICAL_TOWER_QUEST_IDS,
  normalizeTowerQuestId,
} from '../data/roadmap';

export const MAX_SAVE_FILE_BYTES = 1024 * 1024; // 1 MB
export const MAX_STUDY_SESSIONS = 2000;
export const MAX_STUDY_SESSION_MINUTES = 1440;
export const MAX_STUDY_SESSION_NOTE_LEN = 500;
export const MIN_WEEKLY_TARGET_HOURS = 1;
export const MAX_WEEKLY_TARGET_HOURS = 60;

export function getLocalDateKey(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface StudySession {
  id: string;
  topicId: string;
  durationMinutes: number;
  date: string; // YYYY-MM-DD
  note?: string;
  source: 'manual' | 'pomodoro';
  createdAt: number;
}

export interface WeekBucket {
  weekKey: string; // Monday YYYY-MM-DD
  shortLabel: string;
  dateRangeLabel: string;
  totalMinutes: number;
  totalHours: number;
  sessionCount: number;
}

export interface CampfireStageInfo {
  stage: 0 | 1 | 2 | 3 | 4;
  percent: number;
  name: string;
  description: string;
}

export interface ProjectedCompletionInfo {
  remainingRoadmapWeeks: number;
  remainingEstimatedHours: number;
  actualAvgHoursPerWeek: number;
  effectiveHoursPerWeek: number;
  usingActualAverage: boolean;
  estimatedWeeksToFinish: number;
  projectedMonthYear: string;
}

export const WEEKLY_BONUS_XP = 50;
export const DEFAULT_WEEKLY_TARGET_HOURS = 9;
export const BASELINE_HOURS_PER_ROADMAP_WEEK = 9; // Midpoint of 8-10 hours/week roadmap assumption

const INDONESIAN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const INDONESIAN_MONTHS_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isSafeRecordKey(key: string): boolean {
  return typeof key === 'string' && key.length > 0 && !FORBIDDEN_RECORD_KEYS.has(key);
}

function safeOwnEntries(obj: Record<string, unknown>): [string, unknown][] {
  const result: [string, unknown][] = [];
  for (const key of Object.keys(obj)) {
    if (!isSafeRecordKey(key)) continue;
    result.push([key, obj[key]]);
  }
  return result;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

const VALID_TOPIC_IDS = new Set<string>(ALL_TOPICS_WITH_DLC.map((t) => t.id));
const VALID_BOSS_IDS = new Set<string>(ALL_BOSS_IDS_WITH_DLC);
const VALID_TOWER_QUEST_IDS = new Set<string>(CANONICAL_TOWER_QUEST_IDS);
const VALID_SPELL_IDS = new Set<string>(
  Array.from({ length: 34 }, (_, idx) => `s${idx + 1}`)
);
const VALID_AVATAR_MAP: Record<string, string> = {
  alchemist: 'alchemist',
  'tensor-mage': 'alchemist',
  knight: 'knight',
  'data-knight': 'knight',
  ranger: 'ranger',
  'sensor-archer': 'ranger',
  tinker: 'tinker',
  'circuit-engineer': 'tinker',
};

// Canonical relic IDs (Boss 1-5 + DLC 7 + Guild 21-28 + Tower m1-m7) + v1 legacy IDs
const VALID_RELIC_IDS = new Set<string>([
  ...ALL_RELICS_WITH_DLC.map((r) => r.id),
  ...CANONICAL_TOWER_QUEST_IDS.map((qId) => `relic-${qId}`),
  // v1 legacy IDs preserved for lossless migration
  'relic-1',
  'relic-2',
  'relic-3',
  'relic-4',
  'relic-5',
  'relic-g1',
  'relic-g2',
  'relic-g3',
  'relic-g4',
  'relic-g5',
  'relic-g6',
  'relic-g7',
  'relic-g8',
]);

// Canonical badge IDs (Floor 1-5 + DLC 7) + v1 legacy IDs
const VALID_BADGE_IDS = new Set<string>([
  ...ALL_BADGES_WITH_DLC.map((b) => b.id),
  'badge-1',
  'badge-2',
  'badge-3',
  'badge-4',
  'badge-5',
]);

const VALID_DAILY_QUEST_IDS = new Set(['chunk', 'review', 'battle']);
const VALID_BOSS_FLOORS = new Set([1, 2, 3, 4, 5, 7]);
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function dedupeAllowlistedStrings(raw: unknown, allowlist: Set<string>): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && allowlist.has(item)) {
      seen.add(item);
    }
  }
  return Array.from(seen);
}

function sanitizeBossProgressEntry(raw: unknown): {
  clearedPhases: number[];
  potions: number;
  lastVariantByPhase: Record<number, number>;
  perksApplied?: boolean;
} | null {
  if (!isPlainRecord(raw)) return null;

  const clearedSet = new Set<number>();
  if (Array.isArray(raw.clearedPhases)) {
    for (const p of raw.clearedPhases) {
      if (typeof p === 'number' && Number.isInteger(p) && p >= 1 && p <= 20) {
        clearedSet.add(p);
      }
    }
  }

  const potions =
    typeof raw.potions === 'number' && Number.isFinite(raw.potions)
      ? Math.max(0, Math.min(20, Math.floor(raw.potions)))
      : 2;

  const lastVariantByPhase: Record<number, number> = {};
  if (isPlainRecord(raw.lastVariantByPhase)) {
    for (const [k, v] of safeOwnEntries(raw.lastVariantByPhase)) {
      const phaseNum = Number(k);
      if (
        Number.isInteger(phaseNum) &&
        phaseNum >= 1 &&
        phaseNum <= 20 &&
        (v === 0 || v === 1)
      ) {
        lastVariantByPhase[phaseNum] = v;
      }
    }
  }

  const entry: {
    clearedPhases: number[];
    potions: number;
    lastVariantByPhase: Record<number, number>;
    perksApplied?: boolean;
  } = {
    clearedPhases: Array.from(clearedSet).sort((a, b) => a - b),
    potions,
    lastVariantByPhase,
  };
  if (typeof raw.perksApplied === 'boolean') {
    entry.perksApplied = raw.perksApplied;
  }
  return entry;
}

/**
 * Parses a YYYY-MM-DD string into a local Date at noon (to avoid DST boundary shifts).
 */
export function parseLocalDateString(dateStr: string): Date {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  }
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}

/**
 * Returns the Monday YYYY-MM-DD key for the calendar week containing the given date.
 */
export function getWeekStartDateKey(dateInput: string | Date = new Date()): string {
  const d =
    typeof dateInput === 'string'
      ? parseLocalDateString(dateInput)
      : new Date(dateInput.getFullYear(), dateInput.getMonth(), dateInput.getDate(), 12, 0, 0);

  const dayOfWeek = d.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  d.setDate(d.getDate() + diffToMonday);
  return getLocalDateKey(d);
}

function formatWeekDateRange(mondayDateStr: string): string {
  const monday = parseLocalDateString(mondayDateStr);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const mDay = monday.getDate();
  const mMonth = INDONESIAN_MONTHS_SHORT[monday.getMonth()];
  const sDay = sunday.getDate();
  const sMonth = INDONESIAN_MONTHS_SHORT[sunday.getMonth()];

  if (monday.getMonth() === sunday.getMonth()) {
    return `${mDay}-${sDay} ${mMonth}`;
  }
  return `${mDay} ${mMonth}-${sDay} ${sMonth}`;
}

/**
 * Builds 8 calendar week buckets ending at the week of referenceDate (oldest first, newest last).
 */
export function getLast8WeeksBuckets(
  sessions: StudySession[],
  referenceDate: string | Date = new Date()
): WeekBucket[] {
  const currentMondayStr = getWeekStartDateKey(referenceDate);
  const currentMonday = parseLocalDateString(currentMondayStr);

  const minutesByWeek: Record<string, number> = {};
  const countByWeek: Record<string, number> = {};

  for (const s of sessions) {
    if (!s || typeof s.durationMinutes !== 'number' || s.durationMinutes <= 0) continue;
    const wk = getWeekStartDateKey(s.date);
    minutesByWeek[wk] = (minutesByWeek[wk] || 0) + s.durationMinutes;
    countByWeek[wk] = (countByWeek[wk] || 0) + 1;
  }

  const buckets: WeekBucket[] = [];
  for (let offset = 7; offset >= 0; offset--) {
    const d = new Date(currentMonday);
    d.setDate(currentMonday.getDate() - offset * 7);
    const wk = getLocalDateKey(d);
    const totalMinutes = Math.round(minutesByWeek[wk] || 0);
    const totalHours = Math.round((totalMinutes / 60) * 10) / 10;

    buckets.push({
      weekKey: wk,
      shortLabel: offset === 0 ? 'Minggu Ini' : `M-${offset}`,
      dateRangeLabel: formatWeekDateRange(wk),
      totalMinutes,
      totalHours,
      sessionCount: countByWeek[wk] || 0,
    });
  }

  return buckets;
}

/**
 * Determines campfire visual growth stage from weekly hours vs target hours.
 */
export function getCampfireStage(
  weeklyHours: number,
  weeklyTargetHours: number
): CampfireStageInfo {
  const safeTarget = Math.max(1, weeklyTargetHours || DEFAULT_WEEKLY_TARGET_HOURS);
  const rawPercent = Math.round((Math.max(0, weeklyHours) / safeTarget) * 100);
  const percent = Math.min(100, rawPercent);

  if (weeklyHours <= 0) {
    return {
      stage: 0,
      percent: 0,
      name: 'Bara Kayu Padam',
      description: 'Belum ada sesi belajar minggu ini. Catat sesi atau mulai Pomodoro untuk menyalakan api!',
    };
  }
  if (rawPercent < 40) {
    return {
      stage: 1,
      percent,
      name: 'Percikan Api Kecil',
      description: 'Api mulai menyala hangat. Teruskan ritme belajarmu minggu ini!',
    };
  }
  if (rawPercent < 75) {
    return {
      stage: 2,
      percent,
      name: 'Api Unggun Hangat',
      description: 'Separuh perjalanan target mingguan telah ditempuh. Cahaya perkemahan makin terang!',
    };
  }
  if (rawPercent < 100) {
    return {
      stage: 3,
      percent,
      name: 'Api Berkobar Terang',
      description: 'Sedikit lagi menuju target mingguan! Bonus XP mingguan sudah di depan mata.',
    };
  }
  return {
    stage: 4,
    percent: 100,
    name: 'Api Unggun Legendaris',
    description: 'Target jam belajar minggu ini tercapai! Api berkobar penuh dengan berkah XP.',
  };
}

/**
 * Calculates rough projected completion month based on remaining core topics (Floors 1-5)
 * and actual average hours/week.
 */
export function calculateProjectedCompletion(
  completedRoomIds: string[],
  sessions: StudySession[],
  weeklyTargetHours: number,
  referenceDate: Date = new Date()
): ProjectedCompletionInfo {
  let remainingRoadmapWeeks = 0;
  for (const topic of ALL_TOPICS) {
    if (!completedRoomIds.includes(topic.id)) {
      remainingRoadmapWeeks += (topic.weeks.min + topic.weeks.max) / 2;
    }
  }
  remainingRoadmapWeeks = Math.round(remainingRoadmapWeeks * 10) / 10;

  const remainingEstimatedHours =
    Math.round(remainingRoadmapWeeks * BASELINE_HOURS_PER_ROADMAP_WEEK * 10) / 10;

  const buckets = getLast8WeeksBuckets(sessions, referenceDate);
  const activeBuckets = buckets.filter((b) => b.totalMinutes > 0);

  let actualAvgHoursPerWeek = 0;
  if (activeBuckets.length > 0) {
    const sumHours = activeBuckets.reduce((acc, b) => acc + b.totalMinutes / 60, 0);
    actualAvgHoursPerWeek = Math.round((sumHours / activeBuckets.length) * 10) / 10;
  }

  const safeTarget = Math.max(1, weeklyTargetHours || DEFAULT_WEEKLY_TARGET_HOURS);
  const usingActualAverage = actualAvgHoursPerWeek > 0;
  const effectiveHoursPerWeek = usingActualAverage ? actualAvgHoursPerWeek : safeTarget;

  if (remainingEstimatedHours <= 0) {
    const monthName = INDONESIAN_MONTHS_FULL[referenceDate.getMonth()];
    return {
      remainingRoadmapWeeks: 0,
      remainingEstimatedHours: 0,
      actualAvgHoursPerWeek,
      effectiveHoursPerWeek,
      usingActualAverage,
      estimatedWeeksToFinish: 0,
      projectedMonthYear: `Selesai (${monthName} ${referenceDate.getFullYear()})`,
    };
  }

  const estimatedWeeksToFinish = Math.max(
    1,
    Math.ceil(remainingEstimatedHours / Math.max(0.5, effectiveHoursPerWeek))
  );

  const projectedDate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + estimatedWeeksToFinish * 7,
    12,
    0,
    0
  );

  const projectedMonthYear = `${
    INDONESIAN_MONTHS_FULL[projectedDate.getMonth()]
  } ${projectedDate.getFullYear()}`;

  return {
    remainingRoadmapWeeks,
    remainingEstimatedHours,
    actualAvgHoursPerWeek,
    effectiveHoursPerWeek,
    usingActualAverage,
    estimatedWeeksToFinish,
    projectedMonthYear,
  };
}

/**
 * Validates whether a node ID is a valid topic ID or boss ID on the given floor (1..5 or DLC 7).
 */
export function isValidFloorNodeId(floorId: number, nodeId: unknown): nodeId is string {
  if (typeof nodeId !== 'string' || !nodeId.trim()) return false;
  const floor = ALL_FLOORS_WITH_DLC.find((f) => f.id === floorId);
  if (!floor) return false;
  return floor.boss.id === nodeId || floor.topics.some((t) => t.id === nodeId);
}

/**
 * Strict persisted-state sanitizer used by:
 * 1) `validateAndParseSaveJSON` (JSON file import)
 * 2) Zustand `persist.migrate`
 * 3) Zustand `persist.merge`
 * 4) `migrateStateToV3`
 *
 * Defends against prototype pollution (`__proto__`, `constructor`, `prototype`),
 * arbitrary ID injection, unbounded arrays/strings, and invalid numeric values.
 */
export function sanitizePersistedState(candidate: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  if (!isPlainRecord(candidate)) return sanitized;

  // 1. version
  if (
    typeof candidate.version === 'number' &&
    Number.isFinite(candidate.version) &&
    candidate.version >= 1
  ) {
    sanitized.version = Math.floor(candidate.version);
  }

  // 2. hasStarted
  if (typeof candidate.hasStarted === 'boolean') {
    sanitized.hasStarted = candidate.hasStarted;
  }

  // 3. playerName (<= 28 chars)
  if (typeof candidate.playerName === 'string') {
    sanitized.playerName = candidate.playerName.trim().slice(0, 28) || 'Petualang Tensor';
  }

  // 4. avatarId (allowlisted + alias normalized)
  if (typeof candidate.avatarId === 'string') {
    const mapped = VALID_AVATAR_MAP[candidate.avatarId.trim().toLowerCase()];
    if (mapped) {
      sanitized.avatarId = mapped;
    }
  }

  // 5. xp
  if (typeof candidate.xp === 'number' && Number.isFinite(candidate.xp) && candidate.xp >= 0) {
    sanitized.xp = Math.min(10_000_000, Math.floor(candidate.xp));
  }

  // 6. streak
  if (
    typeof candidate.streak === 'number' &&
    Number.isFinite(candidate.streak) &&
    candidate.streak >= 0
  ) {
    sanitized.streak = Math.min(100_000, Math.floor(candidate.streak));
  }

  // 7. lastActiveDate (null or YYYY-MM-DD)
  if (candidate.lastActiveDate === null) {
    sanitized.lastActiveDate = null;
  } else if (
    typeof candidate.lastActiveDate === 'string' &&
    DATE_KEY_REGEX.test(candidate.lastActiveDate.trim())
  ) {
    sanitized.lastActiveDate = candidate.lastActiveDate.trim();
  }

  // 8. completedRooms (deduplicated + allowlisted)
  if (Array.isArray(candidate.completedRooms)) {
    sanitized.completedRooms = dedupeAllowlistedStrings(candidate.completedRooms, VALID_TOPIC_IDS);
  }

  // 9. defeatedBosses (deduplicated + allowlisted)
  if (Array.isArray(candidate.defeatedBosses)) {
    sanitized.defeatedBosses = dedupeAllowlistedStrings(candidate.defeatedBosses, VALID_BOSS_IDS);
  }

  // 10. completedTowerQuests (normalize legacy master-1..7 / tower-1..7 -> m1..m7)
  if (Array.isArray(candidate.completedTowerQuests)) {
    const qSet = new Set<string>();
    for (const item of candidate.completedTowerQuests) {
      if (typeof item !== 'string') continue;
      const norm = normalizeTowerQuestId(item);
      if (norm && VALID_TOWER_QUEST_IDS.has(norm)) {
        qSet.add(norm);
      }
    }
    sanitized.completedTowerQuests = Array.from(qSet);
  }

  // 11. towerSteps (safe keys only, normalize quest keys)
  if (isPlainRecord(candidate.towerSteps)) {
    const cleanSteps: Record<string, Record<string, boolean>> = {};
    for (const [rawQId, stepMap] of safeOwnEntries(candidate.towerSteps)) {
      const qId = normalizeTowerQuestId(rawQId);
      if (!qId || !isPlainRecord(stepMap)) continue;
      const inner: Record<string, boolean> = cleanSteps[qId] || {};
      for (const [sId, val] of safeOwnEntries(stepMap)) {
        if (val === true && /^m[1-7]s\d+$/.test(sId)) {
          inner[sId] = true;
        }
      }
      cleanSteps[qId] = inner;
    }
    sanitized.towerSteps = cleanSteps;
  }

  // 12. towerCompleted (normalize + deduplicate + allowlist)
  if (Array.isArray(candidate.towerCompleted)) {
    const qSet = new Set<string>();
    for (const item of candidate.towerCompleted) {
      if (typeof item !== 'string') continue;
      const norm = normalizeTowerQuestId(item);
      if (norm && VALID_TOWER_QUEST_IDS.has(norm)) {
        qSet.add(norm);
      }
    }
    sanitized.towerCompleted = Array.from(qSet);
  }

  // 13. reflections (<= 500 chars, safe keys)
  if (isPlainRecord(candidate.reflections)) {
    const cleanReflections: Record<string, string> = {};
    for (const [pId, val] of safeOwnEntries(candidate.reflections)) {
      if (typeof val === 'string') {
        cleanReflections[pId] = val.slice(0, 500);
      }
    }
    sanitized.reflections = cleanReflections;
  }

  // 14. specialization
  if (typeof candidate.specialization === 'string' || candidate.specialization === null) {
    sanitized.specialization =
      typeof candidate.specialization === 'string'
        ? candidate.specialization.trim().slice(0, 120) || null
        : null;
  }

  // 15. certificateIssuedAt
  if (
    typeof candidate.certificateIssuedAt === 'string' ||
    candidate.certificateIssuedAt === null
  ) {
    sanitized.certificateIssuedAt =
      typeof candidate.certificateIssuedAt === 'string'
        ? candidate.certificateIssuedAt.trim().slice(0, 64) || null
        : null;
  }

  // 16. relics (deduplicated + allowlisted)
  if (Array.isArray(candidate.relics)) {
    sanitized.relics = dedupeAllowlistedStrings(candidate.relics, VALID_RELIC_IDS);
  }

  // 17. badges (deduplicated + allowlisted)
  if (Array.isArray(candidate.badges)) {
    sanitized.badges = dedupeAllowlistedStrings(candidate.badges, VALID_BADGE_IDS);
  }

  // 18. quizBestScores
  if (isPlainRecord(candidate.quizBestScores)) {
    const cleanScores: Record<string, number> = {};
    for (const [k, v] of safeOwnEntries(candidate.quizBestScores)) {
      if (VALID_TOPIC_IDS.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100) {
        cleanScores[k] = v;
      }
    }
    sanitized.quizBestScores = cleanScores;
  }

  // 19. bestScoreByTopic
  if (isPlainRecord(candidate.bestScoreByTopic)) {
    const cleanBestScores: Record<string, number> = {};
    for (const [k, v] of safeOwnEntries(candidate.bestScoreByTopic)) {
      if (VALID_TOPIC_IDS.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100) {
        cleanBestScores[k] = v;
      }
    }
    sanitized.bestScoreByTopic = cleanBestScores;
  }

  // 20. quizBonusClaimedRooms
  if (Array.isArray(candidate.quizBonusClaimedRooms)) {
    sanitized.quizBonusClaimedRooms = dedupeAllowlistedStrings(
      candidate.quizBonusClaimedRooms,
      VALID_TOPIC_IDS
    );
  }

  // 21. echoBonusClaimedRooms
  if (Array.isArray(candidate.echoBonusClaimedRooms)) {
    sanitized.echoBonusClaimedRooms = dedupeAllowlistedStrings(
      candidate.echoBonusClaimedRooms,
      VALID_TOPIC_IDS
    );
  }

  // 22. spellsUnlocked
  if (Array.isArray(candidate.spellsUnlocked)) {
    sanitized.spellsUnlocked = dedupeAllowlistedStrings(candidate.spellsUnlocked, VALID_SPELL_IDS);
  }

  // 23. questionStats
  if (isPlainRecord(candidate.questionStats)) {
    const cleanStats: Record<string, { seen: number; wrong: number; correctStreak: number }> = {};
    for (const [qId, rawStat] of safeOwnEntries(candidate.questionStats)) {
      if (isPlainRecord(rawStat)) {
        if (
          typeof rawStat.seen === 'number' &&
          Number.isFinite(rawStat.seen) &&
          rawStat.seen >= 0 &&
          typeof rawStat.wrong === 'number' &&
          Number.isFinite(rawStat.wrong) &&
          rawStat.wrong >= 0 &&
          typeof rawStat.correctStreak === 'number' &&
          Number.isFinite(rawStat.correctStreak) &&
          rawStat.correctStreak >= 0
        ) {
          cleanStats[qId] = {
            seen: Math.floor(rawStat.seen),
            wrong: Math.floor(rawStat.wrong),
            correctStreak: Math.floor(rawStat.correctStreak),
          };
        }
      }
    }
    sanitized.questionStats = cleanStats;
  }

  // 24. bossProgress (strictly validated for both v2 flat object and v3 floor-keyed object)
  if (isPlainRecord(candidate.bossProgress)) {
    const rawBoss = candidate.bossProgress;
    if ('clearedPhases' in rawBoss || 'potions' in rawBoss) {
      const cleanSingle = sanitizeBossProgressEntry(rawBoss);
      if (cleanSingle) {
        sanitized.bossProgress = cleanSingle;
      }
    } else {
      const cleanMap: Record<number, ReturnType<typeof sanitizeBossProgressEntry>> = {};
      for (const [fKey, val] of safeOwnEntries(rawBoss)) {
        const floorNum = Number(fKey);
        if (!VALID_BOSS_FLOORS.has(floorNum)) continue;
        const cleanEntry = sanitizeBossProgressEntry(val);
        if (cleanEntry) {
          cleanMap[floorNum] = cleanEntry;
        }
      }
      sanitized.bossProgress = cleanMap;
    }
  }

  // 25. dojoDailyXP
  if (isPlainRecord(candidate.dojoDailyXP)) {
    const dj = candidate.dojoDailyXP;
    if (
      typeof dj.date === 'string' &&
      (dj.date === '' || DATE_KEY_REGEX.test(dj.date)) &&
      typeof dj.xp === 'number' &&
      Number.isFinite(dj.xp) &&
      dj.xp >= 0
    ) {
      sanitized.dojoDailyXP = {
        date: dj.date,
        xp: Math.min(1000, Math.floor(dj.xp)),
      };
    }
  }

  // 26. evidenceNotes (<= 300 chars, safe keys)
  if (isPlainRecord(candidate.evidenceNotes)) {
    const cleanNotes: Record<string, string> = {};
    for (const [k, v] of safeOwnEntries(candidate.evidenceNotes)) {
      if (typeof v === 'string') {
        cleanNotes[String(k)] = v.slice(0, 300);
      }
    }
    sanitized.evidenceNotes = cleanNotes;
  }

  // 27. studySessions (bounded durationMinutes <= 1440, note <= 500, max 2000 items, deduped by id)
  if (Array.isArray(candidate.studySessions)) {
    const cleanSessions: StudySession[] = [];
    const seenSessionIds = new Set<string>();
    for (const rawItem of candidate.studySessions) {
      if (cleanSessions.length >= MAX_STUDY_SESSIONS) break;
      if (!isPlainRecord(rawItem)) continue;

      const id = typeof rawItem.id === 'string' ? rawItem.id.trim().slice(0, 100) : '';
      const topicId = typeof rawItem.topicId === 'string' ? rawItem.topicId.trim() : '';
      const duration = rawItem.durationMinutes;
      const date = typeof rawItem.date === 'string' ? rawItem.date.trim() : '';

      if (
        !id ||
        seenSessionIds.has(id) ||
        (!VALID_TOPIC_IDS.has(topicId) && !VALID_TOWER_QUEST_IDS.has(topicId)) ||
        typeof duration !== 'number' ||
        !Number.isFinite(duration) ||
        duration <= 0 ||
        duration > MAX_STUDY_SESSION_MINUTES ||
        !DATE_KEY_REGEX.test(date)
      ) {
        continue;
      }

      seenSessionIds.add(id);
      const source: 'manual' | 'pomodoro' =
        rawItem.source === 'pomodoro' ? 'pomodoro' : 'manual';
      const createdAt =
        typeof rawItem.createdAt === 'number' && Number.isFinite(rawItem.createdAt) && rawItem.createdAt >= 0
          ? Math.floor(rawItem.createdAt)
          : Date.now();

      const session: StudySession = {
        id,
        topicId,
        durationMinutes: Math.max(1, Math.min(MAX_STUDY_SESSION_MINUTES, Math.round(duration))),
        date,
        source,
        createdAt,
      };
      if (typeof rawItem.note === 'string' && rawItem.note.trim()) {
        session.note = rawItem.note.trim().slice(0, MAX_STUDY_SESSION_NOTE_LEN);
      }
      cleanSessions.push(session);
    }
    sanitized.studySessions = cleanSessions;
  }

  // 28. weeklyTargetHours (clamped 1..60)
  if (
    typeof candidate.weeklyTargetHours === 'number' &&
    Number.isFinite(candidate.weeklyTargetHours) &&
    candidate.weeklyTargetHours >= MIN_WEEKLY_TARGET_HOURS
  ) {
    sanitized.weeklyTargetHours = Math.min(
      MAX_WEEKLY_TARGET_HOURS,
      Math.max(MIN_WEEKLY_TARGET_HOURS, Math.round(candidate.weeklyTargetHours * 10) / 10)
    );
  }

  // 29. claimedWeeklyBonusWeeks (deduplicated YYYY-MM-DD)
  if (Array.isArray(candidate.claimedWeeklyBonusWeeks)) {
    const wkSet = new Set<string>();
    for (const item of candidate.claimedWeeklyBonusWeeks) {
      if (typeof item === 'string' && DATE_KEY_REGEX.test(item.trim())) {
        wkSet.add(item.trim());
      }
    }
    sanitized.claimedWeeklyBonusWeeks = Array.from(wkSet);
  }

  // 30. activeFloorId (valid floor ids 1..7)
  if (
    typeof candidate.activeFloorId === 'number' &&
    Number.isInteger(candidate.activeFloorId) &&
    candidate.activeFloorId >= 1 &&
    candidate.activeFloorId <= 7
  ) {
    sanitized.activeFloorId = candidate.activeFloorId;
  }

  // 31. activeNodeByFloor (valid floor ids 1..5, 7 -> valid topic/boss id on that floor)
  if (isPlainRecord(candidate.activeNodeByFloor)) {
    const cleanNodeByFloor: Record<number, string> = {};
    for (const [fKey, nodeVal] of safeOwnEntries(candidate.activeNodeByFloor)) {
      const floorNum = Number(fKey);
      if (
        VALID_BOSS_FLOORS.has(floorNum) &&
        isValidFloorNodeId(floorNum, nodeVal)
      ) {
        cleanNodeByFloor[floorNum] = nodeVal;
      }
    }
    sanitized.activeNodeByFloor = cleanNodeByFloor;
  }

  // 32. soundEnabled
  if (typeof candidate.soundEnabled === 'boolean') {
    sanitized.soundEnabled = candidate.soundEnabled;
  }

  // 33. sfxVolume (0..1)
  if (typeof candidate.sfxVolume === 'number' && Number.isFinite(candidate.sfxVolume)) {
    sanitized.sfxVolume = Math.max(0, Math.min(1, Number(candidate.sfxVolume.toFixed(2))));
  }

  // 34. musicEnabled
  if (typeof candidate.musicEnabled === 'boolean') {
    sanitized.musicEnabled = candidate.musicEnabled;
  }

  // 35. musicVolume (0..1)
  if (typeof candidate.musicVolume === 'number' && Number.isFinite(candidate.musicVolume)) {
    sanitized.musicVolume = Math.max(0, Math.min(1, Number(candidate.musicVolume.toFixed(2))));
  }

  // 36. reduceMotion
  if (typeof candidate.reduceMotion === 'boolean') {
    sanitized.reduceMotion = candidate.reduceMotion;
  }

  // 37. lessonProgress ({ done, attempts, attemptedActivities })
  if (isPlainRecord(candidate.lessonProgress)) {
    const cleanLessonProgress: Record<
      string,
      { done: boolean; attempts: number; attemptedActivities: string[] }
    > = {};
    for (const [cId, val] of safeOwnEntries(candidate.lessonProgress)) {
      if (!isPlainRecord(val)) continue;
      if ('done' in val && typeof val.done !== 'boolean') continue;
      if (
        'attempts' in val &&
        (typeof val.attempts !== 'number' || !Number.isFinite(val.attempts) || val.attempts < 0)
      ) {
        continue;
      }
      if ('attemptedActivities' in val && !Array.isArray(val.attemptedActivities)) {
        continue;
      }
      const dedupedActs = Array.isArray(val.attemptedActivities)
        ? Array.from(
            new Set(
              val.attemptedActivities.filter(
                (x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64
              )
            )
          )
        : [];
      cleanLessonProgress[cId] = {
        done: Boolean(val.done),
        attempts:
          typeof val.attempts === 'number' && Number.isFinite(val.attempts) && val.attempts >= 0
            ? Math.floor(val.attempts)
            : 0,
        attemptedActivities: dedupedActs,
      };
    }
    sanitized.lessonProgress = cleanLessonProgress;
  }

  // 38. summaries (<= 400 chars)
  if (isPlainRecord(candidate.summaries)) {
    const cleanSummaries: Record<string, string> = {};
    for (const [cId, val] of safeOwnEntries(candidate.summaries)) {
      if (typeof val === 'string') {
        cleanSummaries[cId] = val.slice(0, 400);
      }
    }
    sanitized.summaries = cleanSummaries;
  }

  // 39. taskDone (booleans)
  if (isPlainRecord(candidate.taskDone)) {
    const cleanTaskDone: Record<string, boolean> = {};
    for (const [cId, val] of safeOwnEntries(candidate.taskDone)) {
      if (typeof val === 'boolean') {
        cleanTaskDone[cId] = val;
      }
    }
    sanitized.taskDone = cleanTaskDone;
  }

  // 40. reviewQueue ({ box: 0..4, due: YYYY-MM-DD })
  if (isPlainRecord(candidate.reviewQueue)) {
    const cleanReviewQueue: Record<string, { box: number; due: string }> = {};
    for (const [itemId, val] of safeOwnEntries(candidate.reviewQueue)) {
      if (!isPlainRecord(val)) continue;
      if (typeof val.box !== 'number' || !Number.isFinite(val.box)) continue;
      if (typeof val.due !== 'string' || !DATE_KEY_REGEX.test(val.due.trim())) continue;
      cleanReviewQueue[itemId] = {
        box: Math.max(0, Math.min(4, Math.floor(val.box))),
        due: val.due.trim(),
      };
    }
    sanitized.reviewQueue = cleanReviewQueue;
  }

  // 41. settings ({ intervalScale: 0.5..2 })
  if (isPlainRecord(candidate.settings)) {
    const rawSettings = candidate.settings;
    if (
      typeof rawSettings.intervalScale === 'number' &&
      Number.isFinite(rawSettings.intervalScale)
    ) {
      const clampedScale = Math.max(
        0.5,
        Math.min(2, Math.round(rawSettings.intervalScale * 10) / 10)
      );
      sanitized.settings = { intervalScale: clampedScale };
    }
  }

  // 42. readingFont
  if (candidate.readingFont === 'comfortable' || candidate.readingFont === 'pixel') {
    sanitized.readingFont = candidate.readingFont;
  }

  // 43. crtScanlines
  if (typeof candidate.crtScanlines === 'boolean') {
    sanitized.crtScanlines = candidate.crtScanlines;
  }

  // 44. unlockedDlcPreview
  if (typeof candidate.unlockedDlcPreview === 'boolean') {
    sanitized.unlockedDlcPreview = candidate.unlockedDlcPreview;
  }

  // 45. reviewDailyXP
  if (isPlainRecord(candidate.reviewDailyXP)) {
    const rd = candidate.reviewDailyXP;
    if (
      typeof rd.date === 'string' &&
      (rd.date === '' || DATE_KEY_REGEX.test(rd.date)) &&
      typeof rd.xp === 'number' &&
      Number.isFinite(rd.xp) &&
      rd.xp >= 0
    ) {
      sanitized.reviewDailyXP = {
        date: rd.date,
        xp: Math.min(500, Math.floor(rd.xp)),
        cardsReviewed:
          typeof rd.cardsReviewed === 'number' && Number.isFinite(rd.cardsReviewed) && rd.cardsReviewed >= 0
            ? Math.min(500, Math.floor(rd.cardsReviewed))
            : 0,
        potionProgress:
          typeof rd.potionProgress === 'number' && Number.isFinite(rd.potionProgress) && rd.potionProgress >= 0
            ? Math.min(9, Math.floor(rd.potionProgress))
            : 0,
      };
    }
  }

  // 46. reviewMemoryPotions
  if (
    typeof candidate.reviewMemoryPotions === 'number' &&
    Number.isFinite(candidate.reviewMemoryPotions) &&
    candidate.reviewMemoryPotions >= 0
  ) {
    sanitized.reviewMemoryPotions = Math.min(5, Math.floor(candidate.reviewMemoryPotions));
  }

  // 47. dailyQuests
  if (isPlainRecord(candidate.dailyQuests)) {
    const dq = candidate.dailyQuests;
    if (typeof dq.date === 'string' && (dq.date === '' || DATE_KEY_REGEX.test(dq.date))) {
      const claimedIds = Array.isArray(dq.claimedIds)
        ? Array.from(
            new Set(
              dq.claimedIds.filter(
                (id): id is string => typeof id === 'string' && VALID_DAILY_QUEST_IDS.has(id)
              )
            )
          )
        : [];
      sanitized.dailyQuests = {
        date: dq.date,
        chunkDone: Boolean(dq.chunkDone),
        reviewCount:
          typeof dq.reviewCount === 'number' && Number.isFinite(dq.reviewCount) && dq.reviewCount >= 0
            ? Math.min(500, Math.floor(dq.reviewCount))
            : 0,
        battleDone: Boolean(dq.battleDone),
        claimedIds,
      };
    }
  }

  // 48. streakShield
  if (isPlainRecord(candidate.streakShield)) {
    const ss = candidate.streakShield;
    if (ss.lastUsedWeek === null) {
      sanitized.streakShield = { lastUsedWeek: null };
    } else if (typeof ss.lastUsedWeek === 'string' && DATE_KEY_REGEX.test(ss.lastUsedWeek.trim())) {
      sanitized.streakShield = { lastUsedWeek: ss.lastUsedWeek.trim() };
    }
  }

  // 49. pomodoro
  if (isPlainRecord(candidate.pomodoro)) {
    const pm = candidate.pomodoro;
    const status =
      pm.status === 'running' || pm.status === 'paused' || pm.status === 'idle'
        ? pm.status
        : 'idle';
    const mode = pm.mode === 'break' ? 'break' : 'focus';
    const topicId =
      typeof pm.topicId === 'string' && VALID_TOPIC_IDS.has(pm.topicId)
        ? pm.topicId
        : 'topic-1';
    const targetMinutes =
      typeof pm.targetMinutes === 'number' && Number.isFinite(pm.targetMinutes)
        ? Math.max(5, Math.min(60, Math.round(pm.targetMinutes)))
        : mode === 'break'
        ? 5
        : 25;
    const startedAt =
      status === 'running' &&
      typeof pm.startedAt === 'number' &&
      Number.isFinite(pm.startedAt) &&
      pm.startedAt > 0
        ? Math.floor(pm.startedAt)
        : null;
    const elapsedSeconds =
      typeof pm.elapsedSeconds === 'number' &&
      Number.isFinite(pm.elapsedSeconds) &&
      pm.elapsedSeconds >= 0
        ? Math.min(10800, Math.floor(pm.elapsedSeconds))
        : 0;
    sanitized.pomodoro = {
      status: status === 'running' && startedAt === null ? 'paused' : status,
      mode,
      topicId,
      targetMinutes,
      startedAt,
      elapsedSeconds,
    };
  }

  // 50. performanceMode ('auto' | 'low' | 'high', invalid falls back to 'auto')
  if (
    candidate.performanceMode === 'auto' ||
    candidate.performanceMode === 'low' ||
    candidate.performanceMode === 'high'
  ) {
    sanitized.performanceMode = candidate.performanceMode;
  } else if (Object.prototype.hasOwnProperty.call(candidate, 'performanceMode')) {
    sanitized.performanceMode = 'auto';
  }

  return sanitized;
}

/**
 * Validates and normalizes an imported JSON save file string.
 */
export function validateAndParseSaveJSON(
  rawJson: string
): { valid: true; data: Record<string, unknown> } | { valid: false; error: string } {
  if (!rawJson || typeof rawJson !== 'string' || !rawJson.trim()) {
    return { valid: false, error: 'Teks atau file JSON kosong.' };
  }

  const byteLength =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(rawJson).length
      : rawJson.length;
  if (byteLength > MAX_SAVE_FILE_BYTES) {
    return {
      valid: false,
      error: 'Ukuran file terlalu besar (maksimal 1 MB). File simpanan ditolak.',
    };
  }

  try {
    // Strip forbidden prototype-pollution keys at JSON parse reviver level
    const parsed = JSON.parse(rawJson, (key, value) => {
      if (FORBIDDEN_RECORD_KEYS.has(key)) {
        return undefined;
      }
      return value;
    });

    if (!isPlainRecord(parsed)) {
      return { valid: false, error: 'Format JSON tidak valid: harus berupa objek data.' };
    }

    // Explicitly reject wrapper payloads where `state` is null or non-object
    if ('state' in parsed && !isPlainRecord(parsed.state)) {
      return {
        valid: false,
        error: 'Format JSON tidak valid: properti state kosong atau rusak.',
      };
    }

    const candidate = isPlainRecord(parsed.state) ? parsed.state : parsed;

    const hasKnownKeys =
      'xp' in candidate ||
      'playerName' in candidate ||
      'completedRooms' in candidate ||
      'defeatedBosses' in candidate ||
      'towerCompleted' in candidate ||
      'completedTowerQuests' in candidate ||
      'studySessions' in candidate ||
      'lessonProgress' in candidate ||
      'reviewQueue' in candidate;

    if (!hasKnownKeys) {
      return {
        valid: false,
        error: 'JSON tidak dikenali sebagai data simpanan Dungeon Belajar ML & DL.',
      };
    }

    const sanitized = sanitizePersistedState(candidate);
    return { valid: true, data: sanitized };
  } catch {
    return {
      valid: false,
      error: 'Gagal membaca JSON. Pastikan format tanda kurung dan tanda kutip sudah benar.',
    };
  }
}
