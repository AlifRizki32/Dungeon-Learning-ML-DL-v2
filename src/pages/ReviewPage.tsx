import React, { useEffect, useMemo, useState } from 'react';
import {
  MAX_REVIEW_MEMORY_POTIONS,
  REVIEW_CARDS_PER_POTION,
  REVIEW_CARD_BASE_XP,
  REVIEW_DAILY_XP_CAP,
  useGameStore,
} from '../store/useGameStore';
import {
  inferFloorIdFromIdentifier,
  useFloorsNeeded,
} from '../game/contentLoader';
import { getLocalDateKey } from '../game/campTracker';
import {
  EnrichedReviewItem,
  MAX_REVIEW_SESSION_ITEMS,
  REVIEW_BOX_INTERVALS,
  ReviewRating,
  getAllReviewItems,
  getDueReviewItems,
  scheduleReviewItem,
} from '../game/lessonEngine';
import { getActiveRelicEffects, getAvatarPerk } from '../game/spellbookEngine';
import { useSound } from '../hooks/useSound';

function getMsUntilNextLocalMidnight(): number {
  const now = new Date();
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    1,
    0
  );
  return Math.max(1_000, nextMidnight.getTime() - now.getTime());
}

export const ReviewPage: React.FC = () => {
  const reviewQueue = useGameStore((s) => s.reviewQueue);
  const reviewDailyXP = useGameStore((s) => s.reviewDailyXP);
  const reviewMemoryPotions = useGameStore((s) => s.reviewMemoryPotions);
  const avatarId = useGameStore((s) => s.avatarId);
  const relics = useGameStore((s) => s.relics);
  const intervalScale = useGameStore((s) => s.settings?.intervalScale ?? 1);
  const recordReviewAttempt = useGameStore((s) => s.recordReviewAttempt);
  const setView = useGameStore((s) => s.setView);
  const { playClick, playCast, playFizzle, playLevelUp } = useSound();

  // Compute exact floor IDs needed from reviewQueue (fallback [1] when empty — avoids 1 MB burst!)
  const neededFloorIds = useMemo(() => {
    const ids = new Set<number>();
    for (const reviewId of Object.keys(reviewQueue)) {
      const inferred = inferFloorIdFromIdentifier(reviewId);
      if (inferred !== null) {
        ids.add(inferred);
      }
    }
    if (ids.size === 0) {
      ids.add(1);
    }
    return Array.from(ids).sort((a, b) => a - b);
  }, [reviewQueue]);

  const allContentLoaded = useFloorsNeeded(neededFloorIds, true);

  // Midnight Auto-Refresh via single-shot timeout + visibilitychange (zero background 30s wakeups)
  const [todayKey, setTodayKey] = useState<string>(() => getLocalDateKey());

  useEffect(() => {
    let timerId: number | undefined;
    const syncDateAndReschedule = () => {
      const latest = getLocalDateKey();
      setTodayKey((prev) => (prev !== latest ? latest : prev));
      if (timerId !== undefined) window.clearTimeout(timerId);
      timerId = window.setTimeout(syncDateAndReschedule, getMsUntilNextLocalMidnight());
    };
    timerId = window.setTimeout(syncDateAndReschedule, getMsUntilNextLocalMidnight());
    const onVis = () => {
      if (!document.hidden) syncDateAndReschedule();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Compute current live due state across loaded floors referenced in reviewQueue
  const liveDueInfo = useMemo(
    () => getDueReviewItems(reviewQueue, todayKey, MAX_REVIEW_SESSION_ITEMS),
    [reviewQueue, todayKey, allContentLoaded]
  );

  // Lock in strictly up to 10 cards per session (.sessionItems!) so grading advances cleanly
  const [sessionDeck, setSessionDeck] = useState<EnrichedReviewItem[]>(() =>
    getDueReviewItems(
      useGameStore.getState().reviewQueue,
      getLocalDateKey(),
      MAX_REVIEW_SESSION_ITEMS
    ).sessionItems
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showBack, setShowBack] = useState(false);
  const [sessionCompletedCount, setSessionCompletedCount] = useState(0);
  const [sessionXPEarned, setSessionXPEarned] = useState(0);
  const [sessionPotionsRefilled, setSessionPotionsRefilled] = useState(0);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [lastGradeToast, setLastGradeToast] = useState<string | null>(null);

  // When midnight rolls over, refresh session state automatically
  useEffect(() => {
    const freshDue = getDueReviewItems(
      useGameStore.getState().reviewQueue,
      todayKey,
      MAX_REVIEW_SESSION_ITEMS
    );
    if (sessionDeck.length === 0 || sessionFinished) {
      if (freshDue.sessionItems.length > 0) {
        setSessionDeck(freshDue.sessionItems);
        setCurrentIndex(0);
        setShowBack(false);
        setSessionCompletedCount(0);
        setSessionXPEarned(0);
        setSessionPotionsRefilled(0);
        setSessionFinished(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey]);

  // If the session had 0 cards initially while JSON chunks were loading, sync with capped .sessionItems
  useEffect(() => {
    if (sessionDeck.length === 0 && !sessionFinished && liveDueInfo.sessionItems.length > 0) {
      setSessionDeck(liveDueInfo.sessionItems);
      setCurrentIndex(0);
      setShowBack(false);
    }
  }, [liveDueInfo.sessionItems, sessionDeck.length, sessionFinished]);

  // Compute Gamified Daily Review multipliers (Avatar Perk + Active Relics)
  const avatarPerk = useMemo(() => getAvatarPerk(avatarId), [avatarId]);
  const relicEffects = useMemo(() => getActiveRelicEffects(relics), [relics]);
  const xpMultiplier =
    avatarPerk.reviewXpMultiplier * (1 + relicEffects.bonusReviewXpPct / 100);
  const cardXPValue = Math.round(REVIEW_CARD_BASE_XP * xpMultiplier);
  const dailyXPCap = Math.round(REVIEW_DAILY_XP_CAP * xpMultiplier);

  const todayXP = reviewDailyXP?.date === todayKey ? reviewDailyXP.xp : 0;
  const todayCardsReviewed = reviewDailyXP?.date === todayKey ? reviewDailyXP.cardsReviewed : 0;
  const potionProgress = Math.max(
    0,
    Math.min(REVIEW_CARDS_PER_POTION, reviewDailyXP?.potionProgress ?? 0)
  );
  const dailyXPPercent =
    dailyXPCap > 0 ? Math.min(100, Math.round((todayXP / dailyXPCap) * 100)) : 100;
  const potionPercent = Math.min(
    100,
    Math.round((potionProgress / REVIEW_CARDS_PER_POTION) * 100)
  );

  const currentCard = sessionDeck[currentIndex];

  const handleGrade = (rating: ReviewRating) => {
    if (!currentCard) return;

    const result = recordReviewAttempt(currentCard.id, rating, todayKey);

    if (result.potionRefilled || result.dailyQuestBonusXP > 0 || result.leveledUp) {
      playLevelUp();
    } else if (rating === 'ingat') {
      playCast();
    } else if (rating === 'ragu') {
      playClick();
    } else {
      playFizzle();
    }

    const totalGain = result.xpAwarded + result.dailyQuestBonusXP;
    setSessionCompletedCount((c) => c + 1);
    setSessionXPEarned((x) => x + totalGain);
    if (result.potionRefilled) {
      setSessionPotionsRefilled((p) => p + 1);
    }

    const toastParts: string[] = [];
    if (result.xpAwarded > 0) {
      toastParts.push(`+${result.xpAwarded} XP Ulasan`);
    } else if (result.wasDue) {
      toastParts.push(`Batas harian ${result.dailyReviewXPCap} XP tercapai`);
    }
    if (result.dailyQuestBonusXP > 0) {
      toastParts.push(`★ Misi Harian +${result.dailyQuestBonusXP} XP!`);
    }
    if (result.potionRefilled) {
      toastParts.push('🧪 +1 Ramuan Ingatan Terisi!');
    }
    setLastGradeToast(
      toastParts.length > 0
        ? toastParts.join(' · ')
        : `Dijadwalkan ulang (+${result.intervalDays} hari).`
    );

    if (currentIndex + 1 < sessionDeck.length) {
      setCurrentIndex((idx) => idx + 1);
      setShowBack(false);
    } else {
      setSessionFinished(true);
      setShowBack(false);
    }
  };

  const handleStartNextBatch = () => {
    playClick();
    const freshDue = getDueReviewItems(
      useGameStore.getState().reviewQueue,
      todayKey,
      MAX_REVIEW_SESSION_ITEMS
    );
    setSessionDeck(freshDue.sessionItems);
    setCurrentIndex(0);
    setShowBack(false);
    setSessionCompletedCount(0);
    setSessionXPEarned(0);
    setSessionPotionsRefilled(0);
    setSessionFinished(false);
    setLastGradeToast(null);
  };

  // Compute preview intervals for the current card
  const previewSchedules = useMemo(() => {
    if (!currentCard) return null;
    const entry = reviewQueue[currentCard.id] || {
      box: currentCard.box,
      due: currentCard.due,
    };
    return {
      lupa: scheduleReviewItem(entry, 'lupa', intervalScale, todayKey),
      ragu: scheduleReviewItem(entry, 'ragu', intervalScale, todayKey),
      ingat: scheduleReviewItem(entry, 'ingat', intervalScale, todayKey),
    };
  }, [currentCard, reviewQueue, todayKey, intervalScale]);

  // Box distribution summary across all queued items
  const boxCounts = useMemo(() => {
    const counts = [0, 0, 0, 0, 0];
    for (const entry of Object.values(reviewQueue)) {
      const b = Math.max(0, Math.min(4, Math.floor(entry.box || 0)));
      counts[b] += 1;
    }
    return counts;
  }, [reviewQueue]);

  const totalCatalogItems = useMemo(
    () => getAllReviewItems().length,
    [allContentLoaded]
  );
  const totalQueuedCount = Object.keys(reviewQueue).length;

  return (
    <div
      data-testid="review-page"
      className="w-full max-w-4xl mx-auto px-3 pb-14 space-y-6"
    >
      {/* Header Banner + Gamified Daily Review HUD */}
      <section aria-label="Header Ulasan Harian" className="pixel-box-gold p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="font-pixel text-[10px] text-[#3ac5eb] mb-1">
              SPACED REPETITION · KOTAK LEITNER 0–4 · {todayKey}
            </div>
            <h1 className="font-pixel text-sm sm:text-base text-[#f5b935]">
              ULASAN HARIAN (KARTU KILAS BALIK)
            </h1>
            <p className="font-vt text-xl text-[#c0b8dd] mt-1">
              Jatuh Tempo Hari Ini:{' '}
              <strong
                data-testid="review-due-count-banner"
                className="text-[#38d864] tabular-nums"
              >
                {liveDueInfo.totalDueCount} kartu
              </strong>{' '}
              · Total di Antrean:{' '}
              <strong className="text-[#f4f1ea] tabular-nums">
                {totalQueuedCount}/{totalCatalogItems}
              </strong>{' '}
              · Skala Interval:{' '}
              <strong className="text-[#f5b935] tabular-nums">{intervalScale}x</strong>
            </p>
            <p className="font-vt text-base text-[#c0b8dd] mt-0.5">
              Maksimal {MAX_REVIEW_SESSION_ITEMS} kartu per sesi · Menjaga Streak Harian, memberi{' '}
              <strong className="text-[#38d864]">+{cardXPValue} XP/kartu</strong>, dan mengisi{' '}
              <strong className="text-[#3ac5eb]">Ramuan Ingatan</strong> untuk pertarungan Bos!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                playClick();
                setView('settings');
              }}
              className="pixel-btn px-3 py-2 bg-[#16112b] text-[#c0b8dd] font-pixel text-[10px]"
            >
              ⚙ Atur Skala ({intervalScale}x)
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                setView('dungeon');
              }}
              className="pixel-btn px-3 py-2 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]"
            >
              Ke Peta Dungeon →
            </button>
          </div>
        </div>

        {/* Gamified Daily Review HUD (XP Cap + Memory Potion Refill Progress) */}
        <div
          data-testid="review-gamified-hud"
          className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t-2 border-[#3a306e]"
        >
          {/* Daily Review XP Bar */}
          <div className="bg-[#0d0a1a] border-2 border-[#38d864] p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-pixel text-[10px] text-[#38d864]">
                ★ XP ULASAN HARI INI (+{cardXPValue} XP/KARTU)
              </span>
              <span
                data-testid="review-daily-xp-value"
                className="font-pixel text-[10px] text-[#f5b935] tabular-nums"
              >
                {todayXP} / {dailyXPCap} XP
              </span>
            </div>
            <div
              className="w-full h-3 bg-[#16112b] border border-[#5c4e99] overflow-hidden"
              role="progressbar"
              aria-valuenow={dailyXPPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progres XP Ulasan Harian"
            >
              <div
                className="h-full bg-[#38d864] transition-[width] duration-300"
                style={{ width: `${dailyXPPercent}%` }}
              />
            </div>
            <div className="font-vt text-base text-[#c0b8dd] flex flex-wrap items-center justify-between gap-1">
              <span>Diulas hari ini: {todayCardsReviewed} kartu</span>
              {(avatarPerk.reviewXpMultiplier > 1 || relicEffects.bonusReviewXpPct > 0) && (
                <span className="text-[#f5b935]">
                  Boost:{' '}
                  {[
                    avatarPerk.reviewXpMultiplier > 1
                      ? `${avatarPerk.avatarName} +${Math.round(
                          (avatarPerk.reviewXpMultiplier - 1) * 100
                        )}%`
                      : null,
                    relicEffects.bonusReviewXpPct > 0
                      ? `Relik +${relicEffects.bonusReviewXpPct}%`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>
          </div>

          {/* Memory Potion Refill Bar */}
          <div className="bg-[#0d0a1a] border-2 border-[#3ac5eb] p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-pixel text-[10px] text-[#3ac5eb]">
                🧪 REFILL RAMUAN INGATAN (TIAP {REVIEW_CARDS_PER_POTION} KARTU)
              </span>
              <span
                data-testid="review-memory-potions-value"
                className="font-pixel text-[10px] text-[#f5b935] tabular-nums"
              >
                Stok: {reviewMemoryPotions}/{MAX_REVIEW_MEMORY_POTIONS} 🧪
              </span>
            </div>
            <div
              className="w-full h-3 bg-[#16112b] border border-[#5c4e99] overflow-hidden"
              role="progressbar"
              aria-valuenow={potionPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progres menuju +1 Ramuan Ingatan"
            >
              <div
                className="h-full bg-[#3ac5eb] transition-[width] duration-300"
                style={{ width: `${potionPercent}%` }}
              />
            </div>
            <div className="font-vt text-base text-[#c0b8dd] tabular-nums">
              {reviewMemoryPotions >= MAX_REVIEW_MEMORY_POTIONS
                ? 'Stok cadangan Ramuan Ingatan penuh! Gunakan di pertarungan Bos.'
                : `${potionProgress}/${REVIEW_CARDS_PER_POTION} kartu jatuh tempo menuju +1 Ramuan Ingatan cadangan.`}
            </div>
          </div>
        </div>
      </section>

      {/* Transient Reward Toast */}
      {lastGradeToast && !sessionFinished && (
        <div
          role="status"
          aria-live="polite"
          className="bg-[#0a1714] border-2 border-[#38d864] px-4 py-2 font-vt text-lg text-[#38d864] flex items-center justify-between gap-2"
        >
          <span>{lastGradeToast}</span>
          <button
            type="button"
            onClick={() => setLastGradeToast(null)}
            className="font-pixel text-[10px] text-[#c0b8dd] hover:text-[#f4f1ea]"
            aria-label="Tutup notifikasi hadiah"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Flashcard Review Area */}
      <section aria-label="Area Kartu Ulasan Harian" className="pixel-box p-4 sm:p-6">
        {!allContentLoaded && totalQueuedCount > 0 && sessionDeck.length === 0 ? (
          <div
            role="status"
            className="bg-[#120d26] border-2 border-[#3ac5eb] p-6 text-center space-y-2"
          >
            <div className="font-pixel text-xs text-[#3ac5eb]">
              ⏳ MEMUAT KARTU ULASAN DARI SEMUA LANTAI...
            </div>
            <p className="font-vt text-xl text-[#c0b8dd]">
              Menyiapkan kartu kilas balik dari Lantai 1–6 &amp; Ekspansi DLC.
            </p>
          </div>
        ) : sessionDeck.length === 0 ? (
          <div
            data-testid="review-empty-state"
            className="bg-[#120d26] border-2 border-[#38d864] p-6 text-center space-y-4"
          >
            <div className="font-pixel text-sm text-[#38d864]">
              ✓ TIDAK ADA KARTU YANG JATUH TEMPO SAAT INI
            </div>
            <p className="font-vt text-xl sm:text-2xl text-[#f4f1ea] max-w-xl mx-auto">
              {totalQueuedCount === 0
                ? 'Antrean Ulasan Harianmu masih kosong. Selesaikan potongan pelajaran (Langkah 8) di Ruang Topik Lantai 1–6 & DLC untuk mengumpulkan kartu kilas balik!'
                : 'Semua kartu di antreanmu sudah diulas untuk hari ini. Kembalilah besok sesuai jadwal interval kotakmu!'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setView('dungeon');
                }}
                className="pixel-btn px-4 py-2.5 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs"
              >
                Pelajari Potongan di Peta Dungeon →
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setView('grimoire');
                }}
                className="pixel-btn px-4 py-2.5 bg-[#16112b] text-[#f4f1ea] font-pixel text-xs"
              >
                Buka Grimoire
              </button>
            </div>
          </div>
        ) : sessionFinished ? (
          <div
            data-testid="review-session-finished"
            className="bg-[#0a1714] border-2 border-[#38d864] p-6 text-center space-y-4"
          >
            <div className="font-pixel text-sm text-[#38d864]">
              ★ SESI ULASAN HARIAN SELESAI!
            </div>
            <p className="font-vt text-2xl text-[#f4f1ea]">
              Kamu telah mengulas{' '}
              <strong className="text-[#f5b935]">{sessionCompletedCount} kartu</strong> pada sesi ini,
              meraih <strong className="text-[#38d864]">+{sessionXPEarned} XP</strong>
              {sessionPotionsRefilled > 0
                ? ` dan +${sessionPotionsRefilled} Ramuan Ingatan 🧪`
                : ''}
              ! Streak harianmu telah diperbarui.
            </p>
            {liveDueInfo.totalDueCount > 0 ? (
              <div className="space-y-3">
                <p className="font-vt text-xl text-[#c0b8dd]">
                  Masih ada <strong className="text-[#f5b935]">{liveDueInfo.totalDueCount}</strong> kartu
                  lagi yang jatuh tempo hari ini.
                </p>
                <button
                  type="button"
                  data-testid="review-next-batch-btn"
                  onClick={handleStartNextBatch}
                  className="pixel-btn px-5 py-2.5 bg-[#f5b935] text-[#0d0a1a] font-pixel text-xs"
                >
                  Ulas Sesi Berikutnya (Maks {MAX_REVIEW_SESSION_ITEMS} Kartu) →
                </button>
              </div>
            ) : (
              <p className="font-vt text-xl text-[#38d864]">
                Seluruh kartu yang jatuh tempo hari ini telah tuntas!
              </p>
            )}
          </div>
        ) : currentCard ? (
          <div className="space-y-5">
            {/* Progress Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#120d26] border border-[#5c4e99] px-3.5 py-2">
              <div className="font-vt text-lg text-[#f4f1ea]">
                Kartu <strong className="text-[#f5b935]">{currentIndex + 1}</strong> dari{' '}
                <strong>{sessionDeck.length}</strong> (Maks {MAX_REVIEW_SESSION_ITEMS}/Sesi) ·{' '}
                <span className="text-[#3ac5eb]">
                  {currentCard.questId
                    ? `Quest Menara ${currentCard.questId.toUpperCase()}`
                    : `Topik #${currentCard.topicId}`}
                  : {currentCard.chunkTitle}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  data-testid="review-card-box-badge"
                  className="font-pixel text-[10px] px-2 py-0.5 bg-[#0d0a1a] border border-[#f5b935] text-[#f5b935]"
                >
                  KOTAK {currentCard.box}
                </span>
                <span className="font-mono text-xs text-[#c0b8dd]">
                  ID: {currentCard.id}
                </span>
              </div>
            </div>

            {/* Front of Card */}
            <div
              data-testid="review-card-front"
              className="bg-[#0d0a1a] border-4 border-[#5c4e99] p-6 sm:p-8 text-center space-y-3"
            >
              <div className="font-pixel text-[10px] text-[#3ac5eb]">
                PERTANYAAN KILAS BALIK (SISI DEPAN)
              </div>
              <p className="font-vt text-2xl sm:text-3xl text-[#f4f1ea] leading-relaxed">
                {currentCard.front}
              </p>
            </div>

            {/* Reveal Button OR Back of Card + 3 Rating Buttons */}
            {!showBack ? (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  data-testid="review-show-answer-btn"
                  onClick={() => {
                    playClick();
                    setShowBack(true);
                  }}
                  className="pixel-btn px-6 py-3 bg-[#f5b935] text-[#0d0a1a] font-pixel text-xs"
                >
                  Tampilkan jawaban
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  data-testid="review-card-back"
                  className="bg-[#0a1714] border-4 border-[#38d864] p-6 text-center space-y-2"
                >
                  <div className="font-pixel text-[10px] text-[#38d864]">
                    JAWABAN (SISI BELAKANG)
                  </div>
                  <p className="font-mono text-lg sm:text-xl text-[#f4f1ea] leading-relaxed">
                    {currentCard.back}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="font-pixel text-[10px] text-center text-[#c0b8dd]">
                    SEBERAPA KUAT INGATANMU TENTANG KARTU INI?
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      data-testid="review-rate-lupa"
                      onClick={() => handleGrade('lupa')}
                      className="pixel-btn p-3.5 bg-[#291324] text-[#ff6b7a] border-[#e83b47] flex flex-col items-center gap-1"
                    >
                      <span className="font-pixel text-xs">Lupa</span>
                      <span className="font-vt text-base text-[#f4f1ea]">
                        Ke Kotak 0 · Ulas besok (1 hari)
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="review-rate-ragu"
                      onClick={() => handleGrade('ragu')}
                      className="pixel-btn p-3.5 bg-[#241b2f] text-[#f5b935] border-[#f5b935] flex flex-col items-center gap-1"
                    >
                      <span className="font-pixel text-xs">Ragu</span>
                      <span className="font-vt text-base text-[#f4f1ea]">
                        Tetap Kotak {previewSchedules?.ragu.box ?? currentCard.box} · +
                        {previewSchedules?.ragu.intervalDays ?? 1} hari
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="review-rate-ingat"
                      onClick={() => handleGrade('ingat')}
                      className="pixel-btn p-3.5 bg-[#0a1714] text-[#38d864] border-[#38d864] flex flex-col items-center gap-1"
                    >
                      <span className="font-pixel text-xs">Ingat</span>
                      <span className="font-vt text-base text-[#f4f1ea]">
                        Naik Kotak {previewSchedules?.ingat.box ?? Math.min(4, currentCard.box + 1)}{' '}
                        · +{previewSchedules?.ingat.intervalDays ?? 3} hari
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* Leitner Box Overview */}
      <section aria-label="Distribusi Kotak Ulasan" className="pixel-box p-4 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-pixel text-xs text-[#3ac5eb]">
            DISTRIBUSI KOTAK INGATAN (INTERVAL DASAR: [1, 3, 7, 14, 30] HARI × {intervalScale}x)
          </h2>
          <span className="font-vt text-base text-[#c0b8dd]">
            Kartu baru dimulai dari Kotak 0 dan langsung jatuh tempo
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {REVIEW_BOX_INTERVALS.map((baseDays, boxIdx) => {
            const scaledDays = Math.max(1, Math.round(baseDays * intervalScale));
            return (
              <div
                key={boxIdx}
                className="bg-[#120d26] border-2 border-[#5c4e99] p-3 text-center space-y-1"
              >
                <div className="font-pixel text-[10px] text-[#f5b935]">KOTAK {boxIdx}</div>
                <div className="font-pixel text-sm text-[#f4f1ea] tabular-nums">
                  {boxCounts[boxIdx]} kartu
                </div>
                <div className="font-vt text-base text-[#3ac5eb]">
                  Interval: {scaledDays} hari
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
