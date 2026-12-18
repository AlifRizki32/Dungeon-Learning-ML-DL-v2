import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSS_XP,
  LEVEL_TITLES,
  TOWER_QUEST_XP,
  calculateRoomXP,
  xpRequiredForLevel,
  calculateLevelFromXP,
  getTitleForLevel,
  getLevelProgress,
  isFloorUnlocked,
  isRoomUnlocked,
  isBossUnlocked,
  computeNextStreak,
  computeNextStreakWithShield,
  getDisplayStreak,
  calculateWeeksConquered,
} from './formulas';
import {
  ALL_TOPICS,
  ALL_TOPICS_WITH_DLC,
  DLC_FLOOR,
  FLOORS,
  ROADMAP_ASSUMPTIONS,
  TOWER_FLOOR,
  getFloorById,
  getTopicById,
  normalizeTowerQuestId,
} from '../data/roadmap';

test('Room XP formula: round(((min + max) / 2) * 50)', () => {
  assert.equal(calculateRoomXP({ min: 1, max: 2 }), 75);
  assert.equal(calculateRoomXP({ min: 3, max: 4 }), 175);
  assert.equal(calculateRoomXP({ min: 4, max: 5 }), 225);
  assert.equal(calculateRoomXP({ min: 3, max: 3 }), 150);
  assert.equal(calculateRoomXP({ min: 6, max: 8 }), 350);
  assert.equal(BOSS_XP, 300);
  assert.equal(TOWER_QUEST_XP, 150);
});

test('Level XP threshold formula & NaN/Infinity guards', () => {
  assert.equal(xpRequiredForLevel(1), 0);
  assert.equal(xpRequiredForLevel(2), 60);
  assert.equal(xpRequiredForLevel(3), 240);
  assert.equal(xpRequiredForLevel(4), 540);
  assert.equal(xpRequiredForLevel(10), 4860);
  assert.equal(xpRequiredForLevel(Number.NaN), 0);

  assert.equal(calculateLevelFromXP(0), 1);
  assert.equal(calculateLevelFromXP(59), 1);
  assert.equal(calculateLevelFromXP(60), 2);
  assert.equal(calculateLevelFromXP(239), 2);
  assert.equal(calculateLevelFromXP(240), 3);
  assert.equal(calculateLevelFromXP(4860), 10);

  // NaN / non-finite / negative guards
  assert.equal(calculateLevelFromXP(Number.NaN), 1);
  assert.equal(calculateLevelFromXP(Number.POSITIVE_INFINITY), 1);
  assert.equal(calculateLevelFromXP(Number.NEGATIVE_INFINITY), 1);
  assert.equal(calculateLevelFromXP(-500), 1);
  assert.equal(getLevelProgress(Number.NaN).level, 1);
});

test('Rebalanced LEVEL_TITLES align with Floor 1-6 XP progression', () => {
  assert.ok(LEVEL_TITLES.length >= 6);
  assert.equal(getTitleForLevel(1), 'Penjelajah Angka');
  assert.equal(getTitleForLevel(2), 'Penjelajah Angka');
  assert.equal(getTitleForLevel(3), 'Pembaca Rumus');
  assert.equal(getTitleForLevel(4), 'Pembaca Rumus');
  assert.equal(getTitleForLevel(5), 'Pengukir Matriks'); // Floor 1 (~1,300 XP -> Lv 5)
  assert.equal(getTitleForLevel(6), 'Pelatih Model Klasik');
  assert.equal(getTitleForLevel(7), 'Pelatih Model Klasik'); // Floor 2
  assert.equal(getTitleForLevel(8), 'Neural Knight');
  assert.equal(getTitleForLevel(9), 'Neural Knight'); // Floor 3
  assert.equal(getTitleForLevel(10), 'Arsitek Edge'); // Floor 4
  assert.equal(getTitleForLevel(11), 'Penjaga Guild'); // Floor 5
  assert.equal(getTitleForLevel(12), 'Grandmaster ML/DL'); // Floor 6
  assert.equal(getTitleForLevel(18), 'Grandmaster ML/DL');
  assert.equal(getTitleForLevel(Number.NaN), 'Penjelajah Angka');
});

test('Parallel, sequential, and optional DLC Floor 7 unlock rules work as specified', () => {
  const floor1 = FLOORS[0];
  const floor5 = FLOORS[4];

  // Start of game: Floor 1 and Floor 5 are unlocked; DLC Floor 7 locked unless free-explore
  assert.equal(isFloorUnlocked(1, []), true);
  assert.equal(isFloorUnlocked(2, []), false);
  assert.equal(isFloorUnlocked(5, []), true);
  assert.equal(isFloorUnlocked(6, []), false);
  assert.equal(isFloorUnlocked(7, []), false);
  assert.equal(isFloorUnlocked(7, [], { freeExploreDlc: true }), true);
  assert.equal(isFloorUnlocked(7, ['boss-3']), true);

  // DLC Floor 7 NEVER blocks Floor 4 or Floor 6
  assert.equal(isFloorUnlocked(4, ['boss-3']), true);
  assert.equal(
    isFloorUnlocked(6, ['boss-1', 'boss-2', 'boss-3', 'boss-4', 'boss-5']),
    true
  );

  // Floor 1 Topic 1 and Topic 6 (parallel) are unlocked at start
  assert.equal(isRoomUnlocked(floor1.topics[0], floor1.topics, [], []), true);
  assert.equal(isRoomUnlocked(floor1.topics[1], floor1.topics, [], []), false);
  assert.equal(isRoomUnlocked(floor1.topics[5], floor1.topics, [], []), true);

  // Defeating Topic 1 unlocks Topic 2
  assert.equal(isRoomUnlocked(floor1.topics[1], floor1.topics, ['topic-1'], []), true);

  // All 8 Guild Quests on Floor 5 (topics 21-28) are unlocked from start
  for (const gq of floor5.topics) {
    assert.equal(isRoomUnlocked(gq, floor5.topics, [], []), true);
    assert.ok(typeof gq.recommendedFloor === 'number');
  }

  // Boss 1 unlocks only when all 6 topics on Floor 1 are defeated
  assert.equal(
    isBossUnlocked(1, floor1.topics, ['topic-1', 'topic-2', 'topic-3', 'topic-4', 'topic-5'], []),
    false
  );
  assert.equal(
    isBossUnlocked(
      1,
      floor1.topics,
      ['topic-1', 'topic-2', 'topic-3', 'topic-4', 'topic-5', 'topic-6'],
      []
    ),
    true
  );

  // DLC Floor 7 sequential room unlock works after boss-3 or free-explore
  assert.equal(isRoomUnlocked(DLC_FLOOR.topics[0], DLC_FLOOR.topics, [], []), false);
  assert.equal(isRoomUnlocked(DLC_FLOOR.topics[0], DLC_FLOOR.topics, [], ['boss-3']), true);
  assert.equal(
    isRoomUnlocked(DLC_FLOOR.topics[0], DLC_FLOOR.topics, [], [], { freeExploreDlc: true }),
    true
  );
});

test('Streak increments on consecutive days, resets when skipping, and Weekly Streak Shield protects 1 gap/week', () => {
  const s1 = computeNextStreak(0, null, '2026-10-28');
  assert.equal(s1.streak, 1);

  const s1Same = computeNextStreak(s1.streak, s1.lastActiveDate, '2026-10-28');
  assert.equal(s1Same.streak, 1);

  const s2 = computeNextStreak(s1.streak, s1.lastActiveDate, '2026-10-29');
  assert.equal(s2.streak, 2);

  // Skipping 2026-10-30 resets standard streak to 1
  assert.equal(getDisplayStreak(s2.streak, s2.lastActiveDate, '2026-10-31'), 0);
  const sReset = computeNextStreak(s2.streak, s2.lastActiveDate, '2026-10-31');
  assert.equal(sReset.streak, 1);

  // Weekly Streak Shield preserves streak across a 1-day gap once per week
  const shielded = computeNextStreakWithShield(4, '2026-10-29', null, false, '2026-10-31');
  assert.equal(shielded.shieldConsumed, true);
  assert.equal(shielded.streak, 5);
  assert.equal(shielded.lastUsedWeek, '2026-10-26');

  // Cannot use shield twice in the same week
  const secondGapSameWeek = computeNextStreakWithShield(
    5,
    '2026-10-29',
    '2026-10-26',
    false,
    '2026-10-31'
  );
  assert.equal(secondGapSameWeek.shieldConsumed, false);
  assert.equal(secondGapSameWeek.streak, 1);

  // Relic shield extends protection to a 2-day gap (dayDiff === 3)
  const relicShielded = computeNextStreakWithShield(3, '2026-10-28', null, true, '2026-10-31');
  assert.equal(relicShielded.shieldConsumed, true);
  assert.equal(relicShielded.streak, 4);
});

test('Roadmap data integrity: 28 core topics (66-88w), canonical Tower m1..m7, and optional DLC Floor 7 (29..34)', () => {
  assert.equal(FLOORS.length, 5);
  assert.equal(ALL_TOPICS.length, 28);
  assert.equal(DLC_FLOOR.id, 7);
  assert.equal(DLC_FLOOR.optional, true);
  assert.equal(DLC_FLOOR.topics.length, 6);
  assert.equal(DLC_FLOOR.boss.id, 'boss-7');
  assert.equal(DLC_FLOOR.boss.name, 'Ilusionis Halusinasi Agung');
  assert.equal(ALL_TOPICS_WITH_DLC.length, 34);

  // Helper lookups across Floors 1-5 and DLC Floor 7
  assert.equal(getFloorById(1)?.boss.name, 'Raja Matematika');
  assert.equal(getFloorById(7)?.boss.name, 'Ilusionis Halusinasi Agung');
  assert.equal(getTopicById('topic-29')?.floorId, 7);
  assert.equal(getTopicById(34)?.id, 'topic-34');

  // Canonical Floor 6 IDs & legacy map
  assert.deepEqual(
    TOWER_FLOOR.quests.map((q) => q.id),
    ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']
  );
  assert.equal(normalizeTowerQuestId('master-3'), 'm3');
  assert.equal(normalizeTowerQuestId('tower-5'), 'm5');
  assert.equal(normalizeTowerQuestId('m7'), 'm7');

  // Core weeks untouched by DLC_FLOOR
  const weeks = calculateWeeksConquered(ALL_TOPICS.map((t) => t.id));
  assert.equal(weeks.conqueredMin, 79);
  assert.equal(weeks.conqueredMax, 104);
  assert.equal(weeks.effectiveTotalMin, ROADMAP_ASSUMPTIONS.totalEffective.min);
  assert.equal(weeks.effectiveTotalMax, ROADMAP_ASSUMPTIONS.totalEffective.max);
  assert.equal(weeks.percentConquered, 100);
});
