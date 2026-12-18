import React, { useEffect, useRef } from 'react';
import type { ReadingFontPreference } from '../../store/useGameStore';
import {
  ChatTurn,
  LearningContext,
  MentorHealthStatus,
  MentorModelMode,
} from './chatService';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';

interface ChatPanelProps {
  messages: ChatTurn[];
  context: LearningContext;
  health: MentorHealthStatus | null;
  isCheckingHealth: boolean;
  suggestedQuestions: string[];
  isLoading: boolean;
  error: string | null;
  isMinimized: boolean;
  mode: MentorModelMode;
  readingFont?: ReadingFontPreference;
  onModeChange: (mode: MentorModelMode) => void;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
  onMinimizeToggle: () => void;
  onClose: () => void;
  onRetryLast?: () => void;
}

const MODE_OPTIONS: Array<{ id: MentorModelMode; label: string; title: string }> = [
  { id: 'lite', label: 'Cepat', title: 'Respons cepat dan ringkas (mode lite)' },
  { id: 'general', label: 'Umum', title: 'Keseimbangan kecepatan & kedalaman (mode general)' },
  { id: 'complex', label: 'Mendalam', title: 'Penalaran mendalam untuk matematika & arsitektur (mode complex)' },
];

export const MentorPixelSprite: React.FC<{ size?: number }> = React.memo(({ size = 32 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    className="pixelated shrink-0"
    aria-hidden="true"
  >
    {/* Wizard Hat & Crystal Orb Mentor Sprite */}
    <rect x="6" y="1" width="4" height="1" fill="#f5b935" />
    <rect x="5" y="2" width="6" height="2" fill="#5c4e99" />
    <rect x="3" y="4" width="10" height="1" fill="#f5b935" />
    {/* Head / Hood */}
    <rect x="4" y="5" width="8" height="5" fill="#16112b" />
    {/* Glowing Phosphor Green Eyes */}
    <rect x="5" y="7" width="2" height="2" fill="#38d864" />
    <rect x="9" y="7" width="2" height="2" fill="#38d864" />
    {/* Robe & Rune Trim */}
    <rect x="3" y="10" width="10" height="4" fill="#2b2352" />
    <rect x="7" y="10" width="2" height="4" fill="#f5b935" />
    {/* Floating AI Rune Crystal */}
    <rect x="13" y="6" width="2" height="2" fill="#3ac5eb" />
    <rect x="1" y="6" width="2" height="2" fill="#3ac5eb" />
  </svg>
));
MentorPixelSprite.displayName = 'MentorPixelSprite';

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  context,
  health,
  isCheckingHealth,
  suggestedQuestions,
  isLoading,
  error,
  isMinimized,
  mode,
  readingFont = 'comfortable',
  onModeChange,
  onSendMessage,
  onClearChat,
  onMinimizeToggle,
  onClose,
  onRetryLast,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const isSocraticActive = context.isInRoomQuiz || context.isBossChallenge;
  const isOnline = Boolean(health?.online);
  const isBrowserLocal = !isOnline && health?.source === 'browser-local';

  useEffect(() => {
    if (!isMinimized && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [messages, isLoading, isMinimized]);

  // Close panel on Escape key without leaking to background modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    if (!isMinimized) {
      inputRef.current?.focus();
    }
  }, [isMinimized]);

  const proseSmallClass =
    readingFont === 'comfortable'
      ? 'font-sans text-xs sm:text-[13px] leading-snug'
      : 'font-vt text-base sm:text-lg leading-snug';

  const proseMediumClass =
    readingFont === 'comfortable'
      ? 'font-sans text-sm leading-relaxed'
      : 'font-vt text-lg sm:text-xl leading-snug';

  return (
    <section
      role="dialog"
      aria-label="Panel Chat AI Dungeon Mentor"
      className="pixel-box w-[calc(100vw-32px)] sm:w-[460px] max-w-[470px] max-h-[calc(100vh-32px)] flex flex-col overflow-hidden border-2 border-[#38d864]"
    >
      {/* Header Bar */}
      <div className="bg-[#120d26] border-b-2 border-[#5c4e99] p-2.5 sm:p-3 flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 bg-[#0d0a1a] border-2 border-[#f5b935] flex items-center justify-center shrink-0 mt-0.5">
            <MentorPixelSprite size={28} />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-pixel text-[10px] sm:text-[11px] text-[#f4f1ea] whitespace-nowrap">
                AI Dungeon Mentor
              </h2>
              <span className="font-mono text-[11px] font-bold text-[#f5b935] tabular-nums">
                L{context.floorNumber}
                {context.topicNumber ? ` #${context.topicNumber}` : ''}
              </span>
            </div>

            {/* Honest Live Connection Status Badge */}
            <div
              data-testid="mentor-connection-status"
              aria-live="polite"
              className="flex items-center gap-1.5"
            >
              {isCheckingHealth && !health ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#121c33] border border-[#4fd1f5] text-[#9be7ff] font-sans text-[11px] font-semibold">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#4fd1f5] inline-block"
                  />
                  Mengecek koneksi...
                </span>
              ) : isOnline ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#132924] border border-[#38d864] text-[#4ae374] font-sans text-[11px] font-semibold">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#38d864] inline-block"
                  />
                  ONLINE · Gemini
                </span>
              ) : isBrowserLocal ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#2a2010] border border-[#f5b935] text-[#f5b935] font-sans text-[11px] font-semibold">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#f5b935] inline-block"
                  />
                  MODE OFFLINE · Lokal Browser
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#2a2010] border border-[#f5b935] text-[#f5b935] font-sans text-[11px] font-semibold">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#f5b935] inline-block"
                  />
                  MODE OFFLINE · Basis Kurikulum
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons: Clear, Minimize, Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onClearChat}
            title="Bersihkan riwayat percakapan"
            aria-label="Bersihkan percakapan"
            className="pixel-btn px-2 py-1 bg-[#1f193d] text-[#f5b935] font-pixel text-[10px]"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onMinimizeToggle}
            title={isMinimized ? 'Perbesar panel chat' : 'Perkecil panel chat'}
            aria-label={isMinimized ? 'Perbesar panel chat' : 'Perkecil panel chat'}
            className="pixel-btn px-2 py-1 bg-[#1f193d] text-[#4fd1f5] font-pixel text-[10px]"
          >
            {isMinimized ? '▲' : '—'}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Tutup AI Dungeon Mentor (Esc)"
            aria-label="Tutup panel chat"
            className="pixel-btn px-2 py-1 bg-[#3b1526] text-[#ff7b89] font-pixel text-[10px]"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Body (hidden when minimized) */}
      {!isMinimized && (
        <>
          {/* Context Awareness Strip & Model Selector */}
          <div className="bg-[#16112b] border-b-2 border-[#3a306e] px-3 py-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={`min-w-0 flex-1 truncate text-[#f4f1ea] ${proseSmallClass}`}>
                <span className="text-[#f5b935] font-semibold">Konteks: </span>
                {context.isBossChallenge
                  ? `Tantangan Boss — ${context.bossName}`
                  : context.topicName || context.phaseTitle}
              </div>

              <div
                className="flex items-center gap-1 shrink-0"
                role="group"
                aria-label="Mode Penalaran AI"
              >
                {MODE_OPTIONS.map((item) => {
                  const active = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.title}
                      aria-pressed={active}
                      onClick={() => onModeChange(item.id)}
                      className={`px-2 py-1 font-sans text-[11px] font-bold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#38d864] text-[#0d0a1a] border-[#f4f1ea]'
                          : 'bg-[#0d0a1a] text-[#cbc4e6] border-[#5c4e99] hover:border-[#f5b935] hover:text-[#f4f1ea]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {context.topicScope && (
              <div className={`text-[#cbc4e6] truncate ${proseSmallClass}`}>
                Cakupan: {context.topicScope}
              </div>
            )}

            {/* Socratic Mode Anti-Spoiler Indicator */}
            {isSocraticActive && (
              <div
                data-testid="mentor-socratic-banner"
                role="status"
                className="px-2.5 py-1.5 bg-[#112438] border border-[#4fd1f5] text-[#9be7ff] font-sans text-xs font-medium leading-snug"
              >
                🛡 Mode Petunjuk Sokratis aktif — tanpa bocoran jawaban
              </div>
            )}
          </div>

          {/* Scrollable Message Thread */}
          <div
            ref={scrollContainerRef}
            className="h-[300px] sm:h-[345px] min-h-0 flex-1 overflow-y-auto p-3 space-y-3 bg-[#0d0a1a]"
          >
            {messages.map((msg) => (
              <ChatMessage key={msg.id} message={msg} readingFont={readingFont} />
            ))}

            {/* Typing / Loading Indicator */}
            {isLoading && (
              <div
                role="status"
                aria-live="polite"
                className={`p-2.5 bg-[#16112b] border-2 border-[#4fd1f5] text-[#9be7ff] ${proseMediumClass}`}
              >
                AI Dungeon Mentor sedang menyusun penjelasan...
              </div>
            )}

            {/* Error State */}
            {error && (
              <div
                role="alert"
                className="p-3 bg-[#291324] border-2 border-[#ff6b78] space-y-2"
              >
                <p className={`text-[#f4f1ea] ${proseMediumClass}`}>{error}</p>
                {onRetryLast && (
                  <button
                    type="button"
                    onClick={onRetryLast}
                    className="pixel-btn px-3 py-1.5 bg-[#b91c2c] text-[#f4f1ea] font-pixel text-[10px]"
                  >
                    Coba Lagi
                  </button>
                )}
              </div>
            )}

            {/* Suggested Contextual Questions */}
            {messages.length <= 1 ? (
              <div className="pt-2 border-t border-[#2b2352] space-y-2">
                <div className="font-pixel text-[10px] text-[#f5b935] leading-relaxed">
                  PERTANYAAN DISARANKAN:
                </div>
                <div className="flex flex-col gap-1.5">
                  {suggestedQuestions.map((qText, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={isLoading}
                      onClick={() => onSendMessage(qText)}
                      className={`text-left px-2.5 py-2 bg-[#16112b] hover:bg-[#2b2352] border border-[#5c4e99] hover:border-[#f5b935] text-[#f4f1ea] transition-colors cursor-pointer disabled:opacity-50 ${proseSmallClass}`}
                    >
                      <span aria-hidden="true" className="text-[#38d864] mr-1.5">
                        ▸
                      </span>
                      {qText}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="pt-2 border-t border-[#2b2352] flex flex-wrap gap-1.5">
                {suggestedQuestions.slice(0, 2).map((qText, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isLoading}
                    onClick={() => onSendMessage(qText)}
                    className={`text-left px-2.5 py-1.5 bg-[#16112b] hover:bg-[#2b2352] border border-[#4c3f8a] hover:border-[#f5b935] text-[#cbc4e6] hover:text-[#f4f1ea] truncate max-w-full cursor-pointer disabled:opacity-50 ${proseSmallClass}`}
                  >
                    <span aria-hidden="true" className="text-[#38d864] mr-1">
                      ▸
                    </span>
                    {qText}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Input Form */}
          <ChatInput
            onSend={onSendMessage}
            disabled={isLoading}
            readingFont={readingFont}
            isSocraticMode={isSocraticActive}
            inputRef={inputRef}
          />
        </>
      )}
    </section>
  );
};
