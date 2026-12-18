import { normalizeTowerQuestId } from '../data/roadmap';
import { getLocalDateKey } from './campTracker';
import {
  areAllCoreFloorsLoaded,
  ensureAllFloorsLoaded,
  getCachedFloorLessons,
  inferFloorIdFromIdentifier,
  onLessonsFloorLoaded,
  triggerFloorPreload,
} from './contentLoader';

export interface LessonTerm {
  term: string;
  plain: string;
}

export interface LessonSceneLine {
  who: 'Rune' | 'Kamu' | string;
  text: string;
}

export interface LessonGuess {
  question: string;
  options: string[];
  correctIndex: number;
  reveal: string;
}

export interface DotGridGroup {
  id: string;
  count: number;
  label: string;
  subsetOf?: string;
}

export interface DotGridVisual {
  type: 'dotGrid';
  total: number;
  columns: number;
  groups: DotGridGroup[];
}

export interface BarsItem {
  id: string;
  label: string;
  value: number;
}

export interface BarsVisual {
  type: 'bars';
  items: BarsItem[];
}

export interface LinePlotVisual {
  type: 'linePlot';
  points: [number, number][];
  line?: { m: number; c: number };
}

export interface MatrixDef {
  id: string;
  rows: number[][];
  rowLabels?: string[];
  colLabels?: string[];
}

export interface MatrixGridVisual {
  type: 'matrixGrid';
  matrices: MatrixDef[];
}

export interface CodeBlockVisual {
  type: 'codeBlock';
  lines: string[];
  language?: string;
}

export interface InteractiveLabVisual {
  type: 'interactiveLab';
  labId: string;
  title?: string;
  config?: Record<string, unknown>;
}

export type LessonVisual =
  | DotGridVisual
  | BarsVisual
  | LinePlotVisual
  | MatrixGridVisual
  | CodeBlockVisual
  | InteractiveLabVisual
  | { type: string; [key: string]: unknown };

export interface LessonStep {
  text: string;
  highlight: string[];
}

export interface ChoicePracticeActivity {
  id: string;
  type: 'choice';
  question: string;
  options: string[];
  correctIndex: number;
  hint?: string;
  why: string;
}

export interface FillNumberPracticeActivity {
  id: string;
  type: 'fillNumber';
  question: string;
  answer: number;
  tolerance: number;
  unit: string;
  hint?: string;
  why: string;
}

export interface OrderPracticeActivity {
  id: string;
  type: 'order';
  question: string;
  items: string[];
  hint?: string;
  why: string;
}

export interface MatchPair {
  left: string;
  right: string;
}

export interface MatchPracticeActivity {
  id: string;
  type: 'match';
  question: string;
  pairs: MatchPair[];
  hint?: string;
  why: string;
}

export interface SliderChallengePracticeActivity {
  id: string;
  type: 'sliderChallenge';
  prompt: string;
  question?: string;
  labId: string;
  params?: Record<string, unknown>;
  targetLabel: string;
  hint?: string;
  why: string;
}

export interface SpotTheBugPracticeActivity {
  id: string;
  type: 'spotTheBug';
  prompt: string;
  question?: string;
  codeLines: string[];
  bugLineIndex: number;
  fixedLine: string;
  language?: string;
  hint?: string;
  why: string;
}

export interface PipelineBuilderPracticeActivity {
  id: string;
  type: 'pipelineBuilder';
  prompt: string;
  question?: string;
  blocks: string[];
  correctOrder: number[];
  diagnostics?: Record<string, string>;
  hint?: string;
  why: string;
}

export interface ScenarioBranchOption {
  label: string;
  credibilityDelta: number;
  timeDelta: number;
  feedback: string;
  isOptimal?: boolean;
}

export interface ScenarioBranchTurn {
  situation: string;
  options: ScenarioBranchOption[];
}

export interface ScenarioBranchPracticeActivity {
  id: string;
  type: 'scenarioBranch';
  prompt: string;
  question?: string;
  initialCredibility?: number;
  initialTime?: number;
  turns: ScenarioBranchTurn[];
  hint?: string;
  why: string;
}

export type PredictSandboxMode =
  | 'threshold-roc-pr'
  | 'regression-mse'
  | 'svm-margin'
  | 'attention-web'
  | 'causal-mask'
  | 'matrix-mult'
  | 'backprop-flow';

export interface PredictSandboxPracticeActivity {
  id: string;
  type: 'predictSandbox';
  prompt: string;
  question?: string;
  mode: PredictSandboxMode;
  mission: string;
  config?: Record<string, unknown>;
  hint?: string;
  why: string;
}

export type LessonPracticeActivity =
  | ChoicePracticeActivity
  | FillNumberPracticeActivity
  | OrderPracticeActivity
  | MatchPracticeActivity
  | SliderChallengePracticeActivity
  | SpotTheBugPracticeActivity
  | PipelineBuilderPracticeActivity
  | ScenarioBranchPracticeActivity
  | PredictSandboxPracticeActivity;

export interface LessonFormula {
  lines: string[];
  readAloud: string;
}

export interface LessonReviewItem {
  id: string;
  front: string;
  back: string;
}

export interface LessonChunk {
  chunkId: string;
  title: string;
  goal: string;
  miniLab?: 'neuron' | 'softmax' | 'quant' | 'latency' | string;
  miniLabId?: string;
  terms: LessonTerm[];
  scene: LessonSceneLine[];
  guess: LessonGuess;
  visual?: LessonVisual;
  steps: LessonStep[];
  practice: LessonPracticeActivity[];
  formulaTitle?: string;
  formula: LessonFormula;
  commonMistake: string;
  realTask?: string;
  evidenceHint?: string;
  summaryPrompt: string;
  reviewItems: LessonReviewItem[];
}

export interface LessonTopicEntry {
  topicId: number;
  chunks: LessonChunk[];
}

export interface LessonQuestEntry {
  questId: string;
  chunks: LessonChunk[];
}

export interface FloorLessonsFile {
  reviewStatus: string;
  floor: number;
  lessonVersion: number;
  guide: { name: string; role: string };
  topics?: LessonTopicEntry[];
  quests?: LessonQuestEntry[];
}

export interface LessonChunkProgress {
  done: boolean;
  attempts: number;
  attemptedActivities?: string[];
}

export interface ReviewQueueEntry {
  box: number;
  due: string;
}

export interface ReviewCatalogItem extends LessonReviewItem {
  chunkId: string;
  chunkTitle: string;
  topicId: number;
  questId?: string;
}

export interface EnrichedReviewItem extends ReviewCatalogItem {
  box: number;
  due: string;
}

/**
 * Dynamically populated caches indexed whenever contentLoader resolves a floor's lessons JSON.
 * Supports Floors 1-5 (topics 1..28), Floor 6 (quests m1..m7), and optional DLC Floor 7 (topics 29..34).
 */
const INDEXED_FLOORS = new Set<number>();
const CHUNKS_BY_TOPIC_ID = new Map<number, LessonChunk[]>();
const CHUNKS_BY_QUEST_ID = new Map<string, LessonChunk[]>();
const CHUNKS_BY_ID = new Map<string, LessonChunk>();
const REVIEW_ITEMS_BY_ID = new Map<string, ReviewCatalogItem>();

function indexLessonFile(floorId: number, file: FloorLessonsFile): void {
  if (INDEXED_FLOORS.has(floorId)) return;
  INDEXED_FLOORS.add(floorId);

  for (const t of file.topics || []) {
    const existing = CHUNKS_BY_TOPIC_ID.get(t.topicId) || [];
    const existingIds = new Set(existing.map((c) => c.chunkId));
    const additions = (t.chunks || []).filter((c) => !existingIds.has(c.chunkId));
    CHUNKS_BY_TOPIC_ID.set(t.topicId, [...existing, ...additions]);

    for (const chunk of t.chunks || []) {
      CHUNKS_BY_ID.set(chunk.chunkId, chunk);
      for (const item of chunk.reviewItems || []) {
        REVIEW_ITEMS_BY_ID.set(item.id, {
          ...item,
          chunkId: chunk.chunkId,
          chunkTitle: chunk.title,
          topicId: t.topicId,
        });
      }
    }
  }

  for (const q of file.quests || []) {
    const qKey = normalizeTowerQuestId(q.questId) || String(q.questId).trim().toLowerCase();
    const existing = CHUNKS_BY_QUEST_ID.get(qKey) || [];
    const existingIds = new Set(existing.map((c) => c.chunkId));
    const additions = (q.chunks || []).filter((c) => !existingIds.has(c.chunkId));
    CHUNKS_BY_QUEST_ID.set(qKey, [...existing, ...additions]);
    const questNum = Number(qKey.replace(/^m/i, '')) || 0;

    for (const chunk of q.chunks || []) {
      CHUNKS_BY_ID.set(chunk.chunkId, chunk);
      for (const item of chunk.reviewItems || []) {
        REVIEW_ITEMS_BY_ID.set(item.id, {
          ...item,
          chunkId: chunk.chunkId,
          chunkTitle: chunk.title,
          topicId: 600 + questNum,
          questId: qKey,
        });
      }
    }
  }
}

onLessonsFloorLoaded((floorId, file) => {
  indexLessonFile(floorId, file);
});

export function getFloorLessons(floorId: number): FloorLessonsFile | null {
  const cached = getCachedFloorLessons(floorId);
  if (!cached) {
    triggerFloorPreload(floorId);
  }
  return cached;
}

export function parseNumericTopicId(topicId: string | number): number | null {
  if (typeof topicId === 'number' && Number.isInteger(topicId)) {
    return topicId;
  }
  const str = String(topicId).trim();
  const match = /^topic-(\d+)$/i.exec(str) || /^(\d+)$/.exec(str);
  if (!match) return null;
  return Number(match[1]);
}

/**
 * Returns the cached lesson chunks for a given questId (e.g. 'm1'..'m7' or legacy 'master-1'..'tower-7').
 * Automatically triggers background loading of Floor 6 if not cached yet.
 */
export function getLessonChunksForQuest(questId: string): LessonChunk[] {
  if (!questId) return [];
  const qKey = normalizeTowerQuestId(questId) || String(questId).trim().toLowerCase();
  const cached = CHUNKS_BY_QUEST_ID.get(qKey);
  if (!cached) {
    triggerFloorPreload(6);
    return [];
  }
  return cached;
}

export function hasLessonChunksForQuest(questId: string): boolean {
  return getLessonChunksForQuest(questId).length > 0;
}

export function getLessonChunkById(chunkId: string): LessonChunk | null {
  if (!chunkId) return null;
  const cached = CHUNKS_BY_ID.get(chunkId);
  if (cached) return cached;
  const inferredFloor = inferFloorIdFromIdentifier(chunkId);
  if (inferredFloor !== null) {
    triggerFloorPreload(inferredFloor);
  }
  return null;
}

/**
 * Returns the cached lesson chunks for a given topicId (e.g. 'topic-1', 1, 'topic-29', 29, or 'm1'..'m7').
 * Automatically triggers background loading of that floor if not cached yet.
 */
export function getLessonChunksForTopic(topicId: string | number): LessonChunk[] {
  if (typeof topicId === 'string' && /^(?:m|master-|tower-)\d+$/i.test(topicId.trim())) {
    return getLessonChunksForQuest(topicId);
  }
  const numId = parseNumericTopicId(topicId);
  if (numId === null) return [];
  const cached = CHUNKS_BY_TOPIC_ID.get(numId);
  if (!cached) {
    triggerFloorPreload(inferFloorIdFromIdentifier(numId));
    return [];
  }
  return cached;
}

export function hasLessonChunksForTopic(topicId: string | number): boolean {
  return getLessonChunksForTopic(topicId).length > 0;
}

export function getAllReviewCatalogItems(): ReviewCatalogItem[] {
  if (!areAllCoreFloorsLoaded()) {
    void ensureAllFloorsLoaded();
  }
  return Array.from(REVIEW_ITEMS_BY_ID.values());
}

export const getAllReviewItems = getAllReviewCatalogItems;

export function getReviewCatalogItemById(id: string): ReviewCatalogItem | null {
  const cached = REVIEW_ITEMS_BY_ID.get(id);
  if (cached) return cached;
  const inferredFloor = inferFloorIdFromIdentifier(id);
  if (inferredFloor !== null) {
    triggerFloorPreload(inferredFloor);
  } else if (!areAllCoreFloorsLoaded()) {
    void ensureAllFloorsLoaded();
  }
  return null;
}

/**
 * Checks whether a single chunk is complete:
 * Every practice activity in the chunk has been resolved (or chunkProgress.done is already true).
 */
export function isChunkComplete(
  chunk: LessonChunk,
  progressMap: Record<string, LessonChunkProgress>
): boolean {
  const prog = progressMap[chunk.chunkId];
  if (!prog) return false;
  if (prog.done) return true;
  if (!chunk.practice || chunk.practice.length === 0) return true;
  const attempted = new Set(prog.attemptedActivities || []);
  return chunk.practice.every((act) => attempted.has(act.id));
}

/**
 * Checks whether all chunks of a topic are complete.
 */
export function areAllTopicChunksComplete(
  topicId: string | number,
  progressMap: Record<string, LessonChunkProgress>
): boolean {
  const chunks = getLessonChunksForTopic(topicId);
  if (chunks.length === 0) return true;
  return chunks.every((chunk) => isChunkComplete(chunk, progressMap));
}

// ============================================================================
// PRACTICE ACTIVITY HELPERS
// ============================================================================

export interface ShuffledChoiceOption {
  optionId: string;
  originalIndex: number;
  text: string;
  isCorrect: boolean;
}

export type ShuffledLessonChoiceOption = ShuffledChoiceOption;
export type LessonChoicePractice = ChoicePracticeActivity;
export type LessonFillNumberPractice = FillNumberPracticeActivity;
export type LessonOrderPractice = OrderPracticeActivity;
export type LessonMatchPractice = MatchPracticeActivity;

export interface ShuffledOrderItem {
  id: string;
  text: string;
  correctIndex: number;
}

export interface PreparedMatchRightOption {
  id: string;
  text: string;
  originalPairIndex: number;
}

/**
 * Shuffles choice options at render time while keeping correctness mapped by option identity.
 */
export function shuffleChoiceOptions(
  options: string[],
  correctIndex: number,
  rng: () => number = Math.random
): ShuffledChoiceOption[] {
  const items: ShuffledChoiceOption[] = options.map((text, idx) => ({
    optionId: `opt-${idx}`,
    originalIndex: idx,
    text,
    isCorrect: idx === correctIndex,
  }));

  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

/**
 * Parses a localized numeric input string:
 * Accepts a comma or a dot as decimal separator, optional leading minus sign (- or −),
 * surrounding whitespace, and thousands separators.
 *
 * When `expected` is provided:
 * - If |expected| < 100, strings like "1.000" or "1,000" are parsed as decimal (1), NEVER 1000.
 * - If |expected| >= 1000 and input has a single 3-digit group (e.g. "1.000", "14.400", "120,000"),
 *   it is parsed as a thousands separator.
 */
export function parseLocalizedNumber(raw: string, expected?: number): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\u2212/g, '-'); // Unicode minus '−' -> ASCII '-'
  if (!trimmed) return null;

  const hasExpected = typeof expected === 'number' && Number.isFinite(expected);
  const absExpected = hasExpected ? Math.abs(expected) : null;

  let normalized = trimmed;

  // 1. Both '.' and ',' present: e.g. "120.000,5" or "120,000.5"
  if (/^-?[1-9]\d{0,2}(?:\.\d{3})+,\d+$/.test(trimmed)) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if (/^-?[1-9]\d{0,2}(?:,\d{3})+\.\d+$/.test(trimmed)) {
    normalized = trimmed.replace(/,/g, '');
  }
  // 2. Multiple thousands groups with '.' or ',': e.g. "1.000.000" or "1,000,000"
  else if (/^-?[1-9]\d{0,2}(?:\.\d{3}){2,}$/.test(trimmed)) {
    normalized = trimmed.replace(/\./g, '');
  } else if (/^-?[1-9]\d{0,2}(?:,\d{3}){2,}$/.test(trimmed)) {
    normalized = trimmed.replace(/,/g, '');
  }
  // 3. Single 3-digit separator group (e.g. "1.000", "14.400", "120.000", "1,386")
  else if (/^-?[1-9]\d{0,2}[.,]\d{3}$/.test(trimmed)) {
    if (absExpected !== null) {
      if (absExpected >= 1000) {
        normalized = trimmed.replace(/[.,]/g, '');
      } else {
        // Expected answer is small (< 1000, including < 100): treat separator as decimal!
        normalized = trimmed.replace(/,/g, '.');
      }
    } else if (/^-?[1-9]\d{1,2}[.,]000$/.test(trimmed)) {
      // Unambiguous 2-3 digit prefix + .000 / ,000 without expected hint (e.g. "80.000", "120.000")
      normalized = trimmed.replace(/[.,]/g, '');
    } else {
      // Single-digit "1.000" or decimal like "1.386" without large expected hint -> decimal
      normalized = trimmed.replace(/,/g, '.');
    }
  } else {
    normalized = trimmed.replace(/,/g, '.');
  }

  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;

  const val = Number(normalized);
  return Number.isFinite(val) ? val : null;
}

export function evaluateFillNumber(
  rawInput: string,
  answer: number,
  tolerance: number = 0
): {
  valid: boolean;
  numericValue: number | null;
  isCorrect: boolean;
} {
  const parsed = parseLocalizedNumber(rawInput, answer);
  if (parsed === null) {
    return { valid: false, numericValue: null, isCorrect: false };
  }
  const diff = Math.abs(parsed - answer);
  const tol = Math.max(0, Number(tolerance) || 0);
  const isCorrect = diff <= tol + 1e-9;
  return {
    valid: true,
    numericValue: parsed,
    isCorrect,
  };
}

export const checkNumberAnswer = evaluateFillNumber;

/**
 * Formats bar chart numeric values with up to 3 decimals and thousands separators
 * using Indonesian locale conventions ('.' for thousands, ',' for decimals).
 * A value of 0 (or -0) always returns "0".
 */
export function formatBarValue(value: number): string {
  const num = Number(value);
  if (!Number.isFinite(num) || Object.is(num, -0) || num === 0) {
    return '0';
  }
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(num);
}

/**
 * Formats a matrix cell number as given with up to 3 decimals, keeping the minus sign for negatives.
 */
export function formatMatrixCell(value: number): string {
  const num = Number(value);
  if (!Number.isFinite(num) || Object.is(num, -0) || num === 0) {
    return '0';
  }
  const rounded = Number(num.toFixed(3));
  return String(rounded);
}

/**
 * Shuffles items for an `order` activity. Guarantees that when items.length >= 2,
 * the initial shuffled array is not identical to the already-sorted array.
 */
export function shuffleOrderItems(
  items: string[],
  rng: () => number = Math.random
): ShuffledOrderItem[] {
  const tagged = items.map((text, idx) => ({
    id: `ord-${idx}`,
    text,
    correctIndex: idx,
  }));

  if (tagged.length <= 1) return tagged;

  const copy = [...tagged];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }

  const isIdentical = copy.every((item, idx) => item.correctIndex === idx);
  if (isIdentical && copy.length >= 2) {
    const tmp = copy[0];
    copy[0] = copy[1];
    copy[1] = tmp;
  }

  return copy;
}

export function evaluateOrderAttempt(
  builtSequenceTexts: string[],
  correctItems: string[]
): {
  isCorrect: boolean;
  isAllCorrect: boolean;
  wrongPositions: number[];
} {
  const wrongPositions: number[] = [];
  for (let i = 0; i < correctItems.length; i++) {
    if (builtSequenceTexts[i] !== correctItems[i]) {
      wrongPositions.push(i);
    }
  }
  const isAllCorrect =
    builtSequenceTexts.length === correctItems.length && wrongPositions.length === 0;
  return {
    isCorrect: isAllCorrect,
    isAllCorrect,
    wrongPositions,
  };
}

export function prepareMatchRightOptions(
  pairs: MatchPair[],
  rng: () => number = Math.random
): PreparedMatchRightOption[] {
  const rightList = pairs.map((p, idx) => ({
    id: `right-${idx}`,
    text: p.right,
    originalPairIndex: idx,
  }));

  if (rightList.length <= 1) return rightList;

  const shuffled = [...rightList];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  const isIdentical = shuffled.every((item, idx) => item.originalPairIndex === idx);
  if (isIdentical && shuffled.length >= 2) {
    const tmp = shuffled[0];
    shuffled[0] = shuffled[1];
    shuffled[1] = tmp;
  }

  return shuffled;
}

export function evaluateMatchAttempt(
  connectionsByLeftIndex: Record<number, string>,
  pairs: MatchPair[]
): {
  isCorrect: boolean;
  isAllCorrect: boolean;
  wrongLeftIndices: number[];
} {
  const wrongLeftIndices: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const chosenRight = connectionsByLeftIndex[i];
    if (chosenRight !== pairs[i].right) {
      wrongLeftIndices.push(i);
    }
  }
  const isAllCorrect = wrongLeftIndices.length === 0;
  return {
    isCorrect: isAllCorrect,
    isAllCorrect,
    wrongLeftIndices,
  };
}

export function evaluateSpotTheBugAttempt(
  selectedLineIndex: number,
  bugLineIndex: number
): { isCorrect: boolean } {
  return { isCorrect: selectedLineIndex === bugLineIndex };
}

export function evaluatePipelineBuilderAttempt(
  selectedOrder: number[],
  correctOrder: number[],
  diagnostics?: Record<string, string>
): {
  isCorrect: boolean;
  wrongPositions: number[];
  diagnosticMessage: string | null;
} {
  const wrongPositions: number[] = [];
  for (let i = 0; i < correctOrder.length; i++) {
    if (selectedOrder[i] !== correctOrder[i]) {
      wrongPositions.push(i);
    }
  }
  const isCorrect =
    selectedOrder.length === correctOrder.length && wrongPositions.length === 0;

  let diagnosticMessage: string | null = null;
  if (!isCorrect && diagnostics) {
    const orderKey = selectedOrder.join(',');
    const arrowKey = selectedOrder.join('->');
    diagnosticMessage =
      diagnostics[orderKey] ??
      diagnostics[arrowKey] ??
      (wrongPositions.length > 0 ? diagnostics[`pos-${wrongPositions[0]}`] ?? null : null);
  }

  return { isCorrect, wrongPositions, diagnosticMessage };
}

export function evaluateScenarioBranchOutcome(
  chosenOptionIndices: number[],
  turns: ScenarioBranchTurn[],
  initialCredibility: number = 60,
  initialTime: number = 10
): {
  credibility: number;
  timeRemaining: number;
  passed: boolean;
  optimalCount: number;
} {
  let credibility = initialCredibility;
  let timeRemaining = initialTime;
  let optimalCount = 0;

  for (let i = 0; i < turns.length; i++) {
    const optIdx = chosenOptionIndices[i];
    const opt = turns[i]?.options[optIdx];
    if (!opt) continue;
    credibility = Math.max(0, Math.min(100, credibility + opt.credibilityDelta));
    timeRemaining = Math.max(0, timeRemaining + opt.timeDelta);
    if (opt.isOptimal) {
      optimalCount += 1;
    }
  }

  const passed =
    chosenOptionIndices.length >= turns.length &&
    credibility >= 50 &&
    timeRemaining > 0;

  return {
    credibility,
    timeRemaining,
    passed,
    optimalCount,
  };
}

// ============================================================================
// GLOSSARY TOKENIZER (CASE-INSENSITIVE, WHOLE WORDS)
// ============================================================================

export interface GlossaryTextSegment {
  type: 'text' | 'term';
  text: string;
  termEntry?: LessonTerm;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Splits a plain text string into segments where occurrences of `terms`
 * (case-insensitive, whole words) are marked as `{ type: 'term', text, termEntry }`.
 */
export function tokenizeTextWithGlossaryTerms(
  text: string,
  terms: LessonTerm[]
): GlossaryTextSegment[] {
  if (!text || !Array.isArray(terms) || terms.length === 0) {
    return [{ type: 'text', text: text || '' }];
  }

  const patternMap = new Map<string, LessonTerm>();
  const patterns: string[] = [];

  for (const t of terms) {
    const rawTerm = (t.term || '').trim();
    if (!rawTerm) continue;
    const lowerFull = rawTerm.toLowerCase();
    patternMap.set(lowerFull, t);
    patterns.push(escapeRegExp(rawTerm));

    const parenIdx = rawTerm.indexOf('(');
    if (parenIdx > 0) {
      const basePart = rawTerm.slice(0, parenIdx).trim();
      if (basePart.length >= 2) {
        const lowerBase = basePart.toLowerCase();
        if (!patternMap.has(lowerBase)) {
          patternMap.set(lowerBase, t);
          patterns.push(escapeRegExp(basePart));
        }
      }
    }
  }

  if (patterns.length === 0) {
    return [{ type: 'text', text }];
  }

  patterns.sort((a, b) => b.length - a.length);

  const regex = new RegExp(
    `(?<![\\p{L}\\p{N}_])(${patterns.join('|')})(?![\\p{L}\\p{N}_])`,
    'giu'
  );

  const segments: GlossaryTextSegment[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const matchedStr = match[0];
    const startIdx = match.index;
    if (startIdx > lastIdx) {
      segments.push({
        type: 'text',
        text: text.slice(lastIdx, startIdx),
      });
    }
    const entry = patternMap.get(matchedStr.toLowerCase());
    if (entry) {
      segments.push({
        type: 'term',
        text: matchedStr,
        termEntry: entry,
      });
    } else {
      segments.push({
        type: 'text',
        text: matchedStr,
      });
    }
    lastIdx = startIdx + matchedStr.length;
  }

  if (lastIdx < text.length) {
    segments.push({
      type: 'text',
      text: text.slice(lastIdx),
    });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text }];
}

// ============================================================================
// SPACED REVIEW ("ULASAN HARIAN") SCHEDULER
// ============================================================================

export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;
export const REVIEW_BOX_INTERVALS = REVIEW_INTERVALS_DAYS;
export const DEFAULT_INTERVAL_SCALE = 1;
export const MAX_REVIEW_SESSION_ITEMS = 10;

export type ReviewRating = 'lupa' | 'ragu' | 'ingat';

export function clampIntervalScale(scale: number): number {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) {
    return DEFAULT_INTERVAL_SCALE;
  }
  return Math.max(0.5, Math.min(2, Math.round(scale * 10) / 10));
}

export function addDaysToDateKey(dateKey: string, daysToAdd: number): string {
  const safeKey = typeof dateKey === 'string' ? dateKey : getLocalDateKey();
  const parts = safeKey.split('-').map(Number);
  const date =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0)
      : new Date();
  date.setDate(date.getDate() + Math.round(daysToAdd));
  return getLocalDateKey(date);
}

/**
 * Schedules a review item according to spaced-repetition rules:
 * - Intervals per box = [1, 3, 7, 14, 30] multiplied by intervalScale (0.5..2, default 1).
 * - "ingat": moves up one box (max box 4) and sets due = today + intervals[newBox] * scale (at least 1 day).
 * - "ragu": keeps the same box and sets due = today + intervals[box] * scale (at least 1 day).
 * - "lupa": moves to box 0 with due = tomorrow (today + 1 day).
 */
export function scheduleReviewItem(
  current: ReviewQueueEntry | undefined,
  rating: ReviewRating,
  intervalScale: number = DEFAULT_INTERVAL_SCALE,
  todayKey: string = getLocalDateKey()
): ReviewQueueEntry & { intervalDays: number } {
  const safeScale = clampIntervalScale(intervalScale);
  const currentBox = current
    ? Math.max(0, Math.min(4, Math.floor(current.box)))
    : 0;

  if (rating === 'lupa') {
    return {
      box: 0,
      due: addDaysToDateKey(todayKey, 1),
      intervalDays: 1,
    };
  }

  if (rating === 'ragu') {
    const rawDays = REVIEW_INTERVALS_DAYS[currentBox] * safeScale;
    const days = Math.max(1, Math.round(rawDays));
    return {
      box: currentBox,
      due: addDaysToDateKey(todayKey, days),
      intervalDays: days,
    };
  }

  const newBox = Math.min(4, currentBox + 1);
  const rawDays = REVIEW_INTERVALS_DAYS[newBox] * safeScale;
  const days = Math.max(1, Math.round(rawDays));
  return {
    box: newBox,
    due: addDaysToDateKey(todayKey, days),
    intervalDays: days,
  };
}

/**
 * Returns all due review items (where entry.due <= todayKey) and the session slice (max 10).
 */
export function getDueReviewItems(
  reviewQueue: Record<string, ReviewQueueEntry>,
  todayKey: string = getLocalDateKey(),
  maxSessionItems: number = MAX_REVIEW_SESSION_ITEMS
): {
  totalDueCount: number;
  dueItems: EnrichedReviewItem[];
  sessionItems: EnrichedReviewItem[];
} {
  const dueItems: EnrichedReviewItem[] = [];

  for (const [itemId, entry] of Object.entries(reviewQueue || {})) {
    if (!entry || typeof entry.due !== 'string') continue;
    if (entry.due <= todayKey) {
      const catalogItem = getReviewCatalogItemById(itemId);
      if (catalogItem) {
        dueItems.push({
          ...catalogItem,
          box: Math.max(0, Math.min(4, Number(entry.box) || 0)),
          due: entry.due,
        });
      }
    }
  }

  dueItems.sort((a, b) => {
    if (a.due !== b.due) return a.due.localeCompare(b.due);
    if (a.box !== b.box) return a.box - b.box;
    return a.id.localeCompare(b.id);
  });

  return {
    totalDueCount: dueItems.length,
    dueItems,
    sessionItems: dueItems.slice(0, maxSessionItems),
  };
}
