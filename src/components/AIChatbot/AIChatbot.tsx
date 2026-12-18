import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { useGameStore, type ReadingFontPreference } from '../../store/useGameStore';
import { useSound } from '../../hooks/useSound';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { isFloorLoaded } from '../../game/contentLoader';
import { getLessonChunksForQuest, getLessonChunksForTopic } from '../../game/lessonEngine';
import {
  AllowedMentorStage,
  ChatTurn,
  DEFAULT_CHAT_TIMEOUT_MS,
  LearningContext,
  MentorHealthStatus,
  MentorModelMode,
  clearPersistedChatSession,
  fetchMentorHealth,
  getSuggestedQuestionsForContext,
  loadPersistedChatSession,
  resolveLearningContext,
  savePersistedChatSession,
  sendMentorMessage,
} from './chatService';
import { ChatPanel, MentorPixelSprite } from './ChatPanel';

const MENTOR_OPEN_SESSION_KEY = 'dungeon-ml-dl:mentor-panel-open:v1';
const HEALTH_CACHE_TTL_MS = 60_000;
const DOM_SYNC_THROTTLE_MS = 250;

function persistPanelOpenState(open: boolean): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    if (open) {
      window.sessionStorage.setItem(MENTOR_OPEN_SESSION_KEY, '1');
    } else {
      window.sessionStorage.removeItem(MENTOR_OPEN_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors in private browsing
  }
}

function formatTimeHHMM(): string {
  const now = new Date();
  return now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function createWelcomeMessage(ctx: LearningContext, timestamp: string): ChatTurn {
  const focusLabel = ctx.isBossChallenge
    ? `Tantangan Boss **${ctx.bossName}**`
    : ctx.topicName
    ? ctx.topicNumber
      ? `Topik #${ctx.topicNumber}: **${ctx.topicName}**`
      : `**${ctx.topicName}**`
    : ctx.phaseTitle;

  const lines = [
    `Salam Petualang! Aku adalah **AI Dungeon Mentor**, pendamping belajarmu di *Dungeon Belajar ML & DL*.`,
    '',
    `Saat ini kamu sedang berada di **Lantai ${ctx.floorNumber}** (${focusLabel}).`,
    `- Tanyakan konsep **Machine Learning / Deep Learning** atau intuisi rumus matematika`,
    `- Minta contoh kode **Python** langkah demi langkah`,
    `- Minta petunjuk (*hint*) saat menghadapi kuis atau Boss tanpa membocorkan kunci jawaban`,
  ];

  return {
    id: 'welcome-mentor',
    role: 'model',
    timestamp,
    text: lines.join('\n'),
  };
}

const RAW_STAGE_TO_ALLOWED: Record<string, AllowedMentorStage> = {
  goal: 'goal',
  scene: 'dialogue',
  dialogue: 'dialogue',
  guess: 'guess',
  steps: 'steps',
  practice: 'practice',
  formula: 'formula',
  summary: 'summary',
  finish: 'complete',
  complete: 'complete',
};

const DOM_STAGE_MAP: Array<[string, AllowedMentorStage]> = [
  ['stage-goal', 'goal'],
  ['stage-scene', 'dialogue'],
  ['stage-guess', 'guess'],
  ['stage-steps', 'steps'],
  ['stage-practice', 'practice'],
  ['stage-formula', 'formula'],
  ['stage-summary', 'summary'],
  ['stage-finish', 'complete'],
];

interface LiveLessonDomContext {
  activeStage?: AllowedMentorStage;
  activeChunkId?: string;
  isInRoomQuiz?: boolean;
}

function detectLiveLessonDomContext(): LiveLessonDomContext {
  if (typeof document === 'undefined') return {};
  try {
    const chunkHost = document.querySelector<HTMLElement>('[data-active-chunk-id]');
    let activeChunkId = chunkHost?.getAttribute('data-active-chunk-id')?.trim() || undefined;

    if (!activeChunkId) {
      const summaryEl = document.querySelector<HTMLElement>('[id^="summary-textarea-"]');
      if (summaryEl?.id) {
        activeChunkId = summaryEl.id.replace('summary-textarea-', '').trim() || undefined;
      }
    }
    if (!activeChunkId) {
      const taskEl = document.querySelector<HTMLElement>('[data-testid^="real-task-checkbox-"]');
      const rawTestId = taskEl?.getAttribute('data-testid');
      if (rawTestId) {
        activeChunkId = rawTestId.replace('real-task-checkbox-', '').trim() || undefined;
      }
    }

    let activeStage: AllowedMentorStage | undefined;
    const rawStageAttr =
      chunkHost?.getAttribute('data-active-stage') ??
      document.querySelector<HTMLElement>('[data-active-stage]')?.getAttribute('data-active-stage');
    if (rawStageAttr) {
      activeStage = RAW_STAGE_TO_ALLOWED[rawStageAttr.trim().toLowerCase()];
    }
    if (!activeStage) {
      for (const [testId, mappedStage] of DOM_STAGE_MAP) {
        if (document.querySelector(`[data-testid="${testId}"]`)) {
          activeStage = mappedStage;
          break;
        }
      }
    }

    const inQuizEl = document.querySelector('[data-in-room-quiz="true"]');
    const hasBattleModal = Boolean(
      document.querySelector('[aria-labelledby="battle-modal-title"]')
    );
    const isInRoomQuiz = inQuizEl
      ? true
      : hasBattleModal || Boolean(chunkHost)
      ? false
      : undefined;

    return { activeStage, activeChunkId, isInRoomQuiz };
  } catch {
    return {};
  }
}

function buildFreshLearningContext(domCtx: LiveLessonDomContext): LearningContext {
  const s = useGameStore.getState();
  const base = resolveLearningContext({
    currentView: s.currentView,
    activeFloorId: s.activeFloorId,
    activeNodeByFloor: s.activeNodeByFloor,
    selectedTopicId: s.selectedTopicId,
    scrollOnlyTopicId: s.scrollOnlyTopicId,
    selectedBossFloorId: s.selectedBossFloorId,
    completedRooms: s.completedRooms,
    defeatedBosses: s.defeatedBosses,
    specialization: s.specialization,
    xp: s.xp,
    quizBestScores: s.quizBestScores,
    bestScoreByTopic: s.bestScoreByTopic,
    lessonProgress: s.lessonProgress,
    towerCompleted: s.towerCompleted,
    activeChunkId: domCtx.activeChunkId ?? null,
    activeStage: domCtx.activeStage ?? null,
    isInRoomQuiz:
      typeof domCtx.isInRoomQuiz === 'boolean' ? domCtx.isInRoomQuiz : undefined,
  });

  // Enrich activeChunkId from already-cached floor lessons without triggering extra fetches
  if (!base.activeChunkId && isFloorLoaded(base.floorNumber)) {
    const chunks =
      base.isTowerView && base.towerQuestId
        ? getLessonChunksForQuest(base.towerQuestId)
        : base.topicNumber !== null
        ? getLessonChunksForTopic(base.topicNumber)
        : [];
    if (chunks.length > 0) {
      const nextChunk =
        chunks.find((c) => !s.lessonProgress[c.chunkId]?.done) || chunks[chunks.length - 1];
      return { ...base, activeChunkId: nextChunk.chunkId };
    }
  }

  return base;
}

interface OpenMentorPanelProps {
  mode: MentorModelMode;
  welcomeTimestamp: string;
  customMessages: ChatTurn[];
  health: MentorHealthStatus | null;
  isMinimized: boolean;
  readingFont: ReadingFontPreference;
  onModeChange: (mode: MentorModelMode) => void;
  onCustomMessagesChange: React.Dispatch<React.SetStateAction<ChatTurn[]>>;
  onWelcomeTimestampChange: (ts: string) => void;
  onHealthChange: React.Dispatch<React.SetStateAction<MentorHealthStatus | null>>;
  onMinimizeToggle: () => void;
  onClose: () => void;
}

/**
 * Mounted ONLY while the chat panel is open.
 * Holds navigation context selectors, throttled attributes-only DOM sync, and 60s-cached
 * health checks so closing the panel drops all observers and store subscriptions to zero.
 */
const OpenMentorPanel: React.FC<OpenMentorPanelProps> = ({
  mode,
  welcomeTimestamp,
  customMessages,
  health,
  isMinimized,
  readingFont,
  onModeChange,
  onCustomMessagesChange,
  onWelcomeTimestampChange,
  onHealthChange,
  onMinimizeToggle,
  onClose,
}) => {
  // Subscribe only to navigation slices affecting visible header/suggestions/Socratic state.
  // Heavy slices (`lessonProgress`, `quizBestScores`, `bestScoreByTopic`, `xp`) are read on
  // demand via `useGameStore.getState()` inside `buildFreshLearningContext()` and at send time.
  const currentView = useGameStore((s) => s.currentView);
  const activeFloorId = useGameStore((s) => s.activeFloorId);
  const activeNodeByFloor = useGameStore((s) => s.activeNodeByFloor);
  const selectedTopicId = useGameStore((s) => s.selectedTopicId);
  const scrollOnlyTopicId = useGameStore((s) => s.scrollOnlyTopicId);
  const selectedBossFloorId = useGameStore((s) => s.selectedBossFloorId);
  const specialization = useGameStore((s) => s.specialization);

  const { playClick } = useSound();

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [liveDomContext, setLiveDomContext] = useState<LiveLessonDomContext>(() =>
    detectLiveLessonDomContext()
  );

  const customMessagesRef = useRef<ChatTurn[]>(customMessages);
  customMessagesRef.current = customMessages;

  const healthRef = useRef<MentorHealthStatus | null>(health);
  healthRef.current = health;

  const activeRequestControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  // Sync live DOM context ([data-active-chunk-id], [data-active-stage], [data-in-room-quiz="true"])
  // ONLY while the chat panel is open:
  // 1) Immediately on panel open and on selectedTopicId/scrollOnlyTopicId/selectedBossFloorId changes
  // 2) Via a 250ms-throttled attributes-only observer (NO childList: true storm!) + single follow-up check
  // 3) Fresh again right at send time inside `sendWithBaseHistory`
  useEffect(() => {
    if (typeof document === 'undefined' || isMinimized) return;

    const syncFromDom = () => {
      const next = detectLiveLessonDomContext();
      setLiveDomContext((prev) =>
        prev.activeChunkId === next.activeChunkId &&
        prev.activeStage === next.activeStage &&
        prev.isInRoomQuiz === next.isInRoomQuiz
          ? prev
          : next
      );
    };

    syncFromDom();

    let throttleTimer: number | null = null;
    const scheduleThrottledSync = () => {
      if (throttleTimer !== null) return;
      throttleTimer = window.setTimeout(() => {
        throttleTimer = null;
        syncFromDom();
      }, DOM_SYNC_THROTTLE_MS);
    };

    // Single delayed check catches lazy-mounted BattleModal / LessonChunkPlayer without childList: true
    const settleTimer = window.setTimeout(syncFromDom, DOM_SYNC_THROTTLE_MS);

    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(scheduleThrottledSync);
      observer.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ['data-active-chunk-id', 'data-active-stage', 'data-in-room-quiz'],
      });
    }

    return () => {
      window.clearTimeout(settleTimer);
      if (throttleTimer !== null) {
        window.clearTimeout(throttleTimer);
      }
      observer?.disconnect();
    };
  }, [isMinimized, currentView, selectedTopicId, scrollOnlyTopicId, selectedBossFloorId]);

  // Fetch honest backend health ONLY when panel opens, respecting a 60-second TTL cache.
  // Never re-fetches on every `currentView` change.
  useEffect(() => {
    const lastCheckedAt = healthRef.current?.checkedAt;
    if (lastCheckedAt && Date.now() - lastCheckedAt < HEALTH_CACHE_TTL_MS) {
      return;
    }

    const controller = new AbortController();
    let active = true;
    setIsCheckingHealth(true);

    fetchMentorHealth({ signal: controller.signal })
      .then((status) => {
        if (!active) return;
        onHealthChange(status);
      })
      .catch(() => {
        // Ignore abort errors on unmount
      })
      .finally(() => {
        if (active) setIsCheckingHealth(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [onHealthChange]);

  // Abort any in-flight /api/chat request when panel unmounts
  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      activeRequestControllerRef.current?.abort();
      activeRequestControllerRef.current = null;
    };
  }, []);

  const learningContext = useMemo(
    () => buildFreshLearningContext(liveDomContext),
    [
      currentView,
      activeFloorId,
      activeNodeByFloor,
      selectedTopicId,
      scrollOnlyTopicId,
      selectedBossFloorId,
      specialization,
      liveDomContext,
    ]
  );

  const suggestedQuestions = useMemo(
    () => getSuggestedQuestionsForContext(learningContext),
    [learningContext]
  );

  const messages: ChatTurn[] = useMemo(() => {
    const welcome = createWelcomeMessage(learningContext, welcomeTimestamp);
    if (customMessages.length === 0) {
      return [welcome];
    }
    return [welcome, ...customMessages];
  }, [learningContext, welcomeTimestamp, customMessages]);

  const sendWithBaseHistory = useCallback(
    async (userText: string, baseHistory: ChatTurn[]) => {
      const trimmed = userText.trim();
      if (!trimmed) return;

      playClick();
      setError(null);
      setLastFailedPrompt(null);

      // Cancel any previous in-flight request before issuing a new one
      activeRequestControllerRef.current?.abort();
      const controller = new AbortController();
      activeRequestControllerRef.current = controller;
      const mySeq = ++requestSeqRef.current;

      const userTurn: ChatTurn = {
        id: `user-${Date.now()}-${mySeq}`,
        role: 'user',
        text: trimmed,
        timestamp: formatTimeHHMM(),
      };

      const nextMessages = [...baseHistory, userTurn];
      customMessagesRef.current = nextMessages;
      onCustomMessagesChange(nextMessages);
      setIsLoading(true);

      // Read fresh live DOM context + fresh store snapshot (including xp/lessonProgress/quizBestScores)
      // right at send time so Socratic anti-spoiler & weakestTopicIds are always 100% accurate.
      const domCtx = detectLiveLessonDomContext();
      setLiveDomContext((prev) =>
        prev.activeChunkId === domCtx.activeChunkId &&
        prev.activeStage === domCtx.activeStage &&
        prev.isInRoomQuiz === domCtx.isInRoomQuiz
          ? prev
          : domCtx
      );
      const effectiveContext = buildFreshLearningContext(domCtx);

      try {
        const result = await sendMentorMessage({
          message: trimmed,
          history: baseHistory.map((turn) => ({ role: turn.role, text: turn.text })),
          context: effectiveContext,
          mode,
          preferBrowserLocal: healthRef.current?.source === 'browser-local',
          signal: controller.signal,
          timeoutMs: DEFAULT_CHAT_TIMEOUT_MS,
        });

        // Ignore stale or cleared requests
        if (requestSeqRef.current !== mySeq) return;

        // Keep connection badge strictly truthful with live response
        if (!result.isFallback) {
          onHealthChange((prev) => ({
            ok: true,
            online: true,
            mode: 'gemini',
            source: 'server',
            models: prev?.models,
            checkedAt: Date.now(),
          }));
        } else if (result.fallbackReason === 'static_no_backend') {
          onHealthChange((prev) => ({
            ok: false,
            online: false,
            mode: 'offline',
            source: 'browser-local',
            models: prev?.models,
            checkedAt: Date.now(),
          }));
        } else if (result.fallbackReason === 'missing_api_key') {
          onHealthChange((prev) => ({
            ok: true,
            online: false,
            mode: 'offline',
            source: 'server',
            models: prev?.models,
            checkedAt: Date.now(),
          }));
        }

        const mentorTurn: ChatTurn = {
          id: `mentor-${Date.now()}-${mySeq}`,
          role: 'model',
          text: result.reply,
          timestamp: formatTimeHHMM(),
          modelUsed: result.modelUsed,
          isFallback: result.isFallback,
          fallbackReason: result.fallbackReason,
          socraticMode: result.socraticMode,
        };

        onCustomMessagesChange((prev) => {
          const updated = [...prev, mentorTurn];
          customMessagesRef.current = updated;
          return updated;
        });
      } catch (err) {
        // Silently ignore user-triggered aborts (clear chat / unmount / superseded request)
        if (requestSeqRef.current !== mySeq) return;
        if (err instanceof Error && err.name === 'AbortError') return;

        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal terhubung ke AI Dungeon Mentor. Silakan coba lagi.';
        setError(msg);
        setLastFailedPrompt(trimmed);
      } finally {
        if (requestSeqRef.current === mySeq) {
          setIsLoading(false);
          if (activeRequestControllerRef.current === controller) {
            activeRequestControllerRef.current = null;
          }
        }
      }
    },
    [mode, playClick, onCustomMessagesChange, onHealthChange]
  );

  const handleSendMessage = useCallback(
    (userText: string) => {
      void sendWithBaseHistory(userText, customMessagesRef.current);
    },
    [sendWithBaseHistory]
  );

  const handleRetryLast = useCallback(() => {
    if (!lastFailedPrompt || isLoading) return;
    const current = customMessagesRef.current;
    const trimmedBase =
      current.length > 0 && current[current.length - 1].role === 'user'
        ? current.slice(0, -1)
        : current;
    void sendWithBaseHistory(lastFailedPrompt, trimmedBase);
  }, [lastFailedPrompt, isLoading, sendWithBaseHistory]);

  const handleClearChat = useCallback(() => {
    playClick();
    requestSeqRef.current += 1;
    activeRequestControllerRef.current?.abort();
    activeRequestControllerRef.current = null;

    customMessagesRef.current = [];
    onCustomMessagesChange([]);
    onWelcomeTimestampChange(formatTimeHHMM());
    setIsLoading(false);
    setError(null);
    setLastFailedPrompt(null);
    clearPersistedChatSession();
  }, [playClick, onCustomMessagesChange, onWelcomeTimestampChange]);

  return (
    <ChatPanel
      messages={messages}
      context={learningContext}
      health={health}
      isCheckingHealth={isCheckingHealth}
      suggestedQuestions={suggestedQuestions}
      isLoading={isLoading}
      error={error}
      isMinimized={isMinimized}
      mode={mode}
      readingFont={readingFont}
      onModeChange={(nextMode) => {
        playClick();
        onModeChange(nextMode);
      }}
      onSendMessage={handleSendMessage}
      onClearChat={handleClearChat}
      onMinimizeToggle={onMinimizeToggle}
      onClose={onClose}
      onRetryLast={lastFailedPrompt ? handleRetryLast : undefined}
    />
  );
};

export interface AIChatbotProps {
  initialOpen?: boolean;
}

export const AIChatbot: React.FC<AIChatbotProps> = ({ initialOpen = false }) => {
  // Minimal selectors when closed — heavy slices are subscribed/read only inside OpenMentorPanel
  const currentView = useGameStore((s) => s.currentView);
  const readingFont = useGameStore((s) => s.readingFont);
  const isModalActive = useGameStore((s) =>
    Boolean(s.selectedTopicId || s.selectedBossFloorId || s.scrollOnlyTopicId)
  );

  const reduceMotion = useReducedMotion();
  const { playClick } = useSound();

  const initialSession = useMemo(() => loadPersistedChatSession(), []);

  const [isOpen, setIsOpen] = useState<boolean>(initialOpen);
  const [isMinimized, setIsMinimized] = useState(false);
  const [mode, setMode] = useState<MentorModelMode>(() => initialSession?.mode ?? 'general');
  const [welcomeTimestamp, setWelcomeTimestamp] = useState<string>(
    () => initialSession?.welcomeTimestamp || formatTimeHHMM()
  );
  const [customMessages, setCustomMessages] = useState<ChatTurn[]>(
    () => initialSession?.messages ?? []
  );
  const [health, setHealth] = useState<MentorHealthStatus | null>(null);

  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);

  // Sync open state to sessionStorage so AIChatbotLauncher restores open sessions on reload
  useEffect(() => {
    persistPanelOpenState(isOpen);
  }, [isOpen]);

  // Persist chat session in sessionStorage so page reloads preserve the conversation
  useEffect(() => {
    savePersistedChatSession({
      welcomeTimestamp,
      messages: customMessages,
      mode,
    });
  }, [welcomeTimestamp, customMessages, mode]);

  const handleClose = useCallback(() => {
    playClick();
    setIsOpen(false);
    window.setTimeout(() => toggleBtnRef.current?.focus(), 0);
  }, [playClick]);

  const handleMinimizeToggle = useCallback(() => {
    playClick();
    setIsMinimized((prev) => !prev);
  }, [playClick]);

  // Hide completely on TitleScreen so mentor never greets before player starts
  if (currentView === 'title') {
    return null;
  }

  const closedDotTitle = health?.online
    ? 'ONLINE · Gemini'
    : health?.source === 'browser-local'
    ? 'MODE OFFLINE · Lokal Browser'
    : 'MODE OFFLINE · Basis Kurikulum';

  return (
    <div className="fixed bottom-4 left-4 z-50 no-print flex flex-col items-start">
      <AnimatePresence mode="wait">
        {isOpen ? (
          <m.div
            key="mentor-chat-panel"
            initial={
              reduceMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.96 }
            }
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
            transition={{ duration: reduceMotion ? 0.08 : 0.18 }}
          >
            <OpenMentorPanel
              mode={mode}
              welcomeTimestamp={welcomeTimestamp}
              customMessages={customMessages}
              health={health}
              isMinimized={isMinimized}
              readingFont={readingFont}
              onModeChange={setMode}
              onCustomMessagesChange={setCustomMessages}
              onWelcomeTimestampChange={setWelcomeTimestamp}
              onHealthChange={setHealth}
              onMinimizeToggle={handleMinimizeToggle}
              onClose={handleClose}
            />
          </m.div>
        ) : (
          <m.button
            ref={toggleBtnRef}
            key="mentor-floating-btn"
            type="button"
            data-testid="ai-mentor-floating-btn"
            onClick={() => {
              playClick();
              setIsOpen(true);
              setIsMinimized(false);
            }}
            aria-label="Buka AI Dungeon Mentor (Asisten Belajar AI)"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            transition={{ duration: reduceMotion ? 0.08 : 0.18 }}
            className="pixel-btn px-3 py-2 bg-[#16112b] hover:bg-[#2b2352] border-2 border-[#38d864] text-[#f4f1ea] flex items-center gap-2.5 shadow-[0_0_14px_rgba(56,216,100,0.35)]"
          >
            <div className="relative w-8 h-8 bg-[#0d0a1a] border border-[#f5b935] flex items-center justify-center shrink-0">
              <MentorPixelSprite size={24} />
              <span
                aria-hidden="true"
                title={closedDotTitle}
                className={`absolute -top-1 -right-1 w-2.5 h-2.5 border border-[#0d0a1a] ${
                  health?.online ? 'bg-[#38d864]' : 'bg-[#f5b935]'
                }`}
              />
            </div>
            <div className={`text-left ${isModalActive ? 'hidden sm:block' : 'block'}`}>
              <div className="font-pixel text-[10px] text-[#38d864] leading-tight">
                AI MENTOR
              </div>
              <div
                className={
                  readingFont === 'comfortable'
                    ? 'font-sans text-xs font-medium text-[#f5b935] leading-tight mt-0.5'
                    : 'font-vt text-base text-[#f5b935] leading-none mt-0.5'
                }
              >
                Tanya Konsep &amp; Kode
              </div>
            </div>
          </m.button>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AIChatbot;
