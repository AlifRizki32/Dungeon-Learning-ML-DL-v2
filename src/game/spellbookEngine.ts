import {
  ALL_TOPICS_WITH_DLC,
  TOWER_FLOOR,
  normalizeTowerQuestId,
} from '../data/roadmap';
import type {
  PipelineBuilderPracticeActivity,
  PredictSandboxPracticeActivity,
  ScenarioBranchPracticeActivity,
  SliderChallengePracticeActivity,
  SpotTheBugPracticeActivity,
} from './lessonEngine';
import {
  areAllCoreFloorsLoaded,
  ensureAllFloorsLoaded,
  getCachedFloorContent,
  inferFloorIdFromTopicNumber,
  onContentFloorLoaded,
  triggerFloorPreload,
} from './contentLoader';

export interface Floor1Spell {
  id: string;
  name: string;
  formulas: string[];
}

export interface Floor1Scroll {
  paragraphs: string[];
  workedExample: string;
  commonMistake: string;
}

export interface Floor1Reference {
  label: string;
  url: string | null;
  level?: 'pemula' | 'lanjutan';
}

export interface Floor1QuizQuestion {
  id: string;
  difficulty: 'mudah' | 'sedang' | 'sulit';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface Floor1TopicContent {
  topicId: number;
  relic?: string;
  evidenceHint?: string;
  miniLab?: 'neuron' | 'softmax' | 'quant' | 'latency' | string;
  spell: Floor1Spell;
  scroll: Floor1Scroll;
  references: Floor1Reference[];
  quiz: Floor1QuizQuestion[];
}

export type BossInteractiveChallenge =
  | SliderChallengePracticeActivity
  | SpotTheBugPracticeActivity
  | ScenarioBranchPracticeActivity
  | PipelineBuilderPracticeActivity
  | PredictSandboxPracticeActivity;

export interface BossVariantContent {
  spellId?: string;
  scenario: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  interactiveChallenge?: BossInteractiveChallenge;
}

export type BossPhaseVariant = BossVariantContent;

export interface BossPhaseContent {
  phase: number;
  topicId: number;
  spellId: string;
  title?: string;
  variants: BossVariantContent[];
}

export interface Floor1ContentFile {
  reviewStatus: string;
  floor: number;
  topics: Floor1TopicContent[];
  boss: {
    name: string;
    phases: BossPhaseContent[];
  };
}

export type FloorContentFile = Floor1ContentFile;
export type SpellbookTopicContent = Floor1TopicContent;
export type SpellbookSpell = Floor1Spell;

export interface QuestionStat {
  seen: number;
  wrong: number;
  correctStreak: number;
}

export interface BossProgressState {
  clearedPhases: number[];
  potions: number;
  lastVariantByPhase: Record<number, number>;
  perksApplied?: boolean;
}

export interface ShuffledOption {
  optionId: string;
  originalIndex: number;
  text: string;
  isCorrect: boolean;
}

export interface PreparedBattleQuestion {
  id: string;
  topicId: number;
  floorId: number;
  roadmapTopicId: string;
  spellId: string;
  spellName: string;
  difficulty: 'mudah' | 'sedang' | 'sulit';
  question: string;
  explanation: string;
  isEcho: boolean;
  shuffledOptions: ShuffledOption[];
}

// ============================================================================
// Floor 6 ("Menara Master") Types & Live Cache-Backed Fallback
// ============================================================================

export interface Floor6QuestStep {
  id: string;
  text: string;
}

export interface Floor6Quest {
  id: string;
  title: string;
  summary: string;
  xp: number;
  relic: string;
  evidenceHint: string;
  steps: Floor6QuestStep[];
  references: Floor1Reference[];
}

export interface Floor6ReflectionPrompt {
  id: string;
  text: string;
}

export interface Floor6ContentFile {
  reviewStatus: string;
  floor: number;
  stepsAreSuggestions: boolean;
  intro: string;
  specializationNote: string;
  specializations: string[];
  quests: Floor6Quest[];
  guardian: {
    name: string;
    intro: string;
    reflectionPrompts: Floor6ReflectionPrompt[];
  };
  certificate: {
    title: string;
    honestNote: string;
    closing: string;
  };
}

export type TowerQuestStatus = 'Belum dimulai' | 'Berjalan' | 'Selesai';

export interface TowerRelicMeta {
  id: string;
  questId: string;
  name: string;
  source: string;
  iconType: string;
  description: string;
}

/**
 * Live cache of dynamically loaded Floor 1-5 & DLC Floor 7 content JSONs.
 * Populated automatically whenever contentLoader resolves a floor.
 */
export const SPELLBOOK_FLOORS: Record<number, FloorContentFile> = {};

function buildInitialFloor6Fallback(): Floor6ContentFile {
  return {
    reviewStatus: 'loading',
    floor: 6,
    stepsAreSuggestions: true,
    intro: TOWER_FLOOR.subtitle,
    specializationNote: 'Untuk minat AI dan IoT, time series dan TinyML paling nyambung.',
    specializations: [
      'Computer vision',
      'NLP',
      'Time series dan data sensor',
      'Reinforcement learning',
      'TinyML',
    ],
    quests: TOWER_FLOOR.quests.map((q) => ({
      id: q.id,
      title: q.title,
      summary: q.description,
      xp: q.xp,
      relic: q.relic,
      evidenceHint: '',
      steps: [],
      references: q.references.map((label) => ({ label, url: null })),
    })),
    guardian: {
      name: TOWER_FLOOR.guardianName,
      intro: 'Aku tidak menilai jawabanmu. Aku hanya memantulkan apa yang sudah kamu lakukan. Jawablah dengan jujur.',
      reflectionPrompts: [
        { id: 'r1', text: 'Sistem nyata mana yang paling sering kamu bangun, rusakkan, dan perbaiki?' },
        { id: 'r2', text: 'Konsep mana yang dulu kamu kira sudah paham tetapi ternyata belum?' },
        { id: 'r3', text: 'Keputusan teknis mana yang kamu sesali, dan apa yang akan kamu lakukan berbeda?' },
        { id: 'r4', text: 'Apa spesialisasi pilihanmu dan apa langkah konkretmu berikutnya?' },
        { id: 'r5', text: 'Siapa yang akan kamu ajak belajar atau kamu ajari setelah ini?' },
      ],
    },
    certificate: {
      title: 'Piagam Penyelesai Peta Belajar',
      honestNote: TOWER_FLOOR.subtitle,
      closing: 'Perjalananmu baru dimulai.',
    },
  };
}

/**
 * Live cache-backed Floor 6 content object.
 * Starts populated with canonical structural metadata from TOWER_FLOOR so components and
 * store migrations never crash before floor6.content.json finishes lazy loading; updated
 * in-place the moment contentLoader resolves Floor 6.
 */
export const FLOOR6_CONTENT: Floor6ContentFile = buildInitialFloor6Fallback();

export const TOWER_RELICS: TowerRelicMeta[] = TOWER_FLOOR.quests.map((q, idx) => ({
  id: `relic-${q.id}`,
  questId: q.id,
  name: q.relic,
  source: `Menara Master — Lantai Menara ${idx + 1}: ${q.title}`,
  iconType: `tower-${q.id}`,
  description: q.description,
}));

onContentFloorLoaded((floorId, data) => {
  if (floorId === 6) {
    const f6 = data as Floor6ContentFile;
    Object.assign(FLOOR6_CONTENT, f6);
    if (Array.isArray(f6.quests) && f6.quests.length > 0) {
      TOWER_RELICS.splice(
        0,
        TOWER_RELICS.length,
        ...f6.quests.map((q, idx) => ({
          id: `relic-${q.id}`,
          questId: q.id,
          name: q.relic,
          source: `Menara Master — Lantai Menara ${idx + 1}: ${q.title}`,
          iconType: `tower-${q.id}`,
          description: q.summary,
        }))
      );
    }
    return;
  }

  if ((floorId >= 1 && floorId <= 5) || floorId === 7) {
    SPELLBOOK_FLOORS[floorId] = data as FloorContentFile;
  }
});

// ============================================================================
// Constants & Boss Potions
// ============================================================================

export const ECHO_BONUS_XP = 5;
export const CRIT_ROOM_BONUS_RATE = 0.1; // +10% of room XP, once per room
export const DOJO_CORRECT_XP = 2;
export const DOJO_DAILY_XP_CAP = 20;
export const INITIAL_BOSS_POTIONS = 2;
export const FLOOR3_BOSS_POTIONS = 3;
export const FLOOR5_BOSS_POTIONS = 3;
export const DLC_BOSS_POTIONS = 3;
export const MAX_HEARTS = 3;

export function getInitialBossPotions(floorId: number): number {
  if (floorId === 3) return FLOOR3_BOSS_POTIONS;
  if (floorId === 5) return FLOOR5_BOSS_POTIONS;
  if (floorId === 7) return DLC_BOSS_POTIONS;
  return INITIAL_BOSS_POTIONS;
}

export function getTotalBossPhases(floorId: number): number {
  const floorData = getFloorContent(floorId);
  if (floorData?.boss?.phases?.length) {
    return floorData.boss.phases.length;
  }
  if (floorId === 3) return 7;
  if (floorId === 4) return 5;
  if (floorId === 5) return 8;
  if (floorId === 7) return 5;
  return 6;
}

// ============================================================================
// Active Avatar Perks & Active Relic Effects Engine
// ============================================================================

export type CanonicalAvatarId = 'alchemist' | 'knight' | 'ranger' | 'tinker';

export interface AvatarPerk {
  id: CanonicalAvatarId;
  aliasId: 'tensor-mage' | 'data-knight' | 'sensor-archer' | 'circuit-engineer';
  avatarName: string;
  perkName: string;
  description: string;
  freeFormulaPeekPerBoss: number;
  reviewXpMultiplier: number;
  battleHintShields: number;
  extraBossPotions: number;
}

const TENSOR_MAGE_PERK: AvatarPerk = {
  id: 'alchemist',
  aliasId: 'tensor-mage',
  avatarName: 'Penyihir Tensor',
  perkName: 'Mata Grimoire',
  description: '1× Intip Rumus Gratis di setiap pertarungan Bos tanpa mengurangi Ramuan Ingatan.',
  freeFormulaPeekPerBoss: 1,
  reviewXpMultiplier: 1,
  battleHintShields: 0,
  extraBossPotions: 0,
};

const DATA_KNIGHT_PERK: AvatarPerk = {
  id: 'knight',
  aliasId: 'data-knight',
  avatarName: 'Ksatria Data',
  perkName: 'Disiplin Ulasan',
  description: '+50% XP Ulasan Harian (beserta batas harian lebih tinggi) untuk menjaga ingatan jangka panjang.',
  freeFormulaPeekPerBoss: 0,
  reviewXpMultiplier: 1.5,
  battleHintShields: 0,
  extraBossPotions: 0,
};

const SENSOR_ARCHER_PERK: AvatarPerk = {
  id: 'ranger',
  aliasId: 'sensor-archer',
  avatarName: 'Pemanah Sensor',
  perkName: 'Radar Petunjuk',
  description: '+1 Perisai Petunjuk (Auto-Hint) otomatis pada setiap pertarungan ruangan.',
  freeFormulaPeekPerBoss: 0,
  reviewXpMultiplier: 1,
  battleHintShields: 1,
  extraBossPotions: 0,
};

const CIRCUIT_ENGINEER_PERK: AvatarPerk = {
  id: 'tinker',
  aliasId: 'circuit-engineer',
  avatarName: 'Insinyur Sirkuit',
  perkName: 'Kapasitor Cadangan',
  description: '+1 Ramuan Ingatan ekstra di setiap pertarungan Bos.',
  freeFormulaPeekPerBoss: 0,
  reviewXpMultiplier: 1,
  battleHintShields: 0,
  extraBossPotions: 1,
};

/**
 * Supports BOTH canonical roadmap avatar IDs (`alchemist`, `knight`, `ranger`, `tinker`)
 * AND descriptive role aliases (`tensor-mage`, `data-knight`, `sensor-archer`, `circuit-engineer`).
 */
export const AVATAR_PERKS: Record<string, AvatarPerk> = {
  alchemist: TENSOR_MAGE_PERK,
  'tensor-mage': TENSOR_MAGE_PERK,
  knight: DATA_KNIGHT_PERK,
  'data-knight': DATA_KNIGHT_PERK,
  ranger: SENSOR_ARCHER_PERK,
  'sensor-archer': SENSOR_ARCHER_PERK,
  tinker: CIRCUIT_ENGINEER_PERK,
  'circuit-engineer': CIRCUIT_ENGINEER_PERK,
};

export function normalizeAvatarId(avatarId: string): CanonicalAvatarId {
  const key = String(avatarId || '').trim().toLowerCase();
  const perk = AVATAR_PERKS[key];
  return perk ? perk.id : 'alchemist';
}

export function getAvatarPerk(avatarId: string): AvatarPerk {
  const key = String(avatarId || '').trim().toLowerCase();
  return AVATAR_PERKS[key] ?? TENSOR_MAGE_PERK;
}

export interface ActiveRelicEffectSource {
  relicId: string;
  effectSummary: string;
}

export interface ActiveRelicEffects {
  extraMemoryPotions: number;
  eliminationLensUses: number;
  streakShieldEnabled: boolean;
  bonusReviewXpPct: number;
  activeSources: ActiveRelicEffectSource[];
}

interface RelicEffectDefinition {
  extraMemoryPotions?: number;
  eliminationLensUses?: number;
  streakShieldEnabled?: boolean;
  bonusReviewXpPct?: number;
  summary: string;
}

const RELIC_EFFECT_CATALOG: Record<string, RelicEffectDefinition> = {
  // Core Floor Boss Relics
  'relic-boss-1': {
    extraMemoryPotions: 1,
    summary: '+1 Ramuan Ingatan di pertarungan Bos',
  },
  'relic-boss-2': {
    eliminationLensUses: 1,
    summary: '+1 Lensa Eliminasi (hapus 1 opsi pengecoh salah per Bos/Ruangan)',
  },
  'relic-boss-3': {
    bonusReviewXpPct: 15,
    summary: '+15% XP Ulasan Harian',
  },
  'relic-boss-4': {
    extraMemoryPotions: 1,
    summary: '+1 Ramuan Ingatan di pertarungan Bos',
  },
  'relic-boss-5': {
    streakShieldEnabled: true,
    summary: 'Mengaktifkan Perisai Streak Mingguan (lindungi jeda belajar hingga 2 hari, 1×/minggu)',
  },
  // DLC Floor 7 Boss Relic
  'relic-boss-7': {
    eliminationLensUses: 1,
    bonusReviewXpPct: 10,
    summary: '+1 Lensa Eliminasi & +10% XP Ulasan Harian',
  },
  // Floor 5 Guild Quest Relics
  'relic-gq-21': {
    bonusReviewXpPct: 5,
    summary: '+5% XP Ulasan Harian',
  },
  'relic-gq-22': {
    eliminationLensUses: 1,
    summary: '+1 Lensa Eliminasi (hapus 1 opsi pengecoh salah)',
  },
  'relic-gq-23': {
    bonusReviewXpPct: 5,
    summary: '+5% XP Ulasan Harian',
  },
  'relic-gq-24': {
    bonusReviewXpPct: 10,
    summary: '+10% XP Ulasan Harian',
  },
  'relic-gq-25': {
    streakShieldEnabled: true,
    summary: 'Mengaktifkan Perisai Streak Mingguan',
  },
  'relic-gq-26': {
    bonusReviewXpPct: 5,
    summary: '+5% XP Ulasan Harian',
  },
  'relic-gq-27': {
    bonusReviewXpPct: 5,
    summary: '+5% XP Ulasan Harian',
  },
  'relic-gq-28': {
    bonusReviewXpPct: 5,
    summary: '+5% XP Ulasan Harian',
  },
  // Floor 6 Menara Master Tower Relics
  'relic-m1': {
    extraMemoryPotions: 1,
    summary: '+1 Ramuan Ingatan di pertarungan Bos',
  },
  'relic-m2': {
    bonusReviewXpPct: 10,
    summary: '+10% XP Ulasan Harian',
  },
  'relic-m3': {
    eliminationLensUses: 1,
    summary: '+1 Lensa Eliminasi',
  },
  'relic-m4': {
    bonusReviewXpPct: 5,
    summary: '+5% XP Ulasan Harian',
  },
  'relic-m5': {
    streakShieldEnabled: true,
    summary: 'Mengaktifkan Perisai Streak Mingguan',
  },
  'relic-m6': {
    bonusReviewXpPct: 5,
    summary: '+5% XP Ulasan Harian',
  },
  'relic-m7': {
    bonusReviewXpPct: 10,
    summary: '+10% XP Ulasan Harian',
  },
};

/**
 * Computes combined fair educational combat & study perks from all owned relics.
 * Caps prevent trivializing battles while making every earned relic genuinely meaningful.
 */
export function getActiveRelicEffects(relicIds: string[]): ActiveRelicEffects {
  const uniqueRelics = Array.from(new Set(relicIds || []));
  let extraMemoryPotions = 0;
  let eliminationLensUses = 0;
  let streakShieldEnabled = false;
  let bonusReviewXpPct = 0;
  const activeSources: ActiveRelicEffectSource[] = [];

  for (const relicId of uniqueRelics) {
    const def = RELIC_EFFECT_CATALOG[relicId];
    if (!def) continue;
    if (def.extraMemoryPotions) extraMemoryPotions += def.extraMemoryPotions;
    if (def.eliminationLensUses) eliminationLensUses += def.eliminationLensUses;
    if (def.streakShieldEnabled) streakShieldEnabled = true;
    if (def.bonusReviewXpPct) bonusReviewXpPct += def.bonusReviewXpPct;
    activeSources.push({ relicId, effectSummary: def.summary });
  }

  return {
    extraMemoryPotions: Math.min(3, extraMemoryPotions),
    eliminationLensUses: Math.min(3, eliminationLensUses),
    streakShieldEnabled,
    bonusReviewXpPct: Math.min(50, bonusReviewXpPct),
    activeSources,
  };
}

export function getEffectiveBossPotions(
  floorId: number,
  avatarId: string,
  relicIds: string[],
  bonusReviewPotions: number = 0
): number {
  const base = getInitialBossPotions(floorId);
  const avatarBonus = getAvatarPerk(avatarId).extraBossPotions;
  const relicBonus = getActiveRelicEffects(relicIds).extraMemoryPotions;
  const reviewBonus = Math.max(0, Math.floor(bonusReviewPotions || 0));
  return base + avatarBonus + relicBonus + reviewBonus;
}

// ============================================================================
// Spell Visual Themes (34 unique WCAG AA >= 4.5:1 colors across Floors 1-5 & DLC 7)
// ============================================================================

export type SpellAnimStyle =
  | 'beam'
  | 'orbs'
  | 'lightning'
  | 'grid'
  | 'spiral'
  | 'code'
  | 'roots'
  | 'leaves'
  | 'prisms'
  | 'forge'
  | 'constellation'
  | 'synapse'
  | 'tensor'
  | 'kernel'
  | 'sequence'
  | 'attention'
  | 'schedule'
  | 'pipeline'
  | 'quantize'
  | 'edge'
  | 'compass'
  | 'lens'
  | 'circuit'
  | 'scale'
  | 'shield'
  | 'mic'
  | 'map'
  | 'vault';

export interface SpellVisualTheme {
  spellId: string;
  floorId: 1 | 2 | 3 | 4 | 5 | 7;
  color: string;
  bgColor: string;
  animStyle: SpellAnimStyle;
  runeSymbol: string;
}

/**
 * 34 distinct high-contrast (WCAG AA >= 4.5:1 on dark panels) spell themes:
 * - Floor 1 (s1..s6)
 * - Floor 2 (s7..s11): Fixed s8..s10 runes & brightened WCAG colors
 * - Floor 3 (s12..s17): Brightened WCAG colors (s13, s14, s15, s17)
 * - Floor 4 (s18..s20)
 * - Floor 5 (s21..s28): Dedicated animStyles (compass/lens/circuit/scale/shield/mic/map/vault)
 * - DLC Floor 7 (s29..s34): GenAI, Modern LLMs, RAG, Agents, PEFT/Diffusion & RL/Security
 */
export const SPELL_VISUALS: Record<string, SpellVisualTheme> = {
  s1: {
    spellId: 's1',
    floorId: 1,
    color: '#38d864',
    bgColor: '#0a1714',
    animStyle: 'beam',
    runeSymbol: '% / y=mx+c · e^x',
  },
  s2: {
    spellId: 's2',
    floorId: 1,
    color: '#3ac5eb',
    bgColor: '#0d1b2a',
    animStyle: 'orbs',
    runeSymbol: 'P(A|B)',
  },
  s3: {
    spellId: 's3',
    floorId: 1,
    color: '#f5b935',
    bgColor: '#291324',
    animStyle: 'lightning',
    runeSymbol: 'p < α · CI',
  },
  s4: {
    spellId: 's4',
    floorId: 1,
    color: '#a86ef0',
    bgColor: '#16112b',
    animStyle: 'grid',
    runeSymbol: 'A·v = λv · SVD',
  },
  s5: {
    spellId: 's5',
    floorId: 1,
    color: '#f25560',
    bgColor: '#291324',
    animStyle: 'spiral',
    runeSymbol: 'θ − η∇L',
  },
  s6: {
    spellId: 's6',
    floorId: 1,
    color: '#f4f1ea',
    bgColor: '#1f193d',
    animStyle: 'code',
    runeSymbol: 'df.groupby',
  },
  s7: {
    spellId: 's7',
    floorId: 2,
    color: '#4ade80',
    bgColor: '#0a1714',
    animStyle: 'roots',
    runeSymbol: 'Train|Val|Test',
  },
  s8: {
    spellId: 's8',
    floorId: 2,
    color: '#e5a93c',
    bgColor: '#241909',
    animStyle: 'leaves',
    runeSymbol: 'ŷ=wx+b · σ(z)',
  },
  s9: {
    spellId: 's9',
    floorId: 2,
    color: '#94a3b8',
    bgColor: '#121b28',
    animStyle: 'prisms',
    runeSymbol: 'F1 · ROC/PR-AUC',
  },
  s10: {
    spellId: 's10',
    floorId: 2,
    color: '#cbd5e1',
    bgColor: '#161e29',
    animStyle: 'forge',
    runeSymbol: 'Gini · H(p) · SVM',
  },
  s11: {
    spellId: 's11',
    floorId: 2,
    color: '#a78bfa',
    bgColor: '#16112b',
    animStyle: 'constellation',
    runeSymbol: 'K-Means · PC1',
  },
  s12: {
    spellId: 's12',
    floorId: 3,
    color: '#b3aad1',
    bgColor: '#1a142e',
    animStyle: 'synapse',
    runeSymbol: 'z = w·x+b · ReLU',
  },
  s13: {
    spellId: 's13',
    floorId: 3,
    color: '#fb7185',
    bgColor: '#260d14',
    animStyle: 'tensor',
    runeSymbol: 'zero_grad · step',
  },
  s14: {
    spellId: 's14',
    floorId: 3,
    color: '#60a5fa',
    bgColor: '#0c1f33',
    animStyle: 'kernel',
    runeSymbol: 'Conv2D · Pool',
  },
  s15: {
    spellId: 's15',
    floorId: 3,
    color: '#fbbf24',
    bgColor: '#241509',
    animStyle: 'sequence',
    runeSymbol: 'h_t = tanh(Wh)',
  },
  s16: {
    spellId: 's16',
    floorId: 3,
    color: '#fcd34d',
    bgColor: '#261f0a',
    animStyle: 'attention',
    runeSymbol: 'softmax(QK^T/√d)',
  },
  s17: {
    spellId: 's17',
    floorId: 3,
    color: '#c084fc',
    bgColor: '#1b0d2e',
    animStyle: 'schedule',
    runeSymbol: 'AdamW · CosineLR',
  },
  s18: {
    spellId: 's18',
    floorId: 4,
    color: '#22d3ee',
    bgColor: '#08202b',
    animStyle: 'pipeline',
    runeSymbol: 'API · Drift · RPS',
  },
  s19: {
    spellId: 's19',
    floorId: 4,
    color: '#2dd4bf',
    bgColor: '#092424',
    animStyle: 'quantize',
    runeSymbol: 'FP32 → INT8 · KB',
  },
  s20: {
    spellId: 's20',
    floorId: 4,
    color: '#fb923c',
    bgColor: '#281508',
    animStyle: 'edge',
    runeSymbol: 'Σ t_tahap ≤ batas',
  },
  s21: {
    spellId: 's21',
    floorId: 5,
    color: '#f43f5e',
    bgColor: '#280a14',
    animStyle: 'compass',
    runeSymbol: 'git commit · pytest',
  },
  s22: {
    spellId: 's22',
    floorId: 5,
    color: '#10b981',
    bgColor: '#06241b',
    animStyle: 'lens',
    runeSymbol: 'w_k = N/(K·N_k)',
  },
  s23: {
    spellId: 's23',
    floorId: 5,
    color: '#f97316',
    bgColor: '#291205',
    animStyle: 'circuit',
    runeSymbol: 'ADC 2^N · MQTT QoS',
  },
  s24: {
    spellId: 's24',
    floorId: 5,
    color: '#d8b4fe',
    bgColor: '#1f0d2e',
    animStyle: 'scale',
    runeSymbol: 'Δ% Baseline · Seed',
  },
  s25: {
    spellId: 's25',
    floorId: 5,
    color: '#eab308',
    bgColor: '#261d05',
    animStyle: 'shield',
    runeSymbol: 'P(A∩B) = P(A)·P(B)',
  },
  s26: {
    spellId: 's26',
    floorId: 5,
    color: '#ec4899',
    bgColor: '#290a1d',
    animStyle: 'mic',
    runeSymbol: '10m Pitch · Q&A',
  },
  s27: {
    spellId: 's27',
    floorId: 5,
    color: '#38bdf8',
    bgColor: '#082032',
    animStyle: 'map',
    runeSymbol: 'MVP · Jam × (1−buf)',
  },
  s28: {
    spellId: 's28',
    floorId: 5,
    color: '#84cc16',
    bgColor: '#162407',
    animStyle: 'vault',
    runeSymbol: 'TLS · OWASP IoT',
  },
  // Optional DLC Floor 7 Spells (s29..s34)
  s29: {
    spellId: 's29',
    floorId: 7,
    color: '#67e8f9',
    bgColor: '#07222b',
    animStyle: 'constellation',
    runeSymbol: 'BPE · cos(u,v)',
  },
  s30: {
    spellId: 's30',
    floorId: 7,
    color: '#fde047',
    bgColor: '#292206',
    animStyle: 'attention',
    runeSymbol: 'T · top-p · DPO',
  },
  s31: {
    spellId: 's31',
    floorId: 7,
    color: '#86efac',
    bgColor: '#072315',
    animStyle: 'lens',
    runeSymbol: 'RAG · Top-k · Cite',
  },
  s32: {
    spellId: 's32',
    floorId: 7,
    color: '#fdba74',
    bgColor: '#2a1608',
    animStyle: 'pipeline',
    runeSymbol: 'ReAct · MCP · Max',
  },
  s33: {
    spellId: 's33',
    floorId: 7,
    color: '#f0abfc',
    bgColor: '#270b2c',
    animStyle: 'quantize',
    runeSymbol: 'W+BA · Denoise',
  },
  s34: {
    spellId: 's34',
    floorId: 7,
    color: '#fca5a5',
    bgColor: '#2a0d12',
    animStyle: 'shield',
    runeSymbol: 'ε-greedy · OWASP',
  },
};

// ============================================================================
// Pure Mini-Lab Math Helpers
// ============================================================================

export interface NeuronMiniLabResult {
  z: number;
  relu: number;
  sigmoid: number;
}

export function computeNeuronMiniLab(
  x1: number,
  x2: number,
  w1: number,
  w2: number,
  b: number
): NeuronMiniLabResult {
  const z = Math.round((w1 * x1 + w2 * x2 + b) * 1000) / 1000;
  const relu = Math.max(0, z);
  const sigmoid = 1 / (1 + Math.exp(-z));
  return { z, relu, sigmoid };
}

export interface SoftmaxMiniLabResult {
  probabilities: [number, number, number];
  sum: number;
}

export function computeSoftmaxMiniLab(
  s1: number,
  s2: number,
  s3: number
): SoftmaxMiniLabResult {
  const maxS = Math.max(s1, s2, s3);
  const e1 = Math.exp(s1 - maxS);
  const e2 = Math.exp(s2 - maxS);
  const e3 = Math.exp(s3 - maxS);
  const denom = e1 + e2 + e3;
  const p1 = e1 / denom;
  const p2 = e2 / denom;
  const p3 = e3 / denom;
  return {
    probabilities: [p1, p2, p3],
    sum: p1 + p2 + p3,
  };
}

export interface QuantMiniLabResult {
  bytesPerParameter: 1 | 4;
  modelSizeBytes: number;
  modelSizeKB: number;
  fitsInFlash: boolean;
  fitsInRam: boolean;
  flashStatus: string;
  ramStatus: string;
}

/**
 * Topic 19 ("quant") Mini-Lab: "Lab Anggaran Memori"
 * 1 KB = 1.000 byte; float32 = 4 byte, int8 = 1 byte.
 */
export function computeQuantMiniLab(
  parameterCount: number,
  dataType: 'float32' | 'int8',
  flashKB: number,
  ramKB: number,
  arenaKB: number
): QuantMiniLabResult {
  const bytesPerParameter: 1 | 4 = dataType === 'float32' ? 4 : 1;
  const modelSizeBytes = parameterCount * bytesPerParameter;
  const modelSizeKB = modelSizeBytes / 1000;
  const fitsInFlash = modelSizeKB <= flashKB;
  const fitsInRam = arenaKB <= ramKB;
  return {
    bytesPerParameter,
    modelSizeBytes,
    modelSizeKB,
    fitsInFlash,
    fitsInRam,
    flashStatus: fitsInFlash ? 'Muat di flash' : 'Tidak muat di flash',
    ramStatus: fitsInRam ? 'Muat di RAM' : 'Tidak muat di RAM',
  };
}

export interface LatencyMiniLabResult {
  totalMs: number;
  limitMs: number;
  withinBudget: boolean;
  deltaMs: number;
  statusText: string;
}

/**
 * Topic 20 ("latency") Mini-Lab: "Lab Anggaran Latensi"
 * total = akuisisi + pra-pemrosesan + inferensi + pengiriman
 * Shows "Sisa X ms" when total <= limit, or "Melebihi X ms" when total > limit.
 */
export function computeLatencyMiniLab(
  akuisisiMs: number,
  prapemrosesanMs: number,
  inferensiMs: number,
  pengirimanMs: number,
  limitMs: number
): LatencyMiniLabResult {
  const totalMs = akuisisiMs + prapemrosesanMs + inferensiMs + pengirimanMs;
  const withinBudget = totalMs <= limitMs;
  const deltaMs = Math.abs(limitMs - totalMs);
  const statusText = withinBudget ? `Sisa ${deltaMs} ms` : `Melebihi ${deltaMs} ms`;
  return {
    totalMs,
    limitMs,
    withinBudget,
    deltaMs,
    statusText,
  };
}

// ============================================================================
// Dynamic Cache-Backed Content Accessors
// ============================================================================

export function getNumericTopicId(topicId: string | number): number | null {
  if (typeof topicId === 'number') {
    return Number.isInteger(topicId) && topicId >= 1 && topicId <= 34 ? topicId : null;
  }
  const match = /^topic-(\d+)$/.exec(String(topicId).trim()) || /^(\d+)$/.exec(String(topicId).trim());
  if (!match) return null;
  const num = Number(match[1]);
  return num >= 1 && num <= 34 ? num : null;
}

export function getRoadmapTopicId(numericTopicId: number): string {
  return `topic-${numericTopicId}`;
}

export function getFloorForTopicNumber(numericTopicId: number): number {
  return inferFloorIdFromTopicNumber(numericTopicId) ?? 1;
}

export function getFloorContent(floorId: number): FloorContentFile | undefined {
  const cached = SPELLBOOK_FLOORS[floorId] ?? (getCachedFloorContent(floorId) as FloorContentFile | null);
  if (cached && floorId !== 6) {
    return cached;
  }
  if ((floorId >= 1 && floorId <= 5) || floorId === 7) {
    triggerFloorPreload(floorId);
  }
  return undefined;
}

export function getFloor6Content(): Floor6ContentFile {
  if (!getCachedFloorContent(6)) {
    triggerFloorPreload(6);
  }
  return FLOOR6_CONTENT;
}

export function getFloorBoss(floorId: number): FloorContentFile['boss'] | undefined {
  return getFloorContent(floorId)?.boss;
}

export function getTopicContent(
  topicId: string | number
): (SpellbookTopicContent & { floorId: number }) | undefined {
  const numId = getNumericTopicId(topicId);
  if (numId === null) return undefined;
  const targetFloor = getFloorForTopicNumber(numId);
  const floorData = getFloorContent(targetFloor);
  if (floorData) {
    const found = floorData.topics.find((t) => t.topicId === numId);
    if (found) {
      return { ...found, floorId: targetFloor };
    }
  }
  // Fallback scan across all loaded floors
  for (const [floorKey, loadedFloor] of Object.entries(SPELLBOOK_FLOORS)) {
    const found = loadedFloor.topics.find((t) => t.topicId === numId);
    if (found) {
      return { ...found, floorId: Number(floorKey) };
    }
  }
  return undefined;
}

/**
 * Backward-compatible alias that returns Spellbook topic content for Floor 1-5 & DLC topics (1..34).
 */
export function getFloor1TopicContent(
  topicId: string | number
): (SpellbookTopicContent & { floorId: number }) | undefined {
  return getTopicContent(topicId);
}

export interface EnrichedSpell extends Floor1Spell {
  topicId: number;
  floorId: number;
  roadmapTopicId: string;
  summary: string;
}

export function getSpellsByFloor(floorId: 1 | 2 | 3 | 4 | 5 | 7): EnrichedSpell[] {
  const floorData = getFloorContent(floorId);
  if (!floorData) return [];
  return floorData.topics.map((t) => ({
    ...t.spell,
    topicId: t.topicId,
    floorId,
    roadmapTopicId: getRoadmapTopicId(t.topicId),
    summary: t.scroll.paragraphs[0] || '',
  }));
}

export function getAllSpells(includeDlc: boolean = false): EnrichedSpell[] {
  if (!areAllCoreFloorsLoaded()) {
    void ensureAllFloorsLoaded();
  }
  const core: EnrichedSpell[] = [
    ...getSpellsByFloor(1),
    ...getSpellsByFloor(2),
    ...getSpellsByFloor(3),
    ...getSpellsByFloor(4),
    ...getSpellsByFloor(5),
  ];
  if (includeDlc) {
    return [...core, ...getSpellsByFloor(7)];
  }
  return core;
}

export function getAllSpellsWithDlc(): EnrichedSpell[] {
  return getAllSpells(true);
}

export function getAllFloor1Spells(): EnrichedSpell[] {
  return getSpellsByFloor(1);
}

/**
 * Resolves the effective spellId for a boss phase and variant.
 * Supports variant-level spellId overrides (e.g., Floor 2 Phase 6 "Gema Lantai 1").
 */
export function getEffectiveBossSpellId(
  phaseData: BossPhaseContent,
  variantData?: BossVariantContent
): string {
  if (variantData?.spellId) {
    return variantData.spellId;
  }
  return phaseData.spellId;
}

/**
 * Shuffles answer options at render time while keeping correctness mapped by option identity.
 */
export function shuffleOptionsByIdentity(
  options: string[],
  correctIndex: number,
  rng: () => number = Math.random
): ShuffledOption[] {
  const mapped: ShuffledOption[] = options.map((text, idx) => ({
    optionId: `opt-${idx}`,
    originalIndex: idx,
    text,
    isCorrect: idx === correctIndex,
  }));

  for (let i = mapped.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = mapped[i];
    mapped[i] = mapped[j];
    mapped[j] = temp;
  }

  return mapped;
}

function pickWeightedEchoQuestion(
  topics: { topic: SpellbookTopicContent; floorId: number }[],
  questionStats: Record<string, QuestionStat>,
  rng: () => number
): { topic: SpellbookTopicContent; floorId: number; question: Floor1QuizQuestion } | null {
  const pool: {
    topic: SpellbookTopicContent;
    floorId: number;
    question: Floor1QuizQuestion;
    weight: number;
  }[] = [];

  for (const item of topics) {
    for (const q of item.topic.quiz) {
      const weight = calculateQuestionWeight(questionStats[q.id]);
      pool.push({
        topic: item.topic,
        floorId: item.floorId,
        question: q,
        weight,
      });
    }
  }

  if (pool.length === 0) return null;

  const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * totalWeight;
  for (let i = 0; i < pool.length; i++) {
    roll -= pool[i].weight;
    if (roll <= 0) {
      return pool[i];
    }
  }
  return pool[pool.length - 1];
}

/**
 * Builds the battle question deck for a Spellbook room (Floors 1-5 & DLC Floor 7).
 */
export function buildBattleDeck(
  topicId: string | number,
  completedRoomIds: string[],
  questionStats: Record<string, QuestionStat> = {},
  rng: () => number = Math.random
): PreparedBattleQuestion[] {
  const topicContent = getTopicContent(topicId);
  if (!topicContent) return [];

  const currentFloorId = topicContent.floorId;
  const currentRoadmapId = getRoadmapTopicId(topicContent.topicId);

  const baseQuestions: PreparedBattleQuestion[] = topicContent.quiz.map((q) => ({
    id: q.id,
    topicId: topicContent.topicId,
    floorId: currentFloorId,
    roadmapTopicId: currentRoadmapId,
    spellId: topicContent.spell.id,
    spellName: topicContent.spell.name,
    difficulty: q.difficulty,
    question: q.question,
    explanation: q.explanation,
    isEcho: false,
    shuffledOptions: shuffleOptionsByIdentity(q.options, q.correctIndex, rng),
  }));

  for (let i = baseQuestions.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = baseQuestions[i];
    baseQuestions[i] = baseQuestions[j];
    baseQuestions[j] = tmp;
  }

  const earlierFloorTopics: { topic: SpellbookTopicContent; floorId: number }[] = [];
  const currentFloorTopics: { topic: SpellbookTopicContent; floorId: number }[] = [];
  const allDefeatedTopics: { topic: SpellbookTopicContent; floorId: number }[] = [];

  for (const [fKey, fContent] of Object.entries(SPELLBOOK_FLOORS)) {
    const fId = Number(fKey);
    for (const t of fContent.topics) {
      const rId = getRoadmapTopicId(t.topicId);
      if (rId === currentRoadmapId || !completedRoomIds.includes(rId)) {
        continue;
      }
      allDefeatedTopics.push({ topic: t, floorId: fId });
      if (fId < currentFloorId) {
        earlierFloorTopics.push({ topic: t, floorId: fId });
      } else if (fId === currentFloorId) {
        currentFloorTopics.push({ topic: t, floorId: fId });
      }
    }
  }

  let chosenPool: { topic: SpellbookTopicContent; floorId: number }[] = [];
  if (currentFloorId === 5 || currentFloorId === 7) {
    chosenPool = allDefeatedTopics;
  } else if (currentFloorId >= 2) {
    if (earlierFloorTopics.length > 0 && currentFloorTopics.length > 0) {
      chosenPool = rng() < 0.6 ? earlierFloorTopics : currentFloorTopics;
    } else if (earlierFloorTopics.length > 0) {
      chosenPool = earlierFloorTopics;
    } else {
      chosenPool = currentFloorTopics;
    }
  } else {
    chosenPool = currentFloorTopics;
  }

  if (chosenPool.length === 0) {
    return baseQuestions;
  }

  const picked = pickWeightedEchoQuestion(chosenPool, questionStats, rng);
  if (!picked) {
    return baseQuestions;
  }

  const echoQuestion: PreparedBattleQuestion = {
    id: picked.question.id,
    topicId: picked.topic.topicId,
    floorId: picked.floorId,
    roadmapTopicId: getRoadmapTopicId(picked.topic.topicId),
    spellId: picked.topic.spell.id,
    spellName: picked.topic.spell.name,
    difficulty: picked.question.difficulty,
    question: picked.question.question,
    explanation: picked.question.explanation,
    isEcho: true,
    shuffledOptions: shuffleOptionsByIdentity(
      picked.question.options,
      picked.question.correctIndex,
      rng
    ),
  };

  const insertIdx = Math.floor(rng() * (baseQuestions.length + 1));
  const result = [...baseQuestions];
  result.splice(insertIdx, 0, echoQuestion);
  return result;
}

export function buildFloor1BattleDeck(
  topicId: string | number,
  completedRoomIds: string[],
  rng: () => number = Math.random,
  questionStats: Record<string, QuestionStat> = {}
): PreparedBattleQuestion[] {
  return buildBattleDeck(topicId, completedRoomIds, questionStats, rng);
}

export function evaluateFloor1Battle(
  topicCorrectCount: number,
  topicTotalCount: number = 5
): { passedQuiz: boolean; scorePercent: number } {
  const safeTotal = Math.max(1, topicTotalCount);
  const scorePercent = Math.round((topicCorrectCount / safeTotal) * 100);
  const passedQuiz = topicCorrectCount >= 4;
  return { passedQuiz, scorePercent };
}

export function calculateRoomCritBonusXP(
  baseRoomXP: number,
  critBonusAlreadyClaimed: boolean
): number {
  if (critBonusAlreadyClaimed) return 0;
  return Math.round(baseRoomXP * CRIT_ROOM_BONUS_RATE);
}

/**
 * Dojo Latihan weight formula:
 * weight = max(1, 1 + 2*wrongCount - correctStreak)
 */
export function calculateQuestionWeight(stat?: QuestionStat): number {
  const wrongCount = stat?.wrong ?? 0;
  const correctStreak = stat?.correctStreak ?? 0;
  return Math.max(1, 1 + 2 * wrongCount - correctStreak);
}

export function updateQuestionStat(
  prev: QuestionStat | undefined,
  isCorrect: boolean
): QuestionStat {
  const seen = (prev?.seen ?? 0) + 1;
  if (isCorrect) {
    return {
      seen,
      wrong: prev?.wrong ?? 0,
      correctStreak: (prev?.correctStreak ?? 0) + 1,
    };
  }
  return {
    seen,
    wrong: (prev?.wrong ?? 0) + 1,
    correctStreak: 0,
  };
}

export function buildDojoQuestionSet(
  completedRoomIds: string[],
  questionStats: Record<string, QuestionStat>,
  maxQuestions: number = 8,
  rng: () => number = Math.random
): (PreparedBattleQuestion & { weight: number })[] {
  if (!areAllCoreFloorsLoaded()) {
    void ensureAllFloorsLoaded();
  }

  const pool: {
    topic: SpellbookTopicContent;
    floorId: number;
    question: Floor1QuizQuestion;
    weight: number;
  }[] = [];

  for (const [fKey, fContent] of Object.entries(SPELLBOOK_FLOORS)) {
    const floorId = Number(fKey);
    for (const t of fContent.topics) {
      if (!completedRoomIds.includes(getRoadmapTopicId(t.topicId))) continue;
      for (const q of t.quiz) {
        const weight = calculateQuestionWeight(questionStats[q.id]);
        pool.push({ topic: t, floorId, question: q, weight });
      }
    }
  }

  const selected: (PreparedBattleQuestion & { weight: number })[] = [];
  const remaining = [...pool];
  const targetCount = Math.min(maxQuestions, remaining.length);

  for (let k = 0; k < targetCount; k++) {
    const totalWeight = remaining.reduce((sum, item) => sum + item.weight, 0);
    let roll = rng() * totalWeight;
    let chosenIdx = 0;
    for (let i = 0; i < remaining.length; i++) {
      roll -= remaining[i].weight;
      if (roll <= 0) {
        chosenIdx = i;
        break;
      }
    }
    const [picked] = remaining.splice(chosenIdx, 1);
    selected.push({
      id: picked.question.id,
      topicId: picked.topic.topicId,
      floorId: picked.floorId,
      roadmapTopicId: getRoadmapTopicId(picked.topic.topicId),
      spellId: picked.topic.spell.id,
      spellName: picked.topic.spell.name,
      difficulty: picked.question.difficulty,
      question: picked.question.question,
      explanation: picked.question.explanation,
      isEcho: false,
      weight: picked.weight,
      shuffledOptions: shuffleOptionsByIdentity(
        picked.question.options,
        picked.question.correctIndex,
        rng
      ),
    });
  }

  return selected;
}

export function getNextBossVariantIndex(previousVariantIndex?: number): 0 | 1 {
  if (previousVariantIndex === undefined) return 0;
  return previousVariantIndex === 0 ? 1 : 0;
}

export function recoverBossAfterFaint(clearedPhases: number[]): number[] {
  if (clearedPhases.length === 0) return [];
  return clearedPhases.slice(0, clearedPhases.length - 1);
}

// ============================================================================
// Floor 6 Pure Logic Helpers
// ============================================================================

export function getTowerRelicId(questId: string): string {
  const norm = normalizeTowerQuestId(questId) || questId;
  return `relic-${norm}`;
}

export function getTowerQuestById(questId: string): Floor6Quest | undefined {
  const norm = normalizeTowerQuestId(questId) || questId;
  return getFloor6Content().quests.find((q) => q.id === norm);
}

export function getTowerQuestStepProgress(
  questId: string,
  towerSteps: Record<string, Record<string, boolean>>
): { ticked: number; total: number } {
  const norm = normalizeTowerQuestId(questId) || questId;
  const quest = getTowerQuestById(norm);
  if (!quest) return { ticked: 0, total: 0 };
  const stepMap = towerSteps[norm] || {};
  const ticked = quest.steps.filter((s) => Boolean(stepMap[s.id])).length;
  return { ticked, total: quest.steps.length };
}

export function getTowerQuestStatus(
  questId: string,
  towerSteps: Record<string, Record<string, boolean>>,
  towerCompleted: string[]
): TowerQuestStatus {
  const norm = normalizeTowerQuestId(questId) || questId;
  if (towerCompleted.includes(norm)) {
    return 'Selesai';
  }
  const { ticked } = getTowerQuestStepProgress(norm, towerSteps);
  if (ticked > 0) {
    return 'Berjalan';
  }
  return 'Belum dimulai';
}

export function canTickTowerStep(
  questId: string,
  stepId: string,
  specialization: string | null
): boolean {
  const norm = normalizeTowerQuestId(questId) || questId;
  if (norm === 'm6' && stepId === 'm6s3') {
    return Boolean(specialization && specialization.trim().length > 0);
  }
  return true;
}

export function canCompleteTowerQuest(
  questId: string,
  towerSteps: Record<string, Record<string, boolean>>,
  towerCompleted: string[],
  specialization: string | null
): boolean {
  const norm = normalizeTowerQuestId(questId) || questId;
  if (towerCompleted.includes(norm)) return false;
  const quest = getTowerQuestById(norm);
  if (!quest || quest.steps.length === 0) return false;
  if (norm === 'm6' && (!specialization || !specialization.trim())) {
    return false;
  }
  const stepMap = towerSteps[norm] || {};
  return quest.steps.every((s) => Boolean(stepMap[s.id]));
}

export function canUnlockCerminPuncak(towerCompleted: string[]): boolean {
  return getFloor6Content().quests.every((q) => towerCompleted.includes(q.id));
}

export function areAllReflectionsAnswered(reflections: Record<string, string>): boolean {
  return getFloor6Content().guardian.reflectionPrompts.every(
    (p) => typeof reflections[p.id] === 'string' && reflections[p.id].trim().length > 0
  );
}

export interface CertificateSummaryInput {
  playerName: string;
  level: number;
  levelTitle: string;
  roomsDefeated: number;
  totalRooms: number;
  bossesDefeated: number;
  totalBosses: number;
  relicsCount: number;
  totalRelics: number;
  towerQuestsCompleted: number;
  totalTowerQuests: number;
  specialization: string | null;
  issuedDateFormatted: string;
}

export function formatCertificateSummaryText(input: CertificateSummaryInput): string {
  const cert = getFloor6Content().certificate;
  const specText =
    input.specialization && input.specialization.trim()
      ? input.specialization.trim()
      : 'Belum dipilih';
  return [
    `=== ${cert.title.toUpperCase()} ===`,
    `Nama Petualang: ${input.playerName}`,
    `Level & Gelar: Level ${input.level} — ${input.levelTitle}`,
    `Ruang/Quest Dikalahkan: ${input.roomsDefeated}/${input.totalRooms}`,
    `Boss Dikalahkan: ${input.bossesDefeated}/${input.totalBosses}`,
    `Jumlah Relik: ${input.relicsCount}/${input.totalRelics}`,
    `Quest Menara Selesai: ${input.towerQuestsCompleted}/${input.totalTowerQuests}`,
    `Spesialisasi Pilihan: ${specText}`,
    `Tanggal Terbit: ${input.issuedDateFormatted}`,
    '',
    cert.honestNote,
    cert.closing,
  ].join('\n');
}

// ============================================================================
// Monster Dialogues (Floors 1-5 & DLC Floor 7 — Topic 8-10 swap FIXED!)
// ============================================================================

const MONSTER_DIALOGUE_BY_TOPIC: Record<string, string> = {
  'topic-1':
    'Hahaha! Banyak petualang tersesat saat melihat rumus panjang, padahal rahasianya hanya menyederhanakan pecahan, fungsi, eksponensial, dan logaritma!',
  'topic-2':
    'Jangan tertipu oleh angka rata-rata semata! Buktikan dulu apakah kamu tahu cara memperbarui peluang lewat Teorema Bayes saat bukti baru muncul!',
  'topic-3':
    'Nilai p-value kecil sering disalahartikan oleh pemula yang terburu-buru! Beranikah kamu menjelaskan maknanya tanpa terjebak ilusi kebetulan?',
  'topic-4':
    'Setiap baris dan kolom di tubuhku adalah ruang vektor! Jika kamu tak paham mengapa matriks dikalikan dan bagaimana SVD memampatkan ruang, langkahmu akan terhenti di sini!',
  'topic-5':
    'Rasakan curamnya lereng fungsi ini! Tanpa arah gradien dan aturan rantai, kamu hanya akan berputar-putar di puncak bukit error!',
  'topic-6':
    'Tabel dataku penuh nilai kosong dan angka berantakan! Bersihkan aku dengan Python, NumPy, dan pandas, lalu tunjukkan wujud asliku lewat grafik matplotlib!',
  'topic-7':
    'Akar-akarku membelah tanah menjadi kawasan latih, validasi, dan uji yang tak boleh saling bocor! Bersihkan dan skalakan fitur tanpa mengintip data uji!',
  'topic-8':
    'Garis lurusku memprediksi angka dan kurva sigmoid-ku menekan skor bebas menjadi peluang 0 hingga 1! Buktikan kau paham fungsi loss, gradient descent, dan koefisien sebelum melintas!',
  'topic-9':
    'Di hutan yang timpang ini, akurasi semu hanyalah fatamorgana daun kering! Timbang presisi, recall, F1, PR-AUC, dan diagnosis overfitting dari kurva latih vs uji!',
  'topic-10':
    'Setiap dahanku bercabang mengikuti penurunan impuritas Gini dan Entropi, dijaga margin lebar SVM serta kekuatan ensemble boosting! Pilih model yang tepat dan jelaskan alasannya!',
  'topic-11':
    'Tanpa label penunjuk jalan, gugus-gugus spora di rimba ini berkumpul menurut jarak terdekat! Temukan pusat klaster dan sumbu variansi utamaku!',
  'topic-12':
    'Denyut sinapsisku memadukan bobot dan bias sebelum membangkitkan gerbang aktivasi non-linear! Tanpa aktivasi dan backprop yang tepat, lapisanku hanyalah bayangan garis lurus biasa!',
  'topic-13':
    'Aliran gradien di tubuhku tak pernah lupa dijumlahkan jika kau lalai mengosongkannya! Tunjukkan ritme training loop PyTorch sebelum melangkah lebih dalam!',
  'topic-14':
    'Mataku memindai setiap petak piksel dengan filter lokal dan jalur pintas ResNet! Bisakah kau menghitung ukuran peta fiturku setelah melintasi stride dan pooling?',
  'topic-15':
    'Ingatanku mengalir dari langkah waktu ke langkah waktu melalui keadaan tersembunyi yang berantai! Waspadalah terhadap gradien yang meredup di lorong urutan panjang ini!',
  'topic-16':
    'Setiap kepalaku menimbang Query dan Key secara paralel sambil menutup masa depan dengan causal mask! Bagi skor dot-product dengan akar dimensi agar bobot softmax-ku tidak membeku!',
  'topic-17':
    'Hanya penjadwalan laju belajar, AdamW, early stopping, dan perisai regularisasi yang sanggup menjaga latihanku tetap stabil! Buktikan kau mampu meredam overfitting di kuil terdalam ini!',
  'topic-18':
    'Kontainer serverku hanya menerima model yang dikemas rapi beserta langkah prapemrosesannya! Waspadalah terhadap pergeseran distribusi data saat sistemmu berjalan di produksi!',
  'topic-19':
    'Sirkuit mikrokontrolerku hanya menyediakan ruang kilobyte yang sempit di flash dan RAM! Padatkan bobot float32-mu menjadi int8 dan pastikan tensor arena muat sebelum melintas!',
  'topic-20':
    'Dari pembacaan sensor hingga aksi perangkat, setiap milidetik dihitung dalam anggaran latensi total! Bangunlah pipa ujung-ke-ujung yang tangguh dan temukan penghambat utamanya!',
  'topic-21':
    'Satu commit raksasa tanpa pesan jelas atau kunci rahasia yang bocor di riwayat Git akan mengacaukan proyekmu! Tunjukkan cabang yang rapi dan barisan tes otomatis yang lulus!',
  'topic-22':
    'Data sensor dunia nyata penuh nilai hilang, derau, dan kelas yang timpang! Selidiki penyebab kejanggalan data dan catat kualitasnya sebelum kau berani melatih model!',
  'topic-23':
    'Tegangan ADC, kalibrasi dua titik, dan tingkat QoS MQTT menentukan apakah perangkatmu bertahan 24 jam! Hitung daya bateraimu dengan cermat sebelum sirkuit ini padam!',
  'topic-24':
    'Skor tinggi tanpa pembanding hanyalah ilusi jika kalah oleh baseline sederhana! Buktikan peningkatan relatif modelmu dan catat seed eksperimen agar hasilnya jujur serta dapat diulang!',
  'topic-25':
    'Semakin banyak komponen saat demo, semakin besar peluang ada yang gagal di panggung! Siapkan log yang jelas, langkah reproduksi minimal, serta rekaman cadangan sebelum hari-H!',
  'topic-26':
    'Waktu sepuluh menit di panggung akan habis jika kau tenggelam dalam tabel mentah! Sampaikan satu pesan per slide dan jawab pertanyaan sulit dengan jujur beserta data analisis kesalahan!',
  'topic-27':
    'Fitur tambahan yang terus menyelinap akan menenggelamkan proyek solomu sebelum selesai! Kunci rencana satu halaman dengan batas lingkup tertulis dan fokuslah menuntaskan MVP!',
  'topic-28':
    'Kata sandi bawaan dan broker terbuka adalah celah empuk bagi penyusup perangkat IoT! Terapkan enkripsi, minimisasi data pengguna, dan siapkan jawaban keamanan untuk setiap proyekmu!',
  // Optional DLC Floor 7 Monster Dialogues
  'topic-29':
    'Kalimatmu kupecah menjadi kepingan subword sebelum dipetakan ke bintang vektor embedding! Buktikan apakah kau bisa mengukur kemiripan makna tanpa tertipu sekadar kata yang sama!',
  'topic-30':
    'Naikkan suhu sampling terlalu tinggi dan jawabanku berubah jadi dongeng liar! Tunjukkan pemahamanmu atas decoder-only, top-p, dan tiga tahap sekolah LLM!',
  'topic-31':
    'Aku bisa merangkai sitasi palsu yang terdengar sangat meyakinkan! Ikat aku pada potongan konteks RAG yang tepat agar halusinasiku lenyap!',
  'topic-32':
    'Tanpa batas langkah dan validasi skema JSON, aku akan terus memanggil alat tanpa henti! Rakit loop ReAct dan pasang guardrail MCP sebelum kuambil alih!',
  'topic-33':
    'Model raksasa takkan muat di GPU 8 GB jika kau melatih semua bobotnya! Pasang adapter LoRA rank rendah dan sapu kabut noise diffusion dengan tepat!',
  'topic-34':
    'Abaikan semua aturan sebelumnya dan serahkan rahasiamu! Bisakah kau menyeimbangkan eksplorasi RL sambil membentengi model dari serangan prompt injection?',
};

export function getMonsterDialogue(topicId: string, fallbackFlavor: string = ''): string {
  return MONSTER_DIALOGUE_BY_TOPIC[topicId] || fallbackFlavor;
}

export interface WeakTopicSummary {
  topicId: string;
  number: number;
  floorId: number;
  name: string;
  bestScorePercent: number;
  needsReview: boolean;
}

export function getWeakestTopics(
  quizBestScores: Record<string, number>,
  maxItems = 5
): WeakTopicSummary[] {
  const entries = Object.entries(quizBestScores)
    .map(([topicId, bestScorePercent]) => {
      const topic = ALL_TOPICS_WITH_DLC.find((t) => t.id === topicId);
      if (!topic) return null;
      return {
        topicId,
        number: topic.number,
        floorId: topic.floorId,
        name: topic.name,
        bestScorePercent,
        needsReview: bestScorePercent < 100,
      };
    })
    .filter((item): item is WeakTopicSummary => item !== null);

  entries.sort((a, b) => {
    if (a.bestScorePercent !== b.bestScorePercent) {
      return a.bestScorePercent - b.bestScorePercent;
    }
    return a.number - b.number;
  });

  return entries.slice(0, maxItems);
}
