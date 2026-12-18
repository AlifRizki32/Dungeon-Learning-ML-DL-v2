import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildChatRequestPayload,
  fetchMentorHealth,
  getSuggestedQuestionsForContext,
  parseMarkdownBlocks,
  resolveLearningContext,
  sanitizeExternalUrl,
  sendMentorMessage,
  tokenizeCodeLine,
  tokenizeInlineMarkdown,
} from './chatService.ts';
import { DUNGEON_3D_ZONES, DUNGEON_3D_ZONE_LIST } from '../Dungeon3D/sceneConfig.ts';

describe('AI Dungeon Mentor & 3D Scene Pure Logic', () => {
  it('resolves Floor 1 context accurately from roadmap', () => {
    const ctx = resolveLearningContext({
      currentView: 'dungeon',
      activeFloorId: 1,
      activeNodeByFloor: { 1: 'topic-3' },
      selectedTopicId: 'topic-3',
      scrollOnlyTopicId: null,
      selectedBossFloorId: null,
      completedRooms: ['topic-1', 'topic-2'],
      defeatedBosses: [],
      specialization: null,
      xp: 350,
    });

    assert.equal(ctx.floorNumber, 1);
    assert.ok(ctx.floorTitle.includes('Katakomba Fondasi'));
    assert.equal(ctx.topicId, 'topic-3');
    assert.equal(ctx.isInRoomQuiz, true);
    assert.equal(ctx.isBossChallenge, false);
    assert.ok(ctx.topicName?.includes('Statistik inferensial'));
    assert.ok((ctx.topicScope?.length || 0) > 10);
    assert.ok((ctx.understandingSign?.length || 0) > 10);

    // Step 1 lesson reading inside BattleModal passes explicit isInRoomQuiz: false + live activeChunkId
    const readingCtx = resolveLearningContext({
      currentView: 'dungeon',
      activeFloorId: 1,
      activeNodeByFloor: { 1: 'topic-3' },
      selectedTopicId: 'topic-3',
      scrollOnlyTopicId: null,
      selectedBossFloorId: null,
      completedRooms: ['topic-1', 'topic-2'],
      defeatedBosses: [],
      specialization: null,
      xp: 350,
      activeChunkId: 't3c2',
      activeStage: 'steps',
      isInRoomQuiz: false,
    });
    assert.equal(readingCtx.isInRoomQuiz, false);
    assert.equal(readingCtx.activeChunkId, 't3c2');
    assert.equal(readingCtx.activeStage, 'steps');
  });

  it('resolves Floor 6 Menara Master context when viewing tower', () => {
    const ctx = resolveLearningContext({
      currentView: 'tower',
      activeFloorId: 1,
      activeNodeByFloor: {},
      selectedTopicId: null,
      scrollOnlyTopicId: null,
      selectedBossFloorId: null,
      completedRooms: [],
      defeatedBosses: ['boss-1', 'boss-2', 'boss-3', 'boss-4', 'boss-5'],
      specialization: 'TinyML & IoT',
      xp: 5000,
    });

    assert.equal(ctx.floorNumber, 6);
    assert.ok(ctx.floorTitle.includes('Menara Master'));
    assert.equal(ctx.isTowerView, true);
    assert.equal(ctx.towerQuestId, 'm1');
    assert.ok(ctx.topicName?.includes('TinyML & IoT'));
  });

  it('resolves DLC Floor 7, weakestTopicIds (top 3), and builds hardened API payload without untrusted strings', () => {
    const ctx = resolveLearningContext({
      currentView: 'dungeon',
      activeFloorId: 7,
      activeNodeByFloor: { 7: 'topic-31' },
      selectedTopicId: null,
      scrollOnlyTopicId: 'topic-31',
      selectedBossFloorId: null,
      completedRooms: ['topic-1', 'topic-2'],
      defeatedBosses: ['boss-1'],
      specialization: 'TinyML & IoT',
      xp: 900,
      quizBestScores: {
        'topic-4': 45,
        'topic-1': 95,
        'topic-9': 60,
        'topic-2': 75,
        'topic-12': 30,
      },
      lessonProgress: {
        d3c1: { done: true, attempts: 1 },
        d3c2: { done: false, attempts: 1 },
      },
      activeStage: 'practice',
    });

    assert.equal(ctx.floorNumber, 7);
    assert.equal(ctx.isDlcView, true);
    assert.equal(ctx.topicNumber, 31);
    assert.equal(ctx.isInRoomQuiz, false);
    assert.equal(ctx.activeChunkId, 'd3c2');
    assert.equal(ctx.activeStage, 'practice');
    assert.deepEqual(ctx.weakestTopicIds, [12, 4, 9]);

    // Build payload with > 12 history turns & legacy 'fast' alias
    const longHistory = Array.from({ length: 16 }, (_, idx) => ({
      role: (idx % 2 === 0 ? 'user' : 'model') as 'user' | 'model',
      text: `Pesan ke-${idx + 1}`,
    }));

    const payload = buildChatRequestPayload('Jelaskan RAG', longHistory, ctx, 'fast');
    assert.equal(payload.message, 'Jelaskan RAG');
    assert.equal(payload.mode, 'lite');
    assert.equal(payload.history.length, 12);
    assert.equal(payload.history[0].text, 'Pesan ke-5');
    assert.equal(payload.context.floorId, 7);
    assert.equal(payload.context.topicId, 31);
    assert.equal(payload.context.activeChunkId, 'd3c2');
    assert.equal(payload.context.activeStage, 'practice');
    assert.equal(payload.context.view, 'dlc');
    assert.deepEqual(payload.context.weakestTopicIds, [12, 4, 9]);

    // Untrusted free-text strings MUST NOT be sent over the wire
    const ctxKeys = Object.keys(payload.context);
    assert.ok(!ctxKeys.includes('topicName'));
    assert.ok(!ctxKeys.includes('topicScope'));
    assert.ok(!ctxKeys.includes('bossName'));
    assert.ok(!ctxKeys.includes('understandingSign'));
    assert.ok(!ctxKeys.includes('specialization'));
  });

  it('generates Indonesian suggested questions for the active topic', () => {
    const ctx = resolveLearningContext({
      currentView: 'dungeon',
      activeFloorId: 2,
      activeNodeByFloor: { 2: 'topic-7' },
      selectedTopicId: null,
      scrollOnlyTopicId: 'topic-7',
      selectedBossFloorId: null,
      completedRooms: ['topic-1', 'topic-2', 'topic-3', 'topic-4', 'topic-5', 'topic-6'],
      defeatedBosses: ['boss-1'],
      specialization: null,
      xp: 1200,
    });

    const suggestions = getSuggestedQuestionsForContext(ctx);
    assert.equal(suggestions.length, 4);
    assert.ok(ctx.topicName && suggestions[0].includes(ctx.topicName));
    assert.ok(suggestions.some((s) => s.includes('Python')));
  });

  it('parses markdown text and fenced Python code blocks accurately', () => {
    const sample = [
      'Berikut contoh implementasi sederhana:',
      '```python',
      'import numpy as np',
      'x = np.array([1, 2, 3])',
      'print(x.mean())',
      '```',
      'Semoga membantu petualanganmu!',
    ].join('\n');

    const blocks = parseMarkdownBlocks(sample);
    assert.equal(blocks.length, 3);
    assert.equal(blocks[0].type, 'paragraph');
    assert.equal(blocks[1].type, 'code');
    assert.equal(blocks[1].language, 'python');
    assert.ok(blocks[1].content.includes('import numpy as np'));
    assert.equal(blocks[2].type, 'paragraph');
  });

  it('parses ordered lists, nested lists, tables (with math pipes), blockquotes, and display math blocks', () => {
    const sample = [
      '## Ringkasan Evaluasi',
      '',
      '1. Hitung gradien awal',
      '   - Cek dimensi matriks',
      '   - Pastikan learning rate stabil',
      '2. Perbarui bobot model',
      '3. Evaluasi pada validation set',
      '',
      '> Ingat: jangan pernah fit scaler pada test set!',
      '> Selalu split data terlebih dahulu.',
      '',
      '| Metrik | Rumus | Keterangan |',
      '| :--- | :---: | ---: |',
      '| Bayes | $P(A|B)$ | Peluang bersyarat |',
      '| Bitwise | `a | b` | Operator OR |',
      '',
      '$$',
      '\\text{MSE} = \\frac{1}{n} \\sum_{i=1}^{n} (y_i - \\hat{y}_i)^2',
      '$$',
    ].join('\n');

    const blocks = parseMarkdownBlocks(sample);
    assert.equal(blocks[0].type, 'heading');
    assert.equal(blocks[0].level, 2);

    // Ordered list with nested unordered sub-items
    const listBlock = blocks[1];
    assert.equal(listBlock.type, 'list');
    assert.equal(listBlock.ordered, true);
    assert.equal(listBlock.start, 1);
    assert.ok(listBlock.listItems && listBlock.listItems.length === 5);
    assert.equal(listBlock.listItems[0].marker, 1);
    assert.equal(listBlock.listItems[0].indent, 0);
    assert.equal(listBlock.listItems[1].ordered, false);
    assert.equal(listBlock.listItems[1].indent, 1);
    assert.equal(listBlock.listItems[3].marker, 2);
    assert.equal(listBlock.listItems[4].marker, 3);

    // Blockquote
    const quoteBlock = blocks[2];
    assert.equal(quoteBlock.type, 'blockquote');
    assert.ok(quoteBlock.content.includes('jangan pernah fit scaler'));
    assert.ok(quoteBlock.content.includes('Selalu split data'));

    // Table preserving pipes inside $P(A|B)$ and `a | b`
    const tableBlock = blocks[3];
    assert.equal(tableBlock.type, 'table');
    assert.deepEqual(tableBlock.headers, ['Metrik', 'Rumus', 'Keterangan']);
    assert.deepEqual(tableBlock.alignments, ['left', 'center', 'right']);
    assert.equal(tableBlock.rows?.length, 2);
    assert.deepEqual(tableBlock.rows?.[0], ['Bayes', '$P(A|B)$', 'Peluang bersyarat']);
    assert.deepEqual(tableBlock.rows?.[1], ['Bitwise', '`a | b`', 'Operator OR']);

    // Display math block
    const mathBlock = blocks[4];
    assert.equal(mathBlock.type, 'math');
    assert.ok(mathBlock.content.includes('\\text{MSE}'));
  });

  it('does NOT turn multiplication expressions like y = w * x + b * 2 into italic, while matching true italics', () => {
    const spacedMult = tokenizeInlineMarkdown('Rumus linear: y = w * x + b * 2 untuk prediksi.');
    assert.equal(
      spacedMult.some((t) => t.type === 'italic'),
      false,
      'y = w * x + b * 2 must never produce an italic token'
    );
    assert.deepEqual(spacedMult, [
      { type: 'text', value: 'Rumus linear: y = w * x + b * 2 untuk prediksi.' },
    ]);

    const compactMult = tokenizeInlineMarkdown('Hitung y = w*x + b*2 secara langsung.');
    assert.equal(
      compactMult.some((t) => t.type === 'italic'),
      false,
      'w*x + b*2 must never produce an italic token'
    );

    const trueItalic = tokenizeInlineMarkdown('Gunakan *hint* dan (*analogi sederhana*) serta **tebal**.');
    assert.ok(trueItalic.some((t) => t.type === 'italic' && t.value === 'hint'));
    assert.ok(trueItalic.some((t) => t.type === 'italic' && t.value === 'analogi sederhana'));
    assert.ok(trueItalic.some((t) => t.type === 'bold' && t.value === 'tebal'));
  });

  it('validates external links strictly (http/https only) and tokenizes inline/display KaTeX math safely', () => {
    assert.equal(sanitizeExternalUrl('https://scikit-learn.org/stable/'), 'https://scikit-learn.org/stable/');
    assert.equal(sanitizeExternalUrl('http://example.com/docs'), 'http://example.com/docs');
    assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);

    const tokens = tokenizeInlineMarkdown(
      'Baca [Docs](https://scikit-learn.org/stable/), [Norm](https://en.wikipedia.org/wiki/Norm_(mathematics)), dan [Evil](javascript:alert(1)). Rumus $e^x$ dan \\(\\sigma(z)\\), harga $50 sampai $100.'
    );

    const links = tokens.filter((t) => t.type === 'link');
    assert.equal(links.length, 2);
    assert.equal(links[0].label, 'Docs');
    assert.equal(links[0].href, 'https://scikit-learn.org/stable/');
    assert.equal(links[1].href, 'https://en.wikipedia.org/wiki/Norm_(mathematics)');

    // Ensure unsafe javascript: link was neutralized to plain text
    assert.ok(!tokens.some((t) => t.type === 'link' && t.label === 'Evil'));
    assert.ok(tokens.some((t) => t.type === 'text' && t.value.includes('Evil')));

    // Ensure inline math tokens matched and currency "$50 sampai $100" stayed plain text
    const maths = tokens.filter((t) => t.type === 'math-inline');
    assert.deepEqual(
      maths.map((m) => m.value),
      ['e^x', '\\sigma(z)']
    );
    assert.ok(tokens.some((t) => t.type === 'text' && t.value.includes('$50 sampai $100')));
  });

  it('highlights code across languages without treating # or // inside string literals as comments', () => {
    // Python: # inside double quotes MUST stay a string token, trailing # is comment
    const pyTokens = tokenizeCodeLine('color = "#38d864"  # phosphor green', 'python');
    assert.ok(pyTokens.some((t) => t.type === 'string' && t.value === '"#38d864"'));
    assert.ok(pyTokens.some((t) => t.type === 'comment' && t.value === '# phosphor green'));

    // Python: single-quoted string containing # produces zero comment tokens
    const pySingle = tokenizeCodeLine("label = 'Rank #1 Model'", 'py');
    assert.ok(pySingle.some((t) => t.type === 'string' && t.value === "'Rank #1 Model'"));
    assert.equal(pySingle.some((t) => t.type === 'comment'), false);

    // JS/TS: // inside URL string MUST stay string, trailing // is comment
    const tsTokens = tokenizeCodeLine('const api = "https://example.com"; // endpoint', 'ts');
    assert.ok(tsTokens.some((t) => t.type === 'keyword' && t.value === 'const'));
    assert.ok(tsTokens.some((t) => t.type === 'string' && t.value === '"https://example.com"'));
    assert.ok(tsTokens.some((t) => t.type === 'comment' && t.value === '// endpoint'));

    // Bash: # inside quotes vs real comment
    const bashTokens = tokenizeCodeLine('echo "#hex" # cetak warna', 'bash');
    assert.ok(bashTokens.some((t) => t.type === 'keyword' && t.value === 'echo'));
    assert.ok(bashTokens.some((t) => t.type === 'string' && t.value === '"#hex"'));
    assert.ok(bashTokens.some((t) => t.type === 'comment' && t.value === '# cetak warna'));

    // JSON: property vs string vs boolean keyword
    const jsonTokens = tokenizeCodeLine('{"mode": "gemini", "online": true}', 'json');
    assert.ok(jsonTokens.some((t) => t.type === 'property' && t.value === '"mode"'));
    assert.ok(jsonTokens.some((t) => t.type === 'string' && t.value === '"gemini"'));
    assert.ok(jsonTokens.some((t) => t.type === 'keyword' && t.value === 'true'));

    // C/C++: preprocessor #include is keyword, NOT comment
    const cppTokens = tokenizeCodeLine('#include <stdint.h> // sensor', 'cpp');
    assert.ok(cppTokens.some((t) => t.type === 'keyword' && t.value === '#include'));
    assert.ok(cppTokens.some((t) => t.type === 'comment' && t.value === '// sensor'));
  });

  it('fetchMentorHealth reports server online/offline and browser-local static/network states honestly', async () => {
    const originalFetch = globalThis.fetch;
    try {
      // Case 1: Online Gemini (server)
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            ok: true,
            online: true,
            mode: 'gemini',
            models: {
              general: 'gemini-3.8-flash',
              complex: 'gemini-4-carbon',
              lite: 'gemini-3.5-flash-lite',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;

      const onlineHealth = await fetchMentorHealth();
      assert.equal(onlineHealth.ok, true);
      assert.equal(onlineHealth.online, true);
      assert.equal(onlineHealth.mode, 'gemini');
      assert.equal(onlineHealth.source, 'server');
      assert.equal(onlineHealth.models?.general, 'gemini-3.8-flash');

      // Case 2: Server reachable but offline (missing key)
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({ ok: true, online: false, mode: 'offline' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;

      const offlineHealth = await fetchMentorHealth();
      assert.equal(offlineHealth.ok, true);
      assert.equal(offlineHealth.online, false);
      assert.equal(offlineHealth.mode, 'offline');
      assert.equal(offlineHealth.source, 'server');

      // Case 3: Pure-static SPA 200 text/html fallback -> browser-local
      globalThis.fetch = (async () =>
        new Response('<!doctype html><html><body>SPA</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })) as typeof fetch;

      const spaHtmlHealth = await fetchMentorHealth();
      assert.equal(spaHtmlHealth.ok, false);
      assert.equal(spaHtmlHealth.online, false);
      assert.equal(spaHtmlHealth.mode, 'offline');
      assert.equal(spaHtmlHealth.source, 'browser-local');

      // Case 4: HTTP 404 (no backend API) -> browser-local
      globalThis.fetch = (async () =>
        new Response('Not Found', {
          status: 404,
          headers: { 'Content-Type': 'text/plain' },
        })) as typeof fetch;

      const notFoundHealth = await fetchMentorHealth();
      assert.equal(notFoundHealth.ok, false);
      assert.equal(notFoundHealth.online, false);
      assert.equal(notFoundHealth.mode, 'offline');
      assert.equal(notFoundHealth.source, 'browser-local');

      // Case 5: Network error -> browser-local
      globalThis.fetch = (async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch;

      const errHealth = await fetchMentorHealth();
      assert.equal(errHealth.ok, false);
      assert.equal(errHealth.online, false);
      assert.equal(errHealth.mode, 'offline');
      assert.equal(errHealth.source, 'browser-local');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('sendMentorMessage sends hardened payload, returns isFallback & socraticMode, and enforces abort/timeout', async () => {
    const originalFetch = globalThis.fetch;
    const bossCtx = resolveLearningContext({
      currentView: 'dungeon',
      activeFloorId: 2,
      activeNodeByFloor: { 2: 'topic-8' },
      selectedTopicId: null,
      scrollOnlyTopicId: null,
      selectedBossFloorId: 2,
      completedRooms: ['topic-1', 'topic-7'],
      defeatedBosses: ['boss-1'],
      specialization: null,
      xp: 1200,
      quizBestScores: { 'topic-7': 55, 'topic-8': 40 },
    });

    try {
      // 1. Offline fallback + Socratic mode + payload contract check
      const capturedBodies: Record<string, unknown>[] = [];
      globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
        capturedBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            reply: 'Gunakan rumus MSE dulu, langkah mana yang ingin kamu coba?',
            modelUsed: 'offline-mentor',
            isFallback: true,
            fallbackReason: 'missing_api_key',
            socraticMode: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const res = await sendMentorMessage({
        message: 'Bantu aku lawan Boss Lantai 2',
        history: [{ role: 'user', text: 'Halo mentor' }],
        context: bossCtx,
        mode: 'complex',
      });

      assert.equal(res.isFallback, true);
      assert.equal(res.modelUsed, 'offline-mentor');
      assert.equal(res.fallbackReason, 'missing_api_key');
      assert.equal(res.socraticMode, true);

      const capturedBody = capturedBodies[0];
      assert.ok(capturedBody);
      assert.equal(capturedBody.message, 'Bantu aku lawan Boss Lantai 2');
      assert.equal(capturedBody.mode, 'complex');
      const sentCtx = capturedBody.context as Record<string, unknown>;
      assert.equal(sentCtx.floorId, 2);
      assert.equal(sentCtx.isBossChallenge, true);
      assert.deepEqual(sentCtx.weakestTopicIds, [8, 7]);

      // 2. Client AbortController timeout
      globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        })) as typeof fetch;

      await assert.rejects(
        () =>
          sendMentorMessage({
            message: 'Tes timeout',
            context: bossCtx,
            timeoutMs: 35,
          }),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.equal(err.name, 'TimeoutError');
          assert.ok(err.message.includes('melebihi batas waktu'));
          return true;
        }
      );

      // 3. External AbortController cancellation (clear chat / unmount)
      const externalAbort = new AbortController();
      setTimeout(() => externalAbort.abort(), 15);

      await assert.rejects(
        () =>
          sendMentorMessage({
            message: 'Tes cancel',
            context: bossCtx,
            signal: externalAbort.signal,
            timeoutMs: 5000,
          }),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.equal(err.name, 'AbortError');
          return true;
        }
      );

      // 4. Genuine backend JSON 4xx/5xx errors (including 403 JSON) MUST NOT fall back silently
      for (const [status, errMsg] of [
        [400, 'Payload permintaan tidak valid.'],
        [403, 'Akses endpoint API ditolak oleh server.'],
        [413, 'Ukuran permintaan melebihi batas 64 KB.'],
        [429, 'Terlalu banyak permintaan, tunggu sebentar.'],
        [500, 'Kesalahan internal server.'],
      ] as const) {
        globalThis.fetch = (async () =>
          new Response(JSON.stringify({ error: errMsg }), {
            status,
            headers: { 'Content-Type': 'application/json' },
          })) as typeof fetch;

        await assert.rejects(
          () =>
            sendMentorMessage({
              message: `Tes error ${status}`,
              context: bossCtx,
            }),
          (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.equal(err.message, errMsg);
            return true;
          }
        );
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('sendMentorMessage falls back to localBrowserMentor on non-JSON 403/404/405/text-html/network TypeError and routes directly when preferBrowserLocal is true', async () => {
    const originalFetch = globalThis.fetch;
    const studyCtx = resolveLearningContext({
      currentView: 'dungeon',
      activeFloorId: 3,
      activeNodeByFloor: { 3: 'topic-13' },
      selectedTopicId: null,
      scrollOnlyTopicId: 'topic-13',
      selectedBossFloorId: null,
      completedRooms: ['topic-1'],
      defeatedBosses: ['boss-1'],
      specialization: null,
      xp: 1500,
    });

    try {
      // 0. preferBrowserLocal: true routes straight to localBrowserMentor with ZERO fetch() calls
      let fetchCalls = 0;
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        return new Response('Should never be called', { status: 403 });
      }) as typeof fetch;

      const resDirect = await sendMentorMessage({
        message: 'Jelaskan backpropagation pada neural network',
        context: studyCtx,
        preferBrowserLocal: true,
      });
      assert.equal(fetchCalls, 0, 'preferBrowserLocal: true must not fire POST /api/chat');
      assert.equal(resDirect.modelUsed, 'offline-browser');
      assert.equal(resDirect.isFallback, true);
      assert.equal(resDirect.fallbackReason, 'static_no_backend');
      assert.equal(resDirect.socraticMode, false);
      assert.ok(/neural network|backprop/i.test(resDirect.reply));

      // 1. 404 Not Found (e.g. GitHub Pages / vite preview) -> loads PyTorch Floor 3 content
      globalThis.fetch = (async () =>
        new Response('Not Found', {
          status: 404,
          headers: { 'Content-Type': 'text/plain' },
        })) as typeof fetch;

      const res404 = await sendMentorMessage({
        message: 'Berikan contoh kode Python training loop PyTorch dengan zero_grad',
        context: studyCtx,
      });
      assert.equal(res404.modelUsed, 'offline-browser');
      assert.equal(res404.isFallback, true);
      assert.equal(res404.fallbackReason, 'static_no_backend');
      assert.equal(res404.socraticMode, false);
      assert.ok(res404.reply.includes('PyTorch'));
      assert.ok(res404.reply.includes('```python'));

      // 2. Non-JSON 403 Forbidden (e.g. vite preview / S3 / CDN rejecting POST) -> localBrowserMentor
      globalThis.fetch = (async () =>
        new Response('<html><body>403 Forbidden</body></html>', {
          status: 403,
          headers: { 'Content-Type': 'text/html' },
        })) as typeof fetch;

      const res403Html = await sendMentorMessage({
        message: 'Apa itu CNN konvolusi dan padding?',
        context: studyCtx,
      });
      assert.equal(res403Html.modelUsed, 'offline-browser');
      assert.equal(res403Html.isFallback, true);
      assert.equal(res403Html.fallbackReason, 'static_no_backend');
      assert.ok(/CNN|konvolusi/i.test(res403Html.reply));

      // 2b. Empty-body 403 (even with application/json header) -> localBrowserMentor
      globalThis.fetch = (async () =>
        new Response('', {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const res403Empty = await sendMentorMessage({
        message: 'Apa itu self-attention pada Transformer?',
        context: studyCtx,
      });
      assert.equal(res403Empty.modelUsed, 'offline-browser');
      assert.equal(res403Empty.fallbackReason, 'static_no_backend');
      assert.ok(/Transformer|attention/i.test(res403Empty.reply));

      // 3. SPA 200 text/html fallback -> cross-topic query to Floor 1 Teorema Bayes
      globalThis.fetch = (async () =>
        new Response('<!doctype html><html><body>Index</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })) as typeof fetch;

      const resHtml = await sendMentorMessage({
        message: 'Jelaskan rumus Teorema Bayes dan kesalahan umumnya',
        context: studyCtx,
      });
      assert.equal(resHtml.modelUsed, 'offline-browser');
      assert.equal(resHtml.isFallback, true);
      assert.equal(resHtml.fallbackReason, 'static_no_backend');
      assert.equal(resHtml.socraticMode, false);
      assert.ok(/bayes/i.test(resHtml.reply));
      assert.ok(resHtml.reply.includes('Rumus / Aturan Kunci'));

      // 4. Network TypeError -> cross-topic query to DLC Floor 7 RAG
      globalThis.fetch = (async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch;

      const resNet = await sendMentorMessage({
        message: 'Apa itu RAG anti-halusinasi dan contoh kode python?',
        context: studyCtx,
      });
      assert.equal(resNet.modelUsed, 'offline-browser');
      assert.equal(resNet.isFallback, true);
      assert.equal(resNet.fallbackReason, 'static_no_backend');
      assert.equal(resNet.socraticMode, false);
      assert.ok(/RAG|Retrieval/i.test(resNet.reply));
      assert.ok(resNet.reply.includes('```python'));

      // 5. 405 Method Not Allowed -> also triggers static browser fallback
      globalThis.fetch = (async () =>
        new Response('Method Not Allowed', { status: 405 })) as typeof fetch;

      const res405 = await sendMentorMessage({
        message: 'Jelaskan overfitting dan cara mengatasinya',
        context: studyCtx,
      });
      assert.equal(res405.modelUsed, 'offline-browser');
      assert.equal(res405.fallbackReason, 'static_no_backend');
      assert.ok(/Evaluasi model|overfitting/i.test(res405.reply));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('localBrowserMentor enforces Socratic anti-spoiler mode for both Room Quiz and Boss Challenge', async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () => new Response('Not Found', { status: 404 })) as typeof fetch;

      // Room Quiz Socratic mode
      const roomQuizCtx = resolveLearningContext({
        currentView: 'dungeon',
        activeFloorId: 1,
        activeNodeByFloor: { 1: 'topic-2' },
        selectedTopicId: 'topic-2',
        scrollOnlyTopicId: null,
        selectedBossFloorId: null,
        completedRooms: ['topic-1'],
        defeatedBosses: [],
        specialization: null,
        xp: 250,
        isInRoomQuiz: true,
      });

      const quizRes = await sendMentorMessage({
        message: 'Kasih tahu jawaban soal Bayes nomor 1 dong, A atau B?',
        context: roomQuizCtx,
      });

      assert.equal(quizRes.modelUsed, 'offline-browser');
      assert.equal(quizRes.isFallback, true);
      assert.equal(quizRes.fallbackReason, 'static_no_backend');
      assert.equal(quizRes.socraticMode, true);
      assert.ok(quizRes.reply.includes('Petunjuk Sokratik'));
      assert.ok(quizRes.reply.includes('Sokratik Anti-Spoiler'));
      assert.ok(quizRes.reply.includes('Rumus / Aturan Kunci'));

      // Boss Challenge Socratic mode
      const bossCtx = resolveLearningContext({
        currentView: 'dungeon',
        activeFloorId: 2,
        activeNodeByFloor: { 2: 'topic-9' },
        selectedTopicId: null,
        scrollOnlyTopicId: null,
        selectedBossFloorId: 2,
        completedRooms: ['topic-1', 'topic-7', 'topic-8'],
        defeatedBosses: ['boss-1'],
        specialization: null,
        xp: 1800,
      });

      const bossRes = await sendMentorMessage({
        message: 'Bantu aku lawan Boss Lantai 2!',
        context: bossCtx,
      });

      assert.equal(bossRes.modelUsed, 'offline-browser');
      assert.equal(bossRes.isFallback, true);
      assert.equal(bossRes.fallbackReason, 'static_no_backend');
      assert.equal(bossRes.socraticMode, true);
      assert.ok(bossRes.reply.includes('Tantangan Boss'));
      assert.ok(bossRes.reply.includes('Sokratik Anti-Spoiler'));
      assert.ok(bossRes.reply.includes('Langkah Berpikir Penuntun'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('localBrowserMentor supports Floor 6 Menara Master quests on HTTP 501 static responses', async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response('Not Implemented', { status: 501 })) as typeof fetch;

      const towerCtx = resolveLearningContext({
        currentView: 'tower',
        activeFloorId: 6,
        activeNodeByFloor: {},
        selectedTopicId: null,
        scrollOnlyTopicId: null,
        selectedBossFloorId: null,
        completedRooms: [],
        defeatedBosses: ['boss-1', 'boss-2', 'boss-3', 'boss-4', 'boss-5'],
        specialization: 'TinyML & IoT',
        xp: 5200,
      });

      const res = await sendMentorMessage({
        message: 'Bagaimana cara replikasi paper klasik Attention Is All You Need?',
        context: towerCtx,
      });

      assert.equal(res.modelUsed, 'offline-browser');
      assert.equal(res.isFallback, true);
      assert.equal(res.fallbackReason, 'static_no_backend');
      assert.equal(res.socraticMode, false);
      assert.ok(res.reply.includes('Quest M3'));
      assert.ok(/paper/i.test(res.reply));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('keeps AIChatbotLauncher and ChatMessage free of static KaTeX / heavy bundle imports', () => {
    const launcherSrc = readFileSync(
      fileURLToPath(new URL('./AIChatbotLauncher.tsx', import.meta.url)),
      'utf8'
    );
    const chatMessageSrc = readFileSync(
      fileURLToPath(new URL('./ChatMessage.tsx', import.meta.url)),
      'utf8'
    );
    const aiChatbotSrc = readFileSync(
      fileURLToPath(new URL('./AIChatbot.tsx', import.meta.url)),
      'utf8'
    );

    // AIChatbotLauncher: zero static imports of ChatPanel, chatService, katex, or framer-motion
    assert.equal(/from\s+['"]\.\/ChatPanel['"]/.test(launcherSrc), false);
    assert.equal(/from\s+['"]\.\/chatService['"]/.test(launcherSrc), false);
    assert.equal(/from\s+['"]katex/.test(launcherSrc), false);
    assert.equal(/from\s+['"]framer-motion['"]/.test(launcherSrc), false);
    assert.ok(launcherSrc.includes('export const AIChatbotLauncher'));
    assert.ok(launcherSrc.includes('export default AIChatbotLauncher'));
    assert.ok(launcherSrc.includes('getDerivedStateFromError'));
    assert.equal((launcherSrc.match(/useGameStore\(/g) || []).length, 1);

    // ChatMessage: zero static import of katex JS or CSS (uses lazy dynamic import + React.memo)
    assert.equal(/^\s*import\s+.*['"]katex/m.test(chatMessageSrc), false);
    assert.ok(chatMessageSrc.includes("import('katex')"));
    assert.ok(chatMessageSrc.includes("import('katex/dist/katex.min.css')"));
    assert.ok(chatMessageSrc.includes('React.memo(ChatMessageComponent)'));

    // AIChatbot: migrated to m.* (no motion.*) and zero childList: true MutationObserver storm
    const aiChatbotCodeOnly = aiChatbotSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    assert.equal(/\bmotion\./.test(aiChatbotCodeOnly), false);
    assert.equal(/childList\s*:\s*true/.test(aiChatbotCodeOnly), false);
  });

  it('defines all 5 interactive 3D Dungeon camera zones with valid 3D coordinates', () => {
    assert.equal(DUNGEON_3D_ZONE_LIST.length, 5);
    for (const zone of DUNGEON_3D_ZONE_LIST) {
      assert.ok(DUNGEON_3D_ZONES[zone.id]);
      assert.equal(zone.cameraPosition.length, 3);
      assert.equal(zone.cameraTarget.length, 3);
      assert.ok(zone.title.length > 5);
      assert.ok(zone.description.length > 20);
    }
  });
});
