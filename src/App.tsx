import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'framer-motion';
import { getPomodoroElapsedSeconds, useGameStore } from './store/useGameStore';
import { XPBar } from './components/XPBar';
import { TitleScreen } from './pages/TitleScreen';
import { AIChatbotLauncher } from './components/AIChatbot/AIChatbotLauncher';
import { useBackgroundMusic } from './hooks/useBackgroundMusic';
import { usePerformanceMode } from './hooks/usePerformanceMode';
import { useReducedMotion } from './hooks/useReducedMotion';
import { useSound } from './hooks/useSound';

// Activate non-render-blocking Google Fonts stylesheet cleanly (CSP-compliant, zero inline handlers)
if (typeof document !== 'undefined') {
  const fontLink = document.getElementById('google-fonts-stylesheet') as HTMLLinkElement | null;
  if (fontLink && fontLink.media === 'print') {
    const activateFonts = () => {
      if (fontLink.media !== 'all') {
        fontLink.media = 'all';
      }
    };
    if (fontLink.sheet || document.readyState === 'complete') {
      activateFonts();
    } else {
      fontLink.addEventListener('load', activateFonts, { once: true });
      window.addEventListener('load', activateFonts, { once: true });
    }
  }
}

// Code-split routes, heavy modals & 3D portal for fast initial load
const LazyDungeonMap = React.lazy(() =>
  import('./components/DungeonMap').then((mod) => ({ default: mod.DungeonMap }))
);
const LazyLevelUpModal = React.lazy(() =>
  import('./components/LevelUpModal').then((mod) => ({ default: mod.LevelUpModal }))
);
const LazyGrimoirePage = React.lazy(() =>
  import('./pages/GrimoirePage').then((mod) => ({ default: mod.GrimoirePage }))
);
const LazyReviewPage = React.lazy(() =>
  import('./pages/ReviewPage').then((mod) => ({ default: mod.ReviewPage }))
);
const LazyCampPage = React.lazy(() =>
  import('./pages/CampPage').then((mod) => ({ default: mod.CampPage }))
);
const LazyDashboardPage = React.lazy(() =>
  import('./pages/DashboardPage').then((mod) => ({ default: mod.DashboardPage }))
);
const LazyInventory = React.lazy(() =>
  import('./components/Inventory').then((mod) => ({ default: mod.Inventory }))
);
const LazyTowerPage = React.lazy(() =>
  import('./pages/TowerPage').then((mod) => ({ default: mod.TowerPage }))
);
const LazySettingsPage = React.lazy(() =>
  import('./pages/SettingsPage').then((mod) => ({ default: mod.SettingsPage }))
);
const LazyBattleModal = React.lazy(() =>
  import('./components/BattleModal').then((mod) => ({ default: mod.BattleModal }))
);
const LazyBossModal = React.lazy(() =>
  import('./components/BossModal').then((mod) => ({ default: mod.BossModal }))
);
const LazyStandaloneScrollModal = React.lazy(() =>
  import('./components/ScrollView').then((mod) => ({ default: mod.StandaloneScrollModal }))
);
const LazyDungeon3D = React.lazy(() =>
  import('./components/Dungeon3D/Dungeon3D').then((mod) => ({ default: mod.Dungeon3D }))
);

interface RetroLoaderProps {
  label?: string;
  overlay?: boolean;
  reduceMotion?: boolean;
}

const RetroLoader: React.FC<RetroLoaderProps> = ({
  label = 'Memuat area dungeon...',
  overlay = false,
  reduceMotion = false,
}) => {
  if (overlay) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-0 z-50 bg-[#080612]/80 flex items-center justify-center p-4"
      >
        <div className="pixel-box-gold px-6 py-5 text-center space-y-2 max-w-sm w-full">
          <div
            className={`font-pixel text-xs text-[#f5b935] ${
              reduceMotion ? '' : 'animate-pulse'
            }`}
          >
            ✦ MEMUAT...
          </div>
          <p className="font-vt text-lg text-[#f4f1ea]">{label}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full max-w-4xl mx-auto px-3 py-10 flex items-center justify-center"
    >
      <div className="pixel-box px-6 py-5 text-center space-y-2 max-w-md w-full">
        <div
          className={`font-pixel text-xs text-[#38d864] ${
            reduceMotion ? '' : 'animate-pulse'
          }`}
        >
          ✦ MEMBUKA RUANGAN...
        </div>
        <p className="font-vt text-xl text-[#c0b8dd]">{label}</p>
      </div>
    </div>
  );
};

interface ChunkErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string | number | null;
  overlay?: boolean;
  onCloseOverlay?: () => void;
  areaLabel?: string;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
}

/**
 * Lightweight ErrorBoundary around code-split lazy routes & modals.
 * Recovers gracefully from flaky 3G networks or mid-deploy asset hash mismatches
 * instead of blanking `#root`.
 */
class ChunkErrorBoundary extends React.Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  state: ChunkErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ChunkErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ChunkErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  private handleReloadPage = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { overlay = false, onCloseOverlay, areaLabel = 'ruangan ini' } = this.props;

    const card = (
      <div
        role="alert"
        data-testid="chunk-error-boundary"
        className="pixel-box-red px-6 py-5 text-center space-y-3 max-w-md w-full"
      >
        <div className="font-pixel text-xs text-[#f5b935]">
          ⚠ GAGAL MEMUAT {areaLabel.toUpperCase()}
        </div>
        <p className="font-vt text-xl text-[#f4f1ea] leading-snug">
          Koneksi sempat terputus atau berkas aplikasi baru saja diperbarui. Progres belajarmu
          tetap aman tersimpan di browser ini.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            data-testid="chunk-error-retry-btn"
            onClick={this.handleRetry}
            className="pixel-btn px-4 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px]"
          >
            ↻ Muat Ulang Ruangan
          </button>
          <button
            type="button"
            data-testid="chunk-error-reload-btn"
            onClick={this.handleReloadPage}
            className="pixel-btn px-4 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px]"
          >
            ⟳ Muat Ulang Halaman
          </button>
          {overlay && onCloseOverlay && (
            <button
              type="button"
              onClick={onCloseOverlay}
              className="pixel-btn px-3 py-2 bg-[#16112b] text-[#f4f1ea] font-pixel text-[10px]"
            >
              ✕ Tutup
            </button>
          )}
        </div>
      </div>
    );

    if (overlay) {
      return (
        <div className="fixed inset-0 z-50 bg-[#080612]/85 flex items-center justify-center p-4">
          {card}
        </div>
      );
    }

    return (
      <div className="w-full max-w-4xl mx-auto px-3 py-10 flex items-center justify-center">
        {card}
      </div>
    );
  }
}

export default function App() {
  const currentView = useGameStore((s) => s.currentView);
  const readingFont = useGameStore((s) => s.readingFont);
  const crtScanlines = useGameStore((s) => s.crtScanlines);
  const pomodoroStatus = useGameStore((s) => s.pomodoro.status);
  const pomodoroStartedAt = useGameStore((s) => s.pomodoro.startedAt);
  const pomodoroTargetMinutes = useGameStore((s) => s.pomodoro.targetMinutes);
  const pomodoroElapsedSeconds = useGameStore((s) => s.pomodoro.elapsedSeconds);
  const storageNotice = useGameStore((s) => s.storageNotice);
  const selectedTopicId = useGameStore((s) => s.selectedTopicId);
  const selectedBossFloorId = useGameStore((s) => s.selectedBossFloorId);
  const scrollOnlyTopicId = useGameStore((s) => s.scrollOnlyTopicId);
  const levelUpModalOpen = useGameStore((s) => Boolean(s.levelUpModal?.isOpen));

  const continueAdventure = useGameStore((s) => s.continueAdventure);
  const selectFloor = useGameStore((s) => s.selectFloor);
  const closeRoomBattle = useGameStore((s) => s.closeRoomBattle);
  const closeBossBattle = useGameStore((s) => s.closeBossBattle);
  const closeScrollViewer = useGameStore((s) => s.closeScrollViewer);
  const dismissStorageNotice = useGameStore((s) => s.dismissStorageNotice);

  const { isLowSpec } = usePerformanceMode();
  const reducedMotionPref = useReducedMotion();
  const effectiveReduceMotion = reducedMotionPref || isLowSpec;
  const { playDefeat, playLevelUp } = useSound();

  // Sync dynamic RPG chiptune background music with game state
  useBackgroundMusic();

  const [is3DDungeonOpen, setIs3DDungeonOpen] = useState(false);
  const [pomodoroToast, setPomodoroToast] = useState<string | null>(null);
  const [hasLoadedLevelUpModal, setHasLoadedLevelUpModal] = useState(false);

  const handleOpen3DDungeon = useCallback(() => {
    setIs3DDungeonOpen(true);
  }, []);

  useEffect(() => {
    if (levelUpModalOpen) {
      setHasLoadedLevelUpModal(true);
    }
  }, [levelUpModalOpen]);

  // Support ?autostart=1 to jump directly into the dungeon map
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' && currentView === 'title') {
        continueAdventure();
      }
    } catch {
      // Ignore URL parsing issues
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync game view, reading font, opt-in CRT scanlines, and performance tier to document.body.dataset
  useEffect(() => {
    document.body.dataset.state = currentView === 'title' ? 'title' : 'playing';
  }, [currentView]);

  useEffect(() => {
    document.body.dataset.readingFont = readingFont;
  }, [readingFont]);

  useEffect(() => {
    document.body.dataset.crt = String(Boolean(crtScanlines));
  }, [crtScanlines]);

  useEffect(() => {
    document.body.dataset.perfMode = isLowSpec ? 'low' : 'high';
  }, [isLowSpec]);

  // Single-shot Pomodoro completion timer + visibilitychange restore (zero 1-second polling in App!)
  useEffect(() => {
    if (pomodoroStatus !== 'running') return undefined;

    let timerId: number | undefined;

    const completeIfFinished = (): boolean => {
      const st = useGameStore.getState();
      if (st.pomodoro.status !== 'running') return true;
      const elapsedSec = getPomodoroElapsedSeconds(st.pomodoro, Date.now());
      const targetSec = Math.max(60, st.pomodoro.targetMinutes * 60);
      if (elapsedSec >= targetSec) {
        const wasBreak = st.pomodoro.mode === 'break';
        const res = st.completePomodoroSession();
        if (wasBreak) {
          playDefeat();
          setPomodoroToast('☕ Waktu istirahat Pomodoro selesai! Siap memulai sesi fokus baru.');
        } else if (res.logged) {
          if (res.bonusXPAwarded > 0) {
            playLevelUp();
            setPomodoroToast(
              `🍅 Pomodoro selesai (+${res.minutesLogged} menit)! Target mingguan tercapai — BONUS +${res.bonusXPAwarded} XP!`
            );
          } else {
            playDefeat();
            setPomodoroToast(
              `🍅 Pomodoro selesai! Sesi fokus ${res.minutesLogged} menit otomatis tercatat di Camp Api Unggun.`
            );
          }
        }
        return true;
      }
      return false;
    };

    const scheduleNext = () => {
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
        timerId = undefined;
      }
      if (completeIfFinished()) return;
      const st = useGameStore.getState();
      const targetSec = Math.max(60, st.pomodoro.targetMinutes * 60);
      const elapsedSec = getPomodoroElapsedSeconds(st.pomodoro, Date.now());
      const remainingMs = Math.max(250, (targetSec - elapsedSec) * 1000 + 150);
      timerId = window.setTimeout(scheduleNext, remainingMs);
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        scheduleNext();
      }
    };

    scheduleNext();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    pomodoroStatus,
    pomodoroStartedAt,
    pomodoroTargetMinutes,
    pomodoroElapsedSeconds,
    playDefeat,
    playLevelUp,
  ]);

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion={effectiveReduceMotion ? 'always' : 'user'}>
        <div
          className={`min-h-screen dungeon-wall-bg text-[#f4f1ea] relative ${
            effectiveReduceMotion ? 'reduce-motion' : ''
          }`}
        >
          {/* Opt-in CRT Scanlines & Vignette Overlay (visible only when body[data-crt="true"]) */}
          <div className="crt-overlay" aria-hidden="true" />

          {/* Dismissible Storage Recovery / Quota Warning Banner */}
          {storageNotice && (
            <div
              role="alert"
              data-testid="storage-notice-banner"
              className="sticky top-0 z-[70] w-full bg-[#291324] border-b-2 border-[#f5b935] px-4 py-2.5 shadow-lg"
            >
              <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="font-pixel text-[10px] text-[#f5b935] mt-1 shrink-0">
                    ⚠ PENYIMPANAN
                  </span>
                  <p className="font-vt text-lg text-[#f4f1ea] leading-snug">{storageNotice}</p>
                </div>
                <button
                  type="button"
                  data-testid="dismiss-storage-notice-btn"
                  onClick={dismissStorageNotice}
                  className="pixel-btn px-3 py-1 bg-[#120d26] text-[#f5b935] border-[#f5b935] font-pixel text-[10px] self-end sm:self-center shrink-0"
                >
                  TUTUP ✕
                </button>
              </div>
            </div>
          )}

          {/* Dismissible Global Pomodoro Completion Toast */}
          {pomodoroToast && (
            <div
              role="status"
              aria-live="polite"
              data-testid="global-pomodoro-toast"
              className="sticky top-0 z-[65] w-full bg-[#0a1714] border-b-2 border-[#38d864] px-4 py-2.5 shadow-lg"
            >
              <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="font-vt text-lg text-[#38d864]">{pomodoroToast}</span>
                <button
                  type="button"
                  onClick={() => setPomodoroToast(null)}
                  className="pixel-btn px-3 py-1 bg-[#120d26] text-[#f4f1ea] font-pixel text-[10px] self-end sm:self-center shrink-0"
                >
                  OK ✓
                </button>
              </div>
            </div>
          )}

          {currentView === 'title' ? (
            <TitleScreen />
          ) : (
            <div className="min-h-screen flex flex-col">
              <XPBar onOpen3DDungeon={handleOpen3DDungeon} />

              <AnimatePresence mode="wait">
                <m.main
                  key={currentView}
                  initial={
                    effectiveReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 8 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    effectiveReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: -6 }
                  }
                  transition={{ duration: effectiveReduceMotion ? 0.1 : 0.18 }}
                  className="flex-1 pt-2"
                >
                  <ChunkErrorBoundary resetKey={currentView} areaLabel="ruangan">
                    <React.Suspense
                      fallback={
                        <RetroLoader
                          label="Memuat ruangan & gulungan belajar..."
                          reduceMotion={effectiveReduceMotion}
                        />
                      }
                    >
                      {currentView === 'dungeon' && <LazyDungeonMap />}
                      {currentView === 'grimoire' && <LazyGrimoirePage />}
                      {currentView === 'review' && <LazyReviewPage />}
                      {currentView === 'camp' && <LazyCampPage />}
                      {currentView === 'dashboard' && <LazyDashboardPage />}
                      {currentView === 'inventory' && <LazyInventory />}
                      {currentView === 'tower' && <LazyTowerPage />}
                      {currentView === 'settings' && <LazySettingsPage />}
                    </React.Suspense>
                  </ChunkErrorBoundary>
                </m.main>
              </AnimatePresence>

              {/* Code-split Modals (mounted only when active, with ChunkErrorBoundary + RetroLoader) */}
              {selectedTopicId && (
                <ChunkErrorBoundary
                  overlay
                  resetKey={selectedTopicId}
                  onCloseOverlay={closeRoomBattle}
                  areaLabel="ruang belajar"
                >
                  <React.Suspense
                    fallback={
                      <RetroLoader
                        overlay
                        label="Membuka ruang belajar & arena pertarungan..."
                        reduceMotion={effectiveReduceMotion}
                      />
                    }
                  >
                    <LazyBattleModal />
                  </React.Suspense>
                </ChunkErrorBoundary>
              )}

              {selectedBossFloorId !== null && (
                <ChunkErrorBoundary
                  overlay
                  resetKey={selectedBossFloorId}
                  onCloseOverlay={closeBossBattle}
                  areaLabel="arena bos"
                >
                  <React.Suspense
                    fallback={
                      <RetroLoader
                        overlay
                        label="Memanggil Penjaga Lantai..."
                        reduceMotion={effectiveReduceMotion}
                      />
                    }
                  >
                    <LazyBossModal />
                  </React.Suspense>
                </ChunkErrorBoundary>
              )}

              {(levelUpModalOpen || hasLoadedLevelUpModal) && (
                <ChunkErrorBoundary
                  overlay
                  resetKey={levelUpModalOpen ? 'open' : 'closed'}
                  onCloseOverlay={() => useGameStore.getState().dismissLevelUpModal()}
                  areaLabel="perayaan level up"
                >
                  <React.Suspense fallback={null}>
                    <LazyLevelUpModal />
                  </React.Suspense>
                </ChunkErrorBoundary>
              )}

              {scrollOnlyTopicId && (
                <ChunkErrorBoundary
                  overlay
                  resetKey={scrollOnlyTopicId}
                  onCloseOverlay={closeScrollViewer}
                  areaLabel="gulungan materi"
                >
                  <React.Suspense
                    fallback={
                      <RetroLoader
                        overlay
                        label="Membuka gulungan materi..."
                        reduceMotion={effectiveReduceMotion}
                      />
                    }
                  >
                    <LazyStandaloneScrollModal />
                  </React.Suspense>
                </ChunkErrorBoundary>
              )}

              {is3DDungeonOpen && (
                <ChunkErrorBoundary
                  overlay
                  resetKey={is3DDungeonOpen ? 'open' : 'closed'}
                  onCloseOverlay={() => setIs3DDungeonOpen(false)}
                  areaLabel="portal 3D"
                >
                  <React.Suspense
                    fallback={
                      <RetroLoader
                        overlay
                        label="Membuka Portal Dimensi 3D..."
                        reduceMotion={effectiveReduceMotion}
                      />
                    }
                  >
                    <LazyDungeon3D
                      isOpen={is3DDungeonOpen}
                      onClose={() => setIs3DDungeonOpen(false)}
                      onJumpToFloor={(floorId) => {
                        selectFloor(floorId);
                        setIs3DDungeonOpen(false);
                      }}
                    />
                  </React.Suspense>
                </ChunkErrorBoundary>
              )}
            </div>
          )}

          {/* Lightweight Floating AI Dungeon Mentor Launcher (downloads full chatbot + KaTeX only on click) */}
          <AIChatbotLauncher />
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
