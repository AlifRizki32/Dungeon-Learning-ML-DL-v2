import React, { useEffect, useRef } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import {
  Floor1TopicContent,
  getTopicContent,
} from '../game/spellbookEngine';
import { getLessonChunksForTopic } from '../game/lessonEngine';
import {
  inferFloorIdFromIdentifier,
  useFloorContent,
} from '../game/contentLoader';
import { getTopicById } from '../data/roadmap';
import { useGameStore } from '../store/useGameStore';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { LessonChunkPlayer } from './LessonChunkPlayer';

export interface ScrollPanelProps {
  topicContent: Floor1TopicContent;
  topicTitle: string;
  reduceMotion: boolean;
  mode: 'battle-entry' | 'standalone';
  onReadyToFight?: () => void;
  onClose: () => void;
}

/**
 * Mounts the interactive `LessonChunkPlayer` for any topic (Floors 1–5 & DLC Floor 7),
 * subscribing to dynamic floor JSON loading via `useFloorContent(floorId)`.
 */
export const ScrollPanel: React.FC<ScrollPanelProps> = ({
  topicContent,
  topicTitle,
  reduceMotion,
  mode,
  onReadyToFight,
  onClose,
}) => {
  const effectiveReduceMotion = useReducedMotion() || reduceMotion;
  const floorId = inferFloorIdFromIdentifier(topicContent.topicId) ?? 1;
  const { loading } = useFloorContent(floorId);
  const lessonChunks = getLessonChunksForTopic(topicContent.topicId);

  if (loading && lessonChunks.length === 0) {
    return (
      <div
        data-testid="scroll-panel-loading"
        className="p-6 sm:p-8 bg-[#120d26] text-center space-y-4"
        role="status"
        aria-live="polite"
      >
        <div className="font-pixel text-xs text-[#3ac5eb]">
          ⏳ MEMUAT GULUNGAN PELAJARAN...
        </div>
        <p className="font-vt text-xl text-[#cbd5e1]">
          Menyiapkan materi interaktif untuk {topicTitle}.
        </p>
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn px-4 py-2 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]"
          >
            ✕ Tutup
          </button>
        </div>
      </div>
    );
  }

  if (lessonChunks.length > 0) {
    return (
      <LessonChunkPlayer
        topicContent={topicContent}
        topicTitle={topicTitle}
        chunks={lessonChunks}
        reduceMotion={effectiveReduceMotion}
        mode={mode}
        onReadyToFight={onReadyToFight}
        onClose={onClose}
      />
    );
  }

  // Minimal safe fallback if a topic has no lesson chunks after loading
  return (
    <div
      data-testid="scroll-panel-fallback"
      className="flex flex-col max-h-[85vh] bg-[#16112b] overflow-hidden"
    >
      <div className="p-4 border-b-4 border-[#3ac5eb] bg-[#120d26] flex items-center justify-between gap-3 shrink-0">
        <div>
          <div className="font-pixel text-[10px] text-[#3ac5eb]">
            GULUNGAN MANTRA · TOPIK #{topicContent.topicId}
          </div>
          <h2 className="font-pixel text-xs sm:text-sm text-[#f4f1ea] mt-1">
            {topicTitle} — {topicContent.spell.name}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup Gulungan"
          className="pixel-btn px-3 py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]"
        >
          ✕ TUTUP
        </button>
      </div>

      <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
        {topicContent.scroll?.paragraphs?.map((para, idx) => (
          <p key={idx} className="font-vt text-xl text-[#f4f1ea] leading-relaxed">
            {para}
          </p>
        ))}

        {topicContent.spell?.formulas?.length > 0 && (
          <div className="bg-[#0d0a1a] border-2 border-[#3ac5eb] p-3.5 space-y-2">
            <div className="font-pixel text-[10px] text-[#3ac5eb]">
              RUMUS MANTRA: {topicContent.spell.name}
            </div>
            <ul className="space-y-1.5 font-mono text-sm text-[#f4f1ea]">
              {topicContent.spell.formulas.map((f, i) => (
                <li key={i} className="bg-[#16112b] border border-[#5c4e99] px-3 py-1.5">
                  {f}
                </li>
              ))}
            </ul>
          </div>
        )}

        {topicContent.scroll?.workedExample && (
          <div className="bg-[#0a1714] border-2 border-[#38d864] p-3.5 space-y-1">
            <div className="font-pixel text-[10px] text-[#38d864]">CONTOH TERURAI</div>
            <p className="font-vt text-xl text-[#f4f1ea]">{topicContent.scroll.workedExample}</p>
          </div>
        )}
      </div>

      <div className="p-4 bg-[#120d26] border-t-2 border-[#3a306e] flex justify-end gap-3 shrink-0">
        {mode === 'battle-entry' && onReadyToFight ? (
          <button
            type="button"
            onClick={onReadyToFight}
            className="pixel-btn px-5 py-2.5 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs"
          >
            Aku siap bertarung →
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn px-4 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-xs"
          >
            Kembali ke Grimoire
          </button>
        )}
      </div>
    </div>
  );
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Standalone modal wrapper when opening a Scroll from the Grimoire ("Buka gulungan").
 * Features: proper <AnimatePresence>, useFloorContent loading state, Escape close,
 * focus trap + focus restore, body scroll-lock, and useReducedMotion().
 */
export const StandaloneScrollModal: React.FC = () => {
  const scrollOnlyTopicId = useGameStore((s) => s.scrollOnlyTopicId);
  const closeScrollViewer = useGameStore((s) => s.closeScrollViewer);
  const reduceMotion = useReducedMotion();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const floorId = scrollOnlyTopicId
    ? inferFloorIdFromIdentifier(scrollOnlyTopicId) ?? 1
    : 0;
  const { loading } = useFloorContent(floorId);

  const topicContent = scrollOnlyTopicId ? getTopicContent(scrollOnlyTopicId) : undefined;
  const roadmapTopic = scrollOnlyTopicId ? getTopicById(scrollOnlyTopicId) : undefined;

  // Body scroll-lock + focus restore + Escape close + focus trap
  useEffect(() => {
    if (!scrollOnlyTopicId) return undefined;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus first focusable element inside dialog
    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeScrollViewer();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [scrollOnlyTopicId, closeScrollViewer]);

  return (
    <AnimatePresence>
      {scrollOnlyTopicId && (
        <m.div
          key="standalone-scroll-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.08 : 0.18 }}
          onClick={closeScrollViewer}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85"
          role="dialog"
          aria-modal="true"
          aria-label={
            topicContent
              ? `Gulungan ${topicContent.spell.name}`
              : 'Memuat Gulungan Pelajaran'
          }
        >
          <m.div
            ref={dialogRef}
            tabIndex={-1}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: reduceMotion ? 0.08 : 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl pixel-box bg-[#16112b] overflow-hidden outline-none"
          >
            {topicContent ? (
              <ScrollPanel
                topicContent={topicContent}
                topicTitle={roadmapTopic?.name || `Topik ${topicContent.topicId}`}
                reduceMotion={reduceMotion}
                mode="standalone"
                onClose={closeScrollViewer}
              />
            ) : loading ? (
              <div
                data-testid="standalone-scroll-loading"
                className="p-8 bg-[#120d26] text-center space-y-4"
                role="status"
                aria-live="polite"
              >
                <div className="font-pixel text-xs text-[#3ac5eb]">
                  ⏳ MEMUAT DATA LANTAI {floorId}...
                </div>
                <p className="font-vt text-xl text-[#cbd5e1]">
                  Mengambil gulungan {roadmapTopic?.name || scrollOnlyTopicId}...
                </p>
                <button
                  type="button"
                  onClick={closeScrollViewer}
                  className="pixel-btn px-4 py-2 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]"
                >
                  ✕ Batal
                </button>
              </div>
            ) : (
              <div className="p-8 bg-[#120d26] text-center space-y-4">
                <div className="font-pixel text-xs text-[#ff6b7a]">
                  ⚠ GULUNGAN TIDAK DITEMUKAN
                </div>
                <p className="font-vt text-xl text-[#cbd5e1]">
                  Materi untuk topik &quot;{scrollOnlyTopicId}&quot; belum tersedia saat ini.
                </p>
                <button
                  type="button"
                  onClick={closeScrollViewer}
                  className="pixel-btn px-4 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-xs"
                >
                  Tutup
                </button>
              </div>
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
};
