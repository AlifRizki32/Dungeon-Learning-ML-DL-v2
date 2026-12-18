import React, { useEffect, useRef } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { useGameStore } from '../store/useGameStore';
import { AvatarSprite } from './PixelSprites';
import { useSound } from '../hooks/useSound';
import { useReducedMotion } from '../hooks/useReducedMotion';

const CONFETTI_PIXELS = [
  { x: -110, y: -90, color: '#f5b935' },
  { x: 110, y: -85, color: '#38d864' },
  { x: -130, y: 10, color: '#3ac5eb' },
  { x: 125, y: 15, color: '#e83b47' },
  { x: -75, y: -120, color: '#9b5de5' },
  { x: 80, y: -115, color: '#f5b935' },
  { x: -95, y: 85, color: '#38d864' },
  { x: 95, y: 90, color: '#3ac5eb' },
  { x: 0, y: -130, color: '#f4f1ea' },
  { x: -45, y: 105, color: '#f5b935' },
  { x: 50, y: 105, color: '#e83b47' },
  { x: 0, y: 120, color: '#38d864' },
];

export const LevelUpModal: React.FC = () => {
  const levelUpModal = useGameStore((s) => s.levelUpModal);
  const selectedTopicId = useGameStore((s) => s.selectedTopicId);
  const selectedBossFloorId = useGameStore((s) => s.selectedBossFloorId);
  const avatarId = useGameStore((s) => s.avatarId);
  const playerName = useGameStore((s) => s.playerName);
  const dismissLevelUpModal = useGameStore((s) => s.dismissLevelUpModal);

  const reduceMotion = useReducedMotion();
  const { playLevelUp, playClick } = useSound();

  const modalRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Queue Level Up celebration gracefully while Room/Boss victory overlays are open
  // so it never covers or interrupts Boss/Room reward screens simultaneously!
  const isBattleOverlayActive = selectedTopicId !== null || selectedBossFloorId !== null;
  const shouldShowModal = Boolean(levelUpModal?.isOpen && !isBattleOverlayActive);
  const shouldShowQueuedNotice = Boolean(levelUpModal?.isOpen && isBattleOverlayActive);

  useEffect(() => {
    if (shouldShowModal) {
      playLevelUp();
    }
  }, [shouldShowModal, playLevelUp]);

  // Body scroll-lock, focus trap, focus restore & Escape close when full modal opens
  useEffect(() => {
    if (!shouldShowModal) return undefined;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      if (!modalRef.current) return;
      const firstFocusable = modalRef.current.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        modalRef.current.focus();
      }
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        playClick();
        dismissLevelUpModal();
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) {
          e.preventDefault();
          modalRef.current.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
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
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [shouldShowModal, dismissLevelUpModal, playClick]);

  return (
    <AnimatePresence>
      {shouldShowQueuedNotice && levelUpModal && (
        <m.div
          key="levelup-queued-toast"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -16 }}
          transition={{ duration: reduceMotion ? 0.1 : 0.22 }}
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[55] pointer-events-none px-4 py-2 bg-[#120d26] border-2 border-[#f5b935] shadow-[0_4px_0_0_#070510] text-center max-w-[92vw]"
        >
          <div className="font-pixel text-[10px] text-[#f5b935]">
            ★ LEVEL UP KE LV.{levelUpModal.newLevel} ({levelUpModal.newTitle})!
          </div>
          <div className="font-vt text-base text-[#d8d3ec]">
            Perayaan Level Up akan tampil otomatis setelah kamu menutup layar ini.
          </div>
        </m.div>
      )}

      {shouldShowModal && levelUpModal && (
        <m.div
          key="levelup-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.1 : 0.22 }}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85"
          role="dialog"
          aria-modal="true"
          aria-labelledby="levelup-modal-title"
        >
          <m.div
            ref={modalRef}
            tabIndex={-1}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.84, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 8 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.28 }}
            className="w-full max-w-md pixel-box-gold p-6 text-center relative overflow-visible outline-none"
          >
            {/* Pixel Confetti Burst */}
            {!reduceMotion && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                {CONFETTI_PIXELS.map((c, idx) => (
                  <m.div
                    key={idx}
                    initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                    animate={{
                      x: c.x,
                      y: c.y,
                      opacity: [1, 1, 0],
                      scale: [1, 1.3, 0.6],
                      rotate: 90,
                    }}
                    transition={{ duration: 0.9, ease: 'easeOut' }}
                    style={{ backgroundColor: c.color }}
                    className="w-3.5 h-3.5 absolute"
                  />
                ))}
              </div>
            )}

            <div className="font-pixel text-xs text-[#38d864] mb-2">
              ★ SELAMAT PETUALANG! ★
            </div>

            <h2
              id="levelup-modal-title"
              className="font-pixel text-xl sm:text-2xl text-[#f5b935] mb-4"
            >
              LEVEL UP!
            </h2>

            <div className="w-20 h-20 mx-auto bg-[#120d26] border-2 border-[#f5b935] flex items-center justify-center mb-4">
              <AvatarSprite avatarId={avatarId} size={64} />
            </div>

            <div className="font-pixel text-sm text-[#f4f1ea] mb-2">{playerName}</div>

            <div className="bg-[#120d26] border-2 border-[#38d864] p-3 mb-4">
              <div className="font-pixel text-xs text-[#c8c0e4] tabular-nums">
                Lv.{levelUpModal.oldLevel} →{' '}
                <span className="text-[#38d864] text-sm">Lv.{levelUpModal.newLevel}</span>
              </div>
              <div className="font-vt text-2xl text-[#f5b935] mt-1">
                Gelar Baru: {levelUpModal.newTitle}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                playClick();
                dismissLevelUpModal();
              }}
              className="pixel-btn w-full py-3 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs"
            >
              LANJUTKAN PETUALANGAN
            </button>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
};
