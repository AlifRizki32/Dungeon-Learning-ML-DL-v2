import React, { useEffect, useMemo, useRef, useState } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { ALL_FLOORS_WITH_DLC } from '../data/roadmap';
import { useGameStore } from '../store/useGameStore';
import { calculateRoomXP } from '../game/formulas';
import {
  ECHO_BONUS_XP,
  MAX_HEARTS,
  SPELL_VISUALS,
  buildBattleDeck,
  calculateRoomCritBonusXP,
  evaluateFloor1Battle,
  getActiveRelicEffects,
  getAvatarPerk,
  getMonsterDialogue,
  getTopicContent,
} from '../game/spellbookEngine';
import type {
  PreparedBattleQuestion,
  ShuffledOption,
  SpellAnimStyle,
  SpellVisualTheme,
} from '../game/spellbookEngine';
import { useFloorContent } from '../game/contentLoader';
import {
  AvatarSprite,
  MonsterSprite,
  PixelHeartSprite,
  PixelLensSprite,
  PixelSwordSprite,
  RelicSprite,
} from './PixelSprites';
import type { SpriteCombatState } from './PixelSprites';
import { ScrollPanel } from './ScrollView';
import { useSound } from '../hooks/useSound';
import { useReducedMotion } from '../hooks/useReducedMotion';

const PARTICLE_OFFSETS = [
  { x: -55, y: -45, color: '#38d864' },
  { x: 55, y: -40, color: '#f5b935' },
  { x: -65, y: 15, color: '#3ac5eb' },
  { x: 65, y: 20, color: '#e83b47' },
  { x: -30, y: -65, color: '#9b5de5' },
  { x: 35, y: -60, color: '#f4f1ea' },
  { x: -40, y: 50, color: '#f5b935' },
  { x: 45, y: 55, color: '#38d864' },
];

type RoomStep = 'scroll' | 'battle' | 'reward';

function getSpellCastAnimateProps(animStyle: SpellAnimStyle, reduceMotion: boolean) {
  if (reduceMotion) {
    return { opacity: 1, scale: 1, x: 0 };
  }
  switch (animStyle) {
    case 'beam':
      return { opacity: 1, scale: [0.8, 1.15, 1], x: [-25, 25, 0] };
    case 'orbs':
      return { opacity: 1, scale: [0.65, 1.2, 1], y: [-10, 8, 0] };
    case 'lightning':
      return { opacity: 1, x: [-16, 16, -8, 8, 0], scale: [0.9, 1.2, 1] };
    case 'grid':
      return { opacity: 1, scale: [0.7, 1.15, 1], rotate: [-4, 4, 0] };
    case 'spiral':
      return { opacity: 1, rotate: [-12, 12, 0], scale: [0.75, 1.18, 1] };
    case 'code':
      return { opacity: 1, x: [-22, 14, 0], scale: [0.85, 1.14, 1] };
    case 'roots':
      return { opacity: 1, scale: [0.7, 1.18, 1], y: [18, -6, 0] };
    case 'leaves':
      return { opacity: 1, rotate: [-8, 8, -4, 0], x: [-20, 20, 0] };
    case 'prisms':
      return { opacity: 1, scale: [0.6, 1.22, 1], rotate: [0, 4, -4, 0] };
    case 'forge':
      return { opacity: 1, y: [-18, 6, 0], scale: [1.2, 0.92, 1] };
    case 'constellation':
      return { opacity: 1, scale: [0.5, 1.15, 1], x: [-15, 15, 0] };
    case 'synapse':
      return { opacity: 1, scale: [0.75, 1.2, 1], y: [-10, 6, 0] };
    case 'tensor':
      return { opacity: 1, x: [-30, 18, 0], scale: [0.9, 1.18, 1] };
    case 'kernel':
      return { opacity: 1, scale: [0.6, 1.16, 1], rotate: [-5, 5, 0] };
    case 'sequence':
      return { opacity: 1, x: [-28, 12, -6, 0], scale: [0.85, 1.1, 1] };
    case 'attention':
      return { opacity: 1, scale: [0.5, 1.25, 1], y: [-14, 4, 0] };
    case 'schedule':
      return { opacity: 1, rotate: [0, 10, -10, 0], scale: [0.7, 1.15, 1] };
    case 'pipeline':
      return { opacity: 1, x: [-30, 15, 0], scale: [0.85, 1.15, 1] };
    case 'quantize':
      return { opacity: 1, scale: [1.3, 0.75, 1], y: [-12, 4, 0] };
    case 'edge':
      return { opacity: 1, scale: [0.65, 1.2, 1], rotate: [-4, 4, 0] };
    // Floor 5 Guild Quest 8 dedicated animStyles
    case 'compass':
      return { opacity: 1, rotate: [-15, 15, 0], scale: [0.7, 1.18, 1] };
    case 'lens':
      return { opacity: 1, scale: [0.5, 1.25, 1], x: [-12, 12, 0] };
    case 'circuit':
      return { opacity: 1, x: [-28, 14, 0], scale: [0.85, 1.15, 1] };
    case 'scale':
      return { opacity: 1, rotate: [-10, 10, -5, 0], scale: [0.8, 1.15, 1] };
    case 'shield':
      return { opacity: 1, scale: [1.25, 0.9, 1], y: [-8, 4, 0] };
    case 'mic':
      return { opacity: 1, scale: [0.6, 1.22, 1], y: [-12, 6, 0] };
    case 'map':
      return { opacity: 1, x: [-22, 16, 0], scale: [0.75, 1.15, 1] };
    case 'vault':
      return { opacity: 1, scale: [0.7, 1.2, 1], rotate: [0, -8, 8, 0] };
  }
}

export const BattleModal: React.FC = () => {
  const selectedTopicId = useGameStore((s) => s.selectedTopicId);
  const completedRooms = useGameStore((s) => s.completedRooms);
  const quizBonusClaimedRooms = useGameStore((s) => s.quizBonusClaimedRooms);
  const echoBonusClaimedRooms = useGameStore((s) => s.echoBonusClaimedRooms);
  const quizBestScores = useGameStore((s) => s.quizBestScores);
  const bestScoreByTopic = useGameStore((s) => s.bestScoreByTopic);
  const questionStats = useGameStore((s) => s.questionStats);
  const relics = useGameStore((s) => s.relics);
  const avatarId = useGameStore((s) => s.avatarId);
  const playerName = useGameStore((s) => s.playerName);
  const closeRoomBattle = useGameStore((s) => s.closeRoomBattle);
  const defeatRoom = useGameStore((s) => s.defeatRoom);
  const recordQuizAttempt = useGameStore((s) => s.recordQuizAttempt);
  const recordQuestionAnswer = useGameStore((s) => s.recordQuestionAnswer);
  const evidenceNotes = useGameStore((s) => s.evidenceNotes);
  const setEvidenceNote = useGameStore((s) => s.setEvidenceNote);
  const setView = useGameStore((s) => s.setView);

  const reduceMotion = useReducedMotion();
  const { playAttack, playDefeat, playPlayerHit, playClick, playCast, playFizzle } = useSound();

  const modalRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const initializedKeyRef = useRef<string | null>(null);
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
    () => ALL_FLOORS_WITH_DLC.find((f) => f.topics.some((t) => t.id === selectedTopicId)),
    [selectedTopicId]
  );
  const topic = useMemo(
    () => floor?.topics.find((t) => t.id === selectedTopicId),
    [floor, selectedTopicId]
  );

  // Dynamically load the floor's JSON content + lessons chunk on demand
  const floorContentState = useFloorContent(floor?.id ?? 1);
  const topicContent = useMemo(
    () => (topic ? getTopicContent(topic.id) : undefined),
    [topic, floorContentState.loaded, floorContentState.content]
  );
  const hasQuizContent = Boolean(topicContent && topicContent.quiz.length > 0);

  const alreadyCompleted = topic ? completedRooms.includes(topic.id) : false;
  const bonusAlreadyClaimed = topic ? quizBonusClaimedRooms.includes(topic.id) : false;
  const echoAlreadyClaimed = topic ? echoBonusClaimedRooms.includes(topic.id) : false;

  const relicEffects = useMemo(() => getActiveRelicEffects(relics), [relics]);
  const avatarPerk = useMemo(() => getAvatarPerk(avatarId), [avatarId]);

  const [roomStep, setRoomStep] = useState<RoomStep>('scroll');
  const [isChecked, setIsChecked] = useState(false);
  const [monsterHP, setMonsterHP] = useState(100);
  const [monsterState, setMonsterState] = useState<SpriteCombatState>('idle');
  const [playerHitAlert, setPlayerHitAlert] = useState(false);
  const [spellCastEffect, setSpellCastEffect] = useState<{
    spellId: string;
    spellName: string;
    color: string;
    runeSymbol: string;
    animStyle: SpellVisualTheme['animStyle'];
  } | null>(null);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const [victoryReward, setVictoryReward] = useState<{
    totalXP: number;
    baseXP: number;
    bonusXP: number;
    echoXP: number;
    unlockedSpellId: string | null;
  } | null>(null);

  // Battle Question Deck & Active Perks state
  const [battleDeck, setBattleDeck] = useState<PreparedBattleQuestion[]>([]);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [topicCorrectCount, setTopicCorrectCount] = useState(0);
  const [echoAnsweredCorrectly, setEchoAnsweredCorrectly] = useState(false);
  const [hearts, setHearts] = useState(MAX_HEARTS);
  const [pendingFaint, setPendingFaint] = useState(false);
  const [isFainted, setIsFainted] = useState(false);
  const [quizCompleted, setQuizCompleted] = useState(false);

  // Active Relic (Lensa Eliminasi) & Avatar Perk (Pemanah Sensor Hint Shield)
  const [lensUsedInBattle, setLensUsedInBattle] = useState(false);
  const [eliminatedOptionIdsByQ, setEliminatedOptionIdsByQ] = useState<Record<string, string[]>>(
    {}
  );
  const [hintShieldsUsed, setHintShieldsUsed] = useState(0);
  const [revealedHintByQ, setRevealedHintByQ] = useState<Record<string, string>>({});

  // Clear timers on unmount or topic close
  useEffect(() => {
    if (!selectedTopicId) {
      initializedKeyRef.current = null;
      clearScheduledTimers();
    }
    return () => clearScheduledTimers();
  }, [selectedTopicId]);

  // Initialize room state once topic & its lazy floor content are ready
  useEffect(() => {
    if (!selectedTopicId || !topic) return;
    if (floorContentState.loading && !topicContent) return;

    const initKey = `${selectedTopicId}:${Boolean(topicContent)}`;
    if (initializedKeyRef.current === initKey) return;
    initializedKeyRef.current = initKey;

    clearScheduledTimers();
    const done = completedRooms.includes(topic.id);

    // For already-completed rooms (e.g. "Latih Ulang" from Dashboard), launch straight into
    // an active replay battle with fresh HP & shuffled deck instead of a dead 0-HP screen or fake 5/5!
    setRoomStep(topicContent && !done ? 'scroll' : 'battle');
    setIsChecked(done);
    setMonsterHP(100);
    setMonsterState('idle');
    setPlayerHitAlert(false);
    setSpellCastEffect(null);
    setRetryMessage(null);
    setVictoryReward(null);
    setLensUsedInBattle(false);
    setEliminatedOptionIdsByQ({});
    setHintShieldsUsed(0);
    setRevealedHintByQ({});

    if (topicContent && topicContent.quiz.length > 0) {
      const deck = buildBattleDeck(topic.id, completedRooms, questionStats);
      setBattleDeck(deck);
      setCurrentQIndex(0);
      setSelectedOptionId(null);
      setTopicCorrectCount(0);
      setEchoAnsweredCorrectly(false);
      setHearts(MAX_HEARTS);
      setPendingFaint(false);
      setIsFainted(false);
      setQuizCompleted(false);
    } else {
      setBattleDeck([]);
      setCurrentQIndex(0);
      setSelectedOptionId(null);
      setTopicCorrectCount(0);
      setEchoAnsweredCorrectly(false);
      setHearts(MAX_HEARTS);
      setPendingFaint(false);
      setIsFainted(false);
      setQuizCompleted(true);
    }
  }, [selectedTopicId, topic, topicContent, floorContentState.loading, completedRooms, questionStats]);

  // Body scroll-lock, focus trap, focus restore & Escape close
  useEffect(() => {
    if (!selectedTopicId) return undefined;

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
        closeRoomBattle();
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
  }, [selectedTopicId, closeRoomBattle]);

  const isOpen = Boolean(selectedTopicId && floor && topic);
  const topicQuestionCount = useMemo(() => {
    const nonEcho = battleDeck.filter((q) => !q.isEcho).length;
    return nonEcho > 0 ? nonEcho : 5;
  }, [battleDeck]);

  const baseRoomXP = topic ? calculateRoomXP(topic.weeks) : 0;
  const monsterDialogue = topic ? getMonsterDialogue(topic.id) : '';
  const currentQuestion = battleDeck[currentQIndex];

  const quizEval = hasQuizContent
    ? evaluateFloor1Battle(topicCorrectCount, topicQuestionCount)
    : { passedQuiz: true, scorePercent: 100 };

  const isInRoomQuiz = isOpen && roomStep === 'battle' && hasQuizContent && !quizCompleted && !isFainted;

  const canAttack =
    isChecked &&
    (!hasQuizContent || (quizCompleted && quizEval.passedQuiz && !isFainted && !pendingFaint)) &&
    roomStep === 'battle';

  const bestScore = topic ? bestScoreByTopic[topic.id] ?? quizBestScores[topic.id] : undefined;
  const potentialCritBonusXP = calculateRoomCritBonusXP(baseRoomXP, bonusAlreadyClaimed);
  const activeSpellTheme = topicContent
    ? SPELL_VISUALS[topicContent.spell.id] || SPELL_VISUALS.s1
    : SPELL_VISUALS.s1;

  const currentQuestionKey = currentQuestion ? `${currentQIndex}-${currentQuestion.id}` : '';
  const currentEliminatedIds = currentQuestionKey
    ? eliminatedOptionIdsByQ[currentQuestionKey] || []
    : [];
  const currentQuestionHint = currentQuestionKey ? revealedHintByQ[currentQuestionKey] : undefined;

  const remainingWrongOptions = currentQuestion
    ? currentQuestion.shuffledOptions.filter(
        (opt) => !opt.isCorrect && !currentEliminatedIds.includes(opt.optionId)
      )
    : [];

  const canUseEliminationLens =
    relicEffects.eliminationLensUses > 0 &&
    !lensUsedInBattle &&
    selectedOptionId === null &&
    !isFainted &&
    !pendingFaint &&
    !quizCompleted &&
    remainingWrongOptions.length >= 2;

  const hintShieldsRemaining = Math.max(0, avatarPerk.battleHintShields - hintShieldsUsed);
  const canUseHintShield =
    avatarPerk.battleHintShields > 0 &&
    hintShieldsRemaining > 0 &&
    !currentQuestionHint &&
    selectedOptionId === null &&
    !isFainted &&
    !pendingFaint &&
    !quizCompleted &&
    Boolean(currentQuestion);

  const handleUseEliminationLens = () => {
    if (!canUseEliminationLens || !currentQuestion) return;
    playClick();
    const targetWrong =
      remainingWrongOptions[Math.floor(Math.random() * remainingWrongOptions.length)];
    if (!targetWrong) return;
    setLensUsedInBattle(true);
    setEliminatedOptionIdsByQ((prev) => ({
      ...prev,
      [currentQuestionKey]: [...(prev[currentQuestionKey] || []), targetWrong.optionId],
    }));
  };

  const handleUseHintShield = () => {
    if (!canUseHintShield || !currentQuestion || !topic) return;
    playClick();
    const qContent = getTopicContent(currentQuestion.roadmapTopicId) || topicContent;
    const formulaCue = qContent?.spell.formulas?.[0];
    const summaryCue = qContent?.scroll.paragraphs?.[0];
    const hintMessage = formulaCue
      ? `Fokus pada prinsip Mantra "${currentQuestion.spellName}" (${formulaCue}). Periksa pilihan yang paling selaras dengan definisi atau arah perhitungannya.`
      : summaryCue
      ? `Ingat konsep inti "${currentQuestion.spellName}": ${summaryCue.slice(0, 150)}${summaryCue.length > 150 ? '…' : ''}`
      : `Perhatikan kembali cakupan inti "${topic.scope}" dan singkirkan opsi yang bertentangan dengan definisinya.`;

    setHintShieldsUsed((prev) => prev + 1);
    setRevealedHintByQ((prev) => ({
      ...prev,
      [currentQuestionKey]: hintMessage,
    }));
  };

  const handleSelectOption = (option: ShuffledOption) => {
    if (
      selectedOptionId !== null ||
      isFainted ||
      pendingFaint ||
      quizCompleted ||
      !currentQuestion ||
      currentEliminatedIds.includes(option.optionId)
    ) {
      return;
    }
    setSelectedOptionId(option.optionId);
    setRetryMessage(null);

    // Record per-question history for Dojo weighted sampling
    recordQuestionAnswer(currentQuestion.id, option.isCorrect);

    if (option.isCorrect) {
      playCast();
      const visual = SPELL_VISUALS[currentQuestion.spellId] || SPELL_VISUALS.s1;
      setSpellCastEffect({
        spellId: currentQuestion.spellId,
        spellName: currentQuestion.spellName,
        color: visual.color,
        runeSymbol: visual.runeSymbol,
        animStyle: visual.animStyle,
      });

      if (currentQuestion.isEcho) {
        setEchoAnsweredCorrectly(true);
      } else {
        setTopicCorrectCount((prev) => prev + 1);
      }

      setMonsterState('hit');
      setMonsterHP((prev) => Math.max(15, prev - 18));
      scheduleTimer(() => {
        setSpellCastEffect(null);
        setMonsterState((prev) => (prev === 'defeated' ? 'defeated' : 'idle'));
      }, 650);
    } else {
      // Stagger playFizzle and playPlayerHit by 180ms so sawtooth waves don't clash at t=0
      playFizzle();
      scheduleTimer(() => playPlayerHit(), 180);
      setPlayerHitAlert(true);
      const nextHearts = Math.max(0, hearts - 1);
      setHearts(nextHearts);
      scheduleTimer(() => {
        setPlayerHitAlert(false);
      }, 500);
      // Delay faint transition until player finishes reading the explanation!
      if (nextHearts === 0) {
        setPendingFaint(true);
      }
    }
  };

  const handleNextQuestion = () => {
    if (!topic) return;
    playClick();

    if (pendingFaint || hearts === 0) {
      setPendingFaint(false);
      setIsFainted(true);
      return;
    }

    if (currentQIndex + 1 < battleDeck.length) {
      setCurrentQIndex((prev) => prev + 1);
      setSelectedOptionId(null);
    } else {
      setQuizCompleted(true);
      setSelectedOptionId(null);
      const finalEval = evaluateFloor1Battle(topicCorrectCount, topicQuestionCount);
      recordQuizAttempt(topic.id, finalEval.scorePercent);
    }
  };

  const handleRetryQuiz = () => {
    if (!topic) return;
    playClick();
    if (hasQuizContent && topicCorrectCount > 0) {
      const partialEval = evaluateFloor1Battle(topicCorrectCount, topicQuestionCount);
      recordQuizAttempt(topic.id, partialEval.scorePercent);
    }
    const reshuffledDeck = buildBattleDeck(topic.id, completedRooms, questionStats);
    setBattleDeck(reshuffledDeck);
    setCurrentQIndex(0);
    setSelectedOptionId(null);
    setTopicCorrectCount(0);
    setEchoAnsweredCorrectly(false);
    setHearts(MAX_HEARTS);
    setPendingFaint(false);
    setIsFainted(false);
    setQuizCompleted(false);
    setMonsterHP(100);
    setMonsterState('idle');
    setRetryMessage(null);
    setLensUsedInBattle(false);
    setEliminatedOptionIdsByQ({});
    setHintShieldsUsed(0);
    setRevealedHintByQ({});
  };

  const handleAttack = () => {
    if (!canAttack || !topic) return;
    playAttack();
    setRetryMessage(null);
    setMonsterState('hit');
    setMonsterHP(0);

    scheduleTimer(() => {
      playDefeat();
      setMonsterState('defeated');
      const result = defeatRoom(
        topic.id,
        hasQuizContent ? topicCorrectCount : 0,
        hasQuizContent ? quizEval.scorePercent : undefined,
        hasQuizContent ? echoAnsweredCorrectly : false
      );
      setVictoryReward({
        totalXP: result.xpGained,
        baseXP: result.baseXPGained,
        bonusXP: result.bonusXPGained,
        echoXP: result.echoXPGained,
        unlockedSpellId: result.unlockedSpellId,
      });
      setRoomStep('reward');
    }, 360);
  };

  const handleNotReady = () => {
    playPlayerHit();
    setPlayerHitAlert(true);
    setRetryMessage('Ulangi topik ini sebelum lanjut');
    scheduleTimer(() => {
      setPlayerHitAlert(false);
    }, 550);
  };

  const monsterHpBarColor = !floor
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
    : '#e83b47';

  return (
    <AnimatePresence>
      {isOpen && floor && topic && (
        <m.div
          key={`battle-modal-${topic.id}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.1 : 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="battle-modal-title"
          data-in-room-quiz={isInRoomQuiz ? 'true' : undefined}
        >
          <m.div
            ref={modalRef}
            tabIndex={-1}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
            animate={
              playerHitAlert && !reduceMotion
                ? { opacity: 1, scale: 1, x: [-12, 12, -10, 10, -5, 5, 0] }
                : { opacity: 1, scale: 1, x: 0, y: 0 }
            }
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: reduceMotion ? 0.12 : 0.28 }}
            className={`w-full max-w-3xl my-auto outline-none ${
              playerHitAlert ? 'pixel-box-red' : 'pixel-box'
            } bg-[#16112b] overflow-hidden`}
          >
            {/* Dynamic Floor Content Loading Screen */}
            {floorContentState.loading && !topicContent ? (
              <div className="p-8 text-center space-y-4">
                <div className="flex items-center justify-between border-b-2 border-[#3a306e] pb-3">
                  <h2 id="battle-modal-title" className="font-pixel text-xs sm:text-sm text-[#f5b935]">
                    MEMUAT RUANG TOPIK #{topic.number}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      closeRoomBattle();
                    }}
                    aria-label="Tutup Panel Pertarungan"
                    className="pixel-btn px-2.5 py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-xs"
                  >
                    ✕
                  </button>
                </div>
                <div className="py-8 space-y-2" role="status" aria-live="polite">
                  <div className="font-pixel text-xs text-[#3ac5eb]">
                    ⏳ MEMBUKA GULUNGAN &amp; BANK SOAL {floor.shortTitle.toUpperCase()}...
                  </div>
                  <p className="font-vt text-xl text-[#c8c0e4]">
                    Menyiapkan mantra dan tantangan untuk {topic.name}.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* STEP 1: SCROLL ("GULUNGAN") SCREEN */}
                {topicContent && roomStep === 'scroll' && (
                  <ScrollPanel
                    topicContent={topicContent}
                    topicTitle={`Topik #${topic.number}: ${topic.name}`}
                    reduceMotion={reduceMotion}
                    mode="battle-entry"
                    onReadyToFight={() => setRoomStep('battle')}
                    onClose={closeRoomBattle}
                  />
                )}

                {/* STEP 2 & 3: BATTLE & REWARD SCREENS */}
                {(!topicContent || roomStep !== 'scroll') && (
                  <>
                    {/* Top Header Bar */}
                    <div className="bg-[#120d26] border-b-4 border-[#3a306e] p-3.5 sm:p-4 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-pixel text-[10px] text-[#f5b935]">
                          {floor.id === 7 ? 'SAYAP GENAI (L3.5)' : `LANTAI ${floor.id}`} · RUANG TOPIK #
                          {topic.number}
                          {topic.parallel ? ' · SIDE QUEST PARALEL' : ''}
                        </div>
                        <h2
                          id="battle-modal-title"
                          className="font-pixel text-xs sm:text-sm text-[#f4f1ea] mt-1"
                        >
                          {topic.name}
                        </h2>
                      </div>

                      <div className="flex items-center gap-2">
                        {topicContent && roomStep === 'battle' && (
                          <button
                            type="button"
                            onClick={() => {
                              playClick();
                              setRoomStep('scroll');
                            }}
                            className="pixel-btn px-2.5 py-1.5 bg-[#120d26] text-[#3ac5eb] border-[#3ac5eb] font-pixel text-[10px]"
                          >
                            📖 Buka Gulungan
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            playClick();
                            closeRoomBattle();
                          }}
                          aria-label="Tutup Panel Pertarungan"
                          className="pixel-btn px-2.5 py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-xs"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* Battle Arena Visual */}
                    <div className="p-4 sm:p-5 bg-[#0d0a1a] border-b-4 border-[#3a306e] relative overflow-hidden">
                      <div className="flex flex-col sm:flex-row items-center justify-around gap-4">
                        {/* Player Side + 3 Heart-HP + Active Perk Indicator */}
                        <div className="flex flex-col items-center">
                          <m.div
                            animate={
                              playerHitAlert && !reduceMotion
                                ? { filter: 'brightness(2) sepia(1) hue-rotate(-50deg)', scale: 0.9 }
                                : { filter: 'none', scale: 1 }
                            }
                            className="w-20 h-20 bg-[#16112b] border-2 border-[#38d864] flex items-center justify-center"
                          >
                            <AvatarSprite avatarId={avatarId} size={60} />
                          </m.div>
                          <span className="font-pixel text-[10px] text-[#38d864] mt-2">
                            {playerName}
                          </span>

                          {hasQuizContent && (
                            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
                              <div
                                className="flex items-center gap-1 bg-[#16112b] border border-[#5c4e99] px-2.5 py-1"
                                aria-label={`Hati Pemain: ${hearts} dari ${MAX_HEARTS}`}
                              >
                                {Array.from({ length: MAX_HEARTS }).map((_, idx) => (
                                  <PixelHeartSprite key={idx} filled={idx < hearts} size={16} />
                                ))}
                                <span className="font-pixel text-[10px] text-[#f4f1ea] ml-1 tabular-nums">
                                  {hearts}/{MAX_HEARTS}
                                </span>
                              </div>

                              {avatarPerk.battleHintShields > 0 && (
                                <span
                                  className="bg-[#0d1b2a] border border-[#3ac5eb] px-2 py-1 font-pixel text-[10px] text-[#3ac5eb]"
                                  title={avatarPerk.description}
                                >
                                  🏹 PERISAI HINT: {hintShieldsRemaining}/{avatarPerk.battleHintShields}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Center VS / Spell Cast Projectile & Rune Circle Animation */}
                        <div className="flex flex-col items-center relative min-w-[140px]">
                          <span className="font-pixel text-sm text-[#f5b935]">VS</span>
                          <AnimatePresence>
                            {spellCastEffect && (
                              <m.div
                                key="spell-cast-fx"
                                initial={{ opacity: 0, scale: 0.6, x: -30 }}
                                animate={getSpellCastAnimateProps(
                                  spellCastEffect.animStyle,
                                  reduceMotion
                                )}
                                exit={{ opacity: 0 }}
                                style={{
                                  borderColor: spellCastEffect.color,
                                  backgroundColor: '#0d0a1a',
                                  color: spellCastEffect.color,
                                }}
                                className="mt-1.5 px-2.5 py-1 border-2 font-pixel text-[10px] text-center shadow-[0_0_12px_rgba(56,216,100,0.4)]"
                              >
                                <div>★ {spellCastEffect.spellName.toUpperCase()}!</div>
                                <div className="font-mono text-[10px] text-[#f4f1ea] mt-0.5">
                                  [{spellCastEffect.runeSymbol}] KRITIKAL!
                                </div>
                              </m.div>
                            )}
                          </AnimatePresence>
                        </div>

                        {/* Monster Side + HP Bar */}
                        <div className="flex flex-col items-center relative w-52">
                          <div className="w-full mb-2">
                            <div className="flex justify-between font-pixel text-[10px] text-[#f4f1ea] mb-1 gap-1">
                              <span className="truncate">{topic.monsterName}</span>
                              <span className="text-[#ff6b7a] tabular-nums shrink-0">
                                {monsterHP}/100
                              </span>
                            </div>
                            <div
                              className="w-full h-3.5 bg-[#16112b] border-2 border-[#f4f1ea] p-0.5"
                              role="progressbar"
                              aria-valuenow={monsterHP}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`HP Monster ${topic.monsterName}`}
                            >
                              <div
                                className="h-full transition-[width] duration-300"
                                style={{
                                  width: `${monsterHP}%`,
                                  backgroundColor: monsterHpBarColor,
                                }}
                              />
                            </div>
                          </div>

                          <div className="w-20 h-20 bg-[#16112b] border-2 border-[#e83b47] flex items-center justify-center relative">
                            <m.div
                              animate={
                                monsterState === 'defeated'
                                  ? { opacity: 0.75, scale: 0.92 }
                                  : monsterState === 'hit' && !reduceMotion
                                  ? { x: [-8, 8, -6, 6, 0], scale: [1, 1.12, 0.95, 1] }
                                  : { opacity: 1, scale: 1 }
                              }
                              transition={{ duration: reduceMotion ? 0.1 : 0.35 }}
                            >
                              <MonsterSprite
                                type={floor.monsterType}
                                size={60}
                                state={monsterState}
                              />
                            </m.div>

                            {/* Pixel Particle Burst on Defeat */}
                            {roomStep === 'reward' && !reduceMotion && (
                              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                                {PARTICLE_OFFSETS.map((p, idx) => (
                                  <m.span
                                    key={idx}
                                    initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                                    animate={{ x: p.x, y: p.y, opacity: 0, scale: 0.4 }}
                                    transition={{ duration: 0.55, ease: 'easeOut' }}
                                    style={{ backgroundColor: p.color }}
                                    className="w-2.5 h-2.5 absolute"
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Monster Flavor Dialogue */}
                      <div className="mt-3 bg-[#120d26] border-2 border-[#38d864] px-3 py-2 text-center">
                        <span className="font-pixel text-[10px] text-[#4ade80] mr-2">
                          DIALOG {topic.monsterName.toUpperCase()}:
                        </span>
                        <span className="font-vt text-lg sm:text-xl text-[#f4f1ea] italic">
                          &ldquo;{monsterDialogue || topic.flavor}&rdquo;
                        </span>
                      </div>
                    </div>

                    {/* Main Body: Either REWARD or BATTLE */}
                    {roomStep === 'reward' ? (
                      <div className="p-4 sm:p-6 space-y-5 max-h-[60vh] overflow-y-auto">
                        {/* "MANTRA DIPELAJARI!" Banner */}
                        {topicContent && (
                          <m.div
                            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            style={{ borderColor: activeSpellTheme.color }}
                            className="p-5 border-4 bg-[#0d0a1a] text-center space-y-3 shadow-[0_0_24px_rgba(56,216,100,0.25)]"
                          >
                            <div
                              className="font-pixel text-xs sm:text-sm tracking-wider"
                              style={{ color: activeSpellTheme.color }}
                            >
                              ★ MANTRA DIPELAJARI! ★
                            </div>
                            <h3 className="font-pixel text-base sm:text-lg text-[#f4f1ea]">
                              {topicContent.spell.name}
                            </h3>
                            <p className="font-vt text-xl text-[#c8c0e4]">
                              Mantra ini kini telah terbuka di <strong>Grimoire</strong> dan siap
                              digunakan untuk melawan <strong>{floor.boss.name}</strong>!
                            </p>
                            <div className="bg-[#16112b] border-2 border-[#5c4e99] p-3 text-left max-w-xl mx-auto">
                              <div className="font-pixel text-[10px] text-[#f5b935] mb-1.5">
                                RUMUS MANTRA ({topicContent.spell.id.toUpperCase()}):
                              </div>
                              <ul className="space-y-1">
                                {topicContent.spell.formulas.map((f, i) => (
                                  <li key={i} className="font-mono text-xs sm:text-sm text-[#f4f1ea]">
                                    • {f}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </m.div>
                        )}

                        {/* Victory XP Breakdown */}
                        <div
                          role="status"
                          aria-live="polite"
                          className="pixel-box-green p-4 flex flex-col sm:flex-row items-center justify-between gap-3"
                        >
                          <div>
                            <div className="font-pixel text-xs text-[#4ade80]">
                              MONSTER DITAKLUKKAN!
                            </div>
                            <div className="font-vt text-xl text-[#f4f1ea] mt-1">
                              {victoryReward ? (
                                victoryReward.totalXP > 0 ? (
                                  <>
                                    Kamu memperoleh total{' '}
                                    <strong className="text-[#f5b935]">
                                      +{victoryReward.totalXP} XP
                                    </strong>{' '}
                                    (Basis: +{victoryReward.baseXP} XP
                                    {victoryReward.bonusXP > 0
                                      ? `, Bonus Kritikal +10%: +${victoryReward.bonusXP} XP`
                                      : ''}
                                    {victoryReward.echoXP > 0
                                      ? `, Bonus Gema Masa Lalu: +${victoryReward.echoXP} XP`
                                      : ''}
                                    )!
                                  </>
                                ) : (
                                  'Latih ulang tuntas! Ruang ini sudah ditaklukkan sebelumnya (rekor skor terbaik diperbarui jika meningkat).'
                                )
                              ) : (
                                `Ruangan selesai! (+${baseRoomXP} XP)`
                              )}
                            </div>
                          </div>

                          {topic.relic && (
                            <div className="flex items-center gap-2 bg-[#0d0a1a] border-2 border-[#f5b935] px-3 py-2 shrink-0">
                              <RelicSprite iconType={topic.relic.iconType} size={32} />
                              <div>
                                <div className="font-pixel text-[10px] text-[#f5b935]">
                                  RELIK BARU!
                                </div>
                                <div className="font-vt text-lg text-[#f4f1ea]">
                                  {topic.relic.name}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Reward Action Footer */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                          {topicContent && (
                            <button
                              type="button"
                              onClick={() => {
                                playClick();
                                closeRoomBattle();
                                setView('grimoire');
                              }}
                              className="pixel-btn px-4 py-2.5 bg-[#120d26] text-[#3ac5eb] border-[#3ac5eb] font-pixel text-xs"
                            >
                              Buka Grimoire Mantra
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              playClick();
                              closeRoomBattle();
                            }}
                            className="pixel-btn px-5 py-2.5 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs ml-auto"
                          >
                            Lanjut ke Ruangan Berikutnya →
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 sm:p-5 space-y-4 max-h-[60vh] overflow-y-auto">
                        {/* Retraining Status Banner when opening an already-completed room */}
                        {alreadyCompleted && (
                          <div className="bg-[#0a1714] border-2 border-[#38d864] p-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-pixel text-[10px] text-[#4ade80]">
                                ✓ RUANG SUDAH DITAKLUKKAN · MODE LATIH ULANG
                              </div>
                              <div className="font-vt text-lg text-[#f4f1ea]">
                                {bestScore !== undefined ? (
                                  <>
                                    Rekor skor kuis terbaikmu saat ini:{' '}
                                    <strong className="text-[#f5b935]">{bestScore}%</strong>. Selesaikan
                                    latihan di bawah untuk mengasah ingatan dan tingkatkan rekormu!
                                  </>
                                ) : (
                                  'Kamu bisa langsung berlatih ulang soal acak di bawah tanpa kehilangan progres.'
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Core Scope & XP Info Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="bg-[#120d26] border-2 border-[#5c4e99] p-3">
                            <div className="font-pixel text-[10px] text-[#3ac5eb] mb-1">
                              CAKUPAN INTI
                            </div>
                            <div className="font-vt text-xl text-[#f4f1ea] leading-snug">
                              {topic.scope}
                            </div>
                          </div>
                          <div className="bg-[#120d26] border-2 border-[#5c4e99] p-3">
                            <div className="font-pixel text-[10px] text-[#f5b935] mb-1">
                              ESTIMASI WAKTU &amp; HADIAH
                            </div>
                            <div className="font-vt text-xl text-[#f4f1ea] tabular-nums">
                              {topic.weeks.min}-{topic.weeks.max} minggu · Basis:{' '}
                              <span className="text-[#4ade80]">+{baseRoomXP} XP</span>
                            </div>
                            {hasQuizContent && (
                              <div className="font-vt text-base text-[#f5b935] mt-0.5">
                                {bonusAlreadyClaimed
                                  ? '✓ Bonus Kritikal (+10% XP) sudah diklaim'
                                  : `★ Bonus Kritikal: +${potentialCritBonusXP} XP (+10% XP ruang, sekali per ruang)`}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Step 1: Honest Self-Assessment Criterion */}
                        <div className="bg-[#120d26] border-2 border-[#f5b935] p-3.5">
                          <div className="font-pixel text-[10px] text-[#f5b935] mb-1.5">
                            SYARAT 1 — PENILAIAN DIRI JUJUR (TANDA SUDAH PAHAM)
                          </div>
                          <p className="font-vt text-xl sm:text-2xl text-[#f4f1ea] leading-snug mb-2.5">
                            &ldquo;{topic.understandingSign}&rdquo;
                          </p>

                          <label
                            htmlFor="self-assessment-checkbox"
                            className="flex items-start gap-3 cursor-pointer select-none bg-[#16112b] border-2 border-[#5c4e99] hover:border-[#38d864] p-3 transition-colors"
                          >
                            <input
                              id="self-assessment-checkbox"
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                playClick();
                                setIsChecked(e.target.checked);
                                if (e.target.checked) setRetryMessage(null);
                              }}
                              className="mt-1 w-5 h-5 accent-[#38d864] cursor-pointer shrink-0"
                            />
                            <span className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
                              Saya jujur sudah memahami materi ini dan benar-benar mampu melakukan
                              kriteria <strong className="text-[#4ade80]">Tanda sudah paham</strong>{' '}
                              di atas.
                            </span>
                          </label>
                        </div>

                        {/* Optional "Catatan bukti" Input for Floor 5 Guild Quests */}
                        {floor.id === 5 && (
                          <div className="bg-[#120d26] border-2 border-[#fb923c] p-3.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label
                                htmlFor="evidence-note-input"
                                className="font-pixel text-[10px] text-[#fb923c]"
                              >
                                CATATAN BUKTI (OPSIONAL — TIDAK MENGHALANGI KELULUSAN RUANG)
                              </label>
                              <span className="font-mono text-xs text-[#c8c0e4] tabular-nums">
                                {(evidenceNotes[topic.id] || '').length}/300 karakter
                              </span>
                            </div>
                            <input
                              id="evidence-note-input"
                              type="text"
                              maxLength={300}
                              value={evidenceNotes[topic.id] || ''}
                              onChange={(e) => setEvidenceNote(topic.id, e.target.value)}
                              placeholder={
                                topicContent?.evidenceHint ||
                                'Catatan singkat bukti proyek (opsional)'
                              }
                              className="w-full bg-[#0d0a1a] border-2 border-[#5c4e99] focus:border-[#fb923c] px-3 py-2 font-vt text-xl text-[#f4f1ea] placeholder-[#94a3b8] outline-none"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2 font-vt text-base text-[#c8c0e4]">
                              <span>Catatan ini hanya tersimpan di browser ini.</span>
                              {topic.relic && (
                                <span className="text-[#f5b935]">
                                  Hadiah Relik Quest: <strong>{topic.relic.name}</strong>
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Step 2: Spellbook Quiz + Active Relics / Avatar Perks + Echo Question */}
                        {hasQuizContent && topicContent && (
                          <div className="bg-[#120d26] border-2 border-[#3ac5eb] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#3a306e] pb-2">
                              <div>
                                <span className="font-pixel text-[10px] text-[#3ac5eb]">
                                  SYARAT 2 — UJIAN MANTRA: {topicContent.spell.name.toUpperCase()}
                                </span>
                                <div className="font-vt text-base text-[#c8c0e4]">
                                  Jawab minimal 4 dari {topicQuestionCount} soal topik dengan benar.
                                  Soal Gema Masa Lalu memberi +{ECHO_BONUS_XP} XP (tidak memengaruhi
                                  kelulusan).
                                </div>
                              </div>
                              {bestScore !== undefined && (
                                <span className="font-pixel text-[10px] px-2 py-1 bg-[#0d0a1a] border border-[#f5b935] text-[#f5b935]">
                                  SKOR TERBAIK: {bestScore}%
                                </span>
                              )}
                            </div>

                            {/* Fainted State (0 Hearts — ONLY shown AFTER reading fatal explanation!) */}
                            {isFainted && (
                              <div role="alert" className="pixel-box-red p-4 text-center space-y-3">
                                <div className="font-pixel text-xs text-[#ff6b7a]">
                                  ✕ PINGSAN — HATI HABIS (0/{MAX_HEARTS} HP)!
                                </div>
                                <p className="font-vt text-xl text-[#f4f1ea]">
                                  Kamu kehilangan seluruh hati sebelum menyelesaikan ujian mantra.
                                  Tenang, kamu sudah membaca penjelasannya — bangkit dan coba lagi
                                  dengan soal serta opsi yang diacak!
                                </p>
                                <button
                                  type="button"
                                  onClick={handleRetryQuiz}
                                  className="pixel-btn px-4 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-xs"
                                >
                                  Bangkit &amp; Ulangi Pertarungan (Acak Soal)
                                </button>
                              </div>
                            )}

                            {/* Active Question View (stays visible even at 0 HP until player clicks continue!) */}
                            {!isFainted && !quizCompleted && currentQuestion && (
                              <div className="space-y-3">
                                {/* Echo Question Callout Banner if isEcho */}
                                {currentQuestion.isEcho && (
                                  <div className="bg-[#291324] border-2 border-[#f5b935] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-pixel text-[10px] text-[#f5b935]">
                                      ★ GEMA MASA LALU (DARI TOPIK #{currentQuestion.topicId})
                                    </span>
                                    <span className="font-vt text-base text-[#f4f1ea]">
                                      Bonus +{ECHO_BONUS_XP} XP · Tidak memengaruhi lulus/gagal
                                    </span>
                                  </div>
                                )}

                                {/* Question Counter + Active Relic / Avatar Battle Controls */}
                                <div className="flex flex-wrap items-center justify-between gap-2 font-vt text-lg text-[#c8c0e4]">
                                  <div className="flex items-center gap-2">
                                    <span>
                                      Pertanyaan{' '}
                                      <strong className="text-[#f4f1ea]">
                                        {currentQIndex + 1}
                                      </strong>{' '}
                                      dari {battleDeck.length}
                                    </span>
                                    <span className="uppercase font-pixel text-[10px] px-2 py-0.5 bg-[#16112b] border border-[#5c4e99] text-[#f5b935]">
                                      {currentQuestion.difficulty}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    {/* Active Relic: Lensa Eliminasi */}
                                    {relicEffects.eliminationLensUses > 0 && (
                                      <button
                                        type="button"
                                        disabled={!canUseEliminationLens}
                                        onClick={handleUseEliminationLens}
                                        className="pixel-btn px-2.5 py-1 bg-[#0b1626] text-[#22d3ee] border-[#22d3ee] font-pixel text-[10px] gap-1.5"
                                        title="Eliminasi 1 opsi pengecoh yang salah (1× per pertarungan ruangan)"
                                      >
                                        <PixelLensSprite size={14} />
                                        <span>
                                          {lensUsedInBattle
                                            ? '✓ Lensa Terpakai'
                                            : 'Lensa Eliminasi (1×)'}
                                        </span>
                                      </button>
                                    )}

                                    {/* Active Avatar Perk: Pemanah Sensor Hint Shield */}
                                    {avatarPerk.battleHintShields > 0 && (
                                      <button
                                        type="button"
                                        disabled={!canUseHintShield}
                                        onClick={handleUseHintShield}
                                        className="pixel-btn px-2.5 py-1 bg-[#0d1b2a] text-[#3ac5eb] border-[#3ac5eb] font-pixel text-[10px]"
                                        title="Radar Petunjuk Pemanah Sensor: tampilkan petunjuk konseptual"
                                      >
                                        {currentQuestionHint
                                          ? '✓ Petunjuk Aktif'
                                          : hintShieldsRemaining > 0
                                          ? `🏹 Radar Petunjuk (${hintShieldsRemaining}×)`
                                          : '✓ Perisai Terpakai'}
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Conceptual Hint Box (Pemanah Sensor Perk) */}
                                {currentQuestionHint && (
                                  <div
                                    role="note"
                                    className="bg-[#0d1b2a] border-2 border-[#3ac5eb] px-3.5 py-2.5"
                                  >
                                    <div className="font-pixel text-[10px] text-[#3ac5eb] mb-1">
                                      🏹 RADAR PETUNJUK ({avatarPerk.avatarName.toUpperCase()}):
                                    </div>
                                    <p className="font-vt text-lg text-[#f4f1ea] leading-snug">
                                      {currentQuestionHint}
                                    </p>
                                  </div>
                                )}

                                <div className="bg-[#0d0a1a] border-2 border-[#5c4e99] p-3.5 font-vt text-xl sm:text-2xl text-[#f4f1ea] leading-snug">
                                  {currentQuestion.question}
                                </div>

                                <div className="space-y-2">
                                  {currentQuestion.shuffledOptions.map((opt, idx) => {
                                    const isSelected = selectedOptionId === opt.optionId;
                                    const isEliminated = currentEliminatedIds.includes(
                                      opt.optionId
                                    );
                                    const showResult = selectedOptionId !== null;

                                    let btnStyle =
                                      'bg-[#16112b] border-[#5c4e99] text-[#f4f1ea] hover:border-[#f5b935]';
                                    let statusPrefix = `${String.fromCharCode(65 + idx)}.`;

                                    if (isEliminated && !showResult) {
                                      btnStyle =
                                        'bg-[#0d0a1a] border-[#3a306e] text-[#94a3b8] line-through cursor-not-allowed';
                                      statusPrefix = `✕ [LENSA] ${String.fromCharCode(65 + idx)}.`;
                                    } else if (showResult) {
                                      if (opt.isCorrect) {
                                        btnStyle =
                                          'bg-[#0a1714] border-[#38d864] text-[#4ade80] font-bold';
                                        statusPrefix = `✓ [BENAR] ${String.fromCharCode(65 + idx)}.`;
                                      } else if (isSelected && !opt.isCorrect) {
                                        btnStyle = 'bg-[#291324] border-[#e83b47] text-[#ff6b7a]';
                                        statusPrefix = `✕ [SALAH] ${String.fromCharCode(65 + idx)}.`;
                                      } else {
                                        btnStyle =
                                          'bg-[#0d0a1a] border-[#2b2352] text-[#c8c0e4]';
                                      }
                                    }

                                    return (
                                      <button
                                        key={opt.optionId}
                                        type="button"
                                        disabled={showResult || isEliminated}
                                        data-option-id={opt.optionId}
                                        onClick={() => handleSelectOption(opt)}
                                        className={`w-full text-left p-3 border-2 font-vt text-lg sm:text-xl transition-colors flex items-start gap-2.5 ${btnStyle}`}
                                      >
                                        <span className="font-pixel text-[10px] mt-1 shrink-0">
                                          {statusPrefix}
                                        </span>
                                        <span>{opt.text}</span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Explanation Box + Next / Delayed Faint Continue Button */}
                                {selectedOptionId !== null && (
                                  <m.div
                                    initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className={`p-3.5 border-2 ${
                                      currentQuestion.shuffledOptions.find(
                                        (o) => o.optionId === selectedOptionId
                                      )?.isCorrect
                                        ? 'bg-[#0a1714] border-[#38d864]'
                                        : 'bg-[#291324] border-[#e83b47]'
                                    }`}
                                  >
                                    <div className="font-pixel text-[10px] mb-1 text-[#f5b935]">
                                      {currentQuestion.shuffledOptions.find(
                                        (o) => o.optionId === selectedOptionId
                                      )?.isCorrect
                                        ? `✓ MANTRA ${currentQuestion.spellName.toUpperCase()} MENGHANTAM MONSTER!`
                                        : pendingFaint || hearts === 0
                                        ? '✕ MANTRA MELESET — HATI TERAKHIR HABIS (0/3 HP) · BACA PENJELASAN:'
                                        : '✕ MANTRA MELESET (-1 HATI) — PENJELASAN:'}
                                    </div>
                                    <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
                                      {currentQuestion.explanation}
                                    </p>
                                    <div className="mt-3 flex justify-end">
                                      <button
                                        type="button"
                                        onClick={handleNextQuestion}
                                        className={`pixel-btn px-4 py-2 font-pixel text-[10px] ${
                                          pendingFaint || hearts === 0
                                            ? 'bg-[#e83b47] text-[#f4f1ea]'
                                            : 'bg-[#f5b935] text-[#0d0a1a]'
                                        }`}
                                      >
                                        {pendingFaint || hearts === 0
                                          ? 'Lanjut (Pulihkan Diri) →'
                                          : currentQIndex + 1 < battleDeck.length
                                          ? 'Pertanyaan Berikutnya →'
                                          : 'Lihat Hasil Ujian Mantra →'}
                                      </button>
                                    </div>
                                  </m.div>
                                )}
                              </div>
                            )}

                            {/* Quiz Summary View */}
                            {!isFainted && quizCompleted && (
                              <div
                                className={`p-4 border-2 ${
                                  quizEval.passedQuiz
                                    ? 'bg-[#0a1714] border-[#38d864]'
                                    : 'bg-[#291324] border-[#e83b47]'
                                }`}
                              >
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                  <div>
                                    <div
                                      className={`font-pixel text-xs ${
                                        quizEval.passedQuiz ? 'text-[#4ade80]' : 'text-[#ff6b7a]'
                                      }`}
                                    >
                                      {quizEval.passedQuiz
                                        ? `✓ UJIAN MANTRA LULUS! (SKOR TOPIK: ${topicCorrectCount}/${topicQuestionCount} — ${quizEval.scorePercent}%)`
                                        : `✕ UJIAN BELUM LULUS (SKOR TOPIK: ${topicCorrectCount}/${topicQuestionCount} — ${quizEval.scorePercent}%, MINIMAL 4/${topicQuestionCount})`}
                                    </div>
                                    <p className="font-vt text-xl text-[#f4f1ea] mt-1">
                                      {quizEval.passedQuiz
                                        ? `Pastikan kotak Penilaian Diri di atas dicentang, lalu klik tombol "Serang!" untuk menaklukkan ${topic.monsterName} dan menguasai ${topicContent.spell.name}!`
                                        : `Kamu harus menjawab minimal 4 dari ${topicQuestionCount} soal topik dengan benar untuk mengalahkan monster ini.`}
                                    </p>
                                    {echoAnsweredCorrectly && (
                                      <p className="font-vt text-lg text-[#f5b935] mt-1">
                                        ★ Gema Masa Lalu dijawab benar! (
                                        {echoAlreadyClaimed
                                          ? 'Bonus +5 XP sudah pernah diklaim di ruang ini'
                                          : `+${ECHO_BONUS_XP} Bonus XP siap diklaim saat menang`}
                                        )
                                      </p>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={handleRetryQuiz}
                                    className="pixel-btn px-3 py-2 bg-[#16112b] text-[#f5b935] font-pixel text-[10px] shrink-0"
                                  >
                                    Ulangi &amp; Acak Soal
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Retry Warning Message ("Aku belum bisa") */}
                        {retryMessage && (
                          <m.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            role="alert"
                            className="pixel-box-red p-3.5 text-center"
                          >
                            <div className="font-pixel text-xs text-[#ff6b7a]">
                              ⚠ {retryMessage.toUpperCase()}
                            </div>
                            <p className="font-vt text-lg text-[#f4f1ea] mt-1">
                              Tidak apa-apa! Pelajari kembali Gulungan Mantra di ruangan ini sampai
                              kamu benar-benar siap.
                            </p>
                          </m.div>
                        )}

                        {/* Bottom Action Buttons */}
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                          <button
                            type="button"
                            onClick={handleNotReady}
                            className="pixel-btn px-4 py-2.5 bg-[#291324] text-[#f4f1ea] font-pixel text-xs"
                          >
                            Aku belum bisa
                          </button>

                          <button
                            type="button"
                            disabled={!canAttack}
                            onClick={handleAttack}
                            className="pixel-btn px-5 py-2.5 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs gap-2"
                          >
                            <PixelSwordSprite size={18} />
                            <span>Serang!</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
};
