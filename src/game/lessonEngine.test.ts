import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  areAllTopicChunksComplete,
  checkNumberAnswer,
  evaluateFillNumber,
  evaluateMatchAttempt,
  evaluateOrderAttempt,
  evaluatePipelineBuilderAttempt,
  evaluateScenarioBranchOutcome,
  evaluateSpotTheBugAttempt,
  formatBarValue,
  formatMatrixCell,
  getAllReviewItems,
  getDueReviewItems,
  getLessonChunkById,
  getLessonChunksForQuest,
  getLessonChunksForTopic,
  hasLessonChunksForQuest,
  hasLessonChunksForTopic,
  isChunkComplete,
  parseLocalizedNumber,
  prepareMatchRightOptions,
  scheduleReviewItem,
  shuffleChoiceOptions,
  shuffleOrderItems,
  tokenizeTextWithGlossaryTerms,
} from './lessonEngine';
import { ensureAllFloorsLoaded } from './contentLoader';

describe('Lesson Chunks v3 Engine (lessonEngine.ts)', () => {
  before(async () => {
    await ensureAllFloorsLoaded();
  });

  it('loads chunks dynamically for Floor 1-5 (topics 1-28) and Floor 6 (quests m1-m7)', () => {
    let floor1TotalChunks = 0;
    for (let t = 1; t <= 6; t += 1) {
      assert.equal(hasLessonChunksForTopic(t), true);
      const chunks = getLessonChunksForTopic(t);
      assert.ok(chunks.length >= 3, `Topic ${t} should have at least 3 chunks`);
      floor1TotalChunks += chunks.length;
    }
    assert.ok(floor1TotalChunks >= 22);

    let floor2TotalChunks = 0;
    for (let t = 7; t <= 11; t += 1) {
      assert.equal(hasLessonChunksForTopic(t), true);
      const chunks = getLessonChunksForTopic(t);
      assert.ok(chunks.length >= 3, `Topic ${t} should have at least 3 chunks`);
      floor2TotalChunks += chunks.length;
    }
    assert.ok(floor2TotalChunks >= 22);

    let floor3TotalChunks = 0;
    const miniLabsF3 = new Set<string>();
    for (let t = 12; t <= 17; t += 1) {
      assert.equal(hasLessonChunksForTopic(t), true);
      const chunks = getLessonChunksForTopic(t);
      assert.ok(chunks.length >= 3, `Topic ${t} should have at least 3 chunks`);
      floor3TotalChunks += chunks.length;
      for (const c of chunks) {
        if (c.miniLab) miniLabsF3.add(c.miniLab);
      }
    }
    assert.ok(floor3TotalChunks >= 23);
    assert.ok(miniLabsF3.has('neuron'));
    assert.ok(miniLabsF3.has('softmax'));

    let floor4TotalChunks = 0;
    const miniLabsF4 = new Set<string>();
    for (let t = 18; t <= 20; t += 1) {
      assert.equal(hasLessonChunksForTopic(t), true);
      const chunks = getLessonChunksForTopic(t);
      assert.ok(chunks.length >= 4, `Topic ${t} should have at least 4 chunks`);
      floor4TotalChunks += chunks.length;
      for (const c of chunks) {
        if (c.miniLab) miniLabsF4.add(c.miniLab);
      }
    }
    assert.ok(floor4TotalChunks >= 13);
    assert.ok(miniLabsF4.has('quant'));
    assert.ok(miniLabsF4.has('latency'));

    let floor5TotalChunks = 0;
    for (let t = 21; t <= 28; t += 1) {
      assert.equal(hasLessonChunksForTopic(t), true);
      const chunks = getLessonChunksForTopic(t);
      assert.ok(chunks.length >= 3, `Topic ${t} should have at least 3 chunks`);
      floor5TotalChunks += chunks.length;
      for (const c of chunks) {
        assert.equal(typeof c.realTask, 'string');
        assert.ok((c.realTask || '').trim().length > 0);
      }
    }
    assert.ok(floor5TotalChunks >= 29);

    let floor6TotalChunks = 0;
    for (let q = 1; q <= 7; q += 1) {
      const qId = `m${q}`;
      assert.equal(hasLessonChunksForQuest(qId), true);
      assert.equal(hasLessonChunksForTopic(qId), true);
      const chunks = getLessonChunksForQuest(qId);
      assert.ok(chunks.length >= 2, `Quest ${qId} should have at least 2 chunks`);
      floor6TotalChunks += chunks.length;
      for (const c of chunks) {
        assert.equal(typeof c.realTask, 'string');
        assert.ok((c.realTask || '').trim().length > 0);
        assert.equal(getLessonChunkById(c.chunkId)?.chunkId, c.chunkId);
      }
    }
    assert.ok(floor6TotalChunks >= 19);

    assert.ok(getAllReviewItems().length >= 156);
    const f6Review = getAllReviewItems().find((r) => r.id === 'm1c1r1');
    assert.equal(f6Review?.questId, 'm1');
  });

  it('tracks chunk completion based on all practice activities completed', () => {
    const t1Chunks = getLessonChunksForTopic(1);
    const firstChunk = t1Chunks[0];
    assert.equal(isChunkComplete(firstChunk, {}), false);

    const partialState = {
      [firstChunk.chunkId]: {
        done: false,
        attempts: 1,
        attemptedActivities: [firstChunk.practice[0].id],
      },
    };
    assert.equal(isChunkComplete(firstChunk, partialState), false);

    const fullState = {
      [firstChunk.chunkId]: {
        done: false,
        attempts: firstChunk.practice.length,
        attemptedActivities: firstChunk.practice.map((p) => p.id),
      },
    };
    assert.equal(isChunkComplete(firstChunk, fullState), true);

    assert.equal(areAllTopicChunksComplete(1, fullState), false);
    const allTopic1Complete = Object.fromEntries(
      t1Chunks.map((c) => [
        c.chunkId,
        {
          done: true,
          attempts: c.practice.length,
          attemptedActivities: c.practice.map((p) => p.id),
        },
      ])
    );
    assert.equal(areAllTopicChunksComplete(1, allTopic1Complete), true);
  });

  it('shuffles choice options while keeping correctness mapped by option identity', () => {
    const options = ['Opsi A', 'Opsi B (Benar)', 'Opsi C'];
    const shuffled = shuffleChoiceOptions(options, 1, () => 0.1);
    assert.equal(shuffled.length, 3);
    const correctOpt = shuffled.find((o) => o.isCorrect);
    assert.ok(correctOpt);
    assert.equal(correctOpt.text, 'Opsi B (Benar)');
    assert.equal(correctOpt.optionId, 'opt-1');
  });

  it('parses localized numeric input accurately without misgrading "1.000"/"1,000" when expected < 100', () => {
    assert.equal(parseLocalizedNumber('  2,5 '), 2.5);
    assert.equal(parseLocalizedNumber(' -1,25 '), -1.25);
    assert.equal(parseLocalizedNumber(' −0.75 '), -0.75);
    assert.equal(parseLocalizedNumber('abc'), null);

    // Regression fix: "1.000" / "1,000" must NOT become 1000 when expected < 100!
    assert.equal(parseLocalizedNumber('1.000', 1), 1);
    assert.equal(parseLocalizedNumber('1,000', 1), 1);
    assert.equal(parseLocalizedNumber('2.000', 2), 2);
    assert.equal(checkNumberAnswer('1.000', 1, 0.01).isCorrect, true);
    assert.equal(checkNumberAnswer('1,000', 1, 0.01).isCorrect, true);
    assert.equal(evaluateFillNumber('1.000', 1, 0).numericValue, 1);

    // When expected >= 1000, thousands separators still parse as thousands!
    assert.equal(parseLocalizedNumber('1.000', 1000), 1000);
    assert.equal(parseLocalizedNumber('1,000', 1000), 1000);
    assert.equal(evaluateFillNumber('1.000', 1000, 0).isCorrect, true);
    assert.equal(evaluateFillNumber('120.000', 120000, 0).isCorrect, true);
    assert.equal(evaluateFillNumber('120,000', 120000, 0).isCorrect, true);
    assert.equal(evaluateFillNumber('80.000', 80000, 0).isCorrect, true);
    assert.equal(evaluateFillNumber('14.400', 14400, 0).isCorrect, true);
    assert.equal(evaluateFillNumber('14,400', 14400, 0).isCorrect, true);

    assert.equal(evaluateFillNumber(' 17,5 ', 17.5, 0.01).isCorrect, true);
    assert.equal(evaluateFillNumber('0,22', 0.222, 0.01).isCorrect, true);
    assert.equal(evaluateFillNumber('0,25', 0.222, 0.01).isCorrect, false);
    assert.equal(evaluateFillNumber('1,385', 1.386, 0.002).isCorrect, true);
    assert.equal(evaluateFillNumber('1.388', 1.386, 0.002).isCorrect, true);
    assert.equal(evaluateFillNumber('1,39', 1.386, 0.002).isCorrect, false);
    assert.equal(evaluateFillNumber('-25', -25, 0.01).isCorrect, true);
    assert.equal(evaluateFillNumber('−25', -25, 0.01).isCorrect, true);
    assert.equal(evaluateFillNumber('0,4125', 0.4125, 0.001).isCorrect, true);
  });

  it('formats bar values and matrix cells with up to 3 decimals, thousands separators, and "0" for zero', () => {
    assert.equal(formatBarValue(0), '0');
    assert.equal(formatBarValue(-0), '0');
    assert.equal(formatBarValue(5), '5');
    assert.equal(formatBarValue(100000), '100.000');
    assert.equal(formatBarValue(0.105), '0,105');
    assert.equal(formatBarValue(1.3864), '1,386');

    assert.equal(formatMatrixCell(-0.5), '-0.5');
    assert.equal(formatMatrixCell(-0.05), '-0.05');
    assert.equal(formatMatrixCell(0.7), '0.7');
    assert.equal(formatMatrixCell(0), '0');
    assert.equal(formatMatrixCell(-0), '0');
  });

  it('evaluates order, match, spotTheBug, pipelineBuilder, and scenarioBranch activities accurately', () => {
    const items = ['Langkah 1', 'Langkah 2', 'Langkah 3'];
    const shuffled = shuffleOrderItems(items, () => 0.2);
    assert.equal(shuffled.length, 3);

    const orderOk = evaluateOrderAttempt(['Langkah 1', 'Langkah 2', 'Langkah 3'], items);
    assert.equal(orderOk.isCorrect, true);

    const orderWrong = evaluateOrderAttempt(['Langkah 1', 'Langkah 3', 'Langkah 2'], items);
    assert.equal(orderWrong.isCorrect, false);
    assert.deepEqual(orderWrong.wrongPositions, [1, 2]);

    const pairs = [
      { left: 'Mean', right: 'Rata-rata' },
      { left: 'Median', right: 'Nilai tengah' },
    ];
    assert.equal(prepareMatchRightOptions(pairs, () => 0.3).length, 2);
    assert.equal(evaluateMatchAttempt({ 0: 'Rata-rata', 1: 'Nilai tengah' }, pairs).isCorrect, true);
    assert.equal(evaluateMatchAttempt({ 0: 'Nilai tengah', 1: 'Rata-rata' }, pairs).isCorrect, false);

    // New Play-While-Learning evaluators
    assert.equal(evaluateSpotTheBugAttempt(2, 2).isCorrect, true);
    assert.equal(evaluateSpotTheBugAttempt(1, 2).isCorrect, false);

    const pipeOk = evaluatePipelineBuilderAttempt([0, 1, 2], [0, 1, 2]);
    assert.equal(pipeOk.isCorrect, true);
    const pipeLeak = evaluatePipelineBuilderAttempt([1, 0, 2], [0, 1, 2], {
      '1,0,2': 'Kebocoran data! Split dulu sebelum fit scaler.',
    });
    assert.equal(pipeLeak.isCorrect, false);
    assert.match(pipeLeak.diagnosticMessage || '', /Kebocoran data/);

    const branchRes = evaluateScenarioBranchOutcome(
      [0, 1],
      [
        {
          situation: 'Wi-Fi ruang demo putus!',
          options: [
            { label: 'Pindah ke video cadangan + log lokal', credibilityDelta: 15, timeDelta: -2, feedback: 'Mantap!', isOptimal: true },
            { label: 'Restart router 5 menit', credibilityDelta: -25, timeDelta: -5, feedback: 'Kehabisan waktu!' },
          ],
        },
        {
          situation: 'Juri tanya kelemahan model.',
          options: [
            { label: 'Klaim akurasi 100%', credibilityDelta: -40, timeDelta: -1, feedback: 'Tidak jujur.' },
            { label: 'Tunjukkan error analysis jujur', credibilityDelta: 20, timeDelta: -2, feedback: 'Kuat!', isOptimal: true },
          ],
        },
      ],
      60,
      10
    );
    assert.equal(branchRes.passed, true);
    assert.equal(branchRes.credibility, 95);
    assert.equal(branchRes.timeRemaining, 6);
    assert.equal(branchRes.optimalCount, 2);
  });

  it('tokenizes text with glossary terms (case-insensitive, whole words, including base terms)', () => {
    const terms = [
      { term: 'mean', plain: 'Rata-rata jumlah dibagi banyak data.' },
      { term: 'simpangan baku (σ)', plain: 'Akar dari varians.' },
    ];
    const text = 'Nilai Mean dan simpangan baku sangat penting dibandingkan meaningful.';
    const tokens = tokenizeTextWithGlossaryTerms(text, terms);
    const matched = tokens.filter((t) => Boolean(t.termEntry));
    assert.equal(matched.length, 2);
    assert.equal(matched[0].text, 'Mean');
    assert.equal(matched[1].text, 'simpangan baku');
  });

  it('schedules spaced review items for Lupa, Ragu, and Ingat with intervalScale', () => {
    const today = '2026-11-02';
    const initial = { box: 0, due: today };

    const ingat1 = scheduleReviewItem(initial, 'ingat', 1, today);
    assert.equal(ingat1.box, 1);
    assert.equal(ingat1.intervalDays, 3);
    assert.equal(ingat1.due, '2026-11-05');

    const ingat2 = scheduleReviewItem({ box: 1, due: today }, 'ingat', 2, today);
    assert.equal(ingat2.box, 2);
    assert.equal(ingat2.intervalDays, 14);
    assert.equal(ingat2.due, '2026-11-16');

    const ragu = scheduleReviewItem({ box: 2, due: today }, 'ragu', 0.5, today);
    assert.equal(ragu.box, 2);
    assert.equal(ragu.intervalDays, 4);
    assert.equal(ragu.due, '2026-11-06');

    const lupa = scheduleReviewItem({ box: 3, due: today }, 'lupa', 1.5, today);
    assert.equal(lupa.box, 0);
    assert.equal(lupa.intervalDays, 1);
    assert.equal(lupa.due, '2026-11-03');

    const allItems = getAllReviewItems();
    const firstId = allItems[0].id;
    const secondId = allItems[1].id;
    const queue = {
      [firstId]: { box: 0, due: '2026-11-02' },
      [secondId]: { box: 1, due: '2026-11-05' },
    };
    const dueInfo = getDueReviewItems(queue, today, 10);
    assert.equal(dueInfo.totalDueCount, 1);
    assert.equal(dueInfo.dueItems[0].id, firstId);
  });
});
