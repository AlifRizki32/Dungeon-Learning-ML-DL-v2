import React, { useEffect, useMemo, useRef, useState } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { ALL_FLOORS_WITH_DLC, CORE_BOSS_IDS, FLOORS } from '../data/roadmap';
import {
  createDefaultBossProgressForFloor,
  useGameStore,
} from '../store/useGameStore';
import { BOSS_XP, isFloorUnlocked } from '../game/formulas';
import {
  MAX_HEARTS,
  SPELL_VISUALS,
  getActiveRelicEffects,
  getAllSpellsWithDlc,
  getAvatarPerk,
  getEffectiveBossPotions,
  getEffectiveBossSpellId,
  getFloorContent,
  getSpellsByFloor,
  getTotalBossPhases,
  shuffleOptionsByIdentity,
} from '../game/spellbookEngine';
import type { EnrichedSpell, ShuffledOption } from '../game/spellbookEngine';
import { useFloorsContentUpTo } from '../game/contentLoader';
import {
  AvatarSprite,
  MonsterSprite,
  PixelHeartSprite,
  PixelLensSprite,
  PixelPotionSprite,
  PixelSwordSprite,
  RelicSprite,
} from './PixelSprites';
import type { SpriteCombatState } from './PixelSprites';
import { useSound } from '../hooks/useSound';
import { useReducedMotion } from '../hooks/useReducedMotion';

const LazyInteractivePracticeWidget = React.lazy(() =>
  import('./InteractiveLabs').then((mod) => ({ default: mod.InteractivePracticeWidget }))
);

type SpellFloorTabId = 1 | 2 | 3 | 4 | 5 | 7;

const SEGMENT_PARTICLES = [
  { x: -45, y: -35, color: '#38d864' },
  { x: 45, y: -35, color: '#f5b935' },
  { x: -55, y: 20, color: '#3ac5eb' },
  { x: 55, y: 20, color: '#e83b47' },
  { x: 0, y: -50, color: '#f4f1ea' },
  { x: 0, y: 45, color: '#9b5de5' },
];

const WITHERING_LEAVES = [
  { x: '15%', delay: 0, color: '#f5b935' },
  { x: '30%', delay: 0.15, color: '#1d8a3d' },
  { x: '48%', delay: 0.05, color: '#a87312' },
  { x: '65%', delay: 0.22, color: '#38d864' },
  { x: '80%', delay: 0.1, color: '#f5b935' },
  { x: '90%', delay: 0.28, color: '#a87312' },
];

const HYDRA_HEAD_SPARKS = [
  { head: 1, label: 'Kepala 1 (Neuron)', x: '14%', delay: 0, color: '#b3aad1' },
  { head: 2, label: 'Kepala 2 (PyTorch)', x: '28%', delay: 0.12, color: '#fb7185' },
  { head: 3, label: 'Kepala 3 (Konvolusi)', x: '43%', delay: 0.24, color: '#60a5fa' },
  { head: 4, label: 'Kepala 4 (Urutan)', x: '57%', delay: 0.36, color: '#fbbf24' },
  { head: 5, label: 'Kepala 5 (Atensi)', x: '71%', delay: 0.48, color: '#fcd34d' },
  { head: 6, label: 'Kepala 6 (Latihan)', x: '85%', delay: 0.6, color: '#c084fc' },
];

const MECHA_CIRCUIT_TRACES = [
  { trace: 1, label: 'Jalur 1 (Pipeline)', delay: 0, color: '#0891b2' },
  { trace: 2, label: 'Jalur 2 (Kuantis)', delay: 0.12, color: '#2dd4bf' },
  { trace: 3, label: 'Jalur 3 (Edge IoT)', delay: 0.24, color: '#3ac5eb' },
  { trace: 4, label: 'Jalur 4 (Gema L2-3)', delay: 0.36, color: '#fb923c' },
  { trace: 5, label: 'Jalur 5 (Inti Daya)', delay: 0.48, color: '#f5b935' },
];

const MECHA_DEFEAT_SPARKS = [
  { x: '16%', y: -32, delay: 0, color: '#3ac5eb' },
  { x: '32%', y: -44, delay: 0.1, color: '#f5b935' },
  { x: '48%', y: -38, delay: 0.18, color: '#fb923c' },
  { x: '66%', y: -46, delay: 0.08, color: '#2dd4bf' },
  { x: '82%', y: -30, delay: 0.22, color: '#e83b47' },
];

const CLOCK_SHATTER_FRAGMENTS = [
  { x: '14%', y: -38, rotate: -35, delay: 0, color: '#e83b47' },
  { x: '26%', y: -52, rotate: 28, delay: 0.06, color: '#fb923c' },
  { x: '38%', y: -42, rotate: -48, delay: 0.12, color: '#f5b935' },
  { x: '50%', y: -56, rotate: 42, delay: 0.04, color: '#f4f1ea' },
  { x: '62%', y: -44, rotate: -25, delay: 0.15, color: '#fb923c' },
  { x: '74%', y: -50, rotate: 36, delay: 0.09, color: '#e83b47' },
  { x: '86%', y: -36, rotate: -40, delay: 0.18, color: '#f5b935' },
];

const MIRAGE_PRISM_SHARDS = [
  { x: '14%', y: -40, rotate: -30, delay: 0, color: '#22d3ee' },
  { x: '30%', y: -52, rotate: 24, delay: 0.08, color: '#f0abfc' },
  { x: '48%', y: -46, rotate: -42, delay: 0.14, color: '#f4f1ea' },
  { x: '66%', y: -54, rotate: 35, delay: 0.05, color: '#38d864' },
  { x: '84%', y: -38, rotate: -22, delay: 0.18, color: '#f5b935' },
];

function getDefaultSpellTabForFloor(floorId: number): SpellFloorTabId {
  if (floorId === 7) return 7;
  if (floorId === 5) return 5;
  if (floorId === 4) return 4;
  if (floorId === 3) return 3;
  if (floorId === 2) return 2;
  return 1;
}

export const BossModal: React.FC = () => {
  const selectedBossFloorId = useGameStore((s) => s.selectedBossFloorId);
  const defeatedBosses = useGameStore((s) => s.defeatedBosses);
  const completedRooms = useGameStore((s) => s.completedRooms);
  const spellsUnlocked = useGameStore((s) => s.spellsUnlocked);
  const relics = useGameStore((s) => s.relics);
  const reviewMemoryPotions = useGameStore((s) => s.reviewMemoryPotions);
  const bossProgressMap = useGameStore((s) => s.bossProgress);
  const avatarId = useGameStore((s) => s.avatarId);
  const playerName = useGameStore((s) => s.playerName);
  const closeBossBattle = useGameStore((s) => s.closeBossBattle);
  const defeatBoss = useGameStore((s) => s.defeatBoss);
  const useBossPotion = useGameStore((s) => s.useBossPotion);
  const advanceBossPhaseVariant = useGameStore((s) => s.advanceBossPhaseVariant);
  const completeBossPhase = useGameStore((s) => s.completeBossPhase);
  const faintBossFight = useGameStore((s) => s.faintBossFight);
  const selectFloor = useGameStore((s) => s.selectFloor);

  const reduceMotion = useReducedMotion();
  const {
    playBossAppear,
    playAttack,
    playDefeat,
    playClick,
    playCast,
    playFizzle,
    playPlayerHit,
    playBossSegmentBreak,
  } = useSound();

  const modalRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const activeTimersRef = useRef<number[]>([]);

  const scheduleTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      activeTimersRef.current = activeTimersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    activeTimersRef.current.push(id);
    return id;
  };

  const clearScheduledTimers = () => {
    for (const id of activeTimersRef.current) {
      window.clearTimeout(id);
    }
    activeTimersRef.current = [];
  };

  const floor = useMemo(
    () => ALL_FLOORS_WITH_DLC.find((f) => f.id === selectedBossFloorId),
    [selectedBossFloorId]
  );
  const floorId = floor?.id ?? 1;
  const alreadyDefeated = floor ? defeatedBosses.includes(floor.boss.id) : false;

  // Dynamically load ONLY content JSONs for floors 1..floorId (skips 755 KB lessons + higher floors!)
  const floorsContentLoaded = useFloorsContentUpTo(floorId);

  const floorSpellbookContent = useMemo(
    () => (floor ? getFloorContent(floor.id) : undefined),
    [floor, floorsContentLoaded]
  );
  const isSpellbookBoss = Boolean(
    floorSpellbookContent && floorSpellbookContent.boss.phases.length > 0
  );
  const isFloor2Boss = floor?.id === 2;
  const isFloor3Boss = floor?.id === 3;
  const isFloor4Boss = floor?.id === 4;
  const isFloor5Boss = floor?.id === 5;
  const isDlcBoss = floor?.id === 7;

  const totalSpellbookPhases = useMemo(
    () => getTotalBossPhases(floorId),
    [floorId, floorsContentLoaded]
  );

  // Canonical Boss & Relic names directly from roadmap.ts (single source of truth!)
  const bossDisplayName = floor?.boss.name || floorSpellbookContent?.boss.name || 'Bos Lantai';
  const bossRelicDisplayName = floor?.boss.relic.name || 'Relik Bos';

  const avatarPerk = useMemo(() => getAvatarPerk(avatarId), [avatarId]);
  const relicEffects = useMemo(() => getActiveRelicEffects(relics), [relics]);

  const currentFloorBossProgress =
    bossProgressMap[floorId] ?? createDefaultBossProgressForFloor(floorId);
  const totalAvailablePotions = currentFloorBossProgress.potions + reviewMemoryPotions;
  const effectiveMaxPotions = useMemo(
    () => getEffectiveBossPotions(floorId, avatarId, relics, reviewMemoryPotions),
    [floorId, avatarId, relics, reviewMemoryPotions]
  );

  // Shared Checklist & Victory State
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [challengeReady, setChallengeReady] = useState(false);
  const [bossDefeatedAnim, setBossDefeatedAnim] = useState(false);
  const [claimedBossXP, setClaimedBossXP] = useState<number | null>(null);
  const [bossSpriteState, setBossSpriteState] = useState<SpriteCombatState>('idle');
  const [shakeScreen, setShakeScreen] = useState(false);
  const [showIntroBanner, setShowIntroBanner] = useState(false);
  const [segmentBreakBurst, setSegmentBreakBurst] = useState(false);

  // Multi-Phase Spellbook Boss Fight State (Floors 1-5 & DLC Floor 7)
  const [hearts, setHearts] = useState(MAX_HEARTS);
  const [pendingFaint, setPendingFaint] = useState(false);
  const [isFainted, setIsFainted] = useState(false);
  const [phaseStep, setPhaseStep] = useState<'spell' | 'calc'>('spell');
  const [selectedSpellFloorTab, setSelectedSpellFloorTab] = useState<SpellFloorTabId>(1);
  const [formulaPeekActive, setFormulaPeekActive] = useState(false);
  const [freePeekUsedInBoss, setFreePeekUsedInBoss] = useState(false);
  const [deadlineClockTick, setDeadlineClockTick] = useState<
    '00:03' | '00:02' | '00:01' | '00:00!'
  >('00:03');
  const [wrongSpellIds, setWrongSpellIds] = useState<string[]>([]);
  const [spellFeedback, setSpellFeedback] = useState<{
    isCorrect: boolean;
    chosenSpellId: string;
    chosenSpellName: string;
    mismatchReason: string;
  } | null>(null);
  const [selectedCalcOptionId, setSelectedCalcOptionId] = useState<string | null>(null);
  const [calcFeedback, setCalcFeedback] = useState<{
    isCorrect: boolean;
    explanation: string;
  } | null>(null);
  const [interactiveAttemptKey, setInteractiveAttemptKey] = useState(0);

  // Active Relic: Lensa Eliminasi in Boss MCQ Phases
  const [lensUsesRemaining, setLensUsesRemaining] = useState(0);
  const [eliminatedCalcByKey, setEliminatedCalcByKey] = useState<Record<string, string[]>>({});

  // Recompute spells whenever floor JSON content chunks finish lazy-loading
  const allSpells = useMemo(
    () => getAllSpellsWithDlc(),
    [floorsContentLoaded]
  );

  const spellsByFloorMap: Record<SpellFloorTabId, EnrichedSpell[]> = useMemo(() => {
    const filterUnlocked = (list: EnrichedSpell[]) => {
      const filtered = list.filter(
        (s) => spellsUnlocked.includes(s.id) || completedRooms.includes(s.roadmapTopicId)
      );
      return filtered.length > 0 ? filtered : list;
    };
    return {
      1: filterUnlocked(getSpellsByFloor(1)),
      2: filterUnlocked(getSpellsByFloor(2)),
      3: filterUnlocked(getSpellsByFloor(3)),
      4: filterUnlocked(getSpellsByFloor(4)),
      5: filterUnlocked(getSpellsByFloor(5)),
      7: filterUnlocked(getSpellsByFloor(7)),
    };
  }, [floorsContentLoaded, spellsUnlocked, completedRooms]);

  // Determine active Spellbook phase (1..totalSpellbookPhases)
  const activePhaseNumber = useMemo(() => {
    for (let p = 1; p <= totalSpellbookPhases; p++) {
      if (!currentFloorBossProgress.clearedPhases.includes(p)) {
        return p;
      }
    }
    return totalSpellbookPhases + 1;
  }, [currentFloorBossProgress.clearedPhases, totalSpellbookPhases]);

  const currentPhaseData = useMemo(
    () => floorSpellbookContent?.boss.phases.find((p) => p.phase === activePhaseNumber),
    [floorSpellbookContent, activePhaseNumber]
  );

  // Current variant index (0 = Variant A first, 1 = Variant B after miss, alternating on later retries)
  const currentVariantIndex: 0 | 1 = useMemo(() => {
    if (!currentPhaseData) return 0;
    const saved = currentFloorBossProgress.lastVariantByPhase[currentPhaseData.phase];
    const maxVariantIdx = Math.max(0, currentPhaseData.variants.length - 1);
    return saved === 1 && maxVariantIdx >= 1 ? 1 : 0;
  }, [currentPhaseData, currentFloorBossProgress.lastVariantByPhase]);

  const currentVariant = currentPhaseData?.variants[currentVariantIndex];

  // Effective required spellId (supports variant-level overrides for Echo phases)
  const effectiveRequiredSpellId = useMemo(() => {
    if (!currentPhaseData) return '';
    return getEffectiveBossSpellId(currentPhaseData, currentVariant);
  }, [currentPhaseData, currentVariant]);

  const requiredSpell = useMemo(
    () => allSpells.find((s) => s.id === effectiveRequiredSpellId),
    [allSpells, effectiveRequiredSpellId]
  );

  const shuffledCalcOptions: ShuffledOption[] = useMemo(() => {
    if (!currentVariant || !Array.isArray(currentVariant.options) || currentVariant.options.length === 0) {
      return [];
    }
    return shuffleOptionsByIdentity(currentVariant.options, currentVariant.correctIndex);
  }, [floorId, currentPhaseData?.phase, currentVariantIndex, currentVariant]);

  // Reset modal state whenever opening a Boss Floor
  useEffect(() => {
    clearScheduledTimers();
    if (!floor) return undefined;

    playBossAppear();
    const done = defeatedBosses.includes(floor.boss.id);
    const initialChecks: Record<string, boolean> = {};
    floor.topics.forEach((t) => {
      initialChecks[t.id] = done;
    });
    setCheckedItems(initialChecks);
    setChallengeReady(done);
    setBossDefeatedAnim(done);
    setClaimedBossXP(null);
    setBossSpriteState(done ? 'defeated' : 'idle');
    setShowIntroBanner(!done);
    setHearts(MAX_HEARTS);
    setPendingFaint(false);
    setIsFainted(false);
    setPhaseStep('spell');
    setSelectedSpellFloorTab(getDefaultSpellTabForFloor(floor.id));
    setFormulaPeekActive(false);
    setFreePeekUsedInBoss(false);
    setDeadlineClockTick('00:03');
    setWrongSpellIds([]);
    setSpellFeedback(null);
    setSelectedCalcOptionId(null);
    setCalcFeedback(null);
    setInteractiveAttemptKey(0);
    setLensUsesRemaining(getActiveRelicEffects(relics).eliminationLensUses);
    setEliminatedCalcByKey({});

    if (!reduceMotion) {
      if (floor.id === 5) {
        scheduleTimer(() => setDeadlineClockTick('00:02'), 350);
        scheduleTimer(() => setDeadlineClockTick('00:01'), 700);
        scheduleTimer(() => {
          setDeadlineClockTick('00:00!');
          setShakeScreen(true);
        }, 1050);
        scheduleTimer(() => setShakeScreen(false), 1550);
        scheduleTimer(() => setShowIntroBanner(false), 2600);
      } else if (floor.id === 3 || floor.id === 4 || floor.id === 7) {
        scheduleTimer(() => setShakeScreen(true), 550);
        scheduleTimer(() => setShakeScreen(false), 1000);
        scheduleTimer(() => setShowIntroBanner(false), 2300);
      } else {
        setShakeScreen(true);
        scheduleTimer(() => setShakeScreen(false), 450);
        scheduleTimer(() => setShowIntroBanner(false), 2100);
      }
    } else {
      setDeadlineClockTick('00:00!');
      scheduleTimer(() => setShowIntroBanner(false), 900);
    }

    return () => clearScheduledTimers();
  }, [selectedBossFloorId]);

  // Body scroll-lock, focus trap, focus restore & Escape close
  useEffect(() => {
    if (!selectedBossFloorId) return undefined;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      if (!modalRef.current) return;
      const firstFocusable = modalRef.current.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        modalRef.current.focus();
      }
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (
          e.defaultPrevented ||
          document.querySelector('[data-testid="glossary-popover"], [data-testid="kamus-drawer"]')
        ) {
          return;
        }
        e.preventDefault();
        closeBossBattle();
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) {
          e.preventDefault();
          modalRef.current.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [selectedBossFloorId, closeBossBattle]);

  const isOpen = Boolean(selectedBossFloorId && floor);

  const totalChecklistCount = floor ? floor.topics.length : 0;
  const checkedCount = floor ? floor.topics.filter((t) => checkedItems[t.id]).length : 0;
  const allTopicsChecked = totalChecklistCount > 0 && checkedCount === totalChecklistCount;

  const clearedPhasesCount = currentFloorBossProgress.clearedPhases.length;
  const allPhasesCleared = clearedPhasesCount >= totalSpellbookPhases || alreadyDefeated;

  // Floor 1 requires all phases + all topics checked.
  // Floors 2-5 & DLC Floor 7 require all phases + all topics checked + boss challenge checkbox.
  const canClaimBossVictory = !floor
    ? false
    : isSpellbookBoss
    ? floor.id === 1
      ? allPhasesCleared && allTopicsChecked
      : allPhasesCleared && allTopicsChecked && challengeReady
    : allTopicsChecked && challengeReady;

  const hasFreeFormulaPeek = avatarPerk.freeFormulaPeekPerBoss > 0 && !freePeekUsedInBoss;
  const canActivateFormulaPeek =
    !formulaPeekActive && (hasFreeFormulaPeek || totalAvailablePotions > 0);

  const handleActivateFormulaPeek = () => {
    if (!canActivateFormulaPeek || !floor) return;
    playClick();
    if (hasFreeFormulaPeek) {
      setFreePeekUsedInBoss(true);
      setFormulaPeekActive(true);
      return;
    }
    if (useBossPotion(floor.id)) {
      setFormulaPeekActive(true);
    }
  };

  const handleToggleTopicCheck = (topicId: string) => {
    playClick();
    setCheckedItems((prev) => ({
      ...prev,
      [topicId]: !prev[topicId],
    }));
  };

  // STEP 1: Choose Spell (NO bypass on wrong spell — explain mismatch and require correct spell!)
  const handleSelectBossSpell = (spellId: string) => {
    if (
      !currentPhaseData ||
      spellFeedback !== null ||
      isFainted ||
      pendingFaint ||
      wrongSpellIds.includes(spellId)
    ) {
      return;
    }

    const chosenSpell = allSpells.find((s) => s.id === spellId);
    const isCorrect = spellId === effectiveRequiredSpellId;

    if (isCorrect) {
      playCast();
      setSpellFeedback({
        isCorrect: true,
        chosenSpellId: spellId,
        chosenSpellName: chosenSpell?.name || spellId,
        mismatchReason: '',
      });
      scheduleTimer(() => {
        setSpellFeedback(null);
        setPhaseStep('calc');
      }, 450);
    } else {
      // Stagger playFizzle + playPlayerHit by 180ms
      playFizzle();
      scheduleTimer(() => playPlayerHit(), 180);
      const nextHearts = Math.max(0, hearts - 1);
      setHearts(nextHearts);
      setWrongSpellIds((prev) => (prev.includes(spellId) ? prev : [...prev, spellId]));

      const chosenSummary = chosenSpell?.summary
        ? chosenSpell.summary.slice(0, 145) + (chosenSpell.summary.length > 145 ? '…' : '')
        : chosenSpell?.formulas?.[0] || 'konsep topik lain';
      const requiredFloorHint =
        requiredSpell && requiredSpell.floorId !== chosenSpell?.floorId
          ? ` Petunjuk: periksa juga tab Mantra Lantai ${requiredSpell.floorId === 7 ? 'GenAI (L3.5)' : requiredSpell.floorId}.`
          : ' Perhatikan kata kunci utama pada skenario serangan bos dan pilih mantra yang paling tepat.';

      setSpellFeedback({
        isCorrect: false,
        chosenSpellId: spellId,
        chosenSpellName: chosenSpell?.name || spellId,
        mismatchReason: `Mantra "${chosenSpell?.name || spellId}" dipakai untuk: ${chosenSummary} — bukan penangkal skenario ini.${requiredFloorHint}`,
      });

      if (nextHearts === 0) {
        setPendingFaint(true);
      }

      if (!reduceMotion) {
        setShakeScreen(true);
        scheduleTimer(() => setShakeScreen(false), 380);
      }
    }
  };

  // STEP 2A: Answer MCQ Calculation Question
  const handleSelectBossCalcOption = (opt: ShuffledOption) => {
    if (
      !currentPhaseData ||
      !currentVariant ||
      selectedCalcOptionId !== null ||
      isFainted ||
      pendingFaint
    ) {
      return;
    }
    const phaseCalcKey = `${currentPhaseData.phase}-${currentVariantIndex}`;
    if ((eliminatedCalcByKey[phaseCalcKey] || []).includes(opt.optionId)) {
      return;
    }
    setSelectedCalcOptionId(opt.optionId);

    if (opt.isCorrect) {
      playBossSegmentBreak();
      setBossSpriteState('hit');
      setSegmentBreakBurst(true);
      if (!reduceMotion) {
        setShakeScreen(true);
        scheduleTimer(() => setShakeScreen(false), 420);
      }
      setCalcFeedback({
        isCorrect: true,
        explanation: currentVariant.explanation,
      });
      scheduleTimer(() => {
        setBossSpriteState('idle');
        setSegmentBreakBurst(false);
      }, 600);
    } else {
      playFizzle();
      scheduleTimer(() => playPlayerHit(), 180);
      const nextHearts = Math.max(0, hearts - 1);
      setHearts(nextHearts);
      if (nextHearts === 0) {
        setPendingFaint(true);
      }
      setCalcFeedback({
        isCorrect: false,
        explanation: currentVariant.explanation,
      });
    }
  };

  // STEP 2B: Interactive Non-MCQ Boss Phase Result
  const handleInteractiveBossResult = (passed: boolean) => {
    if (!currentPhaseData || !currentVariant || calcFeedback !== null || isFainted || pendingFaint) {
      return;
    }
    if (passed) {
      playBossSegmentBreak();
      setBossSpriteState('hit');
      setSegmentBreakBurst(true);
      if (!reduceMotion) {
        setShakeScreen(true);
        scheduleTimer(() => setShakeScreen(false), 420);
      }
      setCalcFeedback({
        isCorrect: true,
        explanation: currentVariant.explanation,
      });
      scheduleTimer(() => {
        setBossSpriteState('idle');
        setSegmentBreakBurst(false);
      }, 600);
    } else {
      playFizzle();
      scheduleTimer(() => playPlayerHit(), 180);
      const nextHearts = Math.max(0, hearts - 1);
      setHearts(nextHearts);
      if (nextHearts === 0) {
        setPendingFaint(true);
      }
      setCalcFeedback({
        isCorrect: false,
        explanation: currentVariant.explanation,
      });
    }
  };

  // Active Relic: Lensa Eliminasi on Boss MCQ Step 2
  const currentPhaseCalcKey = currentPhaseData
    ? `${currentPhaseData.phase}-${currentVariantIndex}`
    : '';
  const currentEliminatedCalcIds = currentPhaseCalcKey
    ? eliminatedCalcByKey[currentPhaseCalcKey] || []
    : [];
  const remainingWrongCalcOptions = shuffledCalcOptions.filter(
    (opt) => !opt.isCorrect && !currentEliminatedCalcIds.includes(opt.optionId)
  );
  const canUseBossLens =
    phaseStep === 'calc' &&
    Boolean(currentVariant && !currentVariant.interactiveChallenge) &&
    relicEffects.eliminationLensUses > 0 &&
    lensUsesRemaining > 0 &&
    selectedCalcOptionId === null &&
    calcFeedback === null &&
    !isFainted &&
    !pendingFaint &&
    remainingWrongCalcOptions.length >= 2;

  const handleUseBossLens = () => {
    if (!canUseBossLens || !currentPhaseCalcKey) return;
    playClick();
    const targetWrong =
      remainingWrongCalcOptions[Math.floor(Math.random() * remainingWrongCalcOptions.length)];
    if (!targetWrong) return;
    setLensUsesRemaining((prev) => Math.max(0, prev - 1));
    setEliminatedCalcByKey((prev) => ({
      ...prev,
      [currentPhaseCalcKey]: [...(prev[currentPhaseCalcKey] || []), targetWrong.optionId],
    }));
  };

  const handleProceedAfterCalc = () => {
    if (!floor || !currentPhaseData || !calcFeedback) return;
    playClick();

    // If last heart was lost on this question, transition to faint recovery screen now!
    if (pendingFaint || hearts === 0) {
      setPendingFaint(false);
      setIsFainted(true);
      return;
    }

    if (calcFeedback.isCorrect) {
      completeBossPhase(floor.id, currentPhaseData.phase);
      setPhaseStep('spell');
      setSelectedSpellFloorTab(getDefaultSpellTabForFloor(floor.id));
      setFormulaPeekActive(false);
      setWrongSpellIds([]);
      setSpellFeedback(null);
      setSelectedCalcOptionId(null);
      setCalcFeedback(null);
      setInteractiveAttemptKey((k) => k + 1);
    } else {
      const nextVariantIdx = advanceBossPhaseVariant(floor.id, currentPhaseData.phase);
      const nextVariant = currentPhaseData.variants[nextVariantIdx] ?? currentPhaseData.variants[0];
      const nextSpellId = getEffectiveBossSpellId(currentPhaseData, nextVariant);
      setSelectedCalcOptionId(null);
      setCalcFeedback(null);
      setInteractiveAttemptKey((k) => k + 1);
      if (nextSpellId !== effectiveRequiredSpellId) {
        setWrongSpellIds([]);
        setPhaseStep('spell');
      } else {
        setPhaseStep('calc');
      }
    }
  };

  // Faint Recovery at 0 Hearts
  const handleBossFaintRetry = () => {
    if (!floor) return;
    playClick();
    if (currentPhaseData) {
      advanceBossPhaseVariant(floor.id, currentPhaseData.phase);
    }
    faintBossFight(floor.id);
    setHearts(MAX_HEARTS);
    setPendingFaint(false);
    setIsFainted(false);
    setPhaseStep('spell');
    setSelectedSpellFloorTab(getDefaultSpellTabForFloor(floor.id));
    setFormulaPeekActive(false);
    setWrongSpellIds([]);
    setSpellFeedback(null);
    setSelectedCalcOptionId(null);
    setCalcFeedback(null);
    setInteractiveAttemptKey((k) => k + 1);
  };

  const handleDefeatBoss = () => {
    if (!canClaimBossVictory || !floor) return;
    playAttack();
    setBossSpriteState('hit');
    if (!reduceMotion) {
      setShakeScreen(true);
      scheduleTimer(() => setShakeScreen(false), 400);
    }
    scheduleTimer(() => {
      playDefeat();
      setBossSpriteState('defeated');
      const res = defeatBoss(floor.id);
      setClaimedBossXP(res.xpGained);
      setBossDefeatedAnim(true);
    }, 380);
  };

  const segmentBarColor = !floor
    ? '#38d864'
    : floor.id === 1
    ? '#38d864'
    : floor.id === 2
    ? '#1d8a3d'
    : floor.id === 3
    ? '#9b5de5'
    : floor.id === 4
    ? '#3ac5eb'
    : floor.id === 7
    ? '#22d3ee'
    : '#fb923c';

  const bossSpellTabs: SpellFloorTabId[] = useMemo(() => {
    if (!floor) return [1];
    if (floor.id === 7) {
      const baseTabs: SpellFloorTabId[] = [7, 3, 2, 1];
      if (
        spellsByFloorMap[4].some((s) => spellsUnlocked.includes(s.id)) ||
        requiredSpell?.floorId === 4
      ) {
        baseTabs.splice(1, 0, 4);
      }
      if (
        spellsByFloorMap[5].some((s) => spellsUnlocked.includes(s.id)) ||
        requiredSpell?.floorId === 5
      ) {
        baseTabs.splice(1, 0, 5);
      }
      return baseTabs;
    }
    if (floor.id === 5) return [5, 4, 3, 2, 1];
    if (floor.id === 4) return [4, 3, 2, 1];
    if (floor.id === 3) return [3, 2, 1];
    if (floor.id === 2) return [2, 1];
    return [1];
  }, [floor, spellsByFloorMap, spellsUnlocked, requiredSpell]);

  const activeSpellTabList = spellsByFloorMap[selectedSpellFloorTab] || spellsByFloorMap[1];

  const coreDefeatedCount = CORE_BOSS_IDS.filter((id) => defeatedBosses.includes(id)).length;
  const undefeatedCoreBossFloors = FLOORS.filter((f) => !defeatedBosses.includes(f.boss.id));

  return (
    <AnimatePresence>
      {isOpen && floor && (
        <m.div
          key={`boss-modal-${floor.id}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/90 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="boss-modal-title"
        >
          <m.div
            ref={modalRef}
            tabIndex={-1}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
            animate={
              shakeScreen && !reduceMotion
                ? {
                    opacity: 1,
                    scale: 1,
                    x: [-14, 14, -10, 10, -6, 6, 0],
                    y: [-6, 6, -4, 4, 0],
                  }
                : { opacity: 1, scale: 1, x: 0, y: 0 }
            }
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95 }}
            transition={{ duration: reduceMotion ? 0.15 : 0.4 }}
            className={`w-full max-w-4xl my-auto outline-none overflow-hidden ${
              isDlcBoss ? 'pixel-box border-[#22d3ee] bg-[#0b1626]' : 'pixel-box-red bg-[#16101f]'
            }`}
          >
            {/* Boss Header */}
            <div
              className="border-b-4 p-4 flex items-center justify-between gap-3"
              style={{
                backgroundColor: isDlcBoss
                  ? '#09182b'
                  : isFloor5Boss
                  ? '#210d14'
                  : isFloor4Boss
                  ? '#0a1924'
                  : isFloor3Boss
                  ? '#1a102b'
                  : isFloor2Boss
                  ? '#141f16'
                  : '#291324',
                borderColor: isDlcBoss
                  ? '#22d3ee'
                  : isFloor5Boss
                  ? '#fb923c'
                  : isFloor4Boss
                  ? '#3ac5eb'
                  : isFloor3Boss
                  ? '#9b5de5'
                  : isFloor2Boss
                  ? '#1d8a3d'
                  : '#e83b47',
              }}
            >
              <div>
                <div className="font-pixel text-[10px] text-[#f5b935]">
                  ⚔ PERTARUNGAN BOS {isDlcBoss ? 'SAYAP GENAI (OPSIONAL L3.5)' : `LANTAI ${floor.id}`} ·
                  HADIAH +{BOSS_XP} XP + LENCANA + RELIK
                </div>
                <h2
                  id="boss-modal-title"
                  className="font-pixel text-sm sm:text-base text-[#f4f1ea] mt-1"
                >
                  {bossDisplayName} — {floor.boss.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  playClick();
                  closeBossBattle();
                }}
                aria-label="Tutup Panel Bos"
                className="pixel-btn px-3 py-1.5 bg-[#120d26] text-[#f4f1ea] font-pixel text-xs"
              >
                ✕
              </button>
            </div>

            {/* Dynamic Floor Content Loading Screen */}
            {!floorsContentLoaded && !floorSpellbookContent ? (
              <div className="p-8 text-center space-y-3" role="status" aria-live="polite">
                <div className="font-pixel text-xs text-[#3ac5eb]">
                  ⏳ MEMUAT ARENA BOS {bossDisplayName.toUpperCase()}...
                </div>
                <p className="font-vt text-xl text-[#c8c0e4]">
                  Menyiapkan segmen perisai dan bank mantra untuk pertarungan bos.
                </p>
              </div>
            ) : (
              <>
                {/* Boss Intro Animation Banner */}
                <AnimatePresence>
                  {showIntroBanner && !bossDefeatedAnim && (
                    <m.div
                      key="boss-intro-banner"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      style={{
                        backgroundColor: isDlcBoss
                          ? '#0e7490'
                          : isFloor5Boss
                          ? '#9a1c28'
                          : isFloor4Boss
                          ? '#0891b2'
                          : isFloor3Boss
                          ? '#7e22ce'
                          : isFloor2Boss
                          ? '#1d8a3d'
                          : '#c81e2b',
                      }}
                      className="text-[#f4f1ea] px-4 py-2.5 text-center font-pixel text-[10px] sm:text-xs tracking-wider border-b-2 border-[#f4f1ea] relative overflow-hidden"
                    >
                      {isDlcBoss ? (
                        <div className="space-y-1.5">
                          <div>
                            ✨ FATAMORGANA DATA MENYELIMUTI RUANG — {bossDisplayName.toUpperCase()}{' '}
                            MUNCUL! ✨
                          </div>
                          {!reduceMotion && (
                            <div
                              className="flex items-center justify-center gap-2 pt-1"
                              aria-hidden="true"
                            >
                              {MIRAGE_PRISM_SHARDS.map((sh, idx) => (
                                <m.div
                                  key={idx}
                                  initial={{ opacity: 0.2, scale: 0.5 }}
                                  animate={{ opacity: 1, scale: [0.6, 1.25, 1] }}
                                  transition={{ duration: 0.35, delay: idx * 0.08 }}
                                  style={{ backgroundColor: sh.color }}
                                  className="w-4 h-4 border border-[#f4f1ea] shadow-[0_0_8px_#22d3ee]"
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      ) : isFloor5Boss ? (
                        <div className="space-y-1.5">
                          <div>
                            ⏱ JAM HITUNG MUNDUR BERDETAK DAN RETAK — {bossDisplayName.toUpperCase()}{' '}
                            BANGKIT! ⏱
                          </div>
                          <div
                            className="inline-flex items-center gap-2 bg-[#0d0a1a] border-2 border-[#fb923c] px-3 py-1 font-mono text-sm text-[#ff6b7a]"
                            aria-hidden="true"
                          >
                            <span>[{deadlineClockTick}]</span>
                            {deadlineClockTick === '00:00!' && (
                              <span className="font-pixel text-[10px] text-[#f5b935]">
                                ⚡ KACA JAM RETAK!
                              </span>
                            )}
                          </div>
                        </div>
                      ) : isFloor4Boss ? (
                        <div className="space-y-1.5">
                          <div>
                            🔌 JALUR SIRKUIT MENYALA SATU DEMI SATU HINGGA{' '}
                            {bossDisplayName.toUpperCase()} AKTIF PENUH! 🔌
                          </div>
                          {!reduceMotion && (
                            <div
                              className="flex items-center justify-center gap-2 pt-1"
                              aria-hidden="true"
                            >
                              {MECHA_CIRCUIT_TRACES.map((tr, idx) => (
                                <m.div
                                  key={tr.trace}
                                  initial={{ opacity: 0.15, scaleX: 0.3 }}
                                  animate={{ opacity: 1, scaleX: [0.4, 1.2, 1] }}
                                  transition={{ duration: 0.3, delay: idx * 0.1 }}
                                  style={{ backgroundColor: tr.color }}
                                  className="w-6 h-3 border border-[#f4f1ea] shadow-[0_0_8px_#3ac5eb]"
                                  title={tr.label}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      ) : isFloor3Boss ? (
                        <div className="space-y-1.5">
                          <div>
                            ⚡ KEPALA-KEPALA {bossDisplayName.toUpperCase()} MENYALA SATU DEMI SATU! ⚡
                          </div>
                          {!reduceMotion && (
                            <div
                              className="flex items-center justify-center gap-2 pt-1"
                              aria-hidden="true"
                            >
                              {HYDRA_HEAD_SPARKS.map((h, idx) => (
                                <m.div
                                  key={h.head}
                                  initial={{ opacity: 0.15, scale: 0.5 }}
                                  animate={{ opacity: 1, scale: [0.6, 1.3, 1] }}
                                  transition={{ duration: 0.32, delay: idx * 0.1 }}
                                  style={{ backgroundColor: h.color }}
                                  className="w-4 h-4 border border-[#f4f1ea] shadow-[0_0_8px_#f4f1ea]"
                                  title={h.label}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      ) : isFloor2Boss ? (
                        <div className="space-y-1">
                          <div>
                            🌿 AKAR PURBA MENEMBUS LANTAI — {bossDisplayName.toUpperCase()} BANGKIT! 🌿
                          </div>
                          {!reduceMotion && (
                            <div
                              className="flex items-center justify-center gap-3 pt-1"
                              aria-hidden="true"
                            >
                              {[0, 1, 2, 3, 4].map((idx) => (
                                <m.div
                                  key={idx}
                                  initial={{ scaleY: 0 }}
                                  animate={{ scaleY: 1 }}
                                  transition={{ duration: 0.45, delay: idx * 0.08 }}
                                  className="w-3 h-3 bg-[#a87312] border border-[#f5b935]"
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span>
                          ⚠ PERINGATAN: {bossDisplayName.toUpperCase()} MENGADANG JALANMU! ⚠
                        </span>
                      )}
                    </m.div>
                  )}
                </AnimatePresence>

                {/* Boss Arena + Multi-Phase HP Bar */}
                <div
                  className="p-4 sm:p-5 bg-[#0d0a1a] border-b-4 relative overflow-hidden"
                  style={{
                    borderColor: isDlcBoss
                      ? '#22d3ee'
                      : isFloor5Boss
                      ? '#fb923c'
                      : isFloor4Boss
                      ? '#3ac5eb'
                      : isFloor3Boss
                      ? '#9b5de5'
                      : isFloor2Boss
                      ? '#1d8a3d'
                      : '#e83b47',
                  }}
                >
                  {/* Floor 2 Defeat Animation */}
                  {(bossDefeatedAnim || (isFloor2Boss && allPhasesCleared)) &&
                    isFloor2Boss &&
                    !reduceMotion && (
                      <div
                        className="pointer-events-none absolute inset-0 overflow-hidden"
                        aria-hidden="true"
                      >
                        {WITHERING_LEAVES.map((leaf, idx) => (
                          <m.div
                            key={idx}
                            initial={{ y: -12, opacity: 0.9, rotate: 0 }}
                            animate={{
                              y: [0, 110],
                              x: [-6, 8, -4],
                              opacity: [0.95, 0.7, 0],
                              rotate: [0, 45, -25, 0],
                            }}
                            transition={{
                              duration: 2.6,
                              repeat: Infinity,
                              delay: leaf.delay,
                              ease: 'easeInOut',
                            }}
                            style={{ left: leaf.x, backgroundColor: leaf.color }}
                            className="w-3 h-2 absolute top-0 border border-[#0d0a1a]"
                          />
                        ))}
                      </div>
                    )}

                  {/* Floor 3 Defeat Animation */}
                  {(bossDefeatedAnim || (isFloor3Boss && allPhasesCleared)) &&
                    isFloor3Boss &&
                    !reduceMotion && (
                      <div
                        className="pointer-events-none absolute inset-0 overflow-hidden"
                        aria-hidden="true"
                      >
                        {HYDRA_HEAD_SPARKS.map((spark, idx) => (
                          <m.div
                            key={spark.head}
                            initial={{ y: 20, opacity: 1, scale: 1 }}
                            animate={{
                              y: [20, -35],
                              opacity: [1, 0.8, 0],
                              scale: [1, 1.3, 0.3],
                            }}
                            transition={{
                              duration: 2.2,
                              repeat: Infinity,
                              delay: idx * 0.22,
                              ease: 'easeOut',
                            }}
                            style={{ left: spark.x, backgroundColor: spark.color }}
                            className="w-3 h-3 absolute bottom-3 border border-[#f4f1ea]"
                          />
                        ))}
                      </div>
                    )}

                  {/* Floor 4 Defeat Animation */}
                  {(bossDefeatedAnim || (isFloor4Boss && allPhasesCleared)) && isFloor4Boss && (
                    <div
                      className="pointer-events-none absolute inset-0 overflow-hidden"
                      aria-hidden="true"
                    >
                      <m.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: reduceMotion ? 0.35 : [0, 0.15, 0.48, 0.38] }}
                        transition={{ duration: reduceMotion ? 0.1 : 1.1 }}
                        className="absolute inset-0 bg-[#05030a]"
                      />
                      {!reduceMotion &&
                        MECHA_DEFEAT_SPARKS.map((sp, idx) => (
                          <m.div
                            key={idx}
                            initial={{ y: 10, opacity: 1, scale: 1 }}
                            animate={{
                              y: [10, sp.y, 35],
                              x: [0, idx % 2 === 0 ? 18 : -18],
                              opacity: [1, 0.9, 0],
                              scale: [1, 1.25, 0.3],
                            }}
                            transition={{
                              duration: 1.8,
                              repeat: Infinity,
                              delay: sp.delay,
                              ease: 'easeOut',
                            }}
                            style={{ left: sp.x, backgroundColor: sp.color }}
                            className="w-2.5 h-2.5 absolute bottom-6 border border-[#f4f1ea]"
                          />
                        ))}
                    </div>
                  )}

                  {/* Floor 5 Defeat Animation */}
                  {(bossDefeatedAnim || (isFloor5Boss && allPhasesCleared)) && isFloor5Boss && (
                    <div
                      className="pointer-events-none absolute inset-0 overflow-hidden"
                      aria-hidden="true"
                    >
                      <m.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: reduceMotion ? 0.22 : [0, 0.35, 0.18, 0.25] }}
                        transition={{ duration: reduceMotion ? 0.1 : 1.5 }}
                        className="absolute inset-0 bg-gradient-to-r from-[#f5b935]/20 via-[#fb923c]/25 to-[#f4f1ea]/20"
                      />
                      {!reduceMotion &&
                        CLOCK_SHATTER_FRAGMENTS.map((frag, idx) => (
                          <m.div
                            key={idx}
                            initial={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
                            animate={{
                              y: [0, frag.y, 45],
                              x: [0, idx % 2 === 0 ? 22 : -22],
                              rotate: [0, frag.rotate],
                              opacity: [1, 0.85, 0],
                              scale: [1, 1.15, 0.35],
                            }}
                            transition={{
                              duration: 2.1,
                              repeat: Infinity,
                              delay: frag.delay,
                              ease: 'easeOut',
                            }}
                            style={{ left: frag.x, backgroundColor: frag.color }}
                            className="w-3 h-3 absolute bottom-5 border border-[#0d0a1a]"
                          />
                        ))}
                    </div>
                  )}

                  {/* DLC Floor 7 Defeat Animation: Mirage shatters into pure prism light */}
                  {(bossDefeatedAnim || (isDlcBoss && allPhasesCleared)) && isDlcBoss && (
                    <div
                      className="pointer-events-none absolute inset-0 overflow-hidden"
                      aria-hidden="true"
                    >
                      <m.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: reduceMotion ? 0.2 : [0, 0.32, 0.18, 0.24] }}
                        transition={{ duration: reduceMotion ? 0.1 : 1.4 }}
                        className="absolute inset-0 bg-gradient-to-r from-[#22d3ee]/20 via-[#a855f7]/20 to-[#38d864]/20"
                      />
                      {!reduceMotion &&
                        MIRAGE_PRISM_SHARDS.map((sh, idx) => (
                          <m.div
                            key={idx}
                            initial={{ y: 8, opacity: 1, rotate: 0, scale: 1 }}
                            animate={{
                              y: [8, sh.y, 30],
                              x: [0, idx % 2 === 0 ? 20 : -20],
                              rotate: [0, sh.rotate],
                              opacity: [1, 0.9, 0],
                              scale: [1, 1.25, 0.35],
                            }}
                            transition={{
                              duration: 2.0,
                              repeat: Infinity,
                              delay: sh.delay,
                              ease: 'easeOut',
                            }}
                            style={{ left: sh.x, backgroundColor: sh.color }}
                            className="w-3 h-3 absolute bottom-5 border border-[#f4f1ea]"
                          />
                        ))}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-center justify-around gap-4 relative z-10">
                    {/* Player Side + 3 Hearts & Effective Memory Potions */}
                    <div className="flex flex-col items-center">
                      <div className="w-20 h-20 bg-[#16112b] border-2 border-[#38d864] flex items-center justify-center">
                        <AvatarSprite avatarId={avatarId} size={60} />
                      </div>
                      <span className="font-pixel text-[10px] text-[#38d864] mt-2">
                        {playerName}
                      </span>

                      {isSpellbookBoss && (
                        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
                          <div
                            className="flex items-center gap-1 bg-[#16112b] border border-[#5c4e99] px-2.5 py-1"
                            aria-label={`Hati Pemain: ${hearts} dari ${MAX_HEARTS}`}
                          >
                            {Array.from({ length: MAX_HEARTS }).map((_, idx) => (
                              <PixelHeartSprite key={idx} filled={idx < hearts} size={15} />
                            ))}
                            <span className="font-pixel text-[10px] text-[#f4f1ea] ml-1 tabular-nums">
                              {hearts}/{MAX_HEARTS}
                            </span>
                          </div>

                          <div
                            className="flex items-center gap-1 bg-[#16112b] border border-[#3ac5eb] px-2.5 py-1 font-pixel text-[10px] text-[#3ac5eb]"
                            aria-label={`Ramuan Ingatan tersisa: ${totalAvailablePotions}`}
                            title={`Basis+Bonus Bos: ${currentFloorBossProgress.potions}, Cadangan Ulasan Harian: ${reviewMemoryPotions}`}
                          >
                            <PixelPotionSprite size={14} />
                            <span className="tabular-nums">
                              {totalAvailablePotions}/{Math.max(effectiveMaxPotions, totalAvailablePotions)}
                            </span>
                          </div>

                          {hasFreeFormulaPeek && (
                            <span className="bg-[#1b0d2e] border border-[#c084fc] px-2 py-1 font-pixel text-[10px] text-[#c084fc]">
                              ✨ 1× INTIP GRATIS
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="font-pixel text-base text-[#ff6b7a]">VS BOS</div>

                    {/* Boss Sprite + Multi-Segment HP Bar */}
                    <div className="flex flex-col items-center w-64 sm:w-72">
                      <div className="w-full mb-2">
                        <div className="flex justify-between font-pixel text-[10px] text-[#f4f1ea] mb-1 gap-1">
                          <span className="truncate">{bossDisplayName}</span>
                          <span className="text-[#f5b935] tabular-nums shrink-0">
                            {isSpellbookBoss
                              ? bossDefeatedAnim
                                ? `0/${totalSpellbookPhases}`
                                : `${Math.max(
                                    0,
                                    totalSpellbookPhases - clearedPhasesCount
                                  )}/${totalSpellbookPhases}`
                              : `${totalChecklistCount - checkedCount}/${totalChecklistCount}`}
                          </span>
                        </div>

                        {/* Multi-Segment HP Bar */}
                        <div
                          className="w-full h-4 bg-[#16112b] border-2 border-[#f4f1ea] p-0.5 grid gap-0.5"
                          style={{
                            gridTemplateColumns: `repeat(${
                              isSpellbookBoss ? totalSpellbookPhases : Math.max(1, totalChecklistCount)
                            }, minmax(0, 1fr))`,
                          }}
                          role="progressbar"
                          aria-valuenow={
                            isSpellbookBoss
                              ? Math.max(0, totalSpellbookPhases - clearedPhasesCount)
                              : totalChecklistCount - checkedCount
                          }
                          aria-valuemin={0}
                          aria-valuemax={
                            isSpellbookBoss ? totalSpellbookPhases : totalChecklistCount
                          }
                          aria-label={`HP Multi-Fase Bos ${bossDisplayName}`}
                        >
                          {isSpellbookBoss
                            ? Array.from({ length: totalSpellbookPhases }, (_, i) => i + 1).map(
                                (phaseNum) => {
                                  const segmentIntact =
                                    !bossDefeatedAnim &&
                                    !currentFloorBossProgress.clearedPhases.includes(phaseNum);
                                  return (
                                    <div
                                      key={phaseNum}
                                      className="h-full transition-[width] duration-300"
                                      style={{
                                        backgroundColor: segmentIntact
                                          ? segmentBarColor
                                          : '#120d26',
                                        opacity: segmentIntact ? 1 : 0.25,
                                      }}
                                      title={`Segmen Fase ${phaseNum}: ${
                                        segmentIntact ? 'Aktif' : 'Hancur'
                                      }`}
                                    />
                                  );
                                }
                              )
                            : floor.topics.map((t, idx) => {
                                const segmentActive = !bossDefeatedAnim && !checkedItems[t.id];
                                return (
                                  <div
                                    key={t.id}
                                    className="h-full transition-[width] duration-300"
                                    style={{
                                      backgroundColor: segmentActive ? '#e83b47' : '#1f193d',
                                    }}
                                    title={`Fase ${idx + 1}`}
                                  />
                                );
                              })}
                        </div>
                      </div>

                      <div
                        className="w-24 h-24 bg-[#16112b] border-2 flex items-center justify-center relative"
                        style={{
                          borderColor: isDlcBoss
                            ? '#22d3ee'
                            : isFloor4Boss
                            ? '#3ac5eb'
                            : isFloor3Boss
                            ? '#9b5de5'
                            : isFloor2Boss
                            ? '#a87312'
                            : '#f5b935',
                        }}
                      >
                        <m.div
                          animate={
                            bossSpriteState === 'defeated'
                              ? { opacity: 0.75, scale: 0.88 }
                              : bossSpriteState === 'hit' && !reduceMotion
                              ? { x: [-10, 10, -8, 8, 0], scale: [1, 1.12, 0.94, 1] }
                              : { opacity: 1, scale: 1 }
                          }
                          transition={{ duration: reduceMotion ? 0.1 : 0.38 }}
                        >
                          <MonsterSprite
                            type={floor.boss.spriteType}
                            size={76}
                            state={bossSpriteState}
                          />
                        </m.div>

                        {/* Segment Break Particle Burst */}
                        {segmentBreakBurst && !reduceMotion && (
                          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                            {SEGMENT_PARTICLES.map((p, idx) => (
                              <m.span
                                key={idx}
                                initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                                animate={{ x: p.x, y: p.y, opacity: 0, scale: 0.3 }}
                                transition={{ duration: 0.5, ease: 'easeOut' }}
                                style={{ backgroundColor: p.color }}
                                className="w-3 h-3 absolute"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Main Body */}
                <div className="p-4 sm:p-6 space-y-5 max-h-[60vh] overflow-y-auto">
                  {/* SPELLBOOK MULTI-PHASE COMBAT (FLOORS 1-5 & DLC FLOOR 7) */}
                  {isSpellbookBoss && !allPhasesCleared && (
                    <div className="space-y-4">
                      {/* Fainted Screen — ONLY shown AFTER player finishes reading fatal explanation! */}
                      {isFainted ? (
                        <div role="alert" className="pixel-box-red p-5 text-center space-y-3">
                          <div className="font-pixel text-xs sm:text-sm text-[#ff6b7a]">
                            ✕ KAMU PINGSAN DI HADAPAN {bossDisplayName.toUpperCase()}! (0/3 HATI)
                          </div>
                          <p className="font-vt text-xl text-[#f4f1ea]">
                            Saat kamu pingsan, hatimu pulih penuh kembali (3/3), namun{' '}
                            <strong className="text-[#f5b935]">
                              {bossDisplayName} memulihkan 1 segmen HP-nya
                            </strong>{' '}
                            (tidak pernah melebihi penuh). Bangkit dan tantang kembali!
                          </p>
                          <button
                            type="button"
                            onClick={handleBossFaintRetry}
                            className="pixel-btn px-5 py-2.5 bg-[#f5b935] text-[#0d0a1a] font-pixel text-xs"
                          >
                            Bangkit Kembali (Hati Penuh, Bos Pulih 1 Segmen)
                          </button>
                        </div>
                      ) : currentPhaseData && currentVariant ? (
                        <div
                          className="bg-[#120d26] border-2 p-4 space-y-4"
                          style={{
                            borderColor: isDlcBoss
                              ? '#22d3ee'
                              : isFloor5Boss
                              ? '#fb923c'
                              : isFloor4Boss
                              ? '#3ac5eb'
                              : isFloor3Boss
                              ? '#9b5de5'
                              : isFloor2Boss
                              ? '#1d8a3d'
                              : '#38d864',
                          }}
                        >
                          {/* Phase Header & Memory Potion Button (AVAILABLE IN BOTH STEP 1 AND STEP 2!) */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#3a306e] pb-2.5">
                            <div>
                              <span className="font-pixel text-[10px] text-[#4ade80]">
                                FASE {currentPhaseData.phase} DARI {totalSpellbookPhases} ·{' '}
                                {currentPhaseData.title
                                  ? `${currentPhaseData.title.toUpperCase()} (TOPIK #${currentPhaseData.topicId})`
                                  : `SEGMEN TOPIK #${currentPhaseData.topicId}`}
                              </span>
                              <div className="font-vt text-base text-[#c8c0e4]">
                                Varian Soal: {currentVariantIndex === 0 ? 'Varian A' : 'Varian B'} ·{' '}
                                {phaseStep === 'spell'
                                  ? 'LANGKAH 1: Pilih Mantra yang Tepat'
                                  : currentVariant.interactiveChallenge
                                  ? 'LANGKAH 2: Selesaikan Simulasi Interaktif'
                                  : 'LANGKAH 2: Selesaikan Perhitungan'}
                              </div>
                            </div>

                            {/* Memory Potion / Free Mata Grimoire Button — Works in BOTH Step 1 & Step 2! */}
                            <button
                              type="button"
                              disabled={!canActivateFormulaPeek}
                              onClick={handleActivateFormulaPeek}
                              className={`pixel-btn px-3 py-1.5 font-pixel text-[10px] gap-1.5 ${
                                formulaPeekActive
                                  ? 'bg-[#0a1714] text-[#4ade80] border-[#38d864]'
                                  : hasFreeFormulaPeek
                                  ? 'bg-[#1b0d2e] text-[#c084fc] border-[#c084fc]'
                                  : 'bg-[#0d1b2a] text-[#3ac5eb] border-[#3ac5eb]'
                              }`}
                            >
                              <PixelPotionSprite size={14} />
                              <span>
                                {formulaPeekActive
                                  ? '✓ Rumus Mantra Aktif'
                                  : hasFreeFormulaPeek
                                  ? '✨ Intip Rumus Gratis (1×)'
                                  : `🧪 Gunakan Ramuan Ingatan (Sisa: ${totalAvailablePotions}${
                                      reviewMemoryPotions > 0
                                        ? ` · +${reviewMemoryPotions} Ulasan`
                                        : ''
                                    })`}
                              </span>
                            </button>
                          </div>

                          {/* Special Callout for Echo Boss Phases */}
                          {currentPhaseData.title && (
                            <div className="bg-[#291324] border-2 border-[#f5b935] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                              <span className="font-pixel text-[10px] text-[#f5b935]">
                                ★ FASE KHUSUS: {currentPhaseData.title.toUpperCase()}
                              </span>
                              <span className="font-vt text-base text-[#f4f1ea]">
                                Periksa tab lantai lain jika skenario ini merupakan Gema dari lantai sebelumnya!
                              </span>
                            </div>
                          )}

                          {/* Boss Scenario Text */}
                          <div className="bg-[#0d0a1a] border-2 border-[#f5b935] p-4">
                            <div className="font-pixel text-[10px] text-[#f5b935] mb-1">
                              SKENARIO SERANGAN {bossDisplayName.toUpperCase()}:
                            </div>
                            <p className="font-vt text-xl sm:text-2xl text-[#f4f1ea] leading-snug">
                              &ldquo;{currentVariant.scenario}&rdquo;
                            </p>
                          </div>

                          {/* STEP 1: Choose the Spell (NO bypass on wrong spell!) */}
                          {phaseStep === 'spell' && (
                            <div className="space-y-3">
                              <div className="font-pixel text-[10px] text-[#3ac5eb]">
                                LANGKAH 1 — PILIH MANTRA YANG TEPAT UNTUK MEMBUKA LANGKAH 2{' '}
                                {formulaPeekActive ? '(RUMUS TERBUKA)' : '(RUMUS TERSEMBUNYI)'}:
                              </div>

                              {/* Multi-Floor Tabs for Floors 2-5 & DLC Floor 7 */}
                              {bossSpellTabs.length > 1 ? (
                                <div
                                  className="space-y-3 border-2 border-[#3a306e] p-3 bg-[#0d0a1a]"
                                  aria-label="Daftar Mantra Terbuka Berdasarkan Tab Lantai"
                                >
                                  {/* Floor Tabs */}
                                  <div
                                    role="tablist"
                                    aria-label="Tab Kelompok Mantra per Lantai"
                                    className="flex flex-wrap items-center gap-2 border-b-2 border-[#3a306e] pb-2.5"
                                  >
                                    {bossSpellTabs.map((tabFloorId) => {
                                      const isTabActive = selectedSpellFloorTab === tabFloorId;
                                      const tabCount = (spellsByFloorMap[tabFloorId] || []).length;
                                      const tabLabel =
                                        tabFloorId === 7
                                          ? `GenAI L3.5 (${tabCount})`
                                          : `Lantai ${tabFloorId} (${tabCount})`;

                                      return (
                                        <button
                                          key={tabFloorId}
                                          type="button"
                                          role="tab"
                                          aria-selected={isTabActive}
                                          data-floor-tab={tabFloorId}
                                          onClick={() => {
                                            playClick();
                                            setSelectedSpellFloorTab(tabFloorId);
                                          }}
                                          className={`pixel-btn px-3 py-1.5 font-pixel text-[10px] ${
                                            isTabActive
                                              ? tabFloorId === 7
                                                ? 'bg-[#22d3ee] text-[#0d0a1a]'
                                                : tabFloorId === 5
                                                ? 'bg-[#fb923c] text-[#0d0a1a]'
                                                : tabFloorId === 4
                                                ? 'bg-[#3ac5eb] text-[#0d0a1a]'
                                                : tabFloorId === 3
                                                ? 'bg-[#9b5de5] text-[#0d0a1a]'
                                                : tabFloorId === 2
                                                ? 'bg-[#1d8a3d] text-[#f4f1ea]'
                                                : 'bg-[#38d864] text-[#0d0a1a]'
                                              : 'bg-[#16112b] text-[#c8c0e4]'
                                          }`}
                                        >
                                          {tabLabel}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {/* Active Floor Tab Spell Cards (NO data-correct-spell!) */}
                                  <div
                                    role="tabpanel"
                                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1"
                                  >
                                    {activeSpellTabList.map((spell) => {
                                      const visual = SPELL_VISUALS[spell.id] || SPELL_VISUALS.s1;
                                      const wasTriedWrong = wrongSpellIds.includes(spell.id);
                                      const isJustChosenCorrect =
                                        spellFeedback?.isCorrect &&
                                        spellFeedback.chosenSpellId === spell.id;

                                      return (
                                        <button
                                          key={spell.id}
                                          type="button"
                                          disabled={
                                            spellFeedback !== null || wasTriedWrong || pendingFaint
                                          }
                                          data-spell-id={spell.id}
                                          onClick={() => handleSelectBossSpell(spell.id)}
                                          style={{
                                            borderColor: isJustChosenCorrect
                                              ? '#38d864'
                                              : wasTriedWrong
                                              ? '#e83b47'
                                              : visual.color,
                                          }}
                                          className={`p-2.5 border-2 text-left flex flex-col justify-between transition-colors ${
                                            isJustChosenCorrect
                                              ? 'bg-[#0a1714]'
                                              : wasTriedWrong
                                              ? 'bg-[#291324] opacity-65 cursor-not-allowed'
                                              : 'bg-[#16112b] hover:bg-[#1f193d]'
                                          }`}
                                        >
                                          <div>
                                            <div
                                              className="font-pixel text-[10px] mb-1"
                                              style={{
                                                color: wasTriedWrong ? '#ff6b7a' : visual.color,
                                              }}
                                            >
                                              {wasTriedWrong ? '✕ ' : ''}
                                              {spell.floorId === 7 ? 'DLC' : `L${spell.floorId}`} · #
                                              {spell.topicId} ({spell.id.toUpperCase()})
                                            </div>
                                            <div className="font-pixel text-[11px] text-[#f4f1ea] leading-snug">
                                              {spell.name}
                                            </div>
                                          </div>

                                          {formulaPeekActive && (
                                            <div className="mt-2 pt-1.5 border-t border-[#3a306e] font-mono text-[11px] text-[#67e8f9] space-y-0.5">
                                              {spell.formulas.map((f, i) => (
                                                <div key={i}>• {f}</div>
                                              ))}
                                            </div>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : (
                                /* Floor 1 Boss: 6 Floor 1 spell cards */
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                  {spellsByFloorMap[1].map((spell) => {
                                    const visual = SPELL_VISUALS[spell.id] || SPELL_VISUALS.s1;
                                    const wasTriedWrong = wrongSpellIds.includes(spell.id);
                                    const isJustChosenCorrect =
                                      spellFeedback?.isCorrect &&
                                      spellFeedback.chosenSpellId === spell.id;

                                    return (
                                      <button
                                        key={spell.id}
                                        type="button"
                                        disabled={
                                          spellFeedback !== null || wasTriedWrong || pendingFaint
                                        }
                                        data-spell-id={spell.id}
                                        onClick={() => handleSelectBossSpell(spell.id)}
                                        style={{
                                          borderColor: isJustChosenCorrect
                                            ? '#38d864'
                                            : wasTriedWrong
                                            ? '#e83b47'
                                            : visual.color,
                                        }}
                                        className={`p-3 border-2 text-left flex flex-col justify-between transition-colors ${
                                          isJustChosenCorrect
                                            ? 'bg-[#0a1714]'
                                            : wasTriedWrong
                                            ? 'bg-[#291324] opacity-65 cursor-not-allowed'
                                            : 'bg-[#16112b] hover:bg-[#1f193d]'
                                        }`}
                                      >
                                        <div>
                                          <div
                                            className="font-pixel text-[10px] mb-1"
                                            style={{
                                              color: wasTriedWrong ? '#ff6b7a' : visual.color,
                                            }}
                                          >
                                            {wasTriedWrong ? '✕ ' : ''}MANTRA #{spell.topicId} (
                                            {spell.id.toUpperCase()})
                                          </div>
                                          <div className="font-pixel text-xs text-[#f4f1ea] leading-snug">
                                            {spell.name}
                                          </div>
                                        </div>

                                        {formulaPeekActive && (
                                          <div className="mt-2 pt-2 border-t border-[#3a306e] font-mono text-[11px] text-[#67e8f9] space-y-0.5">
                                            {spell.formulas.map((f, i) => (
                                              <div key={i}>• {f}</div>
                                            ))}
                                          </div>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Wrong Spell Fizzle Feedback — Explains mismatch & requires picking right spell! */}
                              {spellFeedback && !spellFeedback.isCorrect && (
                                <div className="bg-[#291324] border-2 border-[#e83b47] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                  <div>
                                    <div className="font-pixel text-[10px] text-[#ff6b7a]">
                                      {pendingFaint || hearts === 0
                                        ? '✕ MANTRA TIDAK COCOK — HATI TERAKHIR HABIS (0/3 HP)!'
                                        : '✕ MANTRA GAGAL / TIDAK COCOK! (-1 HATI)'}
                                    </div>
                                    <p className="font-vt text-xl text-[#f4f1ea] mt-1 leading-snug">
                                      {spellFeedback.mismatchReason}
                                    </p>
                                  </div>
                                  {pendingFaint || hearts === 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        playClick();
                                        setSpellFeedback(null);
                                        setPendingFaint(false);
                                        setIsFainted(true);
                                      }}
                                      className="pixel-btn px-4 py-2 bg-[#e83b47] text-[#f4f1ea] font-pixel text-[10px] shrink-0"
                                    >
                                      Lanjut (Pulihkan Diri) →
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        playClick();
                                        setSpellFeedback(null);
                                      }}
                                      className="pixel-btn px-4 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px] shrink-0"
                                    >
                                      Pilih Mantra Lain →
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* STEP 2: Active Formula Banner + Interactive Challenge OR Shuffled MCQ */}
                          {phaseStep === 'calc' && (
                            <div className="space-y-3">
                              {/* Carried-Over / Active Formula Peek Banner in Step 2! */}
                              {formulaPeekActive && requiredSpell && (
                                <div
                                  role="note"
                                  data-testid="boss-step2-formula-banner"
                                  className="bg-[#0d1b2a] border-2 border-[#3ac5eb] p-3.5 space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-pixel text-[10px] text-[#67e8f9]">
                                      🧪 REFERENSI RUMUS MANTRA AKTIF: {requiredSpell.name.toUpperCase()}
                                    </span>
                                    {SPELL_VISUALS[requiredSpell.id] && (
                                      <span className="font-mono text-xs text-[#f5b935]">
                                        [{SPELL_VISUALS[requiredSpell.id].runeSymbol}]
                                      </span>
                                    )}
                                  </div>
                                  <ul className="space-y-1">
                                    {requiredSpell.formulas.map((formula, idx) => (
                                      <li
                                        key={idx}
                                        className="font-mono text-xs sm:text-sm text-[#f4f1ea]"
                                      >
                                        • {formula}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="font-pixel text-[10px] text-[#4ade80]">
                                  {currentVariant.interactiveChallenge
                                    ? 'LANGKAH 2 — SIMULASI INTERAKTIF & HANCURKAN SEGMEN PERISAI BOS:'
                                    : 'LANGKAH 2 — HITUNG & HANCURKAN SEGMEN PERISAI BOS:'}
                                </div>

                                {/* Active Relic: Lensa Eliminasi for Boss MCQ Phases */}
                                {!currentVariant.interactiveChallenge &&
                                  relicEffects.eliminationLensUses > 0 && (
                                    <button
                                      type="button"
                                      disabled={!canUseBossLens}
                                      onClick={handleUseBossLens}
                                      className="pixel-btn px-2.5 py-1 bg-[#0b1626] text-[#22d3ee] border-[#22d3ee] font-pixel text-[10px] gap-1.5"
                                      title="Eliminasi 1 opsi pengecoh salah di soal bos pilihan ganda"
                                    >
                                      <PixelLensSprite size={14} />
                                      <span>Lensa Eliminasi (Sisa: {lensUsesRemaining})</span>
                                    </button>
                                  )}
                              </div>

                              {/* Interactive Non-MCQ Boss Phase */}
                              {currentVariant.interactiveChallenge ? (
                                <div
                                  data-testid="boss-interactive-challenge"
                                  className={calcFeedback ? 'pointer-events-none opacity-80' : ''}
                                >
                                  <React.Suspense
                                    fallback={
                                      <div
                                        role="status"
                                        className="bg-[#120d26] border border-[#5c4e99] p-4 text-center font-pixel text-[10px] text-[#3ac5eb]"
                                      >
                                        ⏳ Memuat tantangan interaktif bos...
                                      </div>
                                    }
                                  >
                                    <LazyInteractivePracticeWidget
                                      key={`boss-${floorId}-p${currentPhaseData.phase}-v${currentVariantIndex}-${interactiveAttemptKey}`}
                                      activity={currentVariant.interactiveChallenge}
                                      accentColor={segmentBarColor}
                                      onResult={handleInteractiveBossResult}
                                    />
                                  </React.Suspense>
                                </div>
                              ) : (
                                /* Shuffled MCQ Options (NO data-correct DOM exposure!) */
                                <div className="space-y-2">
                                  {shuffledCalcOptions.map((opt, idx) => {
                                    const isSelected = selectedCalcOptionId === opt.optionId;
                                    const isEliminated = currentEliminatedCalcIds.includes(
                                      opt.optionId
                                    );
                                    const showResult = selectedCalcOptionId !== null;

                                    let btnStyle =
                                      'bg-[#16112b] border-[#5c4e99] text-[#f4f1ea] hover:border-[#f5b935]';
                                    let prefix = `${String.fromCharCode(65 + idx)}.`;

                                    if (isEliminated && !showResult) {
                                      btnStyle =
                                        'bg-[#0d0a1a] border-[#3a306e] text-[#94a3b8] line-through cursor-not-allowed';
                                      prefix = `✕ [LENSA] ${String.fromCharCode(65 + idx)}.`;
                                    } else if (showResult) {
                                      if (opt.isCorrect) {
                                        btnStyle =
                                          'bg-[#0a1714] border-[#38d864] text-[#4ade80] font-bold';
                                        prefix = `✓ [BENAR] ${String.fromCharCode(65 + idx)}.`;
                                      } else if (isSelected && !opt.isCorrect) {
                                        btnStyle = 'bg-[#291324] border-[#e83b47] text-[#ff6b7a]';
                                        prefix = `✕ [SALAH] ${String.fromCharCode(65 + idx)}.`;
                                      } else {
                                        btnStyle =
                                          'bg-[#0d0a1a] border-[#2b2352] text-[#c8c0e4]';
                                      }
                                    }

                                    return (
                                      <button
                                        key={opt.optionId}
                                        type="button"
                                        disabled={showResult || isEliminated || pendingFaint}
                                        onClick={() => handleSelectBossCalcOption(opt)}
                                        className={`w-full text-left p-3 border-2 font-vt text-lg sm:text-xl flex items-start gap-2.5 ${btnStyle}`}
                                      >
                                        <span className="font-pixel text-[10px] mt-1 shrink-0">
                                          {prefix}
                                        </span>
                                        <span>{opt.text}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Step 2 Explanation + Continue / Delayed Faint Button */}
                              {calcFeedback && (
                                <div
                                  className={`p-3.5 border-2 ${
                                    calcFeedback.isCorrect
                                      ? 'bg-[#0a1714] border-[#38d864]'
                                      : 'bg-[#291324] border-[#e83b47]'
                                  }`}
                                >
                                  <div className="font-pixel text-[10px] text-[#f5b935] mb-1">
                                    {calcFeedback.isCorrect
                                      ? `✓ SEGMEN FASE ${currentPhaseData.phase} HANCUR!`
                                      : pendingFaint || hearts === 0
                                      ? '✕ PERHITUNGAN MELESET — HATI TERAKHIR HABIS (0/3 HP) · PENJELASAN:'
                                      : '✕ PERHITUNGAN MELESET (-1 HATI) — PENJELASAN:'}
                                  </div>
                                  <p className="font-vt text-xl text-[#f4f1ea] leading-snug">
                                    {calcFeedback.explanation}
                                  </p>
                                  <div className="mt-3 flex justify-end">
                                    <button
                                      type="button"
                                      onClick={handleProceedAfterCalc}
                                      className={`pixel-btn px-4 py-2 font-pixel text-[10px] ${
                                        pendingFaint || hearts === 0
                                          ? 'bg-[#e83b47] text-[#f4f1ea]'
                                          : 'bg-[#f5b935] text-[#0d0a1a]'
                                      }`}
                                    >
                                      {pendingFaint || hearts === 0
                                        ? 'Lanjut (Pulihkan Diri) →'
                                        : calcFeedback.isCorrect
                                        ? currentPhaseData.phase < totalSpellbookPhases
                                          ? `Lanjut ke Fase ${currentPhaseData.phase + 1} →`
                                          : 'Lanjut ke Segel Akhir Bos →'
                                        : 'Ulangi Fase Ini (Varian Berikutnya) →'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}

                  {/* HONEST INDIVIDUAL REFLECTION CHECKLIST (NO 1-Click Check-All shortcut!) */}
                  {(!isSpellbookBoss || allPhasesCleared) && (
                    <>
                      {isSpellbookBoss && !bossDefeatedAnim && (
                        <div className="bg-[#0a1714] border-2 border-[#38d864] p-3.5 font-vt text-xl text-[#4ade80]">
                          ★ Seluruh {totalSpellbookPhases} segmen perisai{' '}
                          <strong>{bossDisplayName}</strong> telah dihancurkan! Sekarang refleksikan
                          dan centang satu per satu daftar <strong>Tanda sudah paham</strong>
                          {floor.id !== 1 ? ' serta Tantangan Bos' : ''} di bawah untuk mengklaim
                          Lencana <strong>{floor.boss.badge.name}</strong>, Relik{' '}
                          <strong>{bossRelicDisplayName}</strong>, dan +{BOSS_XP} XP!
                        </div>
                      )}

                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                          <div className="font-pixel text-xs text-[#f5b935]">
                            REFLEKSI JUJUR &ldquo;TANDA SUDAH PAHAM&rdquo; ({checkedCount}/
                            {totalChecklistCount})
                          </div>
                          <span className="font-vt text-base text-[#c8c0e4]">
                            Centang tiap kriteria satu per satu setelah benar-benar kamu kuasai.
                          </span>
                        </div>

                        <div className="space-y-2">
                          {floor.topics.map((t) => {
                            const isItemChecked = Boolean(checkedItems[t.id]);
                            return (
                              <label
                                key={t.id}
                                className={`flex items-start gap-3 p-3 border-2 cursor-pointer select-none transition-colors ${
                                  isItemChecked
                                    ? 'bg-[#0a1714] border-[#38d864]'
                                    : 'bg-[#120d26] border-[#5c4e99] hover:border-[#f5b935]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isItemChecked}
                                  onChange={() => handleToggleTopicCheck(t.id)}
                                  className="mt-1 w-5 h-5 accent-[#38d864] cursor-pointer shrink-0"
                                />
                                <div className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
                                  <span className="text-[#f5b935] font-bold">
                                    #{t.number} {t.name}:
                                  </span>{' '}
                                  {t.understandingSign}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Real-world Challenge Confirmation (Floors 2-5 & DLC Floor 7) */}
                      {floor.id !== 1 && (
                        <div className="bg-[#120d26] border-2 border-[#e83b47] p-4">
                          <div className="font-pixel text-xs text-[#ff6b7a] mb-2">
                            TANTANGAN BOS {isDlcBoss ? 'SAYAP GENAI (L3.5)' : `LANTAI ${floor.id}`}
                          </div>
                          <p className="font-vt text-xl sm:text-2xl text-[#f4f1ea] leading-snug mb-3">
                            &ldquo;{floor.boss.challenge}&rdquo;
                          </p>
                          <label className="flex items-start gap-3 cursor-pointer select-none bg-[#16112b] border-2 border-[#f5b935] p-3">
                            <input
                              type="checkbox"
                              checked={challengeReady}
                              onChange={(e) => {
                                playClick();
                                setChallengeReady(e.target.checked);
                              }}
                              className="mt-1 w-5 h-5 accent-[#f5b935] cursor-pointer shrink-0"
                            />
                            <span className="font-vt text-lg sm:text-xl text-[#f4f1ea]">
                              Saya siap menyelesaikan{' '}
                              <strong className="text-[#f5b935]">Tantangan Bos</strong> gabungan di
                              atas secara mandiri!
                            </span>
                          </label>
                        </div>
                      )}

                      {/* Victory Banner + Canonical Relic Drop */}
                      {bossDefeatedAnim && (
                        <m.div
                          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 12 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          role="status"
                          aria-live="polite"
                          className="pixel-box-gold p-4 bg-[#120d26] space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                            <div>
                              <div className="font-pixel text-xs text-[#4ade80]">
                                ★ {bossDisplayName.toUpperCase()} DITAKLUKKAN! (+
                                {claimedBossXP !== null
                                  ? claimedBossXP
                                  : alreadyDefeated
                                  ? 0
                                  : BOSS_XP}{' '}
                                XP)
                              </div>
                              <div className="font-vt text-xl text-[#f4f1ea] mt-1">
                                Lencana diperoleh:{' '}
                                <strong className="text-[#f5b935]">{floor.boss.badge.name}</strong>
                              </div>
                              <div className="font-vt text-lg text-[#3ac5eb]">
                                {isDlcBoss ? (
                                  <span className="text-[#67e8f9]">
                                    Selamat! Kamu telah menaklukkan Sayap Ekspansi GenAI &amp; Agen
                                    (Opsional). Progres Bos Inti saat ini: {coreDefeatedCount}/5.
                                  </span>
                                ) : floor.id === 5 ? (
                                  <div className="space-y-1">
                                    <div className="font-bold text-[#fb923c]">
                                      Bos Inti dikalahkan: {coreDefeatedCount}/5
                                    </div>
                                    {coreDefeatedCount < 5 ? (
                                      <div className="text-[#f4f1ea]">
                                        Menara Master (Lantai 6) baru terbuka setelah semua 5 Bos
                                        Inti dikalahkan. Yang belum ditaklukkan:{' '}
                                        <strong className="text-[#f5b935]">
                                          {undefeatedCoreBossFloors
                                            .map((f) => `Lantai ${f.id} (${f.boss.name})`)
                                            .join(', ')}
                                        </strong>
                                        .
                                      </div>
                                    ) : (
                                      <div className="text-[#4ade80]">
                                        Seluruh 5 Bos Lantai Inti telah ditaklukkan! Menara Master
                                        (Lantai 6) kini terbuka!
                                      </div>
                                    )}
                                  </div>
                                ) : floor.id === 4 ? (
                                  `Aula Guild (Lantai 5) menunggu: 8 quest paralel · Bos Inti ditaklukkan: ${coreDefeatedCount}/5`
                                ) : floor.id === 3 ? (
                                  'Pintu Lantai 4 DAN Sayap Ekspansi GenAI & Agen (Opsional L3.5) kini telah terbuka!'
                                ) : (
                                  `Pintu Lantai ${floor.id + 1} kini telah terbuka!`
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-3 bg-[#0d0a1a] border-2 border-[#f5b935] p-3 shrink-0">
                              <RelicSprite iconType={floor.boss.relic.iconType} size={42} />
                              <div>
                                <div className="font-pixel text-[10px] text-[#f5b935]">
                                  RELIK BOS JATUH!
                                </div>
                                <div className="font-vt text-xl text-[#f4f1ea]">
                                  {bossRelicDisplayName}
                                </div>
                              </div>
                            </div>
                          </div>
                        </m.div>
                      )}

                      {/* Action Footer */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            playClick();
                            closeBossBattle();
                          }}
                          className="pixel-btn px-4 py-2.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-xs"
                        >
                          Kembali ke Peta
                        </button>

                        {!bossDefeatedAnim ? (
                          <button
                            type="button"
                            disabled={!canClaimBossVictory}
                            onClick={handleDefeatBoss}
                            className="pixel-btn px-5 py-3 bg-[#e83b47] text-[#f4f1ea] font-pixel text-xs gap-2"
                          >
                            <PixelSwordSprite size={18} />
                            <span>Klaim Kemenangan Bos!</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              playClick();
                              closeBossBattle();
                              if (isDlcBoss) {
                                if (isFloorUnlocked(4, defeatedBosses)) {
                                  selectFloor(4);
                                } else {
                                  selectFloor(1);
                                }
                              } else {
                                const nextFloor = floor.id < 5 ? floor.id + 1 : 6;
                                selectFloor(nextFloor);
                              }
                            }}
                            className="pixel-btn px-5 py-3 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs"
                          >
                            {isDlcBoss
                              ? isFloorUnlocked(4, defeatedBosses)
                                ? 'Lanjut ke Lantai 4 (Edge AI & IoT) →'
                                : 'Kembali ke Lantai 1 →'
                              : floor.id === 4
                              ? 'Kunjungi Aula Guild (8 Quest Paralel) →'
                              : floor.id < 4
                              ? `Masuki Lantai ${floor.id + 1} →`
                              : 'Masuki Menara Master (Lantai 6) →'}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
};
