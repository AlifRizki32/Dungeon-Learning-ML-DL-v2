import React, { Suspense, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';

const MENTOR_OPEN_SESSION_KEY = 'dungeon-ml-dl:mentor-panel-open:v1';

const createLazyAIChatbot = () => React.lazy(() => import('./AIChatbot'));
let LazyAIChatbot = createLazyAIChatbot();

function readWasPanelOpenInSession(): boolean {
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  try {
    return window.sessionStorage.getItem(MENTOR_OPEN_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markPanelOpenInSession(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(MENTOR_OPEN_SESSION_KEY, '1');
  } catch {
    // Ignore storage errors in private browsing
  }
}

function clearPanelOpenInSession(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(MENTOR_OPEN_SESSION_KEY);
  } catch {
    // Ignore storage errors in private browsing
  }
}

const LauncherMentorSprite: React.FC = () => (
  <svg
    width={24}
    height={24}
    viewBox="0 0 16 16"
    className="pixelated shrink-0"
    aria-hidden="true"
  >
    <rect x="6" y="1" width="4" height="1" fill="#f5b935" />
    <rect x="5" y="2" width="6" height="2" fill="#5c4e99" />
    <rect x="3" y="4" width="10" height="1" fill="#f5b935" />
    <rect x="4" y="5" width="8" height="5" fill="#16112b" />
    <rect x="5" y="7" width="2" height="2" fill="#38d864" />
    <rect x="9" y="7" width="2" height="2" fill="#38d864" />
    <rect x="3" y="10" width="10" height="4" fill="#2b2352" />
    <rect x="7" y="10" width="2" height="4" fill="#f5b935" />
    <rect x="13" y="6" width="2" height="2" fill="#3ac5eb" />
    <rect x="1" y="6" width="2" height="2" fill="#3ac5eb" />
  </svg>
);

const LauncherLoadingFallback: React.FC = () => (
  <div className="fixed bottom-4 left-4 z-50 no-print flex flex-col items-start">
    <div
      role="status"
      aria-live="polite"
      className="pixel-btn px-3 py-2 bg-[#16112b] border-2 border-[#38d864] text-[#f4f1ea] flex items-center gap-2.5 shadow-[0_0_14px_rgba(56,216,100,0.35)]"
    >
      <div className="relative w-8 h-8 bg-[#0d0a1a] border border-[#f5b935] flex items-center justify-center shrink-0">
        <LauncherMentorSprite />
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 w-2.5 h-2.5 border border-[#0d0a1a] bg-[#4fd1f5]"
        />
      </div>
      <div className="text-left">
        <div className="font-pixel text-[10px] text-[#38d864] leading-tight">
          AI MENTOR
        </div>
        <div className="font-sans text-xs font-medium text-[#9be7ff] leading-tight mt-0.5">
          Memuat asisten...
        </div>
      </div>
    </div>
  </div>
);

interface ChatbotChunkErrorBoundaryProps {
  onRetry: () => void;
  onDismiss: () => void;
  children: React.ReactNode;
}

interface ChatbotChunkErrorBoundaryState {
  hasError: boolean;
}

class ChatbotChunkErrorBoundary extends React.Component<
  ChatbotChunkErrorBoundaryProps,
  ChatbotChunkErrorBoundaryState
> {
  constructor(props: ChatbotChunkErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ChatbotChunkErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    clearPanelOpenInSession();
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false });
    this.props.onRetry();
  };

  private handleDismiss = (): void => {
    this.setState({ hasError: false });
    this.props.onDismiss();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="fixed bottom-4 left-4 z-50 no-print flex flex-col items-start">
          <div
            role="alert"
            className="pixel-box px-3 py-2.5 bg-[#1a1126] border-2 border-[#ff6b78] text-[#f4f1ea] flex items-center gap-2.5 shadow-[0_0_14px_rgba(255,107,120,0.3)] max-w-[320px]"
          >
            <div className="min-w-0 flex-1">
              <div className="font-pixel text-[10px] text-[#ff7b89] leading-tight">
                AI MENTOR
              </div>
              <div className="font-sans text-xs text-[#f4f1ea] leading-snug mt-0.5">
                Gagal memuat modul chat. Periksa jaringan lalu coba lagi.
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={this.handleRetry}
                className="pixel-btn px-2 py-1 bg-[#2b2352] text-[#f5b935] font-pixel text-[9px]"
              >
                Coba
              </button>
              <button
                type="button"
                onClick={this.handleDismiss}
                aria-label="Tutup pemberitahuan gagal memuat AI Mentor"
                className="pixel-btn px-2 py-1 bg-[#3b1526] text-[#ff7b89] font-pixel text-[9px]"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * Lightweight zero-dependency launcher for AI Dungeon Mentor.
 * Subscribes ONLY to `currentView` and avoids importing ChatPanel, chatService,
 * KaTeX, or framer-motion until the user explicitly opens the mentor panel
 * (or restores an already-open panel from the current session).
 */
export const AIChatbotLauncher: React.FC = () => {
  const currentView = useGameStore((s) => s.currentView);
  const [hasActivated, setHasActivated] = useState<boolean>(readWasPanelOpenInSession);
  const [initialOpen, setInitialOpen] = useState<boolean>(readWasPanelOpenInSession);
  const [retryNonce, setRetryNonce] = useState(0);

  if (currentView === 'title') {
    return null;
  }

  if (hasActivated) {
    const ActiveLazyChatbot = LazyAIChatbot;
    return (
      <ChatbotChunkErrorBoundary
        onRetry={() => {
          LazyAIChatbot = createLazyAIChatbot();
          markPanelOpenInSession();
          setInitialOpen(true);
          setRetryNonce((n) => n + 1);
        }}
        onDismiss={() => {
          LazyAIChatbot = createLazyAIChatbot();
          clearPanelOpenInSession();
          setInitialOpen(false);
          setHasActivated(false);
        }}
      >
        <Suspense fallback={<LauncherLoadingFallback />}>
          <ActiveLazyChatbot key={retryNonce} initialOpen={initialOpen} />
        </Suspense>
      </ChatbotChunkErrorBoundary>
    );
  }

  const handleOpen = () => {
    markPanelOpenInSession();
    setInitialOpen(true);
    setHasActivated(true);
  };

  return (
    <div className="fixed bottom-4 left-4 z-50 no-print flex flex-col items-start">
      <button
        type="button"
        data-testid="ai-mentor-floating-btn"
        onClick={handleOpen}
        aria-label="Buka AI Dungeon Mentor (Asisten Belajar AI)"
        className="pixel-btn px-3 py-2 bg-[#16112b] hover:bg-[#2b2352] border-2 border-[#38d864] text-[#f4f1ea] flex items-center gap-2.5 shadow-[0_0_14px_rgba(56,216,100,0.35)] transition-colors"
      >
        <div className="relative w-8 h-8 bg-[#0d0a1a] border border-[#f5b935] flex items-center justify-center shrink-0">
          <LauncherMentorSprite />
          <span
            aria-hidden="true"
            title="Klik untuk membuka AI Dungeon Mentor"
            className="absolute -top-1 -right-1 w-2.5 h-2.5 border border-[#0d0a1a] bg-[#f5b935]"
          />
        </div>
        <div className="text-left">
          <div className="font-pixel text-[10px] text-[#38d864] leading-tight">
            AI MENTOR
          </div>
          <div className="font-sans text-xs font-medium text-[#f5b935] leading-tight mt-0.5">
            Tanya Konsep &amp; Kode
          </div>
        </div>
      </button>
    </div>
  );
};

export default AIChatbotLauncher;
