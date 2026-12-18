/// <reference types="vite/client" />
import { useEffect, useSyncExternalStore } from 'react';
import type { FloorLessonsFile } from './lessonEngine';
import type { Floor6ContentFile, FloorContentFile } from './spellbookEngine';

export type AnyFloorContentFile = FloorContentFile | Floor6ContentFile;

export const CORE_CONTENT_FLOOR_IDS = [1, 2, 3, 4, 5, 6] as const;
export const SUPPORTED_CONTENT_FLOOR_IDS = [1, 2, 3, 4, 5, 6, 7] as const;

const FLOOR_CONTENT_LOADERS: Record<number, () => Promise<unknown>> = {
  1: () => import('../data/floor1.content.json'),
  2: () => import('../data/floor2.content.json'),
  3: () => import('../data/floor3.content.json'),
  4: () => import('../data/floor4.content.json'),
  5: () => import('../data/floor5.content.json'),
  6: () => import('../data/floor6.content.json'),
};

const FLOOR_LESSONS_LOADERS: Record<number, () => Promise<unknown>> = {
  1: () => import('../data/lessons/floor1.lessons.json'),
  2: () => import('../data/lessons/floor2.lessons.json'),
  3: () => import('../data/lessons/floor3.lessons.json'),
  4: () => import('../data/lessons/floor4.lessons.json'),
  5: () => import('../data/lessons/floor5.lessons.json'),
  6: () => import('../data/lessons/floor6.lessons.json'),
};

// Optional DLC Floor 7 loaders: compiled by Vite's import.meta.glob (empty map if dlc.*.json
// does not exist yet; lazy chunk automatically wired once Wave 2 creates the files).
// In Node/tsx test runs, import.meta.glob is absent so catch falls back to Node dynamic import.
let viteDlcContentGlob: Record<string, () => Promise<unknown>> | null = null;
let viteDlcLessonsGlob: Record<string, () => Promise<unknown>> | null = null;
try {
  viteDlcContentGlob = import.meta.glob('../data/dlc.content.json');
  viteDlcLessonsGlob = import.meta.glob('../data/lessons/dlc.lessons.json');
} catch {
  viteDlcContentGlob = null;
  viteDlcLessonsGlob = null;
}

function unwrapJsonModule<T>(mod: unknown): T | null {
  if (!mod || typeof mod !== 'object') return null;
  const rec = mod as { default?: unknown };
  const payload = rec.default && typeof rec.default === 'object' ? rec.default : mod;
  return payload as T;
}

async function loadDlcJson<T>(kind: 'content' | 'lessons'): Promise<T | null> {
  const globMap = kind === 'content' ? viteDlcContentGlob : viteDlcLessonsGlob;
  if (globMap !== null) {
    const loader = Object.values(globMap)[0];
    if (!loader) return null;
    try {
      const mod = await loader();
      return unwrapJsonModule<T>(mod);
    } catch {
      return null;
    }
  }

  // Node / tsx runtime fallback (dynamic path hides optional file from Vite static analyzer)
  try {
    const relPath =
      kind === 'content'
        ? ['..', 'data', 'dlc.content.json'].join('/')
        : ['..', 'data', 'lessons', 'dlc.lessons.json'].join('/');
    const mod: unknown = await import(/* @vite-ignore */ relPath);
    return unwrapJsonModule<T>(mod);
  } catch {
    return null;
  }
}

const contentCache = new Map<number, AnyFloorContentFile>();
const lessonsCache = new Map<number, FloorLessonsFile>();
const contentInFlight = new Map<number, Promise<AnyFloorContentFile | null>>();
const lessonsInFlight = new Map<number, Promise<FloorLessonsFile | null>>();
const missingDlcFlags = { content: false, lessons: false };

let cacheVersion = 0;

type GeneralSubscriber = () => void;
type ContentLoadedListener = (floorId: number, data: AnyFloorContentFile) => void;
type LessonsLoadedListener = (floorId: number, data: FloorLessonsFile) => void;

const subscribers = new Set<GeneralSubscriber>();
const contentListeners = new Set<ContentLoadedListener>();
const lessonsListeners = new Set<LessonsLoadedListener>();

function emitCacheUpdate(): void {
  cacheVersion += 1;
  for (const cb of subscribers) {
    try {
      cb();
    } catch {
      // Isolate listener errors
    }
  }
}

export function subscribeContentLoaded(cb: GeneralSubscriber): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

export function onContentFloorLoaded(cb: ContentLoadedListener): () => void {
  contentListeners.add(cb);
  // Replay already-cached floors so late subscribers stay in sync
  for (const [floorId, data] of contentCache.entries()) {
    try {
      cb(floorId, data);
    } catch {
      // Ignore
    }
  }
  return () => {
    contentListeners.delete(cb);
  };
}

export function onLessonsFloorLoaded(cb: LessonsLoadedListener): () => void {
  lessonsListeners.add(cb);
  for (const [floorId, data] of lessonsCache.entries()) {
    try {
      cb(floorId, data);
    } catch {
      // Ignore
    }
  }
  return () => {
    lessonsListeners.delete(cb);
  };
}

export function getContentCacheVersion(): number {
  return cacheVersion;
}

export function getCachedFloorContent(floorId: number): AnyFloorContentFile | null {
  return contentCache.get(floorId) ?? null;
}

export function getCachedFloorLessons(floorId: number): FloorLessonsFile | null {
  return lessonsCache.get(floorId) ?? null;
}

export function isFloorContentLoaded(floorId: number): boolean {
  return contentCache.has(floorId) || (floorId === 7 && missingDlcFlags.content);
}

export function isFloorLessonsLoaded(floorId: number): boolean {
  return lessonsCache.has(floorId) || (floorId === 7 && missingDlcFlags.lessons);
}

export function isFloorLoaded(floorId: number): boolean {
  return isFloorContentLoaded(floorId) && isFloorLessonsLoaded(floorId);
}

export function areAllCoreFloorsLoaded(): boolean {
  return CORE_CONTENT_FLOOR_IDS.every((id) => isFloorLoaded(id));
}

export function inferFloorIdFromTopicNumber(topicNum: number): number | null {
  if (topicNum >= 1 && topicNum <= 6) return 1;
  if (topicNum >= 7 && topicNum <= 11) return 2;
  if (topicNum >= 12 && topicNum <= 17) return 3;
  if (topicNum >= 18 && topicNum <= 20) return 4;
  if (topicNum >= 21 && topicNum <= 28) return 5;
  if (topicNum >= 29 && topicNum <= 34) return 7;
  return null;
}

export function inferFloorIdFromIdentifier(identifier: string | number): number | null {
  if (typeof identifier === 'number' && Number.isInteger(identifier)) {
    return inferFloorIdFromTopicNumber(identifier);
  }
  const str = String(identifier || '').trim().toLowerCase();
  if (!str) return null;

  const topicMatch = /^(?:topic-)?(\d+)$/.exec(str);
  if (topicMatch) {
    return inferFloorIdFromTopicNumber(Number(topicMatch[1]));
  }

  const chunkTopicMatch = /^t(\d+)c/.exec(str);
  if (chunkTopicMatch) {
    return inferFloorIdFromTopicNumber(Number(chunkTopicMatch[1]));
  }

  if (/^(?:m|master-|tower-)\d+/.test(str)) {
    return 6;
  }

  if (/^d\d+/.test(str) || /^dlc/.test(str)) {
    return 7;
  }

  const spellMatch = /^s(\d+)$/.exec(str);
  if (spellMatch) {
    return inferFloorIdFromTopicNumber(Number(spellMatch[1]));
  }

  return null;
}

export async function ensureFloorContentLoaded(
  floorId: number
): Promise<AnyFloorContentFile | null> {
  const existing = contentCache.get(floorId);
  if (existing) return existing;

  const pending = contentInFlight.get(floorId);
  if (pending) return pending;

  if (floorId === 7) {
    if (missingDlcFlags.content) return null;
    const promise = loadDlcJson<FloorContentFile>('content').then((data) => {
      contentInFlight.delete(floorId);
      if (data) {
        contentCache.set(floorId, data);
        for (const listener of contentListeners) {
          try {
            listener(floorId, data);
          } catch {
            // Ignore
          }
        }
        emitCacheUpdate();
      } else {
        missingDlcFlags.content = true;
        emitCacheUpdate();
      }
      return data;
    });
    contentInFlight.set(floorId, promise);
    return promise;
  }

  const loader = FLOOR_CONTENT_LOADERS[floorId];
  if (!loader) return null;

  const promise = loader()
    .then((mod) => {
      contentInFlight.delete(floorId);
      const data = unwrapJsonModule<AnyFloorContentFile>(mod);
      if (data) {
        contentCache.set(floorId, data);
        for (const listener of contentListeners) {
          try {
            listener(floorId, data);
          } catch {
            // Ignore
          }
        }
        emitCacheUpdate();
      }
      return data;
    })
    .catch(() => {
      contentInFlight.delete(floorId);
      return null;
    });

  contentInFlight.set(floorId, promise);
  return promise;
}

export async function ensureFloorLessonsLoaded(
  floorId: number
): Promise<FloorLessonsFile | null> {
  const existing = lessonsCache.get(floorId);
  if (existing) return existing;

  const pending = lessonsInFlight.get(floorId);
  if (pending) return pending;

  if (floorId === 7) {
    if (missingDlcFlags.lessons) return null;
    const promise = loadDlcJson<FloorLessonsFile>('lessons').then((data) => {
      lessonsInFlight.delete(floorId);
      if (data) {
        lessonsCache.set(floorId, data);
        for (const listener of lessonsListeners) {
          try {
            listener(floorId, data);
          } catch {
            // Ignore
          }
        }
        emitCacheUpdate();
      } else {
        missingDlcFlags.lessons = true;
        emitCacheUpdate();
      }
      return data;
    });
    lessonsInFlight.set(floorId, promise);
    return promise;
  }

  const loader = FLOOR_LESSONS_LOADERS[floorId];
  if (!loader) return null;

  const promise = loader()
    .then((mod) => {
      lessonsInFlight.delete(floorId);
      const data = unwrapJsonModule<FloorLessonsFile>(mod);
      if (data) {
        lessonsCache.set(floorId, data);
        for (const listener of lessonsListeners) {
          try {
            listener(floorId, data);
          } catch {
            // Ignore
          }
        }
        emitCacheUpdate();
      }
      return data;
    })
    .catch(() => {
      lessonsInFlight.delete(floorId);
      return null;
    });

  lessonsInFlight.set(floorId, promise);
  return promise;
}

export async function ensureFloorLoaded(floorId: number): Promise<{
  content: AnyFloorContentFile | null;
  lessons: FloorLessonsFile | null;
}> {
  const [content, lessons] = await Promise.all([
    ensureFloorContentLoaded(floorId),
    ensureFloorLessonsLoaded(floorId),
  ]);
  return { content, lessons };
}

export async function ensureAllFloorsLoaded(): Promise<void> {
  await Promise.all(SUPPORTED_CONTENT_FLOOR_IDS.map((id) => ensureFloorLoaded(id)));
}

export function areAllCoreFloorContentsLoaded(): boolean {
  return CORE_CONTENT_FLOOR_IDS.every((id) => isFloorContentLoaded(id));
}

export function areAllSupportedFloorContentsLoaded(): boolean {
  return SUPPORTED_CONTENT_FLOOR_IDS.every((id) => isFloorContentLoaded(id));
}

export function normalizeFloorIdList(floorIds: readonly number[]): number[] {
  const unique = new Set<number>();
  for (const id of floorIds) {
    if (typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= 7) {
      unique.add(id);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export async function ensureAllFloorContentsLoaded(): Promise<void> {
  await Promise.all(SUPPORTED_CONTENT_FLOOR_IDS.map((id) => ensureFloorContentLoaded(id)));
}

export async function ensureFloorsContentUpToLoaded(maxFloorId: number): Promise<void> {
  const clamped = Number.isFinite(maxFloorId) ? Math.max(0, Math.min(7, Math.floor(maxFloorId))) : 0;
  if (clamped <= 0) return;
  const tasks: Promise<AnyFloorContentFile | null>[] = [];
  for (let id = 1; id <= clamped; id++) {
    tasks.push(ensureFloorContentLoaded(id));
  }
  await Promise.all(tasks);
}

export async function ensureFloorsNeededLoaded(
  floorIds: readonly number[],
  includeLessons = false
): Promise<void> {
  const uniqueIds = normalizeFloorIdList(floorIds);
  await Promise.all(
    uniqueIds.map((id) =>
      includeLessons ? ensureFloorLoaded(id) : ensureFloorContentLoaded(id)
    )
  );
}

/**
 * Triggers non-blocking background loading for a floor if not already cached.
 * Safe to call inside synchronous cache getters.
 */
export function triggerFloorPreload(floorId: number | null | undefined): void {
  if (!floorId || !Number.isInteger(floorId)) return;
  if (!isFloorLoaded(floorId)) {
    void ensureFloorLoaded(floorId);
  }
}

export interface UseFloorContentResult {
  floorId: number;
  loaded: boolean;
  loading: boolean;
  content: AnyFloorContentFile | null;
  lessons: FloorLessonsFile | null;
}

/**
 * React hook that ensures a floor's content + lesson JSON chunks are loaded
 * and triggers a re-render automatically when they arrive.
 */
export function useFloorContent(floorId: number): UseFloorContentResult {
  // Subscribe to cache version changes via useSyncExternalStore
  useSyncExternalStore(
    subscribeContentLoaded,
    getContentCacheVersion,
    getContentCacheVersion
  );

  useEffect(() => {
    if (floorId >= 1 && floorId <= 7 && !isFloorLoaded(floorId)) {
      void ensureFloorLoaded(floorId);
    }
  }, [floorId]);

  const loaded = isFloorLoaded(floorId);
  return {
    floorId,
    loaded,
    loading: !loaded && floorId >= 1 && floorId <= 7,
    content: getCachedFloorContent(floorId),
    lessons: getCachedFloorLessons(floorId),
  };
}

/**
 * React hook that loads ONLY `floor{N}.content.json` (skipping the large lesson chunks).
 * Ideal for DungeonMap and metadata-only views.
 */
export function useFloorContentOnly(floorId: number): boolean {
  useSyncExternalStore(
    subscribeContentLoaded,
    getContentCacheVersion,
    getContentCacheVersion
  );

  const isValid = Number.isInteger(floorId) && floorId >= 1 && floorId <= 7;

  useEffect(() => {
    if (isValid && !isFloorContentLoaded(floorId)) {
      void ensureFloorContentLoaded(floorId);
    }
  }, [floorId, isValid]);

  return isValid ? isFloorContentLoaded(floorId) : false;
}

/**
 * React hook that loads ONLY the 7 small content JSONs (`1..7`), skipping ~755 KB of lessons.
 * Ideal for GrimoirePage and global spell/relic indexes.
 */
export function useAllFloorContentsOnly(): boolean {
  useSyncExternalStore(
    subscribeContentLoaded,
    getContentCacheVersion,
    getContentCacheVersion
  );

  useEffect(() => {
    if (!areAllSupportedFloorContentsLoaded()) {
      void ensureAllFloorContentsLoaded();
    }
  }, []);

  return areAllSupportedFloorContentsLoaded();
}

/**
 * React hook that loads ONLY content JSONs for floors `1..maxFloorId` (skipping lessons and higher floors).
 * Ideal for BossModal (e.g., Boss Floor 1 only downloads `floor1.content.json`).
 */
export function useFloorsContentUpTo(maxFloorId: number): boolean {
  useSyncExternalStore(
    subscribeContentLoaded,
    getContentCacheVersion,
    getContentCacheVersion
  );

  const clampedMax = Number.isFinite(maxFloorId)
    ? Math.max(0, Math.min(7, Math.floor(maxFloorId)))
    : 0;

  useEffect(() => {
    if (clampedMax <= 0) return;
    for (let id = 1; id <= clampedMax; id++) {
      if (!isFloorContentLoaded(id)) {
        void ensureFloorContentLoaded(id);
      }
    }
  }, [clampedMax]);

  if (clampedMax <= 0) return true;
  for (let id = 1; id <= clampedMax; id++) {
    if (!isFloorContentLoaded(id)) return false;
  }
  return true;
}

/**
 * React hook that loads ONLY the exact unique floors referenced (optionally including lessons).
 * Uses a canonical sorted key so freshly created array props never trigger effect loops.
 */
export function useFloorsNeeded(
  floorIds: number[],
  includeLessons: boolean = false
): boolean {
  useSyncExternalStore(
    subscribeContentLoaded,
    getContentCacheVersion,
    getContentCacheVersion
  );

  const uniqueIds = normalizeFloorIdList(floorIds);
  const stableKey = uniqueIds.join(',');

  useEffect(() => {
    if (!stableKey) return;
    const ids = stableKey.split(',').map(Number);
    for (const id of ids) {
      if (includeLessons) {
        if (!isFloorLoaded(id)) {
          void ensureFloorLoaded(id);
        }
      } else if (!isFloorContentLoaded(id)) {
        void ensureFloorContentLoaded(id);
      }
    }
  }, [stableKey, includeLessons]);

  if (uniqueIds.length === 0) return true;
  return uniqueIds.every((id) =>
    includeLessons ? isFloorLoaded(id) : isFloorContentLoaded(id)
  );
}

/**
 * React hook that ensures all core floors (and optional DLC if present) are loaded.
 * Useful for global views that genuinely need both content and lessons across every floor.
 */
export function useAllContentLoaded(): boolean {
  useSyncExternalStore(
    subscribeContentLoaded,
    getContentCacheVersion,
    getContentCacheVersion
  );

  useEffect(() => {
    if (!areAllCoreFloorsLoaded()) {
      void ensureAllFloorsLoaded();
    }
  }, []);

  return areAllCoreFloorsLoaded();
}
