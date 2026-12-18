import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '../src/data');
const lessonsDir = path.resolve(__dirname, '../src/data/lessons');

const VALID_PRACTICE_TYPES = new Set([
  'fillNumber',
  'choice',
  'order',
  'match',
  'sliderChallenge',
  'spotTheBug',
  'pipelineBuilder',
  'scenarioBranch',
  'predictSandbox',
]);

const VALID_SANDBOX_MODES = new Set([
  'threshold-roc-pr',
  'regression-mse',
  'svm-margin',
  'attention-web',
  'causal-mask',
  'matrix-mult',
  'backprop-flow',
]);

function countWords(text) {
  if (typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  // Count tokens that contain at least one letter or digit (excluding standalone math operator symbols like =, ×, −, +)
  return trimmed
    .split(/\s+/)
    .filter((tok) => /[\p{L}\p{N}]/u.test(tok)).length;
}

function countRawTokens(text) {
  if (typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateVisualHighlight(visual, token, chunkLabel, errors, warnings) {
  if (!visual || typeof visual !== 'object') {
    errors.push(`${chunkLabel}: highlight token "${token}" used but chunk has no visual.`);
    return;
  }

  const type = visual.type;
  if (type === 'dotGrid') {
    const validIds = new Set((visual.groups || []).map((g) => g.id));
    if (!validIds.has(token)) {
      errors.push(`${chunkLabel} (dotGrid): unknown highlight id "${token}".`);
    }
    return;
  }

  if (type === 'bars') {
    const validIds = new Set((visual.items || []).map((it) => it.id));
    if (!validIds.has(token)) {
      errors.push(`${chunkLabel} (bars): unknown highlight id "${token}".`);
    }
    return;
  }

  if (type === 'matrixGrid') {
    const matrices = Array.isArray(visual.matrices) ? visual.matrices : [];
    const mMatch = /^([^:]+):(?:r(\d+))?(?:c(\d+))?$/.exec(token);
    if (!mMatch || (!mMatch[2] && !mMatch[3])) {
      errors.push(`${chunkLabel} (matrixGrid): invalid highlight token "${token}".`);
      return;
    }
    const [, matId, rStr, cStr] = mMatch;
    const mat = matrices.find((m) => m.id === matId);
    if (!mat || !Array.isArray(mat.rows) || mat.rows.length === 0) {
      errors.push(`${chunkLabel} (matrixGrid): unknown matrix "${matId}" in highlight "${token}".`);
      return;
    }
    const numRows = mat.rows.length;
    const numCols = Array.isArray(mat.rows[0]) ? mat.rows[0].length : 0;
    if (rStr !== undefined) {
      const rIdx = Number(rStr);
      if (rIdx < 1 || rIdx > numRows) {
        errors.push(`${chunkLabel} (matrixGrid): row out of range in highlight "${token}".`);
      }
    }
    if (cStr !== undefined) {
      const cIdx = Number(cStr);
      if (cIdx < 1 || cIdx > numCols) {
        errors.push(`${chunkLabel} (matrixGrid): column out of range in highlight "${token}".`);
      }
    }
    return;
  }

  if (type === 'linePlot') {
    if (token === 'line') {
      if (!visual.line) {
        errors.push(`${chunkLabel} (linePlot): highlight "line" used but no line is defined.`);
      }
      return;
    }
    const xMatch = /^x(-?\d+(?:\.\d+)?)$/.exec(token);
    if (xMatch) {
      const xVal = Number(xMatch[1]);
      const pts = Array.isArray(visual.points) ? visual.points : [];
      const exists = pts.some((pt) => Array.isArray(pt) && Number(pt[0]) === xVal);
      if (!exists) {
        errors.push(`${chunkLabel} (linePlot): point for token "${token}" not found in points.`);
      }
      return;
    }
    errors.push(`${chunkLabel} (linePlot): unknown highlight token "${token}".`);
    return;
  }

  if (type === 'codeBlock') {
    const lMatch = /^l(\d+)$/.exec(token);
    const lines = Array.isArray(visual.lines) ? visual.lines : [];
    if (!lMatch) {
      errors.push(`${chunkLabel} (codeBlock): unknown highlight token "${token}".`);
      return;
    }
    const lineNum = Number(lMatch[1]);
    if (lineNum < 1 || lineNum > lines.length) {
      errors.push(
        `${chunkLabel} (codeBlock): highlight token "${token}" out of range (1..${lines.length}).`
      );
    }
    return;
  }

  warnings.push(`${chunkLabel}: unknown visual type "${type}" with highlight "${token}".`);
}

function validatePracticeActivity(act, actLabel, errors, diagnostics) {
  if (!act || typeof act !== 'object') {
    errors.push(`${actLabel}: practice entry must be an object.`);
    return;
  }

  if (!VALID_PRACTICE_TYPES.has(act.type)) {
    errors.push(
      `${actLabel}: invalid practice.type "${act.type}". Allowed: ${Array.from(VALID_PRACTICE_TYPES).join(', ')}.`
    );
    return;
  }

  diagnostics.practiceByType[act.type] = (diagnostics.practiceByType[act.type] || 0) + 1;

  if (!isNonEmptyString(act.question) && !isNonEmptyString(act.prompt)) {
    errors.push(`${actLabel}: missing non-empty "question" or "prompt".`);
  }

  if (!isNonEmptyString(act.why)) {
    errors.push(`${actLabel}: missing non-empty "why" explanation.`);
  }

  if (act.type === 'choice') {
    const opts = Array.isArray(act.options) ? act.options : [];
    const cIdx = act.correctIndex;
    if (opts.length < 2) {
      errors.push(`${actLabel}: "choice" must have at least 2 options (found ${opts.length}).`);
    }
    if (
      typeof cIdx !== 'number' ||
      !Number.isInteger(cIdx) ||
      cIdx < 0 ||
      cIdx >= opts.length
    ) {
      errors.push(`${actLabel}: correctIndex (${cIdx}) out of range for ${opts.length} options.`);
    } else if (opts.length >= 2) {
      const lengths = opts.map((o) => String(o).trim().length);
      const maxLen = Math.max(...lengths);
      const correctLen = lengths[cIdx];
      const maxCount = lengths.filter((l) => l === maxLen).length;
      diagnostics.choiceTotal++;
      if (correctLen === maxLen) diagnostics.choiceLongestTie++;
      if (correctLen === maxLen && maxCount === 1) diagnostics.choiceStrictLongest++;
    }
    return;
  }

  if (act.type === 'fillNumber') {
    if (typeof act.answer !== 'number' || !Number.isFinite(act.answer)) {
      errors.push(`${actLabel}: non-numeric answer (${JSON.stringify(act.answer)}).`);
    }
    if (
      act.tolerance !== undefined &&
      (typeof act.tolerance !== 'number' || !Number.isFinite(act.tolerance) || act.tolerance < 0)
    ) {
      errors.push(`${actLabel}: invalid tolerance (${JSON.stringify(act.tolerance)}).`);
    }
    return;
  }

  if (act.type === 'order') {
    if (!Array.isArray(act.items) || act.items.length < 3) {
      errors.push(
        `${actLabel}: "order" activity must have at least 3 items (found ${
          Array.isArray(act.items) ? act.items.length : 0
        }).`
      );
    } else if (act.items.some((it) => !isNonEmptyString(it))) {
      errors.push(`${actLabel}: "order" items must all be non-empty strings.`);
    }
    return;
  }

  if (act.type === 'match') {
    if (!Array.isArray(act.pairs) || act.pairs.length < 3) {
      errors.push(
        `${actLabel}: "match" activity must have at least 3 pairs (found ${
          Array.isArray(act.pairs) ? act.pairs.length : 0
        }).`
      );
    } else {
      for (const [pIdx, pair] of act.pairs.entries()) {
        if (!pair || !isNonEmptyString(pair.left) || !isNonEmptyString(pair.right)) {
          errors.push(`${actLabel}: pair #${pIdx + 1} must have non-empty "left" and "right".`);
        }
      }
    }
    return;
  }

  if (act.type === 'sliderChallenge') {
    if (!isNonEmptyString(act.labId)) {
      errors.push(`${actLabel}: "sliderChallenge" requires non-empty "labId".`);
    }
    if (!isNonEmptyString(act.targetLabel)) {
      errors.push(`${actLabel}: "sliderChallenge" requires non-empty "targetLabel".`);
    }
    if (act.params !== undefined && (typeof act.params !== 'object' || act.params === null || Array.isArray(act.params))) {
      errors.push(`${actLabel}: "sliderChallenge" params must be a plain object if provided.`);
    }
    return;
  }

  if (act.type === 'spotTheBug') {
    const lines = Array.isArray(act.codeLines) ? act.codeLines : [];
    if (lines.length < 2 || lines.some((l) => typeof l !== 'string')) {
      errors.push(`${actLabel}: "spotTheBug" requires "codeLines" array with at least 2 string lines.`);
    }
    if (
      typeof act.bugLineIndex !== 'number' ||
      !Number.isInteger(act.bugLineIndex) ||
      act.bugLineIndex < 0 ||
      act.bugLineIndex >= lines.length
    ) {
      errors.push(
        `${actLabel}: "spotTheBug" bugLineIndex (${act.bugLineIndex}) out of range for ${lines.length} codeLines.`
      );
    }
    if (!isNonEmptyString(act.fixedLine)) {
      errors.push(`${actLabel}: "spotTheBug" requires non-empty "fixedLine".`);
    }
    return;
  }

  if (act.type === 'pipelineBuilder') {
    const blocks = Array.isArray(act.blocks) ? act.blocks : [];
    const order = Array.isArray(act.correctOrder) ? act.correctOrder : [];
    if (blocks.length < 2 || blocks.some((b) => !isNonEmptyString(b))) {
      errors.push(`${actLabel}: "pipelineBuilder" requires "blocks" array of >= 2 non-empty strings.`);
    }
    if (order.length !== blocks.length) {
      errors.push(
        `${actLabel}: "pipelineBuilder" correctOrder length (${order.length}) must equal blocks length (${blocks.length}).`
      );
    } else {
      const seen = new Set();
      for (const idx of order) {
        if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= blocks.length || seen.has(idx)) {
          errors.push(
            `${actLabel}: "pipelineBuilder" correctOrder must be a valid permutation of 0..${blocks.length - 1}.`
          );
          break;
        }
        seen.add(idx);
      }
    }
    return;
  }

  if (act.type === 'scenarioBranch') {
    const turns = Array.isArray(act.turns) ? act.turns : [];
    if (turns.length < 1) {
      errors.push(`${actLabel}: "scenarioBranch" requires at least 1 turn.`);
      return;
    }
    turns.forEach((turn, tIdx) => {
      if (!turn || !isNonEmptyString(turn.situation)) {
        errors.push(`${actLabel}: turn #${tIdx + 1} missing non-empty "situation".`);
      }
      const opts = Array.isArray(turn?.options) ? turn.options : [];
      if (opts.length < 2) {
        errors.push(`${actLabel}: turn #${tIdx + 1} must have at least 2 options.`);
      }
      opts.forEach((opt, oIdx) => {
        if (!opt || !isNonEmptyString(opt.label)) {
          errors.push(`${actLabel}: turn #${tIdx + 1} option #${oIdx + 1} missing "label".`);
        }
        if (typeof opt?.credibilityDelta !== 'number' || !Number.isFinite(opt.credibilityDelta)) {
          errors.push(`${actLabel}: turn #${tIdx + 1} option #${oIdx + 1} missing finite "credibilityDelta".`);
        }
        if (typeof opt?.timeDelta !== 'number' || !Number.isFinite(opt.timeDelta)) {
          errors.push(`${actLabel}: turn #${tIdx + 1} option #${oIdx + 1} missing finite "timeDelta".`);
        }
        if (!isNonEmptyString(opt?.feedback)) {
          errors.push(`${actLabel}: turn #${tIdx + 1} option #${oIdx + 1} missing "feedback".`);
        }
      });
    });
    return;
  }

  if (act.type === 'predictSandbox') {
    if (!VALID_SANDBOX_MODES.has(act.mode)) {
      errors.push(
        `${actLabel}: "predictSandbox" mode "${act.mode}" must be one of ${Array.from(VALID_SANDBOX_MODES).join(', ')}.`
      );
    }
    if (!isNonEmptyString(act.mission)) {
      errors.push(`${actLabel}: "predictSandbox" requires non-empty "mission".`);
    }
  }
}

function buildChunkCorpus(chunk) {
  const parts = [
    chunk.goal,
    chunk.commonMistake,
    chunk.summaryPrompt,
    chunk.realTask,
    ...(Array.isArray(chunk.scene) ? chunk.scene.map((s) => s?.text) : []),
    chunk.guess?.question,
    chunk.guess?.reveal,
    ...(Array.isArray(chunk.guess?.options) ? chunk.guess.options : []),
    ...(Array.isArray(chunk.steps) ? chunk.steps.map((s) => s?.text) : []),
    ...(Array.isArray(chunk.formula?.lines) ? chunk.formula.lines : []),
    chunk.formula?.readAloud,
    ...(Array.isArray(chunk.practice)
      ? chunk.practice.flatMap((p) => [
          p?.question,
          p?.prompt,
          p?.hint,
          p?.why,
          p?.targetLabel,
          p?.mission,
          ...(Array.isArray(p?.options) ? p.options : []),
          ...(Array.isArray(p?.items) ? p.items : []),
          ...(Array.isArray(p?.blocks) ? p.blocks : []),
          ...(Array.isArray(p?.pairs) ? p.pairs.flatMap((pr) => [pr?.left, pr?.right]) : []),
          ...(Array.isArray(p?.turns)
            ? p.turns.flatMap((t) => [
                t?.situation,
                ...(Array.isArray(t?.options) ? t.options.flatMap((o) => [o?.label, o?.feedback]) : []),
              ])
            : []),
        ])
      : []),
  ];
  return parts.filter((s) => typeof s === 'string' && s.length > 0).join('\n');
}

function termAppearsInCorpus(rawTerm, corpus) {
  const trimmed = String(rawTerm || '').trim();
  if (!trimmed) return false;
  const candidates = [trimmed];
  const parenIdx = trimmed.indexOf('(');
  if (parenIdx > 0) {
    const basePart = trimmed.slice(0, parenIdx).trim();
    if (basePart.length >= 2) candidates.push(basePart);
  }
  return candidates.some((cand) => {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(cand)}(?![\\p{L}\\p{N}_])`, 'iu');
    return re.test(corpus);
  });
}

function checkLessonFile(filePath, globalIds, diagnostics) {
  const fileName = path.basename(filePath);
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);

  const errors = [];
  const warnings = [];
  let topicCount = 0;
  let chunkCount = 0;
  let practiceCount = 0;
  let reviewItemCount = 0;

  const entries = [
    ...(Array.isArray(data.topics)
      ? data.topics.map((t) => ({
          entryLabel: `Topic ${t.topicId}`,
          chunks: t.chunks,
        }))
      : []),
    ...(Array.isArray(data.quests)
      ? data.quests.map((q) => ({
          entryLabel: `Quest ${q.questId}`,
          chunks: q.chunks,
        }))
      : []),
  ];

  for (const entry of entries) {
    topicCount++;
    const chunks = Array.isArray(entry.chunks) ? entry.chunks : [];
    for (const chunk of chunks) {
      chunkCount++;
      const label = `[${fileName} · ${entry.entryLabel} · ${chunk.chunkId || 'unknown'}]`;

      // Global unique chunkId
      if (!isNonEmptyString(chunk.chunkId)) {
        errors.push(`${label}: missing or empty "chunkId".`);
      } else if (globalIds.chunkIds.has(chunk.chunkId)) {
        errors.push(
          `${label}: duplicate chunkId "${chunk.chunkId}" (already defined in ${globalIds.chunkIds.get(chunk.chunkId)}).`
        );
      } else {
        globalIds.chunkIds.set(chunk.chunkId, fileName);
      }

      // Required chunk fields: goal, formula.readAloud, commonMistake, reviewItems >= 1
      if (!isNonEmptyString(chunk.goal)) {
        errors.push(`${label}: missing or empty "goal".`);
      }
      if (!chunk.formula || !isNonEmptyString(chunk.formula.readAloud)) {
        errors.push(`${label}: missing or empty "formula.readAloud".`);
      }
      if (!isNonEmptyString(chunk.commonMistake)) {
        errors.push(`${label}: missing or empty "commonMistake".`);
      }
      if (!Array.isArray(chunk.reviewItems) || chunk.reviewItems.length < 1) {
        errors.push(`${label}: must have at least one "reviewItems" entry.`);
      } else {
        for (const rItem of chunk.reviewItems) {
          reviewItemCount++;
          if (!rItem || !isNonEmptyString(rItem.id)) {
            errors.push(`${label}: reviewItem missing non-empty "id".`);
          } else if (globalIds.reviewIds.has(rItem.id)) {
            errors.push(
              `${label}: duplicate reviewItem.id "${rItem.id}" (already defined in ${globalIds.reviewIds.get(rItem.id)}).`
            );
          } else {
            globalIds.reviewIds.set(rItem.id, `${fileName}:${chunk.chunkId}`);
          }
        }
      }

      // Guess validation + correctIndex === 0 metric
      if (!chunk.guess || typeof chunk.guess !== 'object') {
        errors.push(`${label}: missing "guess".`);
      } else {
        const gOpts = Array.isArray(chunk.guess.options) ? chunk.guess.options : [];
        const gIdx = chunk.guess.correctIndex;
        if (
          typeof gIdx !== 'number' ||
          !Number.isInteger(gIdx) ||
          gIdx < 0 ||
          gIdx >= gOpts.length
        ) {
          errors.push(
            `${label}: guess.correctIndex (${gIdx}) out of range for ${gOpts.length} options.`
          );
        } else {
          diagnostics.guessTotal++;
          if (gIdx === 0) diagnostics.guessZero++;
        }
      }

      // Glossary terms check (orphaned terms diagnostic)
      const terms = Array.isArray(chunk.terms) ? chunk.terms : [];
      if (terms.length > 0) {
        const corpus = buildChunkCorpus(chunk);
        for (const tEntry of terms) {
          diagnostics.totalGlossaryTerms++;
          if (!tEntry || !isNonEmptyString(tEntry.term) || !isNonEmptyString(tEntry.plain)) {
            errors.push(`${label}: glossary term entry must have non-empty "term" and "plain".`);
            continue;
          }
          if (!termAppearsInCorpus(tEntry.term, corpus)) {
            diagnostics.orphanedGlossaryTerms.push(`${chunk.chunkId}:"${tEntry.term}"`);
          }
        }
      }

      // Visual validation (dotGrid sum & subsetOf rules)
      if (chunk.visual && chunk.visual.type === 'dotGrid') {
        const total = Number(chunk.visual.total);
        const groups = Array.isArray(chunk.visual.groups) ? chunk.visual.groups : [];
        const baseGroups = groups.filter((g) => !g.subsetOf);
        const subsetGroups = groups.filter((g) => Boolean(g.subsetOf));
        const sumBase = baseGroups.reduce((acc, g) => acc + Number(g.count || 0), 0);
        if (sumBase !== total) {
          errors.push(
            `${label} (dotGrid): groups without subsetOf sum to ${sumBase}, expected total=${total}.`
          );
        }
        const byId = new Map(groups.map((g) => [g.id, g]));
        for (const sub of subsetGroups) {
          const parent = byId.get(sub.subsetOf);
          if (!parent) {
            errors.push(
              `${label} (dotGrid): group "${sub.id}" references missing subsetOf parent "${sub.subsetOf}".`
            );
          } else if (Number(sub.count) > Number(parent.count)) {
            errors.push(
              `${label} (dotGrid): subset group "${sub.id}" count (${sub.count}) exceeds parent "${parent.id}" count (${parent.count}).`
            );
          }
        }
      }

      // Steps validation (<= 30 words & highlight ids)
      const steps = Array.isArray(chunk.steps) ? chunk.steps : [];
      steps.forEach((step, sIdx) => {
        const wc = countWords(step.text);
        const rawWc = countRawTokens(step.text);
        if (wc > 30) {
          errors.push(`${label} step #${sIdx + 1}: exceeds 30 words (${wc} words): "${step.text}"`);
        } else if (rawWc > 30) {
          warnings.push(
            `${label} step #${sIdx + 1}: ${rawWc} whitespace-split tokens (${wc} lexical words excluding standalone math symbols): "${step.text}"`
          );
        }
        const highlights = Array.isArray(step.highlight) ? step.highlight : [];
        for (const token of highlights) {
          validateVisualHighlight(chunk.visual, token, `${label} step #${sIdx + 1}`, errors, warnings);
        }
      });

      // Practice activities validation
      const practices = Array.isArray(chunk.practice) ? chunk.practice : [];
      for (const act of practices) {
        practiceCount++;
        const actLabel = `${label} practice "${act?.id || 'unknown'}" (${act?.type || 'unknown'})`;
        if (!act || !isNonEmptyString(act.id)) {
          errors.push(`${actLabel}: missing or empty "id".`);
        } else if (globalIds.practiceIds.has(act.id)) {
          errors.push(
            `${actLabel}: duplicate practice.id "${act.id}" (already defined in ${globalIds.practiceIds.get(act.id)}).`
          );
        } else {
          globalIds.practiceIds.set(act.id, `${fileName}:${chunk.chunkId}`);
        }
        validatePracticeActivity(act, actLabel, errors, diagnostics);
      }
    }
  }

  return {
    fileName,
    topicCount,
    chunkCount,
    practiceCount,
    reviewItemCount,
    errors,
    warnings,
  };
}

function checkReferences(refs, ownerLabel, errors, diagnostics) {
  if (!Array.isArray(refs)) return;
  refs.forEach((ref, rIdx) => {
    diagnostics.totalReferences++;
    if (!ref || !isNonEmptyString(ref.label)) {
      errors.push(`${ownerLabel} reference #${rIdx + 1}: missing non-empty "label".`);
      return;
    }
    if (ref.url === null || ref.url === undefined) {
      diagnostics.nullUrlReferences.push(`${ownerLabel}: "${ref.label.slice(0, 60)}"`);
    } else if (!isValidHttpUrl(ref.url)) {
      errors.push(`${ownerLabel} reference #${rIdx + 1}: invalid URL "${ref.url}".`);
    }
  });
}

function checkContentFile(filePath, globalIds, diagnostics) {
  const fileName = path.basename(filePath);
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);

  const errors = [];
  const warnings = [];
  let topicCount = 0;
  let questCount = 0;
  let quizCount = 0;
  let bossPhaseCount = 0;

  // Validate topics (Floors 1-5 & DLC)
  for (const topic of Array.isArray(data.topics) ? data.topics : []) {
    topicCount++;
    const tLabel = `[${fileName} · Topic ${topic?.topicId ?? 'unknown'}]`;
    if (typeof topic?.topicId !== 'number' || !Number.isInteger(topic.topicId) || topic.topicId < 1) {
      errors.push(`${tLabel}: invalid numeric "topicId".`);
    } else if (globalIds.contentTopicIds.has(topic.topicId)) {
      errors.push(
        `${tLabel}: duplicate topicId ${topic.topicId} (already defined in ${globalIds.contentTopicIds.get(topic.topicId)}).`
      );
    } else {
      globalIds.contentTopicIds.set(topic.topicId, fileName);
    }

    // Spell check
    if (!topic.spell || !isNonEmptyString(topic.spell.id) || !isNonEmptyString(topic.spell.name)) {
      errors.push(`${tLabel}: missing valid "spell" (id & name).`);
    } else if (!Array.isArray(topic.spell.formulas) || topic.spell.formulas.length < 1) {
      errors.push(`${tLabel}: spell "${topic.spell.id}" must have at least 1 formula.`);
    }

    // Scroll check
    if (
      !topic.scroll ||
      !Array.isArray(topic.scroll.paragraphs) ||
      topic.scroll.paragraphs.length < 1 ||
      !isNonEmptyString(topic.scroll.workedExample) ||
      !isNonEmptyString(topic.scroll.commonMistake)
    ) {
      errors.push(`${tLabel}: scroll must include paragraphs (>=1), workedExample, and commonMistake.`);
    }

    // References check
    checkReferences(topic.references, tLabel, errors, diagnostics);

    // Quiz check + blind longest-option bot simulation
    const quiz = Array.isArray(topic.quiz) ? topic.quiz : [];
    if (quiz.length === 0) {
      errors.push(`${tLabel}: topic must have at least 1 quiz question.`);
    } else {
      diagnostics.totalQuizRooms++;
      let roomStrictLongestHits = 0;
      for (const q of quiz) {
        quizCount++;
        const qLabel = `${tLabel} quiz "${q?.id || 'unknown'}"`;
        if (!q || !isNonEmptyString(q.id)) {
          errors.push(`${qLabel}: missing non-empty "id".`);
        } else if (globalIds.quizIds.has(q.id)) {
          errors.push(
            `${qLabel}: duplicate quiz.id "${q.id}" (already defined in ${globalIds.quizIds.get(q.id)}).`
          );
        } else {
          globalIds.quizIds.set(q.id, fileName);
        }

        if (!isNonEmptyString(q?.question)) {
          errors.push(`${qLabel}: missing non-empty "question".`);
        }
        if (!isNonEmptyString(q?.explanation)) {
          errors.push(`${qLabel}: missing non-empty "explanation".`);
        }

        const opts = Array.isArray(q?.options) ? q.options : [];
        const cIdx = q?.correctIndex;
        if (opts.length < 2) {
          errors.push(`${qLabel}: must have at least 2 options (found ${opts.length}).`);
        }
        if (
          typeof cIdx !== 'number' ||
          !Number.isInteger(cIdx) ||
          cIdx < 0 ||
          cIdx >= opts.length
        ) {
          errors.push(`${qLabel}: correctIndex (${cIdx}) out of range for ${opts.length} options.`);
        } else if (opts.length >= 2) {
          const lengths = opts.map((o) => String(o).trim().length);
          const maxLen = Math.max(...lengths);
          const correctLen = lengths[cIdx];
          const maxCount = lengths.filter((l) => l === maxLen).length;
          diagnostics.quizTotal++;
          if (correctLen === maxLen) diagnostics.quizLongestTie++;
          if (correctLen === maxLen && maxCount === 1) {
            diagnostics.quizStrictLongest++;
            roomStrictLongestHits++;
          }
        }
      }
      const passThreshold = Math.ceil(quiz.length * 0.8);
      if (roomStrictLongestHits >= passThreshold) {
        diagnostics.roomsPassedByBlindBot++;
      }
    }
  }

  // Validate quests (Floor 6 Master Tower)
  for (const quest of Array.isArray(data.quests) ? data.quests : []) {
    questCount++;
    const qLabel = `[${fileName} · Quest ${quest?.id || 'unknown'}]`;
    if (!isNonEmptyString(quest?.id)) {
      errors.push(`${qLabel}: missing non-empty quest "id".`);
    } else if (globalIds.questIds.has(quest.id)) {
      errors.push(`${qLabel}: duplicate quest.id "${quest.id}".`);
    } else {
      globalIds.questIds.set(quest.id, fileName);
    }
    if (!isNonEmptyString(quest?.title) || !isNonEmptyString(quest?.summary)) {
      errors.push(`${qLabel}: missing non-empty "title" or "summary".`);
    }
    if (!Array.isArray(quest?.steps) || quest.steps.length < 1) {
      errors.push(`${qLabel}: quest must have at least 1 step.`);
    }
    checkReferences(quest.references, qLabel, errors, diagnostics);
  }

  // Validate boss (if present)
  if (data.boss) {
    const bLabel = `[${fileName} · Boss ${data.boss.name || 'unknown'}]`;
    if (!isNonEmptyString(data.boss.name)) {
      errors.push(`${bLabel}: missing boss "name".`);
    }
    const phases = Array.isArray(data.boss.phases) ? data.boss.phases : [];
    if (phases.length < 1) {
      errors.push(`${bLabel}: boss must have at least 1 phase.`);
    }
    bossPhaseCount = phases.length;
    for (const phase of phases) {
      const pLabel = `${bLabel} phase #${phase?.phase ?? '?'}`;
      const variants = Array.isArray(phase?.variants) ? phase.variants : [];
      if (variants.length < 1) {
        errors.push(`${pLabel}: phase must have at least 1 variant.`);
        continue;
      }
      variants.forEach((v, vIdx) => {
        const vLabel = `${pLabel} variant #${vIdx + 1}`;
        if (!isNonEmptyString(v?.scenario)) {
          errors.push(`${vLabel}: missing non-empty "scenario".`);
        }
        if (v?.interactiveChallenge) {
          const ic = v.interactiveChallenge;
          if (isNonEmptyString(ic.id)) {
            if (globalIds.practiceIds.has(ic.id)) {
              errors.push(
                `${vLabel} interactiveChallenge: duplicate practice.id "${ic.id}" (already defined in ${globalIds.practiceIds.get(ic.id)}).`
              );
            } else {
              globalIds.practiceIds.set(ic.id, `${fileName}:boss-p${phase?.phase ?? '?'}`);
            }
          }
          validatePracticeActivity(
            ic,
            `${vLabel} interactiveChallenge`,
            errors,
            diagnostics
          );
        } else {
          const opts = Array.isArray(v?.options) ? v.options : [];
          const cIdx = v?.correctIndex;
          if (opts.length < 2) {
            errors.push(`${vLabel}: must have at least 2 options.`);
          }
          if (
            typeof cIdx !== 'number' ||
            !Number.isInteger(cIdx) ||
            cIdx < 0 ||
            cIdx >= opts.length
          ) {
            errors.push(`${vLabel}: correctIndex (${cIdx}) out of range for ${opts.length} options.`);
          }
          if (!isNonEmptyString(v?.explanation)) {
            errors.push(`${vLabel}: missing non-empty "explanation".`);
          }
        }
      });
    }
  }

  return {
    fileName,
    topicCount,
    questCount,
    quizCount,
    bossPhaseCount,
    errors,
    warnings,
  };
}

function pct(part, total) {
  if (!total) return '0.0%';
  return `${((part / total) * 100).toFixed(1)}%`;
}

function main() {
  if (!fs.existsSync(lessonsDir)) {
    console.error(`Lessons directory not found: ${lessonsDir}`);
    process.exit(1);
  }
  if (!fs.existsSync(dataDir)) {
    console.error(`Data directory not found: ${dataDir}`);
    process.exit(1);
  }

  const lessonFiles = fs
    .readdirSync(lessonsDir)
    .filter((f) => /^(floor\d+|dlc)\.lessons\.json$/.test(f))
    .sort();

  const contentFiles = fs
    .readdirSync(dataDir)
    .filter((f) => /^(floor\d+|dlc)\.content\.json$/.test(f))
    .sort();

  if (lessonFiles.length === 0) {
    console.error('No floor*.lessons.json or dlc.lessons.json files found in src/data/lessons/');
    process.exit(1);
  }
  if (contentFiles.length === 0) {
    console.error('No floor*.content.json or dlc.content.json files found in src/data/');
    process.exit(1);
  }

  const globalIds = {
    chunkIds: new Map(),
    practiceIds: new Map(),
    reviewIds: new Map(),
    quizIds: new Map(),
    contentTopicIds: new Map(),
    questIds: new Map(),
  };

  const diagnostics = {
    guessTotal: 0,
    guessZero: 0,
    choiceTotal: 0,
    choiceLongestTie: 0,
    choiceStrictLongest: 0,
    quizTotal: 0,
    quizLongestTie: 0,
    quizStrictLongest: 0,
    roomsPassedByBlindBot: 0,
    totalQuizRooms: 0,
    totalGlossaryTerms: 0,
    orphanedGlossaryTerms: [],
    totalReferences: 0,
    nullUrlReferences: [],
    practiceByType: {},
  };

  let totalErrors = 0;
  let totalWarnings = 0;

  console.log('==============================================================');
  console.log(' DUNGEON BELAJAR ML & DL — CURRICULUM & LESSONS QUALITY GATE');
  console.log('==============================================================');

  console.log('\n--- Lesson Files (src/data/lessons/) ---');
  for (const file of lessonFiles) {
    const report = checkLessonFile(path.join(lessonsDir, file), globalIds, diagnostics);
    console.log(
      `\nFile: ${report.fileName} | Entries: ${report.topicCount} | Chunks: ${report.chunkCount} | Practice: ${report.practiceCount} | Review Items: ${report.reviewItemCount}`
    );

    if (report.warnings.length > 0) {
      console.log(`  Warnings (${report.warnings.length}):`);
      for (const w of report.warnings) {
        console.log(`    [WARN] ${w}`);
      }
    }

    if (report.errors.length > 0) {
      console.log(`  Errors (${report.errors.length}):`);
      for (const e of report.errors) {
        console.log(`    [FAIL] ${e}`);
      }
    } else {
      console.log('  Status: PASS (0 errors)');
    }

    totalErrors += report.errors.length;
    totalWarnings += report.warnings.length;
  }

  console.log('\n--- Content Files (src/data/) ---');
  for (const file of contentFiles) {
    const report = checkContentFile(path.join(dataDir, file), globalIds, diagnostics);
    console.log(
      `\nFile: ${report.fileName} | Topics: ${report.topicCount} | Quests: ${report.questCount} | Quiz Qs: ${report.quizCount} | Boss Phases: ${report.bossPhaseCount}`
    );

    if (report.warnings.length > 0) {
      console.log(`  Warnings (${report.warnings.length}):`);
      for (const w of report.warnings) {
        console.log(`    [WARN] ${w}`);
      }
    }

    if (report.errors.length > 0) {
      console.log(`  Errors (${report.errors.length}):`);
      for (const e of report.errors) {
        console.log(`    [FAIL] ${e}`);
      }
    } else {
      console.log('  Status: PASS (0 errors)');
    }

    totalErrors += report.errors.length;
    totalWarnings += report.warnings.length;
  }

  // Diagnostic Quality Metrics (non-blocking warnings during content transition)
  const diagWarnings = [];
  const totalPractices = Object.values(diagnostics.practiceByType).reduce((a, b) => a + b, 0);
  const quizBiasRatio = diagnostics.quizTotal ? diagnostics.quizLongestTie / diagnostics.quizTotal : 0;
  const choiceBiasRatio = diagnostics.choiceTotal ? diagnostics.choiceLongestTie / diagnostics.choiceTotal : 0;
  const guessZeroRatio = diagnostics.guessTotal ? diagnostics.guessZero / diagnostics.guessTotal : 0;

  if (quizBiasRatio > 0.4 || diagnostics.roomsPassedByBlindBot > 0) {
    diagWarnings.push(
      `Room quiz option-length bias: ${diagnostics.quizLongestTie}/${diagnostics.quizTotal} (${pct(diagnostics.quizLongestTie, diagnostics.quizTotal)}) correct is longest (with ties); blind longest-option bot scores ${diagnostics.quizStrictLongest}/${diagnostics.quizTotal} (${pct(diagnostics.quizStrictLongest, diagnostics.quizTotal)}) and passes ${diagnostics.roomsPassedByBlindBot}/${diagnostics.totalQuizRooms} rooms.`
    );
  }
  if (choiceBiasRatio > 0.4) {
    diagWarnings.push(
      `Lesson choice option-length bias: ${diagnostics.choiceLongestTie}/${diagnostics.choiceTotal} (${pct(diagnostics.choiceLongestTie, diagnostics.choiceTotal)}) correct is longest (with ties); strict longest = ${diagnostics.choiceStrictLongest}/${diagnostics.choiceTotal} (${pct(diagnostics.choiceStrictLongest, diagnostics.choiceTotal)}).`
    );
  }
  if (guessZeroRatio > 0.35) {
    diagWarnings.push(
      `Guess correctIndex === 0 bias: ${diagnostics.guessZero}/${diagnostics.guessTotal} (${pct(diagnostics.guessZero, diagnostics.guessTotal)}) chunks have correctIndex 0 (target <= 35%).`
    );
  }
  if (diagnostics.orphanedGlossaryTerms.length > 0) {
    const sample = diagnostics.orphanedGlossaryTerms.slice(0, 8).join(', ');
    const more =
      diagnostics.orphanedGlossaryTerms.length > 8
        ? ` (+${diagnostics.orphanedGlossaryTerms.length - 8} more)`
        : '';
    diagWarnings.push(
      `Orphaned glossary terms: ${diagnostics.orphanedGlossaryTerms.length}/${diagnostics.totalGlossaryTerms} terms never appear in chunk text [${sample}${more}].`
    );
  }
  if (diagnostics.nullUrlReferences.length > 0) {
    diagWarnings.push(
      `References missing URL (url: null): ${diagnostics.nullUrlReferences.length}/${diagnostics.totalReferences}.`
    );
  }

  console.log('\n--- Diagnostic Quality Metrics ---');
  console.log(
    `  Unique IDs: ${globalIds.chunkIds.size} chunks | ${globalIds.practiceIds.size} practices | ${globalIds.reviewIds.size} reviewItems | ${globalIds.quizIds.size} quizzes`
  );
  console.log(
    `  Practice Mix (${totalPractices}): ${Object.entries(diagnostics.practiceByType)
      .map(([k, v]) => `${k}=${v} (${pct(v, totalPractices)})`)
      .join(', ')}`
  );
  console.log(
    `  Room Quiz Length Bias: ${diagnostics.quizLongestTie}/${diagnostics.quizTotal} (${pct(diagnostics.quizLongestTie, diagnostics.quizTotal)}) | Blind Bot: ${diagnostics.quizStrictLongest}/${diagnostics.quizTotal} (${pct(diagnostics.quizStrictLongest, diagnostics.quizTotal)}), ${diagnostics.roomsPassedByBlindBot}/${diagnostics.totalQuizRooms} rooms passed`
  );
  console.log(
    `  Lesson Choice Length Bias: ${diagnostics.choiceLongestTie}/${diagnostics.choiceTotal} (${pct(diagnostics.choiceLongestTie, diagnostics.choiceTotal)}) | Strict: ${diagnostics.choiceStrictLongest}/${diagnostics.choiceTotal} (${pct(diagnostics.choiceStrictLongest, diagnostics.choiceTotal)})`
  );
  console.log(
    `  Guess correctIndex === 0: ${diagnostics.guessZero}/${diagnostics.guessTotal} (${pct(diagnostics.guessZero, diagnostics.guessTotal)})`
  );
  console.log(
    `  Orphaned Glossary Terms: ${diagnostics.orphanedGlossaryTerms.length}/${diagnostics.totalGlossaryTerms}`
  );
  console.log(
    `  References with url: null: ${diagnostics.nullUrlReferences.length}/${diagnostics.totalReferences}`
  );

  if (diagWarnings.length > 0) {
    console.log(`\n  Diagnostic Warnings (${diagWarnings.length}):`);
    for (const dw of diagWarnings) {
      console.log(`    [WARN] ${dw}`);
    }
    totalWarnings += diagWarnings.length;
  }

  console.log('\n--------------------------------------------------------------');
  console.log(`Summary: ${totalErrors} error(s), ${totalWarnings} warning(s)`);
  console.log('--------------------------------------------------------------');

  if (totalErrors > 0) {
    process.exit(1);
  }
}

main();
