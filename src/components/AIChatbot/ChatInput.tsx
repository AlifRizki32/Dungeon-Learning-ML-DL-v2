import React, { useState } from 'react';
import type { ReadingFontPreference } from '../../store/useGameStore';
import { MAX_MESSAGE_CHARS } from './chatService';

interface ChatInputProps {
  onSend: (text: string) => void;
  disabled?: boolean;
  readingFont?: ReadingFontPreference;
  isSocraticMode?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  onSend,
  disabled = false,
  readingFont = 'comfortable',
  isSocraticMode = false,
  inputRef,
}) => {
  const [text, setText] = useState('');

  const submitIfValid = () => {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed.slice(0, MAX_MESSAGE_CHARS));
    setText('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitIfValid();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitIfValid();
    }
  };

  const textareaFontClass =
    readingFont === 'comfortable'
      ? 'font-sans text-sm sm:text-[15px] leading-snug'
      : 'font-vt text-lg sm:text-xl leading-snug';

  const placeholder = isSocraticMode
    ? 'Minta petunjuk bertahap (tanpa bocoran jawaban)... (Enter kirim)'
    : 'Ketik pertanyaan ML/DL, rumus, atau kode Python... (Enter kirim)';

  const showCounter = text.length >= 1600;

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t-2 border-[#5c4e99] bg-[#120d26] p-2.5 sm:p-3 space-y-1.5"
    >
      <label htmlFor="ai-dungeon-mentor-input" className="sr-only">
        Tanyakan konsep ML, DL, rumus, atau kode Python kepada AI Dungeon Mentor
      </label>
      <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          id="ai-dungeon-mentor-input"
          rows={2}
          maxLength={MAX_MESSAGE_CHARS}
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`flex-1 bg-[#0d0a1a] border-2 border-[#5c4e99] focus:border-[#38d864] px-2.5 py-2 ${textareaFontClass} text-[#f4f1ea] placeholder-[#cbc4e6]/75 focus:outline-none resize-none`}
        />
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          aria-label="Kirim pesan ke AI Dungeon Mentor"
          className="pixel-btn px-3.5 py-2.5 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px] shrink-0 h-[44px]"
        >
          Kirim
        </button>
      </div>
      {showCounter && (
        <div
          aria-live="polite"
          className={`text-right font-mono text-[11px] tabular-nums ${
            text.length >= MAX_MESSAGE_CHARS ? 'text-[#ff7b89]' : 'text-[#f5b935]'
          }`}
        >
          {text.length}/{MAX_MESSAGE_CHARS} karakter
        </div>
      )}
    </form>
  );
};
