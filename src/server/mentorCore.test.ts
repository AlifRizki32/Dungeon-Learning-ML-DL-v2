import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import {
  COMPACT_CURRICULUM_INDEX,
} from './curriculumIndex.generated.mjs';
import {
  MAX_JSON_BODY_BYTES,
  buildGeminiRestContents,
  buildGroundedFallbackReply,
  buildMentorSystemInstruction,
  createMemoryRateLimiter,
  extractClientIp,
  extractGeminiResponseText,
  getCompactCurriculumIndex,
  getConfiguredModels,
  handleApiNotFound,
  handleChatRequest,
  handleHealthRequest,
  handleMethodNotAllowed,
  readBoundedJsonBody,
  selectCandidateModels,
} from './mentorCore.ts';
import type { FetchLike, MentorRuntimeEnv, PagesFunctionContext } from './mentorCore.ts';

// Actual Vercel & Cloudflare adapter wrappers (imported and invoked directly!)
import { GET as vercelHealthGet, POST as vercelHealthPost } from '../../api/chat/health.ts';
import { POST as vercelChatPost, GET as vercelChatGet } from '../../api/chat.ts';
import { GET as vercelCatchAllGet, POST as vercelCatchAllPost } from '../../api/[...path].ts';
import {
  onRequestGet as cfHealthGet,
  onRequest as cfHealthOther,
} from '../../functions/api/chat/health.ts';
import {
  onRequestPost as cfChatPost,
  onRequest as cfChatOther,
} from '../../functions/api/chat.ts';
import { onRequest as cfCatchAll } from '../../functions/api/[[path]].ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');

function makePagesContext(
  request: Request,
  env: MentorRuntimeEnv = {}
): PagesFunctionContext<MentorRuntimeEnv> {
  return {
    request,
    env,
    params: {},
    waitUntil() {},
    async next() {
      return new Response('next');
    },
    data: {},
  };
}

function assertApiSecurityHeaders(res: Response): void {
  assert.ok(
    (res.headers.get('content-type') || '').includes('application/json'),
    'API responses must return application/json'
  );
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
}

describe('Runtime-Agnostic Mentor Core, Compact Index & Multi-Target Adapters', () => {
  it('mentorCore.ts has zero Node-only imports and zero direct process.env reads', () => {
    const coreSource = fs.readFileSync(path.join(__dirname, 'mentorCore.ts'), 'utf8');
    assert.ok(!/from\s+['"]node:/.test(coreSource), 'Must not import node:* built-ins');
    assert.ok(!/from\s+['"](?:fs|path|url|express|helmet|dotenv|@google\/genai)['"]/.test(coreSource));
    assert.ok(!/\bprocess\.env\b/.test(coreSource), 'Core must accept explicit env parameter');
  });

  it('compact curriculum index is fresh, deterministic, within Cloudflare budget, and preserves all 42 codeBlocks', async () => {
    const generatorModule = (await import('../../scripts/build-curriculum-index.mjs')) as {
      buildCompactCurriculumPayload: () => {
        payload: unknown;
        stats: { floors: number; topics: number; chunks: number; codeBlocks: number };
      };
      formatGeneratedModuleSource: (payload: unknown) => string;
    };

    const { payload, stats } = generatorModule.buildCompactCurriculumPayload();
    const expectedSource = generatorModule.formatGeneratedModuleSource(payload);
    const onDiskPath = path.join(__dirname, 'curriculumIndex.generated.mjs');
    const onDiskSource = fs.readFileSync(onDiskPath, 'utf8');

    assert.equal(
      onDiskSource,
      expectedSource,
      'src/server/curriculumIndex.generated.mjs is stale — run `npm run build:index`'
    );

    assert.equal(stats.floors, 7);
    assert.equal(stats.topics, 41);
    assert.equal(stats.chunks, 166);
    assert.equal(stats.codeBlocks, 42);
    assert.equal(COMPACT_CURRICULUM_INDEX.f.length, 7);
    assert.equal(COMPACT_CURRICULUM_INDEX.t.length, 41);
    assert.equal(COMPACT_CURRICULUM_INDEX.c.length, 166);

    const rawBytes = Buffer.byteLength(onDiskSource, 'utf8');
    const gzipBytes = zlib.gzipSync(Buffer.from(onDiskSource, 'utf8'), { level: 9 }).length;
    assert.ok(rawBytes <= 110_000, `Raw index size (${rawBytes} B) should stay <= 110 KB`);
    assert.ok(gzipBytes <= 45_000, `Gzip index size (${gzipBytes} B) should stay <= 45 KB`);

    const hydrated = getCompactCurriculumIndex();
    assert.equal(hydrated.floorsById.size, 7);
    assert.equal(hydrated.topicsById.size, 41);
    assert.equal(hydrated.chunksById.size, 166);

    const t13c1 = hydrated.chunksById.get('t13c1');
    const t13c2 = hydrated.chunksById.get('t13c2');
    assert.ok(t13c1 && t13c1.codeBlockLines.join('\n').includes('requires_grad=True'));
    assert.ok(t13c2 && t13c2.codeBlockLines.join('\n').includes('optimizer.zero_grad()'));
  });

  it('pre-normalized search stays well under Cloudflare 10 ms Free Tier CPU budget', () => {
    // Warm singleton once per isolate
    const index = getCompactCurriculumIndex();
    const queries = [
      'Jelaskan konvolusi CNN dan max pooling',
      'Contoh kode PyTorch autograd dan optimizer.zero_grad()',
      'Bagaimana cara kerja Transformer self-attention?',
      'Apa perbedaan precision, recall, dan overfitting?',
      'Jelaskan RAG dan cara mengurangi halusinasi pada LLM',
    ];

    const start = performance.now();
    for (let round = 0; round < 4; round += 1) {
      for (const q of queries) {
        const reply = buildGroundedFallbackReply(q, { floorId: 1, topicId: 1 }, index);
        assert.ok(reply.length > 80);
      }
    }
    const elapsedMs = performance.now() - start;
    const avgMs = elapsedMs / (queries.length * 4);
    assert.ok(
      avgMs < 5,
      `Average offline lookup took ${avgMs.toFixed(2)} ms (expected < 5 ms, target < 1.5 ms)`
    );
  });

  it('calls Gemini REST v1beta with x-goog-api-key header, merges consecutive user turns, filters thought parts, and follows fallback order', async () => {
    const mergedContents = buildGeminiRestContents(
      [
        { role: 'model', text: 'Sambutan awal yang harus diabaikan' },
        { role: 'user', text: 'Pertanyaan pertama' },
        { role: 'user', text: 'Lanjutan pertanyaan pertama' },
      ],
      'Pertanyaan terbaru'
    );
    assert.equal(mergedContents.length, 1);
    assert.equal(mergedContents[0].role, 'user');
    assert.equal(
      mergedContents[0].parts[0].text,
      'Pertanyaan pertama\n\nLanjutan pertanyaan pertama\n\nPertanyaan terbaru'
    );

    const extracted = extractGeminiResponseText({
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: 'INTERNAL_SECRET_REASONING_SHOULD_NOT_LEAK' },
              { text: 'Penjelasan ringkas tentang ' },
              { text: 'backpropagation.' },
            ],
          },
        },
      ],
    });
    assert.equal(extracted, 'Penjelasan ringkas tentang backpropagation.');
    assert.ok(!extracted.includes('INTERNAL_SECRET_REASONING'));

    const capturedCalls: Array<{
      url: string;
      headers: Record<string, string>;
      body: Record<string, unknown>;
      hasAbortSignal: boolean;
    }> = [];

    const mockFetch: FetchLike = async (url, init) => {
      const headersRecord = (init?.headers ?? {}) as Record<string, string>;
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      capturedCalls.push({
        url,
        headers: headersRecord,
        body: parsedBody,
        hasAbortSignal: init?.signal instanceof AbortSignal,
      });

      if (url.includes('gemini-4-carbon')) {
        return new Response(
          JSON.stringify({ error: { message: 'Resource exhausted (429)' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: 'Rantai pikiran tersembunyi' },
                  { text: 'Jawaban bersih dari gemini-4-neon.' },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const warnLogs: unknown[][] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => warnLogs.push(args);

    try {
      const req = new Request('https://example.pages.dev/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '203.0.113.10',
        },
        body: JSON.stringify({
          message: 'Bandingkan L1 dan L2 regularisasi',
          mode: 'complex',
          history: [{ role: 'user', text: 'Sebelumnya saya baca soal overfitting' }],
          context: { floorId: 2, topicId: 9 },
        }),
      });

      const res = await handleChatRequest(
        req,
        { GEMINI_API_KEY: 'AIzaSyTestKey1234567890' },
        { fetchFn: mockFetch, rateLimiter: createMemoryRateLimiter({ max: 10 }) }
      );

      assert.equal(res.status, 200);
      assertApiSecurityHeaders(res);

      const data = (await res.json()) as {
        reply: string;
        modelUsed: string;
        isFallback: boolean;
        socraticMode: boolean;
      };
      assert.equal(data.modelUsed, 'gemini-4-neon');
      assert.equal(data.isFallback, false);
      assert.equal(data.socraticMode, false);
      assert.equal(data.reply, 'Jawaban bersih dari gemini-4-neon.');
      assert.ok(!data.reply.includes('Rantai pikiran tersembunyi'));

      assert.equal(capturedCalls.length, 2);
      assert.ok(
        capturedCalls[0].url.endsWith('/v1beta/models/gemini-4-carbon:generateContent'),
        'First attempt must target gemini-4-carbon'
      );
      assert.ok(
        capturedCalls[1].url.endsWith('/v1beta/models/gemini-4-neon:generateContent'),
        'Second attempt must fall back to gemini-4-neon'
      );
      for (const call of capturedCalls) {
        assert.ok(!call.url.includes('?key='), 'API key must NEVER be in URL query string');
        assert.equal(call.headers['x-goog-api-key'], 'AIzaSyTestKey1234567890');
        assert.equal(call.hasAbortSignal, true);
        assert.deepEqual(call.body.generationConfig, { maxOutputTokens: 1024 });
        const contents = call.body.contents as Array<{ role: string; parts: Array<{ text: string }> }>;
        assert.equal(contents.length, 1, 'Consecutive user turns must be merged');
        assert.equal(contents[0].role, 'user');
      }

      assert.ok(
        warnLogs.some(
          (entry) =>
            entry[0] === '[ai-mentor] upstream error' &&
            (entry[1] as { model?: string; status?: number }).model === 'gemini-4-carbon' &&
            (entry[1] as { status?: number }).status === 429
        )
      );

      // Verify honest upstream_unavailable fallback when all REST models fail
      const allFailFetch: FetchLike = async () =>
        new Response(JSON.stringify({ error: { message: 'Service unavailable' } }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      const failReq = new Request('https://example.pages.dev/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '203.0.113.11' },
        body: JSON.stringify({
          message: 'Jelaskan konvolusi CNN',
          context: { floorId: 3, topicId: 14 },
        }),
      });
      const failRes = await handleChatRequest(
        failReq,
        { GEMINI_API_KEY: 'AIzaSyTestKey1234567890' },
        { fetchFn: allFailFetch, rateLimiter: createMemoryRateLimiter({ max: 10 }) }
      );
      assert.equal(failRes.status, 200);
      assertApiSecurityHeaders(failRes);
      const failData = (await failRes.json()) as {
        reply: string;
        modelUsed: string;
        isFallback: boolean;
        fallbackReason: string;
      };
      assert.equal(failData.modelUsed, 'offline-mentor');
      assert.equal(failData.isFallback, true);
      assert.equal(failData.fallbackReason, 'upstream_unavailable');
      assert.ok(failData.reply.includes('CNN'));
    } finally {
      console.warn = origWarn;
    }
  });

  it('enforces 64 KB streaming body guard (both Content-Length fast-path and chunked stream without Content-Length) and malformed JSON 400', async () => {
    // 1. Fast-path Content-Length > 64 KB
    const headerOversizedReq = new Request('https://example.pages.dev/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': String(MAX_JSON_BODY_BYTES + 1024),
      },
      body: JSON.stringify({ message: 'hi' }),
    });
    const headerRes = await handleChatRequest(
      headerOversizedReq,
      {},
      { rateLimiter: createMemoryRateLimiter({ max: 10 }) }
    );
    assert.equal(headerRes.status, 413);
    assertApiSecurityHeaders(headerRes);
    const headerBody = (await headerRes.json()) as { error: string };
    assert.ok(headerBody.error.includes('64kb'));

    // 2. Chunked stream without Content-Length exceeding 64 KB -> cancels stream & returns 413 JSON
    let chunksEmitted = 0;
    let streamCancelled = false;
    const hugeStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksEmitted += 1;
        controller.enqueue(new Uint8Array(16_384).fill(97)); // 16 KiB per chunk
        if (chunksEmitted >= 20) controller.close();
      },
      cancel() {
        streamCancelled = true;
      },
    });
    const streamedReq = new Request('https://example.pages.dev/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeStream,
      // @ts-expect-error Node undici duplex option for streaming request body
      duplex: 'half',
    });
    const streamedParsed = await readBoundedJsonBody(streamedReq, MAX_JSON_BODY_BYTES);
    assert.equal(streamedParsed.ok, false);
    if (!streamedParsed.ok) {
      assert.equal(streamedParsed.status, 413);
    }
    assert.equal(streamCancelled, true, 'Reader must cancel oversized stream early');
    assert.ok(chunksEmitted <= 6, `Stream should stop near 64 KiB, emitted ${chunksEmitted} chunks`);

    // 3. Malformed JSON -> 400 JSON
    const badJsonReq = new Request('https://example.pages.dev/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"message": "halo", broken',
    });
    const badJsonRes = await handleChatRequest(
      badJsonReq,
      {},
      { rateLimiter: createMemoryRateLimiter({ max: 10 }) }
    );
    assert.equal(badJsonRes.status, 400);
    assertApiSecurityHeaders(badJsonRes);
    const badJsonBody = (await badJsonRes.json()) as { error: string };
    assert.equal(badJsonBody.error, 'Payload JSON tidak valid.');
  });

  it('enforces in-isolate rate limiter (cf-connecting-ip -> x-real-ip -> x-forwarded-for), RateLimit-* headers, Retry-After, and 429 JSON', async () => {
    assert.equal(
      extractClientIp(
        new Headers({
          'cf-connecting-ip': '198.51.100.1',
          'x-real-ip': '198.51.100.2',
          'x-forwarded-for': '198.51.100.3, 10.0.0.1',
        })
      ),
      '198.51.100.1'
    );
    assert.equal(
      extractClientIp(
        new Headers({
          'x-real-ip': '198.51.100.2',
          'x-forwarded-for': '198.51.100.3, 10.0.0.1',
        })
      ),
      '198.51.100.2'
    );
    assert.equal(
      extractClientIp(new Headers({ 'x-forwarded-for': '198.51.100.3, 10.0.0.1' })),
      '198.51.100.3'
    );

    let now = 1_700_000_000_000;
    const limiter = createMemoryRateLimiter({
      windowMs: 60_000,
      max: 2,
      nowFn: () => now,
    });

    const makeReq = (ip: string) =>
      new Request('https://example.pages.dev/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': ip,
        },
        body: JSON.stringify({ message: 'Jelaskan CNN' }),
      });

    const r1 = await handleChatRequest(makeReq('198.51.100.9'), {}, { rateLimiter: limiter });
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('ratelimit-limit'), '2');
    assert.equal(r1.headers.get('ratelimit-remaining'), '1');

    const r2 = await handleChatRequest(makeReq('198.51.100.9'), {}, { rateLimiter: limiter });
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get('ratelimit-remaining'), '0');

    const r3 = await handleChatRequest(makeReq('198.51.100.9'), {}, { rateLimiter: limiter });
    assert.equal(r3.status, 429);
    assertApiSecurityHeaders(r3);
    assert.ok(Number(r3.headers.get('retry-after')) >= 1);
    const blocked = (await r3.json()) as { error: string };
    assert.equal(blocked.error, 'Terlalu banyak permintaan ke AI Mentor. Tunggu sebentar ya!');

    // Different IP is unaffected
    const otherIp = await handleChatRequest(makeReq('198.51.100.42'), {}, { rateLimiter: limiter });
    assert.equal(otherIp.status, 200);

    // Window expiry resets bucket cleanly
    now += 61_000;
    const afterReset = await handleChatRequest(makeReq('198.51.100.9'), {}, { rateLimiter: limiter });
    assert.equal(afterReset.status, 200);
  });

  it('invokes actual Vercel api/* and Cloudflare Pages functions/api/* wrappers with full parity', async () => {
    // Env-configured models (explicit env, never reading process.env inside core)
    const customModels = getConfiguredModels({
      GEMINI_MODEL_GENERAL: 'gemini-custom-gen',
      GEMINI_MODEL_COMPLEX: 'gemini-custom-pro',
      GEMINI_MODEL_LITE: 'gemini-custom-lite',
    });
    assert.deepEqual(selectCandidateModels('complex', customModels), [
      'gemini-custom-pro',
      'gemini-4-neon',
      'gemini-custom-gen',
      'gemini-custom-lite',
    ]);

    // 1. Cloudflare Pages Functions
    const cfHealthRes = cfHealthGet(
      makePagesContext(new Request('https://dungeon.pages.dev/api/chat/health'), {})
    );
    assert.equal(cfHealthRes.status, 200);
    assertApiSecurityHeaders(cfHealthRes);
    const cfHealthBody = (await cfHealthRes.json()) as {
      ok: boolean;
      online: boolean;
      mode: string;
      models: { general: string; complex: string; lite: string };
    };
    assert.equal(cfHealthBody.ok, true);
    assert.equal(cfHealthBody.online, false);
    assert.equal(cfHealthBody.mode, 'offline');
    assert.equal(cfHealthBody.models.general, 'gemini-3.8-flash');

    const cfHealthOnlineRes = cfHealthGet(
      makePagesContext(new Request('https://dungeon.pages.dev/api/chat/health'), {
        GEMINI_API_KEY: 'AIzaSyValidCloudflareSecret1234',
      })
    );
    const cfHealthOnlineBody = (await cfHealthOnlineRes.json()) as { online: boolean; mode: string };
    assert.equal(cfHealthOnlineBody.online, true);
    assert.equal(cfHealthOnlineBody.mode, 'gemini');

    const cfHealthMethodRes = cfHealthOther();
    assert.equal(cfHealthMethodRes.status, 405);
    assert.equal(cfHealthMethodRes.headers.get('allow'), 'GET');
    assertApiSecurityHeaders(cfHealthMethodRes);

    const cfChatRes = await cfChatPost(
      makePagesContext(
        new Request('https://dungeon.pages.dev/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'cf-connecting-ip': '203.0.113.55',
          },
          body: JSON.stringify({
            message: 'Kasih jawaban soal CNN ini!',
            context: { floorId: 3, topicId: 14, isInRoomQuiz: true },
          }),
        }),
        {}
      )
    );
    assert.equal(cfChatRes.status, 200);
    assertApiSecurityHeaders(cfChatRes);
    const cfChatBody = (await cfChatRes.json()) as {
      reply: string;
      isFallback: boolean;
      socraticMode: boolean;
      fallbackReason: string;
    };
    assert.equal(cfChatBody.isFallback, true);
    assert.equal(cfChatBody.socraticMode, true);
    assert.equal(cfChatBody.fallbackReason, 'missing_api_key');
    assert.ok(cfChatBody.reply.includes('Sokratik'));

    const cfChatMethodRes = cfChatOther();
    assert.equal(cfChatMethodRes.status, 405);
    assert.equal(cfChatMethodRes.headers.get('allow'), 'POST');

    const cf404Res = cfCatchAll();
    assert.equal(cf404Res.status, 404);
    assertApiSecurityHeaders(cf404Res);
    const cf404Body = (await cf404Res.json()) as { error: string };
    assert.equal(cf404Body.error, 'Endpoint API tidak ditemukan.');

    // 2. Vercel Hobby Serverless Functions
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const vHealthRes = vercelHealthGet();
      assert.equal(vHealthRes.status, 200);
      assertApiSecurityHeaders(vHealthRes);
      const vHealthBody = (await vHealthRes.json()) as { ok: boolean; online: boolean; mode: string };
      assert.equal(vHealthBody.ok, true);
      assert.equal(vHealthBody.online, false);
      assert.equal(vHealthBody.mode, 'offline');

      const vHealth405 = vercelHealthPost();
      assert.equal(vHealth405.status, 405);
      assert.equal(vHealth405.headers.get('allow'), 'GET');

      const vChatRes = await vercelChatPost(
        new Request('https://dungeon.vercel.app/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-real-ip': '203.0.113.77',
          },
          body: JSON.stringify({
            message: 'Jelaskan contoh kode PyTorch autograd dan zero_grad',
            context: { floorId: 3, topicId: 13 },
          }),
        })
      );
      assert.equal(vChatRes.status, 200);
      assertApiSecurityHeaders(vChatRes);
      const vChatBody = (await vChatRes.json()) as { reply: string; isFallback: boolean };
      assert.equal(vChatBody.isFallback, true);
      assert.ok(vChatBody.reply.includes('PyTorch'));
      assert.ok(
        vChatBody.reply.includes('zero_grad') || vChatBody.reply.includes('requires_grad=True')
      );

      const vChat405 = vercelChatGet();
      assert.equal(vChat405.status, 405);
      assert.equal(vChat405.headers.get('allow'), 'POST');

      const v404Get = vercelCatchAllGet();
      const v404Post = vercelCatchAllPost();
      assert.equal(v404Get.status, 404);
      assert.equal(v404Post.status, 404);
      assertApiSecurityHeaders(v404Get);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }

    // Direct helper checks
    assert.equal(handleHealthRequest({}).status, 200);
    assert.equal(handleMethodNotAllowed(['POST']).status, 405);
    assert.equal(handleApiNotFound().status, 404);
  });

  it('platform configs follow all verified Cloudflare Pages & Vercel safety rules', () => {
    // 1. No public/_redirects infinite loop file
    assert.equal(
      fs.existsSync(path.join(ROOT_DIR, 'public', '_redirects')),
      false,
      'public/_redirects must be omitted to avoid Cloudflare SPA infinite-loop rejection'
    );

    // 2. Scoped public/assets/404.html exists without a root public/404.html
    assert.equal(fs.existsSync(path.join(ROOT_DIR, 'public', 'assets', '404.html')), true);
    assert.equal(fs.existsSync(path.join(ROOT_DIR, 'public', '404.html')), false);

    // 3. public/_headers has NO Cache-Control under /* (prevents comma-joined duplicates)
    const headersText = fs.readFileSync(path.join(ROOT_DIR, 'public', '_headers'), 'utf8');
    const blocks = headersText.trim().split(/\r?\n\r?\n+/);
    const wildcardBlock = blocks.find((b) => b.startsWith('/*\n') || b.startsWith('/*\r\n'));
    assert.ok(wildcardBlock, 'public/_headers must contain a /* security block');
    assert.ok(
      !/Cache-Control/i.test(wildcardBlock),
      '/* block in public/_headers must NOT set Cache-Control'
    );
    assert.ok(headersText.includes('/assets/*'));
    assert.ok(headersText.includes('max-age=31536000, immutable'));
    assert.ok(headersText.includes('max-age=0, must-revalidate'));

    // 4. vercel.json validates cleanly and excludes both /api and /assets from SPA rewrites
    const vercelJson = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'vercel.json'), 'utf8')
    ) as {
      framework: string;
      functions: Record<string, { maxDuration: number }>;
      rewrites: Array<{ source: string; destination: string }>;
    };
    assert.equal(vercelJson.framework, 'vite');
    assert.equal(vercelJson.functions['api/**/*.ts']?.maxDuration, 30);
    assert.ok(vercelJson.rewrites[0].source.includes('api'));
    assert.ok(vercelJson.rewrites[0].source.includes('assets/'));

    // 5. wrangler.jsonc points at ./dist with no nodejs_compat needed
    const wranglerText = fs.readFileSync(path.join(ROOT_DIR, 'wrangler.jsonc'), 'utf8');
    assert.ok(wranglerText.includes('"pages_build_output_dir": "./dist"'));
    assert.ok(!wranglerText.includes('nodejs_compat'));

    // 6. System instruction anti-injection spot check on compact index
    const prompt = buildMentorSystemInstruction({
      floorId: 7,
      topicId: 31,
      isBossChallenge: true,
      bossName: 'INJECTED_BOSS',
    });
    assert.ok(prompt.includes('Ilusionis Halusinasi Agung'));
    assert.ok(!prompt.includes('INJECTED_BOSS'));
  });
});
