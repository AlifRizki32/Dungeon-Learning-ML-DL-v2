import dotenv from 'dotenv';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_RATE_LIMIT_MAX,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  MAX_JSON_BODY_LIMIT,
  buildGroundedFallbackReply,
  buildHealthPayload,
  buildMentorSystemInstruction,
  createEmptyCurriculumFromCatalog,
  executeMentorChat,
  getCompactCurriculumIndex,
  getConfiguredModels as getConfiguredModelsCore,
  isValidGeminiApiKey,
  sanitizeMentorContext,
  selectCandidateModels as selectCandidateModelsCore,
} from './src/server/mentorCore.ts';
import type {
  AllowedStage,
  AllowedView,
  ChatHistoryItem,
  ClientMentorContextInput,
  CurriculumChunk,
  CurriculumFloor,
  CurriculumIndex,
  CurriculumTerm,
  CurriculumTopic,
  GeminiChatLike,
  GeminiClientLike,
  MentorMode,
  MentorModelsConfig,
  MentorRuntimeEnv,
  SanitizedMentorContext,
} from './src/server/mentorCore.ts';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PORT = 3000;

export {
  buildGroundedFallbackReply,
  buildMentorSystemInstruction,
  isValidGeminiApiKey,
  sanitizeMentorContext,
};

export type {
  AllowedStage,
  AllowedView,
  ChatHistoryItem,
  ClientMentorContextInput,
  CurriculumChunk,
  CurriculumFloor,
  CurriculumIndex,
  CurriculumTerm,
  CurriculumTopic,
  GeminiChatLike,
  GeminiClientLike,
  MentorMode,
  MentorModelsConfig,
  MentorRuntimeEnv,
  SanitizedMentorContext,
};

export interface CreateAppOptions {
  isProd?: boolean;
  enableFrontend?: boolean;
  distDir?: string;
  dataDir?: string;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  apiKey?: string;
  aiClient?: GeminiClientLike | null;
}

export function getConfiguredModels(
  env: MentorRuntimeEnv = process.env
): MentorModelsConfig {
  return getConfiguredModelsCore(env);
}

export function selectCandidateModels(
  mode: MentorMode,
  models: MentorModelsConfig = getConfiguredModels()
): string[] {
  return selectCandidateModelsCore(mode, models);
}

// ============================================================================
// OPTIONAL LOCAL FILESYSTEM CURRICULUM OVERLAY LOADER (USED BY TESTS / DEV)
// ============================================================================

interface RawContentTopic {
  topicId?: number | string;
  spell?: { id?: string; name?: string; formulas?: string[] };
  scroll?: { paragraphs?: string[]; workedExample?: string; commonMistake?: string };
}

interface RawContentQuest {
  id?: string;
  title?: string;
  summary?: string;
  steps?: Array<{ id?: string; text?: string }>;
}

interface RawContentFile {
  floor?: number;
  topics?: RawContentTopic[];
  quests?: RawContentQuest[];
}

interface RawLessonChunk {
  chunkId?: string;
  title?: string;
  goal?: string;
  terms?: Array<{ term?: string; plain?: string }>;
  steps?: Array<{ text?: string }>;
  formula?: { lines?: string[]; readAloud?: string };
  commonMistake?: string;
  realTask?: string;
  visual?: { type?: string; lines?: unknown };
}

interface RawLessonTopic {
  topicId?: number | string;
  questId?: string;
  chunks?: RawLessonChunk[];
}

interface RawLessonFile {
  floor?: number;
  topics?: RawLessonTopic[];
  quests?: RawLessonTopic[];
}

function readJsonFileIfExists<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch (err) {
    console.warn('[curriculum-loader] failed to parse JSON file', {
      file: path.basename(filePath),
      message: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export function loadCurriculumIndex(
  dataDir: string = path.join(__dirname, 'src', 'data')
): CurriculumIndex {
  const index = createEmptyCurriculumFromCatalog();
  const { topicsById, chunksById, glossary } = index;

  const contentFiles = [
    path.join(dataDir, 'floor1.content.json'),
    path.join(dataDir, 'floor2.content.json'),
    path.join(dataDir, 'floor3.content.json'),
    path.join(dataDir, 'floor4.content.json'),
    path.join(dataDir, 'floor5.content.json'),
    path.join(dataDir, 'floor6.content.json'),
    path.join(dataDir, 'dlc.content.json'),
    path.join(dataDir, 'floor7.content.json'),
  ];

  for (const filePath of contentFiles) {
    const data = readJsonFileIfExists<RawContentFile>(filePath);
    if (!data) continue;

    if (Array.isArray(data.topics)) {
      for (const rawTopic of data.topics) {
        if (rawTopic.topicId === undefined || rawTopic.topicId === null) continue;
        const key = String(rawTopic.topicId).trim().toLowerCase();
        const target = topicsById.get(key);
        if (!target) continue;

        if (rawTopic.spell?.name) {
          target.spellName = rawTopic.spell.name;
        }
        if (Array.isArray(rawTopic.spell?.formulas) && rawTopic.spell.formulas.length > 0) {
          target.formulas = rawTopic.spell.formulas.filter(
            (f): f is string => typeof f === 'string' && f.trim().length > 0
          );
        }
        if (Array.isArray(rawTopic.scroll?.paragraphs) && rawTopic.scroll.paragraphs.length > 0) {
          target.scrollParagraphs = rawTopic.scroll.paragraphs.filter(
            (p): p is string => typeof p === 'string' && p.trim().length > 0
          );
        }
        if (
          typeof rawTopic.scroll?.workedExample === 'string' &&
          rawTopic.scroll.workedExample.trim()
        ) {
          target.workedExample = rawTopic.scroll.workedExample.trim();
        }
        if (
          typeof rawTopic.scroll?.commonMistake === 'string' &&
          rawTopic.scroll.commonMistake.trim()
        ) {
          target.commonMistake = rawTopic.scroll.commonMistake.trim();
        }
      }
    }

    if (Array.isArray(data.quests)) {
      for (const rawQuest of data.quests) {
        if (!rawQuest.id) continue;
        const key = String(rawQuest.id).trim().toLowerCase();
        const target = topicsById.get(key);
        if (!target) continue;

        if (typeof rawQuest.summary === 'string' && rawQuest.summary.trim()) {
          target.scrollParagraphs = [rawQuest.summary.trim()];
        }
        if (Array.isArray(rawQuest.steps) && rawQuest.steps.length > 0) {
          const stepTexts = rawQuest.steps
            .map((s) => (typeof s?.text === 'string' ? s.text.trim() : ''))
            .filter(Boolean);
          if (stepTexts.length > 0 && target.formulas.length === 0) {
            target.formulas = stepTexts.slice(0, 4);
          }
        }
      }
    }
  }

  const lessonFiles = [
    path.join(dataDir, 'lessons', 'floor1.lessons.json'),
    path.join(dataDir, 'lessons', 'floor2.lessons.json'),
    path.join(dataDir, 'lessons', 'floor3.lessons.json'),
    path.join(dataDir, 'lessons', 'floor4.lessons.json'),
    path.join(dataDir, 'lessons', 'floor5.lessons.json'),
    path.join(dataDir, 'lessons', 'floor6.lessons.json'),
    path.join(dataDir, 'lessons', 'dlc.lessons.json'),
    path.join(dataDir, 'lessons', 'floor7.lessons.json'),
  ];

  for (const filePath of lessonFiles) {
    const data = readJsonFileIfExists<RawLessonFile>(filePath);
    if (!data) continue;

    const groups: RawLessonTopic[] = [
      ...(Array.isArray(data.topics) ? data.topics : []),
      ...(Array.isArray(data.quests) ? data.quests : []),
    ];

    for (const group of groups) {
      const rawId = group.topicId ?? group.questId;
      if (rawId === undefined || rawId === null) continue;
      const topicKey = String(rawId).trim().toLowerCase();
      const topic = topicsById.get(topicKey);
      if (!topic || !Array.isArray(group.chunks)) continue;

      for (const rawChunk of group.chunks) {
        const chunkId = typeof rawChunk.chunkId === 'string' ? rawChunk.chunkId.trim() : '';
        if (!chunkId || chunksById.has(chunkId)) continue;

        const terms: CurriculumTerm[] = Array.isArray(rawChunk.terms)
          ? rawChunk.terms
              .filter(
                (t): t is { term: string; plain: string } =>
                  typeof t?.term === 'string' &&
                  t.term.trim().length > 0 &&
                  typeof t?.plain === 'string' &&
                  t.plain.trim().length > 0
              )
              .map((t) => ({ term: t.term.trim(), plain: t.plain.trim() }))
          : [];

        const steps: string[] = Array.isArray(rawChunk.steps)
          ? rawChunk.steps
              .map((s) => (typeof s?.text === 'string' ? s.text.trim() : ''))
              .filter(Boolean)
          : [];

        const formulaLines: string[] = Array.isArray(rawChunk.formula?.lines)
          ? rawChunk.formula.lines
              .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
              .map((line) => line.trim())
          : [];

        const codeBlockLines: string[] =
          rawChunk.visual?.type === 'codeBlock' && Array.isArray(rawChunk.visual.lines)
            ? rawChunk.visual.lines.filter((line): line is string => typeof line === 'string')
            : [];

        const chunk: CurriculumChunk = {
          chunkId,
          topicKey,
          floorId: topic.floorId,
          title: typeof rawChunk.title === 'string' ? rawChunk.title.trim() : chunkId,
          goal: typeof rawChunk.goal === 'string' ? rawChunk.goal.trim() : '',
          terms,
          steps,
          formulaLines,
          formulaReadAloud:
            typeof rawChunk.formula?.readAloud === 'string' && rawChunk.formula.readAloud.trim()
              ? rawChunk.formula.readAloud.trim()
              : null,
          commonMistake:
            typeof rawChunk.commonMistake === 'string' && rawChunk.commonMistake.trim()
              ? rawChunk.commonMistake.trim()
              : null,
          realTask:
            typeof rawChunk.realTask === 'string' && rawChunk.realTask.trim()
              ? rawChunk.realTask.trim()
              : null,
          codeBlockLines,
        };

        chunksById.set(chunkId, chunk);
        topic.chunks.push(chunk);

        for (const t of terms) {
          topic.terms.push(t);
          glossary.push({
            term: t.term,
            plain: t.plain,
            topicKey,
            chunkId,
          });
        }
      }
    }
  }

  return index;
}

export function getDefaultCurriculumIndex(): CurriculumIndex {
  return getCompactCurriculumIndex();
}

// ============================================================================
// EXPRESS APPLICATION FACTORY (LOCAL DEV HMR + NODE 22 PRODUCTION SERVER)
// ============================================================================

export async function createApp(options: CreateAppOptions = {}): Promise<Express> {
  const isProd = options.isProd ?? process.env.NODE_ENV === 'production';
  const enableFrontend = options.enableFrontend ?? true;
  const distPath = options.distDir ?? path.join(__dirname, 'dist');
  const curriculumIndex = options.dataDir
    ? loadCurriculumIndex(options.dataDir)
    : getCompactCurriculumIndex();

  const resolveRuntimeEnv = (): MentorRuntimeEnv => ({
    GEMINI_API_KEY: options.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY,
    GEMINI_MODEL_GENERAL: process.env.GEMINI_MODEL_GENERAL,
    GEMINI_MODEL_COMPLEX: process.env.GEMINI_MODEL_COMPLEX,
    GEMINI_MODEL_LITE: process.env.GEMINI_MODEL_LITE,
  });

  const hasOverrideClient =
    options.aiClient !== undefined ? options.aiClient !== null : undefined;

  const app = express();
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: isProd,
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
          scriptSrc: isProd
            ? ["'self'", "'wasm-unsafe-eval'"]
            : ["'self'", "'unsafe-inline'", "'unsafe-eval'", "'wasm-unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:', 'blob:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          mediaSrc: ["'self'", 'data:', 'blob:'],
          workerSrc: ["'self'", 'blob:'],
          connectSrc: isProd
            ? ["'self'", 'data:', 'blob:']
            : ["'self'", 'ws:', 'wss:', 'data:', 'blob:'],
        },
      },
    })
  );

  app.use(express.json({ limit: MAX_JSON_BODY_LIMIT }));

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const bodyErr = err as { type?: string; status?: number; statusCode?: number };
    if (
      bodyErr.type === 'entity.parse.failed' ||
      (err instanceof SyntaxError && (bodyErr.status === 400 || 'body' in err))
    ) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(400).json({ error: 'Payload JSON tidak valid.' });
      return;
    }
    if (bodyErr.type === 'entity.too.large' || bodyErr.status === 413) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(413).json({
        error: `Ukuran payload melebihi batas maksimal (${MAX_JSON_BODY_LIMIT}).`,
      });
      return;
    }
    next(err);
  });

  app.get('/api/chat/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildHealthPayload(resolveRuntimeEnv(), { hasOverrideClient }));
  });

  const chatRateLimiter = rateLimit({
    windowMs: options.rateLimitWindowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS,
    limit: options.rateLimitMax ?? DEFAULT_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Terlalu banyak permintaan ke AI Mentor. Tunggu sebentar ya!' },
  });

  app.post('/api/chat', chatRateLimiter, async (req: Request, res: Response) => {
    const result = await executeMentorChat(req.body, resolveRuntimeEnv(), {
      curriculumIndex,
      aiClient: options.aiClient,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).json(result.body);
  });

  // Unknown /api/* routes MUST return 404 JSON before SPA fallback
  app.all('/api', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });
  app.all('/api/*', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  if (enableFrontend) {
    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const indexHtmlPath = path.join(distPath, 'index.html');
      app.use(
        express.static(distPath, {
          setHeaders(res, filePath) {
            const normalized = filePath.replace(/\\/g, '/');
            if (normalized.includes('/assets/')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (path.basename(normalized) === 'index.html') {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/assets/')) {
          res.status(404).type('text/plain; charset=utf-8').send('Aset tidak ditemukan.');
          return;
        }
        if (!fs.existsSync(indexHtmlPath)) {
          res
            .status(503)
            .type('text/plain; charset=utf-8')
            .send(
              'Aplikasi frontend belum dibuild (dist/index.html tidak ditemukan). Jalankan "npm run build" terlebih dahulu.'
            );
          return;
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error('[server] unhandled error:', err);
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' });
      return;
    }
    res.status(500).type('text/plain; charset=utf-8').send('Terjadi kesalahan internal pada server.');
  });

  return app;
}

// ============================================================================
// MAIN ENTRYPOINT (ONLY LISTENS WHEN RUN DIRECTLY)
// ============================================================================

function isDirectExecution(): boolean {
  if (typeof process.argv[1] !== 'string' || !process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(__filename);
  }
}

export async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || DEFAULT_PORT;
  const host = process.env.HOST || (isProd ? '0.0.0.0' : '127.0.0.1');

  const app = await createApp({ isProd, enableFrontend: true });
  app.listen(port, host, () => {
    console.log(
      `Dungeon Belajar ML & DL server running on http://${host}:${port} (${isProd ? 'production' : 'development'})`
    );
  });
}

if (isDirectExecution()) {
  startServer().catch((err) => {
    console.error('[server] failed to start:', err);
    process.exit(1);
  });
}
