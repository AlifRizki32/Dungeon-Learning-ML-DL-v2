import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR_PERKS,
  FLOOR6_CONTENT,
  SPELL_VISUALS,
  TOWER_RELICS,
  areAllReflectionsAnswered,
  buildBattleDeck,
  buildDojoQuestionSet,
  buildFloor1BattleDeck,
  calculateQuestionWeight,
  calculateRoomCritBonusXP,
  canCompleteTowerQuest,
  canTickTowerStep,
  canUnlockCerminPuncak,
  computeLatencyMiniLab,
  computeNeuronMiniLab,
  computeQuantMiniLab,
  computeSoftmaxMiniLab,
  evaluateFloor1Battle,
  formatCertificateSummaryText,
  getActiveRelicEffects,
  getAllSpells,
  getAvatarPerk,
  getEffectiveBossPotions,
  getEffectiveBossSpellId,
  getFloor6Content,
  getFloorBoss,
  getFloorContent,
  getInitialBossPotions,
  getMonsterDialogue,
  getNextBossVariantIndex,
  getSpellsByFloor,
  getTotalBossPhases,
  getTowerQuestStatus,
  getTowerQuestStepProgress,
  recoverBossAfterFaint,
  shuffleOptionsByIdentity,
  updateQuestionStat,
} from './spellbookEngine';
import { ensureAllFloorsLoaded } from './contentLoader';
import { FLOORS } from '../data/roadmap';
import { migrateStateToV3 } from '../store/useGameStore';

before(async () => {
  await ensureAllFloorsLoaded();
});

test('Floors 1-5 content loads dynamically via contentLoader with intact structure & Gema overrides', () => {
  const f1 = getFloorContent(1);
  const f2 = getFloorContent(2);
  const f3 = getFloorContent(3);
  const f4 = getFloorContent(4);
  const f5 = getFloorContent(5);

  assert.ok(f1 && f2 && f3 && f4 && f5);

  // Floor 1
  assert.equal(f1.floor, 1);
  assert.equal(f1.topics.length, 6);
  for (let i = 0; i < 6; i++) {
    assert.equal(f1.topics[i].topicId, i + 1);
    assert.equal(f1.topics[i].spell.id, `s${i + 1}`);
    assert.equal(f1.topics[i].quiz.length, 5);
  }
  assert.equal(getFloorBoss(1)?.phases.length, 6);

  // Floor 2
  assert.equal(f2.floor, 2);
  assert.equal(f2.topics.length, 5);
  assert.equal(f2.boss.phases.length, 6);
  const f2Phase6 = f2.boss.phases[5];
  assert.equal(getEffectiveBossSpellId(f2Phase6, f2Phase6.variants[0]), 's5');
  assert.equal(getEffectiveBossSpellId(f2Phase6, f2Phase6.variants[1]), 's2');

  // Floor 3
  assert.equal(f3.floor, 3);
  assert.equal(f3.topics.length, 6);
  assert.equal(f3.topics[0].miniLab, 'neuron');
  assert.equal(f3.topics[4].miniLab, 'softmax');
  assert.equal(getTotalBossPhases(3), 7);
  assert.equal(getInitialBossPotions(3), 3);
  assert.equal(getInitialBossPotions(2), 2);
  const f3Phase7 = f3.boss.phases[6];
  assert.equal(getEffectiveBossSpellId(f3Phase7, f3Phase7.variants[0]), 's5');
  assert.equal(getEffectiveBossSpellId(f3Phase7, f3Phase7.variants[1]), 's8');

  // Floor 4
  assert.equal(f4.floor, 4);
  assert.equal(f4.topics.length, 3);
  assert.equal(f4.topics[1].miniLab, 'quant');
  assert.equal(f4.topics[2].miniLab, 'latency');
  assert.equal(getTotalBossPhases(4), 5);
  assert.equal(getInitialBossPotions(4), 2);

  // Floor 5
  assert.equal(f5.floor, 5);
  assert.equal(f5.topics.length, 8);
  assert.equal(getTotalBossPhases(5), 8);
  assert.equal(getInitialBossPotions(5), 3);
  for (let i = 0; i < 8; i++) {
    assert.equal(f5.topics[i].topicId, i + 21);
    assert.equal(f5.topics[i].spell.id, `s${i + 21}`);
    assert.ok(f5.topics[i].relic && f5.topics[i].relic!.length > 0);
    assert.ok(f5.topics[i].evidenceHint && f5.topics[i].evidenceHint!.length > 0);
    assert.equal(f5.topics[i].quiz.length, 5);
  }

  // Canonical boss & Floor 5 relic names in roadmap.ts
  assert.deepEqual(
    FLOORS.map((f) => f.boss.name),
    [
      'Raja Matematika',
      'Golem Hutan Keputusan',
      'Hydra Arsitek Neural',
      'Kolosus Mecha-IoT',
      'Raja Deadline Agung',
    ]
  );
  assert.deepEqual(
    FLOORS[4].topics.map((t) => t.relic?.name),
    [
      'Pedang Cabang Git',
      'Saringan Emas Dataset',
      'Lencana Sirkuit ESP32',
      'Batu Uji Baseline',
      'Perisai Rencana Cadangan',
      'Terompet Narasi Jernih',
      'Gulungan Batas MVP',
      'Gembok Privasi Etis',
    ]
  );
});

test('Spell visuals: 34 unique WCAG AA colors (s1..s34), fixed Floor 2 runes/dialogues, and 8 Floor 5 animStyles', () => {
  const allSpells = getAllSpells();
  assert.equal(allSpells.length, 28);
  assert.equal(getSpellsByFloor(1).length, 6);
  assert.equal(getSpellsByFloor(2).length, 5);
  assert.equal(getSpellsByFloor(3).length, 6);
  assert.equal(getSpellsByFloor(4).length, 3);
  assert.equal(getSpellsByFloor(5).length, 8);

  // All 34 spells (s1..s34 including DLC) have unique colors
  const all34Ids = Array.from({ length: 34 }, (_, idx) => `s${idx + 1}`);
  const uniqueColors = new Set(all34Ids.map((id) => SPELL_VISUALS[id]?.color));
  assert.equal(uniqueColors.size, 34);

  // Brightened WCAG AA colors
  assert.equal(SPELL_VISUALS.s7.color, '#4ade80');
  assert.equal(SPELL_VISUALS.s11.color, '#a78bfa');
  assert.equal(SPELL_VISUALS.s13.color, '#fb7185');
  assert.equal(SPELL_VISUALS.s15.color, '#fbbf24');
  assert.equal(SPELL_VISUALS.s17.color, '#c084fc');

  // Fixed Floor 2 Topic 7-10 runes & monster dialogues (no longer swapped!)
  assert.match(SPELL_VISUALS.s7.runeSymbol, /Train\|Val\|Test/);
  assert.match(SPELL_VISUALS.s8.runeSymbol, /σ\(z\)/);
  assert.match(SPELL_VISUALS.s9.runeSymbol, /F1/);
  assert.match(SPELL_VISUALS.s10.runeSymbol, /Gini/);
  assert.match(getMonsterDialogue('topic-8'), /sigmoid/i);
  assert.match(getMonsterDialogue('topic-9'), /presisi|recall|F1|overfitting/i);
  assert.match(getMonsterDialogue('topic-10'), /Gini|Entropi|SVM/i);

  // 8 dedicated Floor 5 animStyles
  assert.deepEqual(
    ['s21', 's22', 's23', 's24', 's25', 's26', 's27', 's28'].map((id) => SPELL_VISUALS[id].animStyle),
    ['compass', 'lens', 'circuit', 'scale', 'shield', 'mic', 'map', 'vault']
  );

  // DLC dialogues present
  assert.ok(getMonsterDialogue('topic-29').length > 20);
  assert.ok(getMonsterDialogue('topic-34').length > 20);
});

test('Active Avatar Perks & Active Relic Effects engine', () => {
  // Canonical IDs and role aliases resolve identically
  assert.equal(getAvatarPerk('alchemist').freeFormulaPeekPerBoss, 1);
  assert.equal(getAvatarPerk('tensor-mage').freeFormulaPeekPerBoss, 1);
  assert.equal(getAvatarPerk('knight').reviewXpMultiplier, 1.5);
  assert.equal(getAvatarPerk('data-knight').reviewXpMultiplier, 1.5);
  assert.equal(getAvatarPerk('ranger').battleHintShields, 1);
  assert.equal(getAvatarPerk('sensor-archer').battleHintShields, 1);
  assert.equal(getAvatarPerk('tinker').extraBossPotions, 1);
  assert.equal(getAvatarPerk('circuit-engineer').extraBossPotions, 1);
  assert.ok(AVATAR_PERKS['tensor-mage']);

  const emptyEffects = getActiveRelicEffects([]);
  assert.equal(emptyEffects.extraMemoryPotions, 0);
  assert.equal(emptyEffects.eliminationLensUses, 0);
  assert.equal(emptyEffects.streakShieldEnabled, false);
  assert.equal(emptyEffects.bonusReviewXpPct, 0);

  const effects = getActiveRelicEffects([
    'relic-boss-1',
    'relic-boss-2',
    'relic-boss-3',
    'relic-boss-5',
    'relic-gq-22',
    'relic-m1',
  ]);
  assert.equal(effects.extraMemoryPotions, 2); // boss-1 + m1
  assert.equal(effects.eliminationLensUses, 2); // boss-2 + gq-22
  assert.equal(effects.streakShieldEnabled, true); // boss-5
  assert.equal(effects.bonusReviewXpPct, 15); // boss-3
  assert.equal(effects.activeSources.length, 6);

  // Effective boss potions combines floor base + avatar perk + relic bonus + review potions
  assert.equal(getEffectiveBossPotions(1, 'tinker', ['relic-boss-1'], 1), 2 + 1 + 1 + 1);
});

test('Mini-lab pure math helpers: computeNeuronMiniLab, computeSoftmaxMiniLab, computeQuantMiniLab, and computeLatencyMiniLab', () => {
  const neuronRes = computeNeuronMiniLab(2, -1, 1.5, 2, -0.5);
  assert.equal(neuronRes.z, 0.5);
  assert.equal(neuronRes.relu, 0.5);
  assert.ok(neuronRes.sigmoid > 0.62 && neuronRes.sigmoid < 0.63);

  const smEqual = computeSoftmaxMiniLab(0, 0, 0);
  assert.ok(Math.abs(smEqual.sum - 1) < 1e-9);

  const quantFloat = computeQuantMiniLab(50000, 'float32', 1000, 256, 50);
  assert.equal(quantFloat.modelSizeKB, 200);
  assert.equal(quantFloat.fitsInFlash, true);

  const latWithin = computeLatencyMiniLab(15, 10, 35, 20, 100);
  assert.equal(latWithin.totalMs, 80);
  assert.equal(latWithin.statusText, 'Sisa 20 ms');
});

test('shuffleOptionsByIdentity maps correctness by option identity, not rendered position', () => {
  const options = ['1/3', '1/4', '1/6', '3/4'];
  const shuffled = shuffleOptionsByIdentity(options, 1, () => 0.01);
  assert.equal(shuffled.length, 4);
  const correctOnes = shuffled.filter((o) => o.isCorrect);
  assert.equal(correctOnes.length, 1);
  assert.equal(correctOnes[0].text, '1/4');
  assert.equal(correctOnes[0].originalIndex, 1);
});

test('buildBattleDeck for Floors 1-5 (60% earlier floor / 40% current floor echo rule)', () => {
  const deckNoDefeated = buildFloor1BattleDeck('topic-1', []);
  assert.equal(deckNoDefeated.length, 5);
  assert.equal(deckNoDefeated.filter((q) => q.isEcho).length, 0);

  const deckWithEcho = buildFloor1BattleDeck('topic-2', ['topic-1']);
  assert.equal(deckWithEcho.length, 6);
  const echoes = deckWithEcho.filter((q) => q.isEcho);
  assert.equal(echoes.length, 1);
  assert.equal(echoes[0].roadmapTopicId, 'topic-1');

  const deckF4Earlier = buildBattleDeck('topic-19', ['topic-12', 'topic-18'], {}, () => 0.3);
  assert.equal(deckF4Earlier.find((q) => q.isEcho)?.floorId, 3);

  const deckF4Current = buildBattleDeck('topic-19', ['topic-12', 'topic-18'], {}, () => 0.85);
  assert.equal(deckF4Current.find((q) => q.isEcho)?.floorId, 4);

  const deckF5Fresh = buildBattleDeck('topic-21', []);
  assert.equal(deckF5Fresh.length, 5);

  const deckF5WithAnyFloor = buildBattleDeck('topic-22', ['topic-21', 'topic-3'], {});
  assert.equal(deckF5WithAnyFloor.length, 6);
});

test('Dojo weight formula max(1, 1 + 2*wrongCount - correctStreak) and Floor 4 inclusion', () => {
  let stat = updateQuestionStat(undefined, false);
  assert.equal(calculateQuestionWeight(stat), 3);
  stat = updateQuestionStat(stat, false);
  assert.equal(calculateQuestionWeight(stat), 5);
  stat = updateQuestionStat(stat, true);
  assert.equal(calculateQuestionWeight(stat), 4);

  const dojoSet = buildDojoQuestionSet(
    ['topic-1', 'topic-7', 'topic-12', 'topic-18'],
    { t18q1: stat },
    8
  );
  assert.equal(dojoSet.length, 8);
  assert.ok(dojoSet.some((q) => q.floorId === 4));
});

test('evaluateFloor1Battle, crit bonus (+10% once per room), Boss variant/faint rules, and v2->v3 migration', () => {
  assert.equal(evaluateFloor1Battle(4, 5).passedQuiz, true);
  assert.equal(evaluateFloor1Battle(3, 5).passedQuiz, false);

  assert.equal(calculateRoomCritBonusXP(150, false), 15);
  assert.equal(calculateRoomCritBonusXP(150, true), 0);

  const v1 = getNextBossVariantIndex(undefined);
  assert.equal(v1, 0);
  const v2 = getNextBossVariantIndex(v1);
  assert.equal(v2, 1);
  assert.equal(getNextBossVariantIndex(v2), 0);

  assert.deepEqual(recoverBossAfterFaint([1, 2, 3]), [1, 2]);
  assert.deepEqual(recoverBossAfterFaint([]), []);

  const migrated = migrateStateToV3({
    version: 2,
    completedRooms: ['topic-1', 'topic-7', 'topic-12', 'topic-18', 'topic-21'],
    evidenceNotes: { 'topic-21': 'Repo GitHub dengan tag v1.0' },
    bossProgress: {
      clearedPhases: [1, 2, 3, 4, 5, 6],
      potions: 1,
      lastVariantByPhase: { 1: 0 },
    },
  });
  assert.equal(migrated.version, 3);
  assert.ok(migrated.spellsUnlocked.includes('s1'));
  assert.ok(migrated.spellsUnlocked.includes('s21'));
  assert.equal(migrated.evidenceNotes['topic-21'], 'Repo GitHub dengan tag v1.0');
  assert.equal(migrated.evidenceNotes['21'], 'Repo GitHub dengan tag v1.0');
  assert.deepEqual(migrated.bossProgress[1].clearedPhases, [1, 2, 3, 4, 5, 6]);
  assert.equal(migrated.bossProgress[2].potions, 2);
  assert.equal(migrated.bossProgress[3].potions, 3);
  assert.equal(migrated.bossProgress[4].potions, 2);
  assert.equal(migrated.bossProgress[5].potions, 3);
  assert.equal(migrated.bossProgress[7].potions, 3);
});

test('floor6.content.json structure, quest step progress, specialization rule, Cermin Puncak unlock, and Piagam summary', () => {
  const f6 = getFloor6Content();
  assert.equal(f6, FLOOR6_CONTENT);
  assert.equal(f6.floor, 6);
  assert.equal(f6.stepsAreSuggestions, true);
  assert.equal(f6.quests.length, 7);
  assert.equal(f6.specializations.length, 5);
  assert.equal(f6.guardian.name, 'Cermin Puncak');
  assert.equal(f6.guardian.reflectionPrompts.length, 5);
  assert.equal(f6.certificate.title, 'Piagam Penyelesai Peta Belajar');
  assert.equal(TOWER_RELICS.length, 7);

  for (const q of f6.quests) {
    assert.equal(q.xp, 150);
    assert.ok(q.relic.length > 0);
    assert.ok(q.steps.length >= 4);
  }

  assert.equal(getTowerQuestStatus('m1', {}, []), 'Belum dimulai');
  assert.equal(getTowerQuestStatus('m1', { m1: { m1s1: true } }, []), 'Berjalan');
  assert.equal(getTowerQuestStatus('m1', { m1: { m1s1: true } }, ['m1']), 'Selesai');

  const progM1 = getTowerQuestStepProgress('m1', { m1: { m1s1: true, m1s2: true } });
  assert.equal(progM1.ticked, 2);
  assert.equal(progM1.total, 5);

  assert.equal(canTickTowerStep('m6', 'm6s3', null), false);
  assert.equal(canTickTowerStep('m6', 'm6s3', 'TinyML'), true);

  const m6AllSteps = { m6: { m6s1: true, m6s2: true, m6s3: true, m6s4: true } };
  assert.equal(canCompleteTowerQuest('m6', m6AllSteps, [], null), false);
  assert.equal(canCompleteTowerQuest('m6', m6AllSteps, [], 'TinyML'), true);

  assert.equal(canUnlockCerminPuncak(['m1', 'm2', 'm3', 'm4', 'm5', 'm6']), false);
  assert.equal(canUnlockCerminPuncak(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']), true);

  assert.equal(areAllReflectionsAnswered({ r1: 'A', r2: 'B', r3: 'C', r4: 'D' }), false);
  assert.equal(areAllReflectionsAnswered({ r1: 'A', r2: 'B', r3: 'C', r4: 'D', r5: 'E' }), true);

  const certText = formatCertificateSummaryText({
    playerName: 'Alya Tensor',
    level: 14,
    levelTitle: 'Grandmaster ML/DL',
    roomsDefeated: 28,
    totalRooms: 28,
    bossesDefeated: 5,
    totalBosses: 5,
    relicsCount: 20,
    totalRelics: 20,
    towerQuestsCompleted: 7,
    totalTowerQuests: 7,
    specialization: 'TinyML',
    issuedDateFormatted: '31 Oktober 2026',
  });
  assert.ok(certText.includes('PIAGAM PENYELESAI PETA BELAJAR'));
  assert.ok(certText.includes('TinyML'));
});
