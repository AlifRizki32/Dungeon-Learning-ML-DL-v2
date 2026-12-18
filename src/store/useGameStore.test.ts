import { before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_QUEST_REWARD_XP,
  REVIEW_CARD_BASE_XP,
  REVIEW_DAILY_XP_CAP,
  flushPendingStorageWrites,
  getDailyQuestSummary,
  getPomodoroElapsedSeconds,
  migrateStateToV3,
  setStorageDebounceMsForTesting,
  useGameStore,
} from './useGameStore';
import type { PerformanceMode } from './useGameStore';
import {
  areAllCoreFloorContentsLoaded,
  areAllSupportedFloorContentsLoaded,
  ensureAllFloorContentsLoaded,
  ensureAllFloorsLoaded,
  ensureFloorContentLoaded,
  ensureFloorsContentUpToLoaded,
  ensureFloorsNeededLoaded,
  isFloorContentLoaded,
  isFloorLessonsLoaded,
  isFloorLoaded,
  normalizeFloorIdList,
  useAllFloorContentsOnly,
  useFloorContentOnly,
  useFloorsContentUpTo,
  useFloorsNeeded,
} from '../game/contentLoader';
import { getLessonChunkById } from '../game/lessonEngine';
import { WEEKLY_BONUS_XP, getLocalDateKey } from '../game/campTracker';
import {
  detectLowSpecHardware,
  resetHardwareDetectionCache,
} from '../hooks/usePerformanceMode';
import { useSound } from '../hooks/useSound';

describe('contentLoader — On-Demand Granular Content-Only Loading', () => {
  it('does not eagerly preload Floor 1 at boot and supports content-only granular loading without downloading lessons', async () => {
    // 1. Zero eager boot preload
    assert.equal(isFloorContentLoaded(1), false);
    assert.equal(isFloorLessonsLoaded(1), false);
    assert.equal(isFloorLoaded(1), false);

    // 2. Floor 1 content-only loads ONLY floor1.content.json (skipping floor1.lessons.json)
    await ensureFloorContentLoaded(1);
    assert.equal(isFloorContentLoaded(1), true);
    assert.equal(isFloorLessonsLoaded(1), false);
    assert.equal(isFloorContentLoaded(2), false);

    // 3. Up-to floor 2 loads floors 1..2 content ONLY (skipping lessons and higher floors)
    await ensureFloorsContentUpToLoaded(2);
    assert.equal(isFloorContentLoaded(1), true);
    assert.equal(isFloorContentLoaded(2), true);
    assert.equal(isFloorLessonsLoaded(1), false);
    assert.equal(isFloorLessonsLoaded(2), false);
    assert.equal(isFloorContentLoaded(3), false);

    // 4. Needed floors deduplicates/sorts and loads ONLY the exact requested floors
    assert.deepEqual(normalizeFloorIdList([4, 2, 4, 0, 99, -1]), [2, 4]);
    await ensureFloorsNeededLoaded([4, 2, 4], false);
    assert.equal(isFloorContentLoaded(4), true);
    assert.equal(isFloorLessonsLoaded(4), false);
    assert.equal(isFloorContentLoaded(3), false);

    // 5. Needed floors with includeLessons=true loads lessons ONLY for that floor
    await ensureFloorsNeededLoaded([4], true);
    assert.equal(isFloorLessonsLoaded(4), true);
    assert.equal(isFloorLessonsLoaded(2), false);
    assert.equal(isFloorContentLoaded(5), false);

    // 6. All-floor content-only loads all 7 content JSONs while skipping ~755 KB of unrequested lessons
    await ensureAllFloorContentsLoaded();
    assert.equal(areAllCoreFloorContentsLoaded(), true);
    assert.equal(areAllSupportedFloorContentsLoaded(), true);
    assert.equal(isFloorLessonsLoaded(3), false);
    assert.equal(isFloorLessonsLoaded(5), false);

    // 7. Granular React hook exports are defined functions
    assert.equal(typeof useFloorContentOnly, 'function');
    assert.equal(typeof useAllFloorContentsOnly, 'function');
    assert.equal(typeof useFloorsContentUpTo, 'function');
    assert.equal(typeof useFloorsNeeded, 'function');
  });
});

describe('useGameStore — Core Integrity, Security, Anti-Exploit & Gamification', () => {
  before(async () => {
    await ensureAllFloorsLoaded();
  });

  beforeEach(() => {
    useGameStore.getState().resetProgress();
  });

  it('supports Floor 6 (m1c1) in completeLessonChunk and blocks premature bypass without practice completion', () => {
    const chunk = getLessonChunkById('m1c1');
    assert.ok(chunk, 'Floor 6 chunk m1c1 should be loaded');
    assert.ok(chunk.practice.length > 0);
    assert.ok(chunk.reviewItems.length > 0);

    // Jumping straight to completeLessonChunk without finishing practices MUST fail & NOT enqueue review items
    const bypassed = useGameStore.getState().completeLessonChunk('m1c1', chunk.reviewItems);
    assert.equal(bypassed, false);
    assert.equal(useGameStore.getState().lessonProgress.m1c1?.done ?? false, false);
    assert.equal(Object.keys(useGameStore.getState().reviewQueue).length, 0);

    // Complete all practices genuinely via isCorrect: true
    for (const act of chunk.practice) {
      const res = useGameStore.getState().recordChunkPracticeAttempt('m1c1', act.id, {
        isCorrect: true,
      });
      assert.equal(res.accepted, true);
    }

    assert.equal(useGameStore.getState().lessonProgress.m1c1?.done, true);
    for (const r of chunk.reviewItems) {
      assert.ok(useGameStore.getState().reviewQueue[r.id], `Review item ${r.id} should be enqueued`);
    }
    // Daily Micro-Quest 'chunk' (+15 XP) awarded once
    assert.equal(useGameStore.getState().dailyQuests.chunkDone, true);
    assert.ok(useGameStore.getState().dailyQuests.claimedIds.includes('chunk'));
    assert.equal(useGameStore.getState().xp, DAILY_QUEST_REWARD_XP);

    // Calling completeLessonChunk again on already-done chunk stays idempotent
    const completed = useGameStore.getState().completeLessonChunk('m1c1', chunk.reviewItems);
    assert.equal(completed, true);
    assert.equal(useGameStore.getState().xp, DAILY_QUEST_REWARD_XP);
  });

  it('prevents anti-spam bypass on recordChunkPracticeAttempt: wrong attempts never mark done, revealedAfterTwoTries allowed', () => {
    const chunk = getLessonChunkById('t1c1');
    assert.ok(chunk && chunk.practice.length >= 2);

    // Spamming isCorrect: false across ALL activities must NEVER complete the chunk!
    for (let round = 0; round < 3; round++) {
      for (const act of chunk.practice) {
        const res = useGameStore.getState().recordChunkPracticeAttempt('t1c1', act.id, {
          isCorrect: false,
        });
        assert.equal(res.accepted, false);
        assert.equal(res.chunkCompleted, false);
      }
    }
    assert.equal(useGameStore.getState().lessonProgress.t1c1?.done, false);
    assert.equal(useGameStore.getState().lessonProgress.t1c1?.attemptedActivities?.length, 0);
    assert.equal(Object.keys(useGameStore.getState().reviewQueue).length, 0);

    // Legacy string[] signature without isCorrect object is also rejected
    const legacyRes = useGameStore
      .getState()
      .recordChunkPracticeAttempt('t1c1', chunk.practice[0].id, [chunk.practice[0].id]);
    assert.equal(legacyRes.accepted, false);

    // Resolving activities via isCorrect: true OR revealedAfterTwoTries: true completes the chunk!
    chunk.practice.forEach((act, idx) => {
      const res = useGameStore.getState().recordChunkPracticeAttempt('t1c1', act.id, {
        isCorrect: idx !== 0,
        revealedAfterTwoTries: idx === 0,
      });
      assert.equal(res.accepted, true);
    });
    assert.equal(useGameStore.getState().lessonProgress.t1c1?.done, true);
  });

  it('defends against prototype pollution, rejects state: null, and resets transient modals on importSaveJSON', () => {
    useGameStore.setState({
      selectedTopicId: 'topic-1',
      scrollOnlyTopicId: 'topic-1',
      selectedBossFloorId: 1,
      levelUpModal: { isOpen: true, oldLevel: 1, newLevel: 2, newTitle: 'Penjelajah Angka' },
    });

    const nullStateRes = useGameStore
      .getState()
      .importSaveJSON(JSON.stringify({ version: 3, state: null }));
    assert.equal(nullStateRes.success, false);

    const poisonedSave =
      '{"version":3,"state":{"xp":200,"playerName":"Aman","__proto__":{"isAdmin":true},"constructor":{"prototype":{"hacked":true}},"reflections":{"__proto__":"evil","r1":"jujur"},"completedRooms":["topic-1","topic-1","fake-999"]}}';
    const importRes = useGameStore.getState().importSaveJSON(poisonedSave);
    assert.equal(importRes.success, true);

    assert.equal(({} as Record<string, unknown>).isAdmin, undefined);
    assert.equal(({} as Record<string, unknown>).hacked, undefined);

    const s = useGameStore.getState();
    assert.equal(s.xp, 200);
    assert.deepEqual(s.completedRooms, ['topic-1']);
    assert.deepEqual(Object.keys(s.reflections), ['r1']);

    // Transient modals reset cleanly
    assert.equal(s.selectedTopicId, null);
    assert.equal(s.scrollOnlyTopicId, null);
    assert.equal(s.selectedBossFloorId, null);
    assert.equal(s.levelUpModal, null);

    // Direct migrateStateToV3 also strips unknown/polluting fields
    const migrated = migrateStateToV3(
      JSON.parse('{"xp":100,"__proto__":{"p":1},"arbitraryField":"shouldNotExist"}')
    ) as Record<string, unknown>;
    assert.equal('arbitraryField' in migrated, false);
    assert.equal(({} as Record<string, unknown>).p, undefined);
  });

  it('blocks Weekly XP exploit on backdated/future studySessions and on setWeeklyTargetHours', () => {
    // 1. Backdated session from 2020 meeting 9h target MUST award 0 weekly bonus XP
    const backdated = useGameStore.getState().logStudySession({
      topicId: 'topic-1',
      durationMinutes: 600,
      date: '2020-05-05',
      source: 'manual',
    });
    assert.equal(backdated.bonusXPAwarded, 0);
    assert.equal(useGameStore.getState().xp, 0);

    // 2. Future session from 2099 MUST award 0 weekly bonus XP
    const future = useGameStore.getState().logStudySession({
      topicId: 'topic-1',
      durationMinutes: 600,
      date: '2099-05-05',
      source: 'manual',
    });
    assert.equal(future.bonusXPAwarded, 0);

    // 3. Log 1 hour today (below 9h target), then lower target to 1h -> MUST NOT grant instant retroactive XP!
    const today = getLocalDateKey();
    const partialToday = useGameStore.getState().logStudySession({
      topicId: 'topic-1',
      durationMinutes: 60,
      date: today,
      source: 'manual',
    });
    assert.equal(partialToday.bonusXPAwarded, 0);

    const lowered = useGameStore.getState().setWeeklyTargetHours(1);
    assert.equal(lowered.bonusXPAwarded, 0);
    assert.equal(useGameStore.getState().weeklyTargetHours, 1);
    assert.equal(useGameStore.getState().xp, 0);

    // 4. Subsequent genuine session in current ISO week meeting target awards WEEKLY_BONUS_XP once
    const legitimate = useGameStore.getState().logStudySession({
      topicId: 'topic-1',
      durationMinutes: 30,
      date: today,
      source: 'manual',
    });
    assert.equal(legitimate.bonusXPAwarded, WEEKLY_BONUS_XP);
    assert.equal(useGameStore.getState().xp, WEEKLY_BONUS_XP);

    // Second session same week does not double-claim
    const secondLegit = useGameStore.getState().logStudySession({
      topicId: 'topic-1',
      durationMinutes: 30,
      date: today,
      source: 'manual',
    });
    assert.equal(secondLegit.bonusXPAwarded, 0);
  });

  it('persists Global Pomodoro state and ONLY logs actual elapsed minutes (no instant 60-min exploit)', () => {
    const t0 = 1_765_000_000_000;
    useGameStore.getState().startPomodoro({
      topicId: 'topic-6',
      targetMinutes: 25,
      mode: 'focus',
      nowMs: t0,
    });

    // Attempting instant complete after 10 seconds logs 0 minutes!
    const tooEarly = useGameStore.getState().completePomodoroSession('Cheat', t0 + 10_000);
    assert.equal(tooEarly.logged, false);
    assert.equal(tooEarly.minutesLogged, 0);
    assert.equal(useGameStore.getState().studySessions.length, 0);

    // Run 10 minutes, pause, resume, run 5 more minutes -> logs exactly 15 minutes
    useGameStore.getState().startPomodoro({
      topicId: 'topic-6',
      targetMinutes: 25,
      mode: 'focus',
      nowMs: t0,
    });
    useGameStore.getState().pausePomodoro(t0 + 10 * 60_000);
    assert.equal(useGameStore.getState().pomodoro.status, 'paused');
    assert.equal(getPomodoroElapsedSeconds(useGameStore.getState().pomodoro), 600);

    // Resume at t0 + 20m and finish at t0 + 25m (5m active)
    useGameStore.getState().startPomodoro({ nowMs: t0 + 20 * 60_000 });
    const done = useGameStore.getState().completePomodoroSession('Sesi fokus nyata', t0 + 25 * 60_000);
    assert.equal(done.logged, true);
    assert.equal(done.minutesLogged, 15);
    assert.equal(done.session?.source, 'pomodoro');
    assert.equal(done.session?.durationMinutes, 15);
    assert.equal(useGameStore.getState().pomodoro.status, 'idle');
  });

  it('gamifies Daily Review: +3 XP/card (cap 30), data-knight +50% boost, +1 Memory Potion every 10 due cards, and Daily Quest', () => {
    const today = '2026-12-17';
    // Seed 12 due cards + 1 future (non-due) card
    const queue: Record<string, { box: number; due: string }> = {
      futureCard: { box: 1, due: '2026-12-25' },
    };
    for (let i = 1; i <= 12; i++) {
      queue[`card-${i}`] = { box: 0, due: today };
    }
    useGameStore.setState({ reviewQueue: queue, avatarId: 'alchemist' });

    // Non-due card gives 0 XP and does not increment potion progress
    const futureRes = useGameStore.getState().recordReviewAttempt('futureCard', 'ingat', today);
    assert.equal(futureRes.wasDue, false);
    assert.equal(futureRes.xpAwarded, 0);
    assert.equal(futureRes.potionRefilled, false);

    // Review 10 due cards as default avatar (alchemist): 10 * 3 = 30 XP (hits 30 XP cap),
    // triggers +15 XP Daily Micro-Quest on card 5, and refills +1 reviewMemoryPotion on card 10!
    let potionRefills = 0;
    let totalCardXP = 0;
    for (let i = 1; i <= 10; i++) {
      const r = useGameStore.getState().recordReviewAttempt(`card-${i}`, 'ingat', today);
      assert.equal(r.wasDue, true);
      assert.equal(r.xpAwarded, REVIEW_CARD_BASE_XP);
      totalCardXP += r.xpAwarded;
      if (r.potionRefilled) potionRefills += 1;
    }
    assert.equal(totalCardXP, REVIEW_DAILY_XP_CAP);
    assert.equal(potionRefills, 1);
    assert.equal(useGameStore.getState().reviewMemoryPotions, 1);
    assert.equal(useGameStore.getState().xp, REVIEW_DAILY_XP_CAP + DAILY_QUEST_REWARD_XP);

    // 11th due card hits daily cap -> 0 card XP
    const capped = useGameStore.getState().recordReviewAttempt('card-11', 'ingat', today);
    assert.equal(capped.xpAwarded, 0);

    // Switch to 'knight' (data-knight perk: +50% review XP & cap -> 45 XP cap, 5 XP/card!)
    useGameStore.setState({ avatarId: 'knight' });
    const knightRes = useGameStore.getState().recordReviewAttempt('card-12', 'ingat', today);
    assert.equal(knightRes.dailyReviewXPCap, 45);
    assert.equal(knightRes.xpAwarded, 5);

    const questSummary = getDailyQuestSummary(useGameStore.getState().dailyQuests, today);
    assert.equal(questSummary.find((q) => q.id === 'review')?.claimed, true);
  });

  it('applies Active Relic & Avatar perks in Boss battles, supports review potion fallback, and enforces unlock guards', () => {
    // Locked room / boss / tower actions are blocked
    useGameStore.getState().openRoomBattle('topic-2'); // locked until topic-1 beaten
    assert.equal(useGameStore.getState().selectedTopicId, null);

    const lockedDefeat = useGameStore.getState().defeatRoom('topic-2', 5, 100);
    assert.equal(lockedDefeat.xpGained, 0);
    assert.equal(useGameStore.getState().completedRooms.includes('topic-2'), false);

    useGameStore.getState().openBossBattle(1); // locked until topics 1-6 beaten
    assert.equal(useGameStore.getState().selectedBossFloorId, null);

    const lockedBoss = useGameStore.getState().defeatBoss(1);
    assert.equal(lockedBoss.xpGained, 0);

    // Floor 6 tower quest blocked until all 5 core bosses defeated
    useGameStore.setState({
      towerSteps: { m1: { m1s1: true, m1s2: true, m1s3: true, m1s4: true, m1s5: true } },
    });
    const lockedTower = useGameStore.getState().completeTowerQuest('m1');
    assert.equal(lockedTower.xpGained, 0);

    // Unlock Boss 1 with tinker (circuit-engineer +1 potion) + relic-boss-1 (+1 potion) + 1 reviewMemoryPotion
    useGameStore.setState({
      avatarId: 'tinker',
      relics: ['relic-boss-1'],
      reviewMemoryPotions: 1,
      completedRooms: ['topic-1', 'topic-2', 'topic-3', 'topic-4', 'topic-5', 'topic-6'],
    });
    useGameStore.getState().openBossBattle(1);
    assert.equal(useGameStore.getState().selectedBossFloorId, 1);
    // Floor 1 base (2) + tinker (1) + relic-boss-1 (1) = 4 potions!
    assert.equal(useGameStore.getState().bossProgress[1].potions, 4);

    // Drain all 4 floor potions, then 5th potion draws from reviewMemoryPotions!
    for (let i = 0; i < 4; i++) {
      assert.equal(useGameStore.getState().useBossPotion(1), true);
    }
    assert.equal(useGameStore.getState().bossProgress[1].potions, 0);
    assert.equal(useGameStore.getState().reviewMemoryPotions, 1);
    assert.equal(useGameStore.getState().useBossPotion(1), true);
    assert.equal(useGameStore.getState().reviewMemoryPotions, 0);
    assert.equal(useGameStore.getState().useBossPotion(1), false);

    // updateProfile updates name & avatar WITHOUT changing currentView
    useGameStore.setState({ currentView: 'settings' });
    useGameStore.getState().updateProfile('Siti Deep Learning', 'data-knight');
    assert.equal(useGameStore.getState().currentView, 'settings');
    assert.equal(useGameStore.getState().playerName, 'Siti Deep Learning');
    assert.equal(useGameStore.getState().avatarId, 'knight');

    // Default UI reading prefs
    assert.equal(useGameStore.getState().readingFont, 'comfortable');
    assert.equal(useGameStore.getState().crtScanlines, false);
    useGameStore.getState().setReadingFont('pixel');
    useGameStore.getState().setCrtScanlines(true);
    assert.equal(useGameStore.getState().readingFont, 'pixel');
    assert.equal(useGameStore.getState().crtScanlines, true);

    // DLC preview unlocks Floor 7 without touching Floor 4 or Floor 6
    useGameStore.getState().setUnlockedDlcPreview(true);
    useGameStore.getState().selectFloor(7);
    assert.equal(useGameStore.getState().activeFloorId, 7);
    useGameStore.getState().openRoomBattle('topic-29');
    assert.equal(useGameStore.getState().selectedTopicId, 'topic-29');

    // Dead toggleTowerQuest has been removed
    assert.equal('toggleTowerQuest' in useGameStore.getState(), false);
  });

  it('persists, migrates, exports/imports, and sanitizes performanceMode (auto | low | high, invalid falls back to auto)', () => {
    // Default is 'auto'
    assert.equal(useGameStore.getState().performanceMode, 'auto');

    // Valid updates work
    useGameStore.getState().setPerformanceMode('low');
    assert.equal(useGameStore.getState().performanceMode, 'low');

    useGameStore.getState().setPerformanceMode('high');
    assert.equal(useGameStore.getState().performanceMode, 'high');

    // Invalid runtime value is rejected (keeps previous valid value)
    useGameStore.getState().setPerformanceMode('ultra' as PerformanceMode);
    assert.equal(useGameStore.getState().performanceMode, 'high');

    // migrateStateToV3 validates allowed values and falls back to 'auto' on invalid input
    assert.equal(migrateStateToV3({ performanceMode: 'low' }).performanceMode, 'low');
    assert.equal(migrateStateToV3({ performanceMode: 'high' }).performanceMode, 'high');
    assert.equal(migrateStateToV3({ performanceMode: 'auto' }).performanceMode, 'auto');
    assert.equal(migrateStateToV3({ performanceMode: 'turbo' }).performanceMode, 'auto');
    assert.equal(migrateStateToV3({ performanceMode: 123 }).performanceMode, 'auto');
    assert.equal(migrateStateToV3({}).performanceMode, 'auto');

    // Export + Import round-trip preserves valid performanceMode
    useGameStore.getState().setPerformanceMode('low');
    const exported = useGameStore.getState().exportSaveJSON();
    const parsedExport = JSON.parse(exported);
    assert.equal(parsedExport.state.performanceMode, 'low');

    useGameStore.getState().resetProgress();
    assert.equal(useGameStore.getState().performanceMode, 'auto');

    const importOk = useGameStore.getState().importSaveJSON(exported);
    assert.equal(importOk.success, true);
    assert.equal(useGameStore.getState().performanceMode, 'low');

    // Importing save with invalid performanceMode falls back cleanly to 'auto'
    const invalidModeImport = useGameStore.getState().importSaveJSON(
      JSON.stringify({
        version: 3,
        state: {
          xp: 50,
          playerName: 'Tester',
          performanceMode: 'potato-9000',
        },
      })
    );
    assert.equal(invalidModeImport.success, true);
    assert.equal(useGameStore.getState().performanceMode, 'auto');
  });

  it('debounces rapid localStorage writes and flushes synchronously on flushPendingStorageWrites, visibilitychange, pagehide, importSaveJSON, and resetProgress', async () => {
    const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origDocumentDesc = Object.getOwnPropertyDescriptor(globalThis, 'document');

    const storeMap = new Map<string, string>();
    let setItemCalls = 0;
    const windowListeners: Record<string, Array<() => void>> = {};
    const docListeners: Record<string, Array<() => void>> = {};
    const mockDocument = {
      hidden: false,
      addEventListener: (ev: string, fn: () => void) => {
        docListeners[ev] = docListeners[ev] || [];
        docListeners[ev].push(fn);
      },
    };
    const mockWindow = {
      localStorage: {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          setItemCalls += 1;
          storeMap.set(k, v);
        },
        removeItem: (k: string) => {
          storeMap.delete(k);
        },
      },
      addEventListener: (ev: string, fn: () => void) => {
        windowListeners[ev] = windowListeners[ev] || [];
        windowListeners[ev].push(fn);
      },
    };

    try {
      Object.defineProperty(globalThis, 'window', {
        value: mockWindow,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'document', {
        value: mockDocument,
        configurable: true,
        writable: true,
      });

      // Enable 80ms debounce to test browser coalescing behavior deterministically
      setStorageDebounceMsForTesting(80);
      setItemCalls = 0;

      // 5 rapid summary edits coalesce with ZERO synchronous eMMC writes
      for (let i = 1; i <= 5; i++) {
        useGameStore.getState().setChunkSummary('t1c1', `Ringkasan ketikan ke-${i}`);
      }
      assert.equal(setItemCalls, 0);

      // Manual flush commits exactly ONCE with the latest value
      flushPendingStorageWrites();
      assert.equal(setItemCalls, 1);
      const flushed1 = JSON.parse(storeMap.get('dungeon-ml-dl:v1') || '{}');
      assert.equal(flushed1.state.summaries.t1c1, 'Ringkasan ketikan ke-5');

      // visibilitychange with document.hidden=true flushes pending write immediately
      useGameStore.getState().setChunkSummary('t1c1', 'Tersimpan saat pindah tab');
      assert.equal(setItemCalls, 1);
      mockDocument.hidden = true;
      for (const cb of docListeners.visibilitychange || []) cb();
      assert.equal(setItemCalls, 2);
      const flushed2 = JSON.parse(storeMap.get('dungeon-ml-dl:v1') || '{}');
      assert.equal(flushed2.state.summaries.t1c1, 'Tersimpan saat pindah tab');

      // pagehide flushes pending write immediately
      useGameStore.getState().setSfxVolume(0.4);
      assert.equal(setItemCalls, 2);
      for (const cb of windowListeners.pagehide || []) cb();
      assert.equal(setItemCalls, 3);
      const flushed3 = JSON.parse(storeMap.get('dungeon-ml-dl:v1') || '{}');
      assert.equal(flushed3.state.sfxVolume, 0.4);

      // importSaveJSON flushes synchronously
      const importRes = useGameStore.getState().importSaveJSON(
        JSON.stringify({ version: 3, state: { xp: 321, playerName: 'FlushImport', performanceMode: 'low' } })
      );
      assert.equal(importRes.success, true);
      assert.equal(setItemCalls, 4);
      const flushed4 = JSON.parse(storeMap.get('dungeon-ml-dl:v1') || '{}');
      assert.equal(flushed4.state.xp, 321);
      assert.equal(flushed4.state.performanceMode, 'low');

      // resetProgress flushes synchronously
      useGameStore.getState().resetProgress();
      assert.equal(setItemCalls, 5);
      const flushed5 = JSON.parse(storeMap.get('dungeon-ml-dl:v1') || '{}');
      assert.equal(flushed5.state.xp, 0);

      // Trailing debounce timer commits coalesced writes automatically after delay
      useGameStore.getState().setMusicVolume(0.5);
      useGameStore.getState().setMusicVolume(0.6);
      useGameStore.getState().setMusicVolume(0.7);
      assert.equal(setItemCalls, 5);
      await new Promise((resolve) => setTimeout(resolve, 130));
      assert.equal(setItemCalls, 6);
      const flushed6 = JSON.parse(storeMap.get('dungeon-ml-dl:v1') || '{}');
      assert.equal(flushed6.state.musicVolume, 0.7);
    } finally {
      setStorageDebounceMsForTesting(null);
      if (origWindowDesc) {
        Object.defineProperty(globalThis, 'window', origWindowDesc);
      } else {
        delete (globalThis as Record<string, unknown>).window;
      }
      if (origDocumentDesc) {
        Object.defineProperty(globalThis, 'document', origDocumentDesc);
      } else {
        delete (globalThis as Record<string, unknown>).document;
      }
    }
  });

  it('detectLowSpecHardware is SSR-safe, detects low-spec heuristics, caches per session, and useSound callbacks remain referentially stable', () => {
    const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

    try {
      // 1. SSR / Node safe when window is undefined
      resetHardwareDetectionCache();
      const ssrResult = detectLowSpecHardware();
      assert.equal(ssrResult.isLowSpec, false);

      // 2. Low-spec hardware detection (<= 4 cores, <= 4 GB RAM, saveData) + session caching
      Object.defineProperty(globalThis, 'window', {
        value: {
          matchMedia: () => ({ matches: false }),
        },
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'navigator', {
        value: {
          hardwareConcurrency: 4,
          deviceMemory: 2,
          connection: { saveData: true },
          userAgent: 'Mozilla/5.0',
        },
        configurable: true,
        writable: true,
      });
      resetHardwareDetectionCache();
      const lowRes = detectLowSpecHardware();
      assert.equal(lowRes.isLowSpec, true);
      assert.ok(lowRes.reason.includes('CPU 4 core'));
      assert.ok(lowRes.reason.includes('RAM'));
      assert.ok(lowRes.reason.includes('Hemat Data'));

      // Cached result stays identical even if navigator changes until reset
      Object.defineProperty(globalThis, 'navigator', {
        value: {
          hardwareConcurrency: 16,
          deviceMemory: 32,
          connection: { saveData: false },
          userAgent: 'Mozilla/5.0',
        },
        configurable: true,
        writable: true,
      });
      assert.strictEqual(detectLowSpecHardware(), lowRes);

      // After cache reset, high-spec hardware detects isLowSpec: false
      resetHardwareDetectionCache();
      const highRes = detectLowSpecHardware();
      assert.equal(highRes.isLowSpec, false);

      // 3. useSound callbacks remain referentially identical across soundEnabled / sfxVolume changes
      const soundBefore = useSound();
      useGameStore.getState().toggleSound();
      useGameStore.getState().setSfxVolume(0.25);
      const soundAfter = useSound();
      assert.strictEqual(soundBefore, soundAfter);
      assert.strictEqual(soundBefore.playClick, soundAfter.playClick);
      assert.strictEqual(soundBefore.playVictory, soundAfter.playVictory);
    } finally {
      resetHardwareDetectionCache();
      if (origWindowDesc) {
        Object.defineProperty(globalThis, 'window', origWindowDesc);
      } else {
        delete (globalThis as Record<string, unknown>).window;
      }
      if (origNavigatorDesc) {
        Object.defineProperty(globalThis, 'navigator', origNavigatorDesc);
      }
    }
  });
});
