import {
  ALL_TOPICS,
  ALL_TOPICS_WITH_DLC,
  FLOORS,
  TOWER_FLOOR,
  getFloorById,
  getTopicById,
  normalizeTowerQuestId,
} from '../../data/roadmap';
import { getLevelProgress } from '../../game/formulas';
import type { LessonChunkProgress } from '../../game/lessonEngine';

export const MENTOR_CHAT_STORAGE_KEY = 'dungeon-ml-dl:mentor-chat:v1';
export const DEFAULT_CHAT_TIMEOUT_MS = 28_000;
export const DEFAULT_HEALTH_TIMEOUT_MS = 8_000;
export const MAX_HISTORY_TURNS = 12;
export const MAX_MESSAGE_CHARS = 2000;
export const MAX_PERSISTED_TURNS = 40;

export type MentorModelMode = 'general' | 'complex' | 'lite';

export type AllowedMentorStage =
  | 'goal'
  | 'dialogue'
  | 'guess'
  | 'steps'
  | 'practice'
  | 'formula'
  | 'summary'
  | 'complete';

export type AllowedMentorView =
  | 'title'
  | 'map'
  | 'dashboard'
  | 'camp'
  | 'grimoire'
  | 'review'
  | 'settings'
  | 'tower'
  | 'dlc';

export type TowerQuestId = 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7';

export type MentorFallbackReason =
  | 'missing_api_key'
  | 'upstream_unavailable'
  | 'static_no_backend';

export interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  modelUsed?: string;
  isFallback?: boolean;
  fallbackReason?: MentorFallbackReason;
  socraticMode?: boolean;
}

export interface LearningContext {
  currentView: string;
  floorNumber: number;
  floorTitle: string;
  phaseTitle: string;
  topicId: string | null;
  topicNumber: number | null;
  topicName: string | null;
  topicScope: string | null;
  understandingSign: string | null;
  monsterName: string | null;
  isBossChallenge: boolean;
  isInRoomQuiz: boolean;
  bossName: string | null;
  isTowerView: boolean;
  isDlcView: boolean;
  specialization: string | null;
  completedRoomsCount: number;
  totalRoomsCount: number;
  defeatedBossesCount: number;
  playerLevel: number;
  playerTitle: string;
  activeChunkId: string | null;
  activeStage: AllowedMentorStage | null;
  weakestTopicIds: number[];
  towerQuestId: TowerQuestId | null;
}

export interface GameStoreSnapshotForContext {
  currentView: string;
  activeFloorId: number;
  activeNodeByFloor: Record<number, string>;
  selectedTopicId: string | null;
  scrollOnlyTopicId: string | null;
  selectedBossFloorId: number | null;
  completedRooms: string[];
  defeatedBosses: string[];
  specialization: string | null;
  xp: number;
  quizBestScores?: Record<string, number>;
  bestScoreByTopic?: Record<string, number>;
  lessonProgress?: Record<string, LessonChunkProgress>;
  towerCompleted?: string[];
  activeChunkId?: string | null;
  activeStage?: AllowedMentorStage | null;
  isInRoomQuiz?: boolean;
  activeTowerQuestId?: string | null;
}

export interface ChatApiContextPayload {
  floorId?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  topicId?: number | TowerQuestId;
  activeChunkId?: string;
  activeStage?: AllowedMentorStage;
  isBossChallenge: boolean;
  isInRoomQuiz: boolean;
  weakestTopicIds: number[];
  view?: AllowedMentorView;
  completedRoomsCount: number;
  totalRoomsCount: number;
  defeatedBossesCount: number;
  playerLevel: number;
}

export interface ChatApiRequestPayload {
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  mode: MentorModelMode;
  context: ChatApiContextPayload;
}

export interface MentorHealthStatus {
  ok: boolean;
  online: boolean;
  mode: 'gemini' | 'offline';
  source?: 'server' | 'browser-local';
  models?: {
    general: string;
    complex: string;
    lite: string;
  };
  checkedAt?: number;
  error?: string;
}

export interface MentorChatResponse {
  reply: string;
  modelUsed: string;
  isFallback: boolean;
  fallbackReason?: MentorFallbackReason;
  socraticMode: boolean;
}

export interface SendMentorMessageParams {
  message: string;
  history?: Pick<ChatTurn, 'role' | 'text'>[];
  context: LearningContext;
  mode?: MentorModelMode | 'fast';
  preferBrowserLocal?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface PersistedChatSession {
  welcomeTimestamp: string;
  messages: ChatTurn[];
  mode?: MentorModelMode;
}

const ALLOWED_STAGES = new Set<AllowedMentorStage>([
  'goal',
  'dialogue',
  'guess',
  'steps',
  'practice',
  'formula',
  'summary',
  'complete',
]);

const ALLOWED_VIEWS = new Set<AllowedMentorView>([
  'title',
  'map',
  'dashboard',
  'camp',
  'grimoire',
  'review',
  'settings',
  'tower',
  'dlc',
]);

const CANONICAL_TOWER_IDS = new Set<TowerQuestId>(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);

export function normalizeMentorMode(rawMode?: string | null): MentorModelMode {
  if (!rawMode) return 'general';
  const cleaned = String(rawMode).trim().toLowerCase();
  if (cleaned === 'complex') return 'complex';
  if (cleaned === 'lite' || cleaned === 'fast') return 'lite';
  return 'general';
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

/**
 * Computes up to `maxItems` weakest topic numbers (1..34) sorted by lowest best quiz score
 * ascending, with deterministic ascending topic number tie-breaking.
 */
export function computeWeakestTopicIds(
  quizBestScores?: Record<string, number>,
  bestScoreByTopic?: Record<string, number>,
  maxItems = 3
): number[] {
  const merged = new Map<number, number>();
  const sources = [bestScoreByTopic, quizBestScores];

  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const [rawKey, rawScore] of Object.entries(source)) {
      if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) continue;
      const topic = getTopicById(rawKey);
      if (!topic || topic.number < 1 || topic.number > 34) continue;
      const clampedScore = Math.max(0, Math.min(100, rawScore));
      const existing = merged.get(topic.number);
      if (existing === undefined || clampedScore < existing) {
        merged.set(topic.number, clampedScore);
      }
    }
  }

  return Array.from(merged.entries())
    .sort((a, b) => (a[1] !== b[1] ? a[1] - b[1] : a[0] - b[0]))
    .slice(0, maxItems)
    .map(([topicNumber]) => topicNumber);
}

function inferActiveChunkIdFromProgress(
  lessonProgress: Record<string, LessonChunkProgress> | undefined,
  topicNumber: number | null,
  towerQuestId: TowerQuestId | null
): string | null {
  if (!lessonProgress || typeof lessonProgress !== 'object') return null;

  let matcher: RegExp | null = null;
  if (towerQuestId) {
    matcher = new RegExp(`^${towerQuestId}c\\w+$`, 'i');
  } else if (topicNumber !== null && topicNumber >= 1 && topicNumber <= 28) {
    matcher = new RegExp(`^t${topicNumber}c\\w+$`, 'i');
  } else if (topicNumber !== null && topicNumber >= 29 && topicNumber <= 34) {
    const dlcNum = topicNumber - 28;
    matcher = new RegExp(`^(?:t${topicNumber}|d${dlcNum})c\\w+$`, 'i');
  }

  if (!matcher) return null;

  const matchingKeys = Object.keys(lessonProgress)
    .filter((k) => matcher!.test(k))
    .sort();
  if (matchingKeys.length === 0) return null;

  const firstIncomplete = matchingKeys.find((k) => !lessonProgress[k]?.done);
  return firstIncomplete || matchingKeys[matchingKeys.length - 1] || null;
}

function resolveTowerQuestId(state: GameStoreSnapshotForContext): TowerQuestId | null {
  if (state.activeTowerQuestId) {
    const norm = normalizeTowerQuestId(state.activeTowerQuestId);
    if (norm && CANONICAL_TOWER_IDS.has(norm as TowerQuestId)) {
      return norm as TowerQuestId;
    }
  }

  const completedSet = new Set(
    (state.towerCompleted || [])
      .map((id) => normalizeTowerQuestId(id))
      .filter((id): id is string => Boolean(id))
  );
  const firstOpen = TOWER_FLOOR.quests.find((q) => !completedSet.has(q.id));
  const candidate = firstOpen?.id || TOWER_FLOOR.quests[0]?.id || null;
  if (candidate && CANONICAL_TOWER_IDS.has(candidate as TowerQuestId)) {
    return candidate as TowerQuestId;
  }
  return null;
}

/**
 * Pure function that derives the active learning context from the current game state
 * and src/data/roadmap.ts without mutating any existing state or roadmap data.
 */
export function resolveLearningContext(state: GameStoreSnapshotForContext): LearningContext {
  const levelInfo = getLevelProgress(state.xp || 0);
  const weakestTopicIds = computeWeakestTopicIds(
    state.quizBestScores,
    state.bestScoreByTopic,
    3
  );
  const activeStage =
    state.activeStage && ALLOWED_STAGES.has(state.activeStage) ? state.activeStage : null;

  const hasDlcRooms = state.completedRooms.some((id) => {
    const t = getTopicById(id);
    return Boolean(t && t.floorId === 7);
  });

  const isTowerView =
    !state.selectedBossFloorId &&
    !state.selectedTopicId &&
    !state.scrollOnlyTopicId &&
    (state.currentView === 'tower' || state.activeFloorId === 6);

  if (isTowerView) {
    const towerQuestId = resolveTowerQuestId(state);
    const activeChunkId =
      state.activeChunkId?.trim() ||
      inferActiveChunkIdFromProgress(state.lessonProgress, null, towerQuestId);

    return {
      currentView: state.currentView,
      floorNumber: 6,
      floorTitle: TOWER_FLOOR.title,
      phaseTitle: 'Menara Master: Jalan Menuju Master',
      topicId: 'tower-master',
      topicNumber: null,
      topicName: state.specialization
        ? `Menara Master (Spesialisasi: ${state.specialization})`
        : 'Menara Master (7 Quest Road to Master)',
      topicScope:
        'Teori mendalam, replikasi paper klasik, portofolio end-to-end, spesialisasi AI/IoT, dan mengajar orang lain',
      understandingSign:
        'Membangun, merusak, dan memperbaiki sistem nyata secara mandiri serta mampu mengajarkannya kembali',
      monsterName: TOWER_FLOOR.guardianName,
      isBossChallenge: false,
      isInRoomQuiz: false,
      bossName: null,
      isTowerView: true,
      isDlcView: false,
      specialization: state.specialization,
      completedRoomsCount: state.completedRooms.length,
      totalRoomsCount: hasDlcRooms ? ALL_TOPICS_WITH_DLC.length : ALL_TOPICS.length,
      defeatedBossesCount: state.defeatedBosses.length,
      playerLevel: levelInfo.level,
      playerTitle: levelInfo.title,
      activeChunkId,
      activeStage,
      weakestTopicIds,
      towerQuestId,
    };
  }

  const explicitTopicId = state.selectedTopicId || state.scrollOnlyTopicId || null;
  const explicitTopic = explicitTopicId
    ? ALL_TOPICS_WITH_DLC.find((t) => t.id === explicitTopicId) || getTopicById(explicitTopicId) || null
    : null;

  const resolvedFloorId =
    state.selectedBossFloorId ||
    explicitTopic?.floorId ||
    (state.activeFloorId === 7 || (state.activeFloorId >= 1 && state.activeFloorId <= 5)
      ? state.activeFloorId
      : 1);

  const floor = getFloorById(resolvedFloorId) || FLOORS[0];
  const isBossChallenge = Boolean(state.selectedBossFloorId);
  const isInRoomQuiz =
    typeof state.isInRoomQuiz === 'boolean'
      ? state.isInRoomQuiz
      : Boolean(state.selectedTopicId && !isBossChallenge);

  const fallbackTopicId =
    explicitTopic?.id ||
    state.activeNodeByFloor?.[floor.id] ||
    floor.topics[0]?.id ||
    null;

  const activeTopic =
    explicitTopic ||
    (fallbackTopicId ? ALL_TOPICS_WITH_DLC.find((t) => t.id === fallbackTopicId) : undefined) ||
    floor.topics[0] ||
    null;

  const isDlcView = floor.id === 7;
  const activeChunkId =
    state.activeChunkId?.trim() ||
    inferActiveChunkIdFromProgress(state.lessonProgress, activeTopic?.number ?? null, null);

  return {
    currentView: state.currentView,
    floorNumber: floor.floorNumber,
    floorTitle: floor.shortTitle || floor.phaseTitle,
    phaseTitle: floor.phaseTitle,
    topicId: activeTopic ? activeTopic.id : null,
    topicNumber: activeTopic ? activeTopic.number : null,
    topicName: activeTopic ? activeTopic.name : null,
    topicScope: activeTopic ? activeTopic.scope : null,
    understandingSign: activeTopic ? activeTopic.understandingSign : null,
    monsterName: activeTopic ? activeTopic.monsterName : null,
    isBossChallenge,
    isInRoomQuiz,
    bossName: floor.boss?.name || null,
    isTowerView: false,
    isDlcView,
    specialization: state.specialization,
    completedRoomsCount: state.completedRooms.length,
    totalRoomsCount:
      isDlcView || hasDlcRooms ? ALL_TOPICS_WITH_DLC.length : ALL_TOPICS.length,
    defeatedBossesCount: state.defeatedBosses.length,
    playerLevel: levelInfo.level,
    playerTitle: levelInfo.title,
    activeChunkId,
    activeStage,
    weakestTopicIds,
    towerQuestId: null,
  };
}

function mapViewToAllowedApiView(
  currentView: string,
  floorNumber: number,
  isTowerView: boolean
): AllowedMentorView | undefined {
  const normalized = String(currentView || '').trim().toLowerCase();
  if (isTowerView || normalized === 'tower') return 'tower';
  if (floorNumber === 7 && (normalized === 'dungeon' || normalized === 'map' || normalized === 'dlc')) {
    return 'dlc';
  }
  if (normalized === 'dungeon') return 'map';
  if (ALLOWED_VIEWS.has(normalized as AllowedMentorView)) {
    return normalized as AllowedMentorView;
  }
  return undefined;
}

/**
 * Builds the exact hardened, allowlisted `context` object expected by `POST /api/chat`.
 * Never includes untrusted free-text client strings (topicName, topicScope, bossName, etc.).
 */
export function buildChatApiContext(ctx: LearningContext): ChatApiContextPayload {
  const floorId =
    ctx.floorNumber >= 1 && ctx.floorNumber <= 7
      ? (ctx.floorNumber as 1 | 2 | 3 | 4 | 5 | 6 | 7)
      : undefined;

  let topicId: number | TowerQuestId | undefined;
  if (ctx.isTowerView && ctx.towerQuestId && CANONICAL_TOWER_IDS.has(ctx.towerQuestId)) {
    topicId = ctx.towerQuestId;
  } else if (
    typeof ctx.topicNumber === 'number' &&
    Number.isInteger(ctx.topicNumber) &&
    ctx.topicNumber >= 1 &&
    ctx.topicNumber <= 34
  ) {
    topicId = ctx.topicNumber;
  }

  const view = mapViewToAllowedApiView(ctx.currentView, ctx.floorNumber, ctx.isTowerView);

  const payload: ChatApiContextPayload = {
    isBossChallenge: Boolean(ctx.isBossChallenge),
    isInRoomQuiz: Boolean(ctx.isInRoomQuiz),
    weakestTopicIds: (ctx.weakestTopicIds || [])
      .filter((id): id is number => Number.isInteger(id) && id >= 1 && id <= 34)
      .slice(0, 3),
    completedRoomsCount: clampInt(ctx.completedRoomsCount, 0, 34),
    totalRoomsCount: clampInt(ctx.totalRoomsCount || ALL_TOPICS.length, 1, 34),
    defeatedBossesCount: clampInt(ctx.defeatedBossesCount, 0, 6),
    playerLevel: clampInt(ctx.playerLevel || 1, 1, 50),
  };

  if (floorId !== undefined) payload.floorId = floorId;
  if (topicId !== undefined) payload.topicId = topicId;
  if (ctx.activeChunkId && ctx.activeChunkId.trim().length > 0) {
    payload.activeChunkId = ctx.activeChunkId.trim();
  }
  if (ctx.activeStage && ALLOWED_STAGES.has(ctx.activeStage)) {
    payload.activeStage = ctx.activeStage;
  }
  if (view !== undefined) payload.view = view;

  return payload;
}

/**
 * Builds the canonical `POST /api/chat` payload matching server.ts validation rules.
 */
export function buildChatRequestPayload(
  message: string,
  history: Pick<ChatTurn, 'role' | 'text'>[],
  context: LearningContext,
  mode: MentorModelMode | 'fast' = 'general'
): ChatApiRequestPayload {
  const cleanMessage = String(message ?? '').trim().slice(0, MAX_MESSAGE_CHARS);
  const cleanHistory = (history || [])
    .filter((item) => item && (item.role === 'user' || item.role === 'model'))
    .map((item) => ({
      role: item.role,
      text: String(item.text ?? '').trim().slice(0, MAX_MESSAGE_CHARS),
    }))
    .filter((item) => item.text.length > 0)
    .slice(-MAX_HISTORY_TURNS);

  return {
    message: cleanMessage,
    history: cleanHistory,
    mode: normalizeMentorMode(mode),
    context: buildChatApiContext(context),
  };
}

/**
 * Generates 4 contextual Indonesian questions based on the active learning context.
 */
export function getSuggestedQuestionsForContext(ctx: LearningContext): string[] {
  if (ctx.isBossChallenge && ctx.bossName) {
    return [
      `Berikan petunjuk konseptual untuk menghadapi ${ctx.bossName} di Lantai ${ctx.floorNumber}.`,
      `Apa kesalahan paling umum pada materi ${ctx.phaseTitle}?`,
      `Bagaimana cara memilih mantra/algoritma yang tepat untuk ujian Boss ini?`,
      `Buatkan ringkasan kilat rumus kunci untuk Lantai ${ctx.floorNumber}.`,
    ];
  }

  if (ctx.isInRoomQuiz && ctx.topicName) {
    return [
      `Berikan petunjuk bertahap (tanpa bocoran) untuk memahami soal tentang ${ctx.topicName}.`,
      `Rumus kunci apa yang paling sering dipakai pada ${ctx.topicName}?`,
      `Apa jebakan umum yang sering membuat salah di topik ${ctx.topicName}?`,
      `Bantu aku memeriksa intuisi langkah berpikir untuk ${ctx.topicName}.`,
    ];
  }

  if (ctx.isTowerView) {
    return [
      `Bagaimana cara efektif membaca dan mereplikasi paper klasik seperti ResNet atau Attention?`,
      `Berikan ide proyek portofolio end-to-end untuk spesialisasi ${ctx.specialization || 'TinyML & IoT'}.`,
      `Konsep matematika ML apa yang paling penting untuk diperdalam di tahap Master?`,
      `Bagaimana cara menjelaskan konsep jaringan saraf kepada pemula agar mudah dipahami?`,
    ];
  }

  if (ctx.topicName) {
    return [
      `Jelaskan konsep "${ctx.topicName}" dengan analogi sederhana untuk pemula.`,
      `Berikan contoh kode Python langkah demi langkah untuk ${ctx.topicName}.`,
      `Bagaimana cara mencapai tanda paham: "${ctx.understandingSign}"?`,
      `Apa hubungan antara ${ctx.topicScope} dalam proyek Machine Learning nyata?`,
    ];
  }

  return [
    'Jelaskan perbedaan antara Machine Learning klasik dan Deep Learning.',
    'Berikan contoh kode Python sederhana untuk regresi linear dengan NumPy.',
    'Apa itu overfitting dan bagaimana cara mengatasinya?',
    'Bagaimana cara kerja backpropagation dan gradient descent pada neural network?',
  ];
}

// ============================================================================
// SAFE MARKDOWN BLOCK PARSER, INLINE TOKENIZER & MULTI-LANGUAGE CODE LEXER
// ============================================================================

export interface ParsedListItem {
  text: string;
  indent: number;
  ordered: boolean;
  marker?: number;
}

export interface ParsedMarkdownBlock {
  type: 'paragraph' | 'heading' | 'list' | 'code' | 'table' | 'blockquote' | 'math';
  content: string;
  language?: string;
  items?: string[];
  listItems?: ParsedListItem[];
  ordered?: boolean;
  start?: number;
  headers?: string[];
  rows?: string[][];
  alignments?: Array<'left' | 'center' | 'right'>;
  level?: number;
}

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'math-inline'; value: string }
  | { type: 'math-display'; value: string }
  | { type: 'link'; label: string; href: string };

export type CodeTokenType = 'plain' | 'keyword' | 'string' | 'number' | 'comment' | 'property';

export interface CodeToken {
  type: CodeTokenType;
  value: string;
}

/**
 * Validates external URLs strictly against http: and https: protocols.
 * Returns normalized href or null if unsafe/malformed.
 */
export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Splits a Markdown table row by unescaped `|` while preserving pipes inside
 * inline code spans (`...`) and inline math (`$...$`).
 */
function splitMarkdownTableRow(rawLine: string): string[] {
  const trimmed = rawLine.trim();
  const cells: string[] = [];
  let current = '';
  let inCode = false;
  let inMath = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && i + 1 < trimmed.length) {
      if (trimmed[i + 1] === '|') {
        current += '|';
        i++;
        continue;
      }
      current += ch + trimmed[i + 1];
      i++;
      continue;
    }
    if (ch === '`') {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (!inCode && ch === '$') {
      inMath = !inMath;
      current += ch;
      continue;
    }
    if (!inCode && !inMath && ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());

  if (trimmed.startsWith('|') && cells.length > 0 && cells[0] === '') {
    cells.shift();
  }
  if (trimmed.endsWith('|') && cells.length > 0 && cells[cells.length - 1] === '') {
    cells.pop();
  }

  return cells;
}

function parseTableSeparatorRow(rawLine: string): Array<'left' | 'center' | 'right'> | null {
  const trimmed = rawLine.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return null;

  const rawCells = splitMarkdownTableRow(trimmed);
  if (rawCells.length === 0) return null;
  if (!trimmed.startsWith('|') && rawCells.length < 2) return null;

  const alignments: Array<'left' | 'center' | 'right'> = [];
  for (const cell of rawCells) {
    const cleaned = cell.trim();
    if (!/^:?-{2,}:?$/.test(cleaned)) {
      return null;
    }
    const leftColon = cleaned.startsWith(':');
    const rightColon = cleaned.endsWith(':');
    if (leftColon && rightColon) {
      alignments.push('center');
    } else if (rightColon) {
      alignments.push('right');
    } else {
      alignments.push('left');
    }
  }

  return alignments;
}

function parseListLine(
  rawLine: string
): { indent: number; ordered: boolean; marker?: number; text: string } | null {
  const indentMatch = /^([ \t]*)/.exec(rawLine);
  const leading = indentMatch ? indentMatch[1].replace(/\t/g, '  ').length : 0;
  const rest = rawLine.slice(indentMatch ? indentMatch[1].length : 0);

  const orderedMatch = /^(\d+)[.)]\s+(.*)$/.exec(rest);
  if (orderedMatch) {
    return {
      indent: Math.min(3, Math.floor(leading / 2)),
      ordered: true,
      marker: Number(orderedMatch[1]),
      text: orderedMatch[2].trim(),
    };
  }

  const bulletMatch = /^[-*•]\s+(.*)$/.exec(rest);
  if (bulletMatch) {
    return {
      indent: Math.min(3, Math.floor(leading / 2)),
      ordered: false,
      text: bulletMatch[1].trim(),
    };
  }

  return null;
}

/**
 * Pure parser that splits markdown responses into structured blocks:
 * paragraphs, headings, ordered/unordered/nested lists, tables, blockquotes,
 * display math blocks ($$...$$ / \[...\]), and fenced code blocks.
 */
export function parseMarkdownBlocks(rawText: string): ParsedMarkdownBlock[] {
  const text = String(rawText ?? '').replace(/\r\n/g, '\n');
  const blocks: ParsedMarkdownBlock[] = [];
  const lines = text.split('\n');

  let currentParagraph: string[] = [];
  let currentBlockquote: string[] = [];
  let currentList: ParsedListItem[] = [];
  let currentListOrdered = false;

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      const joined = currentParagraph.join(' ').trim();
      if (joined) {
        blocks.push({ type: 'paragraph', content: joined });
      }
      currentParagraph = [];
    }
  };

  const flushBlockquote = () => {
    if (currentBlockquote.length > 0) {
      const joined = currentBlockquote.join('\n').trim();
      if (joined) {
        blocks.push({ type: 'blockquote', content: joined });
      }
      currentBlockquote = [];
    }
  };

  const flushList = () => {
    if (currentList.length > 0) {
      const firstTopLevel = currentList.find((item) => item.indent === 0) || currentList[0];
      blocks.push({
        type: 'list',
        content: '',
        ordered: currentListOrdered,
        start: currentListOrdered ? firstTopLevel?.marker ?? 1 : undefined,
        items: currentList.map((item) => item.text),
        listItems: [...currentList],
      });
      currentList = [];
      currentListOrdered = false;
    }
  };

  const flushAll = () => {
    flushParagraph();
    flushBlockquote();
    flushList();
  };

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // 1. Fenced code blocks ```lang ... ```
    const fenceStart = /^```([a-zA-Z0-9_+-]*)\s*$/.exec(trimmed);
    if (fenceStart) {
      flushAll();
      const lang = (fenceStart[1] || 'python').toLowerCase();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      // Consume closing fence if present
      if (i < lines.length && /^```\s*$/.test(lines[i].trim())) {
        i++;
      }
      blocks.push({
        type: 'code',
        language: lang,
        content: codeLines.join('\n').replace(/\n$/, ''),
      });
      continue;
    }

    // 2. Empty line
    if (!trimmed) {
      flushAll();
      i++;
      continue;
    }

    // 3. Display math block: $$...$$ or \[...\]
    if (trimmed.startsWith('$$')) {
      flushAll();
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const expr = trimmed.slice(2, -2).trim();
        if (expr) {
          blocks.push({ type: 'math', content: expr });
        }
        i++;
        continue;
      }
      const mathLines: string[] = [];
      const afterOpen = trimmed.slice(2).trim();
      if (afterOpen) mathLines.push(afterOpen);
      i++;
      while (i < lines.length) {
        const t = lines[i].trim();
        if (t.endsWith('$$')) {
          const beforeClose = t.slice(0, -2).trim();
          if (beforeClose) mathLines.push(beforeClose);
          i++;
          break;
        }
        mathLines.push(lines[i]);
        i++;
      }
      const expr = mathLines.join('\n').trim();
      if (expr) {
        blocks.push({ type: 'math', content: expr });
      }
      continue;
    }

    if (trimmed.startsWith('\\[')) {
      flushAll();
      if (trimmed.length > 4 && trimmed.endsWith('\\]')) {
        const expr = trimmed.slice(2, -2).trim();
        if (expr) {
          blocks.push({ type: 'math', content: expr });
        }
        i++;
        continue;
      }
      const mathLines: string[] = [];
      const afterOpen = trimmed.slice(2).trim();
      if (afterOpen) mathLines.push(afterOpen);
      i++;
      while (i < lines.length) {
        const t = lines[i].trim();
        if (t.endsWith('\\]')) {
          const beforeClose = t.slice(0, -2).trim();
          if (beforeClose) mathLines.push(beforeClose);
          i++;
          break;
        }
        mathLines.push(lines[i]);
        i++;
      }
      const expr = mathLines.join('\n').trim();
      if (expr) {
        blocks.push({ type: 'math', content: expr });
      }
      continue;
    }

    // 4. Headings (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      flushAll();
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        content: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // 5. Blockquotes (> ...)
    const quoteMatch = /^>\s?(.*)$/.exec(trimmed);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      currentBlockquote.push(quoteMatch[1]);
      i++;
      continue;
    }
    flushBlockquote();

    // 6. Markdown Tables (header row + separator row + 0..N body rows)
    if (trimmed.includes('|') && i + 1 < lines.length) {
      const alignments = parseTableSeparatorRow(lines[i + 1]);
      if (alignments) {
        flushAll();
        const headers = splitMarkdownTableRow(rawLine);
        const colCount = Math.max(headers.length, alignments.length);
        const normalizedHeaders = Array.from({ length: colCount }, (_, idx) => headers[idx] ?? '');
        const normalizedAlignments = Array.from(
          { length: colCount },
          (_, idx) => alignments[idx] ?? 'left'
        );
        const rows: string[][] = [];
        i += 2;

        while (i < lines.length) {
          const rowRaw = lines[i];
          const rowTrimmed = rowRaw.trim();
          if (
            !rowTrimmed ||
            !rowTrimmed.includes('|') ||
            /^```/.test(rowTrimmed) ||
            /^#{1,4}\s/.test(rowTrimmed) ||
            /^>\s?/.test(rowTrimmed)
          ) {
            break;
          }
          const cells = splitMarkdownTableRow(rowRaw);
          rows.push(Array.from({ length: colCount }, (_, idx) => cells[idx] ?? ''));
          i++;
        }

        blocks.push({
          type: 'table',
          content: '',
          headers: normalizedHeaders,
          alignments: normalizedAlignments,
          rows,
        });
        continue;
      }
    }

    // 7. Ordered, unordered, and nested lists
    const listInfo = parseListLine(rawLine);
    if (listInfo) {
      flushParagraph();
      if (currentList.length === 0) {
        currentListOrdered = listInfo.ordered;
      } else if (listInfo.indent === 0 && listInfo.ordered !== currentListOrdered) {
        // Switching between unordered and ordered at top level starts a distinct list block
        flushList();
        currentListOrdered = listInfo.ordered;
      }
      currentList.push(listInfo);
      i++;
      continue;
    }

    flushList();
    currentParagraph.push(trimmed);
    i++;
  }

  flushAll();
  return blocks;
}

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9_]/.test(ch));
}

function isSpaceChar(ch: string | undefined): boolean {
  return Boolean(ch && /\s/.test(ch));
}

/**
 * Pure scanner for inline Markdown + KaTeX math + safe links.
 * Fixes the multiplication italic bug (`y = w * x + b * 2` stays plain text!),
 * preserves inline code & math safely, and only accepts http:/https: links.
 */
export function tokenizeInlineMarkdown(text: string): InlineToken[] {
  const input = String(text ?? '');
  const tokens: InlineToken[] = [];
  let textBuf = '';

  const flushText = () => {
    if (textBuf.length > 0) {
      tokens.push({ type: 'text', value: textBuf });
      textBuf = '';
    }
  };

  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // Escaped delimiters (\$ or \*)
    if (ch === '\\' && i + 1 < len) {
      const next = input[i + 1];

      // Inline math \( ... \)
      if (next === '(') {
        const closeIdx = input.indexOf('\\)', i + 2);
        if (closeIdx > i + 2) {
          const expr = input.slice(i + 2, closeIdx).trim();
          if (expr) {
            flushText();
            tokens.push({ type: 'math-inline', value: expr });
            i = closeIdx + 2;
            continue;
          }
        }
      }

      // Display math \[ ... \]
      if (next === '[') {
        const closeIdx = input.indexOf('\\]', i + 2);
        if (closeIdx > i + 2) {
          const expr = input.slice(i + 2, closeIdx).trim();
          if (expr) {
            flushText();
            tokens.push({ type: 'math-display', value: expr });
            i = closeIdx + 2;
            continue;
          }
        }
      }

      if (next === '$' || next === '*') {
        textBuf += next;
        i += 2;
        continue;
      }
    }

    // Inline code `...`
    if (ch === '`') {
      const closeIdx = input.indexOf('`', i + 1);
      if (closeIdx > i + 1) {
        flushText();
        tokens.push({ type: 'code', value: input.slice(i + 1, closeIdx) });
        i = closeIdx + 1;
        continue;
      }
    }

    // Display math $$...$$ inside prose
    if (ch === '$' && input[i + 1] === '$') {
      const closeIdx = input.indexOf('$$', i + 2);
      if (closeIdx > i + 2) {
        const expr = input.slice(i + 2, closeIdx).trim();
        if (expr) {
          flushText();
          tokens.push({ type: 'math-display', value: expr });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // Inline math $...$ (guards against currency like "$50 sampai $100")
    if (ch === '$' && input[i + 1] !== '$' && !isSpaceChar(input[i + 1])) {
      let closeIdx = -1;
      for (let j = i + 1; j < len; j++) {
        if (input[j] === '\n') break;
        if (input[j] === '\\' && j + 1 < len) {
          j++;
          continue;
        }
        if (input[j] === '$') {
          if (!isSpaceChar(input[j - 1]) && !/\d/.test(input[j + 1] || '')) {
            closeIdx = j;
            break;
          }
        }
      }
      if (closeIdx > i + 1) {
        const expr = input.slice(i + 1, closeIdx).trim();
        if (expr) {
          flushText();
          tokens.push({ type: 'math-inline', value: expr });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    // Markdown link [label](url) — strictly validated to http: / https:
    if (ch === '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (closeBracket > i + 1 && input[closeBracket + 1] === '(') {
        // Support one level of balanced parentheses in URLs (e.g. Wikipedia links)
        let depth = 0;
        let closeParen = -1;
        for (let j = closeBracket + 2; j < len; j++) {
          const c = input[j];
          if (c === '\n' || isSpaceChar(c)) break;
          if (c === '(') {
            depth++;
          } else if (c === ')') {
            if (depth === 0) {
              closeParen = j;
              break;
            }
            depth--;
          }
        }

        if (closeParen > closeBracket + 2) {
          const label = input.slice(i + 1, closeBracket).trim();
          const rawUrl = input.slice(closeBracket + 2, closeParen).trim();
          const safeHref = sanitizeExternalUrl(rawUrl);
          if (label) {
            flushText();
            if (safeHref) {
              tokens.push({ type: 'link', label, href: safeHref });
            } else {
              // Unsafe protocol (javascript:, data:, etc.) -> emit safe label text only
              tokens.push({ type: 'text', value: label });
            }
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // Bold **...**
    if (ch === '*' && input[i + 1] === '*' && !isSpaceChar(input[i + 2])) {
      let closeIdx = -1;
      for (let j = i + 2; j < len - 1; j++) {
        if (input[j] === '\n') break;
        if (input[j] === '*' && input[j + 1] === '*' && !isSpaceChar(input[j - 1])) {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx > i + 2) {
        flushText();
        tokens.push({ type: 'bold', value: input.slice(i + 2, closeIdx) });
        i = closeIdx + 2;
        continue;
      }
    }

    // Italic *word* — strictly requires non-word outside & non-whitespace inside both asterisks!
    // Matches `/(?<!\w)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\w)/` semantics so `y = w * x + b * 2` NEVER turns italic.
    if (
      ch === '*' &&
      input[i + 1] !== '*' &&
      !isWordChar(input[i - 1]) &&
      input[i - 1] !== '*' &&
      i + 1 < len &&
      !isSpaceChar(input[i + 1]) &&
      input[i + 1] !== '\n'
    ) {
      let closeIdx = -1;
      for (let j = i + 1; j < len; j++) {
        if (input[j] === '\n') break;
        if (input[j] === '*') {
          if (
            j > i + 1 &&
            !isSpaceChar(input[j - 1]) &&
            input[j + 1] !== '*' &&
            !isWordChar(input[j + 1])
          ) {
            closeIdx = j;
          }
          break;
        }
      }
      if (closeIdx > i + 1) {
        flushText();
        tokens.push({ type: 'italic', value: input.slice(i + 1, closeIdx) });
        i = closeIdx + 1;
        continue;
      }
    }

    textBuf += ch;
    i++;
  }

  flushText();
  return tokens;
}

const PYTHON_KEYWORDS = new Set([
  'import', 'from', 'as', 'def', 'class', 'return', 'if', 'elif', 'else',
  'for', 'while', 'in', 'not', 'and', 'or', 'is', 'True', 'False', 'None',
  'with', 'try', 'except', 'finally', 'raise', 'lambda', 'yield', 'pass',
  'break', 'continue', 'async', 'await', 'assert', 'global', 'nonlocal', 'del',
  'print', 'len', 'range', 'enumerate', 'zip', 'round', 'sum', 'min', 'max',
  'abs', 'float', 'int', 'str', 'list', 'dict', 'set', 'tuple', 'self',
]);

const JS_TS_KEYWORDS = new Set([
  'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function',
  'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break',
  'continue', 'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends',
  'super', 'this', 'typeof', 'instanceof', 'in', 'of', 'async', 'await',
  'true', 'false', 'null', 'undefined', 'type', 'interface', 'enum',
  'implements', 'readonly', 'public', 'private', 'protected', 'as', 'void',
]);

const BASH_KEYWORDS = new Set([
  'if', 'then', 'else', 'elif', 'fi', 'for', 'in', 'do', 'done', 'while',
  'case', 'esac', 'function', 'export', 'local', 'return', 'exit', 'cd',
  'ls', 'mkdir', 'rm', 'cp', 'mv', 'cat', 'echo', 'grep', 'rg', 'sed',
  'awk', 'curl', 'git', 'npm', 'npx', 'node', 'python', 'python3', 'pip',
  'pytest', 'sudo', 'chmod', 'docker',
]);

const JSON_KEYWORDS = new Set(['true', 'false', 'null']);

const CPP_KEYWORDS = new Set([
  'int', 'float', 'double', 'char', 'void', 'bool', 'const', 'static',
  'struct', 'class', 'public', 'private', 'protected', 'return', 'if',
  'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue',
  'sizeof', 'typedef', 'namespace', 'using', 'template', 'typename', 'auto',
  'nullptr', 'true', 'false', 'new', 'delete', 'unsigned', 'signed', 'long',
  'short', 'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int32_t', 'size_t',
  'setup', 'loop',
]);

type CodeLangFamily = 'python' | 'js' | 'bash' | 'json' | 'cpp';

function normalizeCodeLanguage(language?: string): CodeLangFamily {
  const lang = String(language || 'python').trim().toLowerCase();
  if (['js', 'jsx', 'javascript', 'ts', 'tsx', 'typescript'].includes(lang)) return 'js';
  if (['sh', 'bash', 'zsh', 'shell', 'console'].includes(lang)) return 'bash';
  if (['json', 'jsonc'].includes(lang)) return 'json';
  if (['c', 'h', 'cpp', 'cc', 'cxx', 'hpp', 'c++', 'arduino', 'ino'].includes(lang)) return 'cpp';
  return 'python';
}

function getKeywordsForFamily(family: CodeLangFamily): Set<string> {
  switch (family) {
    case 'js':
      return JS_TS_KEYWORDS;
    case 'bash':
      return BASH_KEYWORDS;
    case 'json':
      return JSON_KEYWORDS;
    case 'cpp':
      return CPP_KEYWORDS;
    case 'python':
    default:
      return PYTHON_KEYWORDS;
  }
}

/**
 * Stateful single-line code lexer supporting Python, JS/TS, Bash, JSON, and C/C++.
 * Properly tracks string literals & escapes so `#` inside `"#38d864"` or `//` inside
 * `"https://..."` is NEVER misclassified as a comment.
 */
export function tokenizeCodeLine(line: string, language?: string): CodeToken[] {
  const family = normalizeCodeLanguage(language);
  const keywords = getKeywordsForFamily(family);
  const raw = String(line ?? '');
  const tokens: CodeToken[] = [];
  let plainBuf = '';

  const flushPlain = () => {
    if (plainBuf.length > 0) {
      tokens.push({ type: 'plain', value: plainBuf });
      plainBuf = '';
    }
  };

  let i = 0;
  const len = raw.length;

  while (i < len) {
    const ch = raw[i];

    // 1. C/C++ preprocessor directives at start of line (#include, #define, etc.)
    if (family === 'cpp' && ch === '#' && raw.slice(0, i).trim().length === 0) {
      const directiveMatch = /^#[a-zA-Z_][a-zA-Z0-9_]*/.exec(raw.slice(i));
      if (directiveMatch) {
        flushPlain();
        tokens.push({ type: 'keyword', value: directiveMatch[0] });
        i += directiveMatch[0].length;
        continue;
      }
    }

    // 2. Comments (only reached outside string literals!)
    if (family === 'python' && ch === '#') {
      flushPlain();
      tokens.push({ type: 'comment', value: raw.slice(i) });
      break;
    }

    if (family === 'bash' && ch === '#' && (i === 0 || isSpaceChar(raw[i - 1]))) {
      flushPlain();
      tokens.push({ type: 'comment', value: raw.slice(i) });
      break;
    }

    if ((family === 'js' || family === 'cpp' || family === 'json') && ch === '/' && raw[i + 1] === '/') {
      flushPlain();
      tokens.push({ type: 'comment', value: raw.slice(i) });
      break;
    }

    if ((family === 'js' || family === 'cpp') && ch === '/' && raw[i + 1] === '*') {
      flushPlain();
      const endBlock = raw.indexOf('*/', i + 2);
      if (endBlock >= 0) {
        tokens.push({ type: 'comment', value: raw.slice(i, endBlock + 2) });
        i = endBlock + 2;
        continue;
      }
      tokens.push({ type: 'comment', value: raw.slice(i) });
      break;
    }

    // 3. String literals (single, double, Python triple-quoted / prefixed, JS template)
    let stringStart = i;
    let quoteChar: string | null = null;
    let isTriple = false;

    if (
      family === 'python' &&
      /^[fFrRbBuU]{1,2}["']/.test(raw.slice(i, i + 3)) &&
      !isWordChar(raw[i - 1])
    ) {
      const prefixMatch = /^([fFrRbBuU]{1,2})(["'])/.exec(raw.slice(i, i + 3));
      if (prefixMatch) {
        quoteChar = prefixMatch[2];
        i += prefixMatch[1].length;
      }
    } else if (ch === '"' || ch === "'" || (family === 'js' && ch === '`')) {
      quoteChar = ch;
    }

    if (quoteChar) {
      if (
        family === 'python' &&
        (quoteChar === '"' || quoteChar === "'") &&
        raw.slice(i, i + 3) === quoteChar.repeat(3)
      ) {
        isTriple = true;
      }
      const delim = isTriple ? quoteChar.repeat(3) : quoteChar;
      let j = i + delim.length;
      while (j < len) {
        if (raw[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (isTriple) {
          if (raw.slice(j, j + 3) === delim) {
            j += 3;
            break;
          }
        } else if (raw[j] === quoteChar) {
          j += 1;
          break;
        }
        j++;
      }

      const strValue = raw.slice(stringStart, j);
      flushPlain();

      // In JSON, distinguish property keys (`"key":`) from string values
      if (family === 'json' && quoteChar === '"' && /^\s*:/.test(raw.slice(j))) {
        tokens.push({ type: 'property', value: strValue });
      } else {
        tokens.push({ type: 'string', value: strValue });
      }
      i = j;
      continue;
    }

    // 4. Numbers (integers, floats, scientific notation)
    if (/\d/.test(ch) && !isWordChar(raw[i - 1])) {
      const numMatch = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(raw.slice(i));
      if (numMatch) {
        flushPlain();
        tokens.push({ type: 'number', value: numMatch[0] });
        i += numMatch[0].length;
        continue;
      }
    }

    // 5. Identifiers & Keywords
    if (/[A-Za-z_]/.test(ch)) {
      const identMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(raw.slice(i));
      if (identMatch) {
        const word = identMatch[0];
        if (keywords.has(word)) {
          flushPlain();
          tokens.push({ type: 'keyword', value: word });
        } else {
          plainBuf += word;
        }
        i += word.length;
        continue;
      }
    }

    plainBuf += ch;
    i++;
  }

  flushPlain();
  return tokens;
}

// ============================================================================
// SESSION STORAGE PERSISTENCE
// ============================================================================

export function loadPersistedChatSession(): PersistedChatSession | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(MENTOR_CHAT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedChatSession>;
    if (!parsed || typeof parsed !== 'object') return null;

    const welcomeTimestamp =
      typeof parsed.welcomeTimestamp === 'string' && parsed.welcomeTimestamp.trim().length > 0
        ? parsed.welcomeTimestamp
        : '';

    const rawMessages = Array.isArray(parsed.messages) ? parsed.messages : [];
    const messages: ChatTurn[] = rawMessages
      .filter(
        (m): m is ChatTurn =>
          Boolean(m) &&
          typeof m === 'object' &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'model') &&
          typeof m.text === 'string' &&
          typeof m.timestamp === 'string'
      )
      .slice(-MAX_PERSISTED_TURNS)
      .map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        timestamp: m.timestamp,
        modelUsed: typeof m.modelUsed === 'string' ? m.modelUsed : undefined,
        isFallback: typeof m.isFallback === 'boolean' ? m.isFallback : undefined,
        fallbackReason:
          m.fallbackReason === 'missing_api_key' ||
          m.fallbackReason === 'upstream_unavailable' ||
          m.fallbackReason === 'static_no_backend'
            ? m.fallbackReason
            : undefined,
        socraticMode: typeof m.socraticMode === 'boolean' ? m.socraticMode : undefined,
      }));

    return {
      welcomeTimestamp,
      messages,
      mode: parsed.mode ? normalizeMentorMode(parsed.mode) : undefined,
    };
  } catch {
    return null;
  }
}

export function savePersistedChatSession(session: PersistedChatSession): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    const payload: PersistedChatSession = {
      welcomeTimestamp: session.welcomeTimestamp,
      messages: session.messages.slice(-MAX_PERSISTED_TURNS),
      mode: session.mode ? normalizeMentorMode(session.mode) : undefined,
    };
    window.sessionStorage.setItem(MENTOR_CHAT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore private-mode / quota errors gracefully
  }
}

export function clearPersistedChatSession(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(MENTOR_CHAT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

// ============================================================================
// HTTP CLIENT WITH ABORTCONTROLLER, TIMEOUT & PURE-STATIC BROWSER FALLBACK
// ============================================================================

function createAbortError(message = 'Permintaan dibatalkan.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function createTimeoutError(timeoutMs: number): Error {
  const seconds = Math.max(1, Math.round(timeoutMs / 1000));
  const err = new Error(
    `Permintaan ke AI Dungeon Mentor melebihi batas waktu (${seconds} detik). Silakan coba lagi.`
  );
  err.name = 'TimeoutError';
  return err;
}

function isJsonContentType(response: Response): boolean {
  const contentType = (response.headers?.get('content-type') || '').toLowerCase();
  return contentType.includes('application/json');
}

function isHtmlContentType(response: Response): boolean {
  const contentType = (response.headers?.get('content-type') || '').toLowerCase();
  return contentType.includes('text/html');
}

async function runLocalBrowserMentorFallback(
  message: string,
  context: LearningContext,
  externalSignal?: AbortSignal
): Promise<MentorChatResponse> {
  if (externalSignal?.aborted) {
    throw createAbortError();
  }
  const { generateLocalBrowserMentorReply } = await import('./localBrowserMentor');
  if (externalSignal?.aborted) {
    throw createAbortError();
  }
  return generateLocalBrowserMentorReply(message, context);
}

/**
 * Fetches live AI Mentor backend connection health from `GET /api/chat/health`.
 * Detects pure-static / zero-backend deployments (`!response.ok`, non-JSON SPA `text/html`,
 * or network failure) and honestly marks `source: 'browser-local'` vs `source: 'server'`.
 */
export async function fetchMentorHealth(options?: {
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<MentorHealthStatus> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS;
  const externalSignal = options?.signal;

  if (externalSignal?.aborted) {
    throw createAbortError();
  }

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch('/api/chat/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        online: false,
        mode: 'offline',
        source: 'browser-local',
        checkedAt: Date.now(),
        error: `HTTP ${response.status}`,
      };
    }

    if (!isJsonContentType(response)) {
      return {
        ok: false,
        online: false,
        mode: 'offline',
        source: 'browser-local',
        checkedAt: Date.now(),
        error: 'Non-JSON static response',
      };
    }

    const data = (await response.json()) as {
      ok?: boolean;
      online?: boolean;
      mode?: string;
      models?: { general: string; complex: string; lite: string };
    };

    if (!data || typeof data !== 'object') {
      return {
        ok: false,
        online: false,
        mode: 'offline',
        source: 'browser-local',
        checkedAt: Date.now(),
        error: 'Invalid JSON health payload',
      };
    }

    const isOnline = Boolean(data.online);
    return {
      ok: Boolean(data.ok ?? true),
      online: isOnline,
      mode: isOnline ? 'gemini' : 'offline',
      source: 'server',
      models: data.models,
      checkedAt: Date.now(),
    };
  } catch (err) {
    if (externalSignal?.aborted && !timedOut) {
      throw createAbortError();
    }
    return {
      ok: false,
      online: false,
      mode: 'offline',
      source: 'browser-local',
      checkedAt: Date.now(),
      error: timedOut
        ? 'timeout'
        : err instanceof Error
        ? err.message
        : 'Gagal memeriksa status server.',
    };
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Sends a structured message + bounded history + allowlisted numeric context to `POST /api/chat`
 * with a 28s default AbortController timeout and external cancellation support.
 * When `preferBrowserLocal` is true (health already detected pure-static host), routes directly
 * to lazy-loaded `localBrowserMentor` without firing a doomed `POST /api/chat`.
 * Preserves AbortError, TimeoutError, and genuine backend JSON 4xx/5xx errors (`400`/`403`/`413`/`429`/`500`);
 * falls back to `localBrowserMentor` when no backend exists (non-JSON/empty `403`, `404`/`405`/`501`,
 * HTML/non-JSON static response, or network TypeError).
 */
export async function sendMentorMessage(
  params: SendMentorMessageParams
): Promise<MentorChatResponse> {
  const timeoutMs = params.timeoutMs ?? DEFAULT_CHAT_TIMEOUT_MS;
  const externalSignal = params.signal;

  if (externalSignal?.aborted) {
    throw createAbortError();
  }

  const payload = buildChatRequestPayload(
    params.message,
    params.history || [],
    params.context,
    params.mode || 'general'
  );

  if (!payload.message) {
    throw new Error('Pesan tidak boleh kosong.');
  }

  if (params.preferBrowserLocal) {
    return runLocalBrowserMentorFallback(payload.message, params.context, externalSignal);
  }

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);

    if (timedOut) {
      throw createTimeoutError(timeoutMs);
    }
    if (externalSignal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw createAbortError();
    }
    // Network TypeError (e.g. Failed to fetch / offline / no local backend) -> lazy browser fallback
    if (err instanceof TypeError) {
      return runLocalBrowserMentorFallback(payload.message, params.context, externalSignal);
    }
    throw new Error(
      err instanceof Error && err.message
        ? `Gagal terhubung ke AI Dungeon Mentor: ${err.message}`
        : 'Gagal terhubung ke AI Dungeon Mentor. Periksa koneksi lalu coba lagi.'
    );
  }

  try {
    const isMissingBackendStatus =
      response.status === 404 || response.status === 405 || response.status === 501;
    const isStaticRejectStatus = response.status === 403 || isMissingBackendStatus;
    const isJson = isJsonContentType(response);
    const isHtml = isHtmlContentType(response);

    // Pure-static host / CDN rejections:
    // - 404/405/501 (endpoint absent) or text/html SPA fallback -> localBrowserMentor
    // - 403 without structured JSON `{ error: string }` (e.g. vite preview / S3 / CDN static POST reject) -> localBrowserMentor
    // - 403 WITH structured backend JSON `{ error: "..." }` -> preserved as genuine backend error!
    if (isMissingBackendStatus || isHtml || (isStaticRejectStatus && !isJson)) {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
      return await runLocalBrowserMentorFallback(payload.message, params.context, externalSignal);
    }

    if (response.status === 403 && isJson) {
      const rawText = (await response.text()).trim();
      if (!rawText) {
        clearTimeout(timeoutId);
        externalSignal?.removeEventListener('abort', onExternalAbort);
        return await runLocalBrowserMentorFallback(
          payload.message,
          params.context,
          externalSignal
        );
      }
      try {
        const parsed = JSON.parse(rawText) as { error?: unknown };
        if (parsed && typeof parsed === 'object' && typeof parsed.error === 'string' && parsed.error.trim()) {
          throw new Error(parsed.error);
        }
      } catch (parseErr) {
        if (parseErr instanceof Error && !(parseErr instanceof SyntaxError)) {
          throw parseErr;
        }
      }
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
      return await runLocalBrowserMentorFallback(payload.message, params.context, externalSignal);
    }

    let data: {
      reply?: string;
      modelUsed?: string;
      isFallback?: boolean;
      fallbackReason?: MentorFallbackReason;
      socraticMode?: boolean;
      error?: string;
    } = {};

    if (!isJson) {
      if (response.ok) {
        // Static host returning 200 non-JSON (e.g. SPA fallback without text/html header)
        const rawText = await response.text();
        try {
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed === 'object') {
            data = parsed as typeof data;
          } else {
            clearTimeout(timeoutId);
            externalSignal?.removeEventListener('abort', onExternalAbort);
            return await runLocalBrowserMentorFallback(
              payload.message,
              params.context,
              externalSignal
            );
          }
        } catch {
          clearTimeout(timeoutId);
          externalSignal?.removeEventListener('abort', onExternalAbort);
          return await runLocalBrowserMentorFallback(
            payload.message,
            params.context,
            externalSignal
          );
        }
      } else {
        throw new Error(`Gagal menghubungi AI Dungeon Mentor (Status ${response.status}).`);
      }
    } else {
      try {
        data = await response.json();
      } catch {
        throw new Error('Respons server tidak valid. Silakan coba lagi.');
      }
    }

    if (!response.ok || typeof data.reply !== 'string' || !data.reply.trim()) {
      throw new Error(
        data.error || `Gagal menghubungi AI Dungeon Mentor (Status ${response.status}).`
      );
    }

    const isFallback =
      Boolean(data.isFallback) ||
      data.modelUsed === 'offline-mentor' ||
      data.modelUsed === 'offline-browser';
    return {
      reply: data.reply,
      modelUsed: data.modelUsed || (isFallback ? 'offline-mentor' : 'gemini-3.8-flash'),
      isFallback,
      fallbackReason: data.fallbackReason,
      socraticMode: Boolean(data.socraticMode),
    };
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
