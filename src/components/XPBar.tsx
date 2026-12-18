import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  getPomodoroElapsedSeconds,
  ScreenView,
  useGameStore,
} from '../store/useGameStore';
import {
  getContentCacheVersion,
  subscribeContentLoaded,
} from '../game/contentLoader';
import { getDisplayStreak, getLevelProgress, isFloorUnlocked } from '../game/formulas';
import { getLocalDateKey } from '../game/campTracker';
import { getDueReviewItems } from '../game/lessonEngine';
import { getActiveRelicEffects } from '../game/spellbookEngine';
import { AvatarSprite, PixelLockSprite } from './PixelSprites';
import { MusicHudIndicator } from './MusicControls';
import { musicManager } from '../audio/musicManager';
import { useSound } from '../hooks/useSound';
import { ALL_TOPICS } from '../data/roadmap';

export interface XPBarProps {
  onOpen3DDungeon?: () => void;
}

function getMsUntilNextLocalMidnight(): number {
  const now = new Date();
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    1,
    0
  );
  return Math.max(1_000, nextMidnight.getTime() - now.getTime());
}

/**
 * Isolated leaf component that owns the 1-second Pomodoro display interval
 * so the rest of XPBar (500+ lines of SVGs and nav items) NEVER re-renders every second!
 */
const MiniPomodoroPill: React.FC<{ onNavigateCamp: () => void }> = React.memo(
  ({ onNavigateCamp }) => {
    const pomodoro = useGameStore((s) => s.pomodoro);
    const [pomoNowMs, setPomoNowMs] = useState<number>(() => Date.now());

    useEffect(() => {
      if (pomodoro.status !== 'running') return undefined;
      setPomoNowMs(Date.now());
      const interval = window.setInterval(() => {
        setPomoNowMs(Date.now());
      }, 1000);
      return () => window.clearInterval(interval);
    }, [pomodoro.status, pomodoro.startedAt]);

    if (pomodoro.status !== 'running' && pomodoro.status !== 'paused') {
      return null;
    }

    const remainingSec = Math.max(
      0,
      pomodoro.targetMinutes * 60 - getPomodoroElapsedSeconds(pomodoro, pomoNowMs)
    );
    const label = `${String(Math.floor(remainingSec / 60)).padStart(2, '0')}:${String(
      remainingSec % 60
    ).padStart(2, '0')}`;

    return (
      <button
        type="button"
        data-testid="xpbar-pomodoro-pill"
        onClick={onNavigateCamp}
        title="Buka Timer Pomodoro di Camp Api Unggun"
        className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] whitespace-nowrap gap-1 tabular-nums ${
          pomodoro.status === 'running'
            ? 'bg-[#0a1714] text-[#38d864] border-[#38d864]'
            : 'bg-[#241b2f] text-[#f5b935] border-[#f5b935]'
        }`}
      >
        <span aria-hidden="true">
          {pomodoro.status === 'paused' ? '⏸' : pomodoro.mode === 'break' ? '☕' : '🍅'}
        </span>
        <span>{label}</span>
      </button>
    );
  }
);
MiniPomodoroPill.displayName = 'MiniPomodoroPill';

/**
 * Isolated leaf component that owns the 40fps animated XP tick-up counter
 * so XP gain animations never trigger full XPBar re-renders!
 */
const AnimatedXPDisplay: React.FC<{
  xp: number;
  level: number;
  nextLevelXP: number;
  variant: 'mobile' | 'desktop';
}> = React.memo(({ xp, level, nextLevelXP, variant }) => {
  const [displayedXP, setDisplayedXP] = useState(xp);

  useEffect(() => {
    if (displayedXP === xp) return undefined;
    const diff = xp - displayedXP;
    const step = Math.max(1, Math.ceil(Math.abs(diff) / 12));
    const timer = window.setTimeout(() => {
      if (diff > 0) {
        setDisplayedXP((prev) => Math.min(xp, prev + step));
      } else {
        setDisplayedXP(xp);
      }
    }, 25);
    return () => window.clearTimeout(timer);
  }, [xp, displayedXP]);

  if (variant === 'mobile') {
    return (
      <span className="text-[#f5b935] tabular-nums font-semibold">
        {displayedXP} / {nextLevelXP} XP
      </span>
    );
  }

  return (
    <span className="text-[#38d864] tabular-nums font-bold whitespace-nowrap">
      {displayedXP} XP (Lv.{level + 1}: {nextLevelXP} XP)
    </span>
  );
});
AnimatedXPDisplay.displayName = 'AnimatedXPDisplay';

const XPBarBase: React.FC<XPBarProps> = ({ onOpen3DDungeon }) => {
  // Re-evaluate review badge whenever lazy floor lessons finish loading
  const contentVersion = useSyncExternalStore(
    subscribeContentLoaded,
    getContentCacheVersion,
    getContentCacheVersion
  );

  const playerName = useGameStore((s) => s.playerName);
  const avatarId = useGameStore((s) => s.avatarId);
  const xp = useGameStore((s) => s.xp);
  const streak = useGameStore((s) => s.streak);
  const lastActiveDate = useGameStore((s) => s.lastActiveDate);
  const streakShield = useGameStore((s) => s.streakShield);
  const relics = useGameStore((s) => s.relics);
  const completedRooms = useGameStore((s) => s.completedRooms);
  const spellsUnlocked = useGameStore((s) => s.spellsUnlocked);
  const defeatedBosses = useGameStore((s) => s.defeatedBosses);
  const reviewQueue = useGameStore((s) => s.reviewQueue);
  const currentView = useGameStore((s) => s.currentView);
  const activeFloorId = useGameStore((s) => s.activeFloorId);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const readingFont = useGameStore((s) => s.readingFont);

  const setView = useGameStore((s) => s.setView);
  const selectFloor = useGameStore((s) => s.selectFloor);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const setReadingFont = useGameStore((s) => s.setReadingFont);

  const { playClick } = useSound();

  // Collapsible Mobile Navigation Drawer state (<768px)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Midnight Auto-Refresh via single-shot timeout + visibilitychange (zero background 30s wakeups)
  const [todayKey, setTodayKey] = useState<string>(() => getLocalDateKey());
  useEffect(() => {
    let timerId: number | undefined;
    const syncDateAndReschedule = () => {
      const latest = getLocalDateKey();
      setTodayKey((prev) => (prev !== latest ? latest : prev));
      if (timerId !== undefined) window.clearTimeout(timerId);
      timerId = window.setTimeout(syncDateAndReschedule, getMsUntilNextLocalMidnight());
    };
    timerId = window.setTimeout(syncDateAndReschedule, getMsUntilNextLocalMidnight());
    const onVis = () => {
      if (!document.hidden) syncDateAndReschedule();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Confirmation chime immediately after toggling Suara: ON
  const chimeRequestedRef = useRef(false);
  useEffect(() => {
    if (soundEnabled && chimeRequestedRef.current) {
      chimeRequestedRef.current = false;
      playClick();
    }
  }, [soundEnabled, playClick]);

  const levelInfo = getLevelProgress(xp);
  const relicEffects = useMemo(() => getActiveRelicEffects(relics), [relics]);
  const activeStreak = getDisplayStreak(streak, lastActiveDate, todayKey, {
    lastShieldUsedWeek: streakShield?.lastUsedWeek ?? null,
    relicShieldEnabled: relicEffects.streakShieldEnabled,
  });
  const towerUnlocked = isFloorUnlocked(6, defeatedBosses);

  const coreCompletedRoomsCount = useMemo(
    () => ALL_TOPICS.filter((t) => completedRooms.includes(t.id)).length,
    [completedRooms]
  );

  const coreSpellsUnlockedCount = useMemo(
    () =>
      spellsUnlocked.filter((id) => {
        const match = /^s(\d+)$/.exec(id);
        return match ? Number(match[1]) <= 28 : false;
      }).length,
    [spellsUnlocked]
  );

  const dueReviewCount = useMemo(
    () => getDueReviewItems(reviewQueue, todayKey, 10).totalDueCount,
    [reviewQueue, todayKey, contentVersion]
  );

  const handleNav = useCallback(
    (view: ScreenView) => {
      playClick();
      setView(view);
      setMobileMenuOpen(false);
    },
    [playClick, setView]
  );

  const handleNavigateCamp = useCallback(() => {
    handleNav('camp');
  }, [handleNav]);

  const handleToggleSound = () => {
    if (!soundEnabled) {
      musicManager.notifyUserInteraction(true);
      chimeRequestedRef.current = true;
    }
    toggleSound();
  };

  const handleToggleReadingFont = () => {
    playClick();
    setReadingFont(readingFont === 'comfortable' ? 'pixel' : 'comfortable');
  };

  const floorBadgeLabel =
    activeFloorId === 7
      ? 'DLC'
      : activeFloorId >= 1 && activeFloorId <= 5
      ? `L${activeFloorId}`
      : 'L1';

  const navItems: { id: ScreenView; label: string; badge?: string }[] = [
    {
      id: 'dungeon',
      label: 'Peta Dungeon',
      badge: floorBadgeLabel,
    },
    {
      id: 'grimoire',
      label: 'Grimoire & Dojo',
      badge: `${coreSpellsUnlockedCount}/28`,
    },
    {
      id: 'review',
      label: 'Ulasan Harian',
      badge: `${dueReviewCount}`,
    },
    {
      id: 'camp',
      label: 'Camp Api Unggun',
    },
    {
      id: 'tower',
      label: 'Menara Master',
      badge: towerUnlocked ? 'TERBUKA' : 'L6',
    },
    {
      id: 'dashboard',
      label: 'Karakter & Statistik',
      badge: `${coreCompletedRoomsCount}/${ALL_TOPICS.length}`,
    },
    {
      id: 'inventory',
      label: 'Inventori Relik',
    },
    {
      id: 'settings',
      label: 'Pengaturan',
    },
  ];

  return (
    <div
      role="region"
      aria-label="Status Petualang dan Navigasi Dungeon"
      className="w-full max-w-6xl mx-auto px-3 pt-2.5 pb-1.5"
    >
      <div className="pixel-box p-2.5 md:p-4">
        {/* ============================================================
            COMPACT MOBILE BAR (<768px): Stays ~60px tall with Hamburger
            ============================================================ */}
        <div className="flex items-center justify-between gap-2 md:hidden">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-10 h-10 bg-[#120d26] border-2 border-[#f5b935] flex items-center justify-center shrink-0">
              <AvatarSprite avatarId={avatarId} size={32} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-pixel text-[10px] text-[#f4f1ea] truncate">
                  {playerName}
                </span>
                <span className="font-pixel text-[10px] text-[#f5b935] bg-[#120d26] px-1.5 py-0.5 border border-[#f5b935] shrink-0">
                  Lv.{levelInfo.level}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div
                  className="flex-1 h-2.5 bg-[#0d0a1a] border border-[#5c4e99] overflow-hidden max-w-[130px]"
                  role="progressbar"
                  aria-valuenow={levelInfo.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Progres XP ringkas"
                >
                  <div
                    className="h-full xp-bar-fill"
                    style={{ width: `${levelInfo.progressPercent}%` }}
                  />
                </div>
                <span className="font-vt text-sm text-[#f5b935] tabular-nums shrink-0">
                  🔥{activeStreak}h
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <MiniPomodoroPill onNavigateCamp={handleNavigateCamp} />
            <button
              type="button"
              data-testid="mobile-nav-toggle"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              onClick={() => {
                playClick();
                setMobileMenuOpen((open) => !open);
              }}
              className="pixel-btn px-2.5 py-1.5 bg-[#16112b] text-[#f4f1ea] font-pixel text-[10px] gap-1.5 relative"
            >
              <span>{mobileMenuOpen ? '✕' : '☰'}</span>
              <span>Menu</span>
              {!mobileMenuOpen && dueReviewCount > 0 && (
                <span
                  className="w-2.5 h-2.5 bg-[#38d864] border border-[#0d0a1a] inline-block"
                  aria-label={`${dueReviewCount} ulasan jatuh tempo`}
                />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Mobile Drawer (<768px) */}
        {mobileMenuOpen && (
          <div
            id="mobile-nav-drawer"
            data-testid="mobile-nav-drawer"
            className="md:hidden mt-3 pt-3 border-t-2 border-[#3a306e] space-y-3"
          >
            {/* Full XP detail on mobile drawer */}
            <div className="bg-[#120d26] border border-[#5c4e99] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between font-vt text-base">
                <span className="text-[#38d864]">Gelar: {levelInfo.title}</span>
                <AnimatedXPDisplay
                  xp={xp}
                  level={levelInfo.level}
                  nextLevelXP={levelInfo.nextLevelXP}
                  variant="mobile"
                />
              </div>
              <div className="w-full h-3.5 bg-[#0d0a1a] border border-[#5c4e99] p-0.5 overflow-hidden">
                <div
                  className="h-full xp-bar-fill transition-[width] duration-300"
                  style={{ width: `${levelInfo.progressPercent}%` }}
                />
              </div>
            </div>

            {/* Mobile Quick Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {onOpen3DDungeon && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setMobileMenuOpen(false);
                    onOpen3DDungeon();
                  }}
                  className="pixel-btn px-2.5 py-1.5 bg-[#12263a] text-[#3ac5eb] border-[#3ac5eb] font-vt text-base whitespace-nowrap"
                >
                  ✦ Portal 3D
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setMobileMenuOpen(false);
                  selectFloor(5);
                }}
                className="pixel-btn px-2.5 py-1.5 bg-[#291324] text-[#f5b935] font-vt text-base whitespace-nowrap"
              >
                Aula Guild (F5)
              </button>
              <button
                type="button"
                onClick={handleToggleReadingFont}
                className="pixel-btn px-2.5 py-1.5 bg-[#16112b] text-[#3ac5eb] border-[#3ac5eb] font-vt text-base whitespace-nowrap"
                title="Ganti Mode Font Baca (Nyaman vs Pixel)"
              >
                Aa: {readingFont === 'comfortable' ? 'Nyaman' : 'Pixel'}
              </button>
              <MusicHudIndicator compact />
              <button
                type="button"
                onClick={handleToggleSound}
                className={`pixel-btn px-2.5 py-1.5 font-vt text-base whitespace-nowrap ${
                  soundEnabled
                    ? 'bg-[#1d8a3d] text-[#f4f1ea]'
                    : 'bg-[#16112b] text-[#c0b8dd]'
                }`}
              >
                {soundEnabled ? 'Suara: ON' : 'Suara: OFF'}
              </button>
            </div>

            {/* Mobile 2-Column Navigation Grid */}
            <nav aria-label="Menu Utama Game Mobile" className="grid grid-cols-2 gap-2">
              {navItems.map((item) => {
                const isActive = currentView === item.id;
                const isTowerItem = item.id === 'tower';
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleNav(item.id)}
                    className={`pixel-btn px-2.5 py-2 font-vt text-base justify-between gap-1 ${
                      isActive
                        ? 'bg-[#38d864] text-[#0d0a1a] font-bold border-[#f4f1ea]'
                        : 'bg-[#16112b] text-[#f4f1ea]'
                    }`}
                  >
                    <span className="flex items-center gap-1 truncate">
                      {isTowerItem && !towerUnlocked && <PixelLockSprite size={12} />}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && (
                      <span
                        className={`font-pixel text-[10px] px-1 py-0.5 shrink-0 ${
                          isActive
                            ? 'bg-[#0d0a1a] text-[#38d864]'
                            : 'bg-[#0d0a1a] text-[#f5b935]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {/* ============================================================
            DESKTOP / TABLET HEADER (>=768px)
            ============================================================ */}
        <div className="hidden md:block">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 min-w-0">
            {/* Left: Character Avatar, Name, Title & Level */}
            <div className="flex items-center gap-3 min-w-0 max-w-full">
              <div className="w-14 h-14 bg-[#120d26] border-2 border-[#f5b935] flex items-center justify-center shrink-0">
                <AvatarSprite avatarId={avatarId} size={44} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-pixel text-xs sm:text-sm text-[#f4f1ea] truncate">
                    {playerName}
                  </span>
                  <span className="font-pixel text-[10px] text-[#f5b935] bg-[#120d26] px-2 py-0.5 border border-[#f5b935] whitespace-nowrap">
                    Lv.{levelInfo.level}
                  </span>
                </div>
                <div className="font-vt text-lg sm:text-xl text-[#38d864] flex flex-wrap items-center gap-x-2">
                  <span>Gelar: {levelInfo.title}</span>
                  <span aria-hidden="true" className="text-[#5c4e99]">
                    ·
                  </span>
                  <span className="text-[#f5b935] tabular-nums">
                    Streak: {activeStreak} hari
                  </span>
                </div>
              </div>
            </div>

            {/* Center: Shimmering XP Bar */}
            <div className="flex-1 min-w-[240px] max-w-md w-full">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-vt text-base sm:text-lg mb-1">
                <span className="text-[#c0b8dd] whitespace-nowrap">EXP PETUALANG</span>
                <AnimatedXPDisplay
                  xp={xp}
                  level={levelInfo.level}
                  nextLevelXP={levelInfo.nextLevelXP}
                  variant="desktop"
                />
              </div>
              <div
                className="w-full h-6 bg-[#0d0a1a] border-2 border-[#5c4e99] p-0.5 relative overflow-hidden"
                role="progressbar"
                aria-valuenow={levelInfo.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progres XP menuju level berikutnya"
              >
                <div
                  className="h-full xp-bar-fill transition-[width] duration-300"
                  style={{ width: `${levelInfo.progressPercent}%` }}
                />
                <span className="absolute inset-0 flex items-center justify-center font-pixel text-[10px] text-[#f4f1ea] drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)] tabular-nums whitespace-nowrap">
                  {levelInfo.xpInCurrentLevel} / {levelInfo.xpNeededForNextLevel} XP ({levelInfo.progressPercent}%)
                </span>
              </div>
            </div>

            {/* Right: Pomodoro Pill + Font Baca Toggle + Portal 3D + Guild Hall + Music + Sound */}
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <MiniPomodoroPill onNavigateCamp={handleNavigateCamp} />
              {onOpen3DDungeon && (
                <button
                  type="button"
                  data-testid="open-dungeon-3d-btn"
                  onClick={() => {
                    playClick();
                    onOpen3DDungeon();
                  }}
                  className="pixel-btn px-2.5 py-1.5 bg-[#12263a] text-[#3ac5eb] border-[#3ac5eb] font-vt text-base sm:text-lg whitespace-nowrap"
                  title="Buka Portal Dimensi 3D Interaktif (Three.js)"
                >
                  ✦ Portal 3D
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  playClick();
                  selectFloor(5);
                }}
                className="pixel-btn px-2.5 py-1.5 bg-[#291324] text-[#f5b935] font-vt text-base sm:text-lg whitespace-nowrap"
                title="Buka Lantai 5: Aula Guild (Paralel Fase 2-4)"
              >
                Aula Guild (F5)
              </button>
              <button
                type="button"
                data-testid="xpbar-font-toggle"
                onClick={handleToggleReadingFont}
                aria-label={
                  readingFont === 'comfortable'
                    ? 'Beralih ke Font Baca Retro Pixel (VT323)'
                    : 'Beralih ke Font Baca Nyaman (Plus Jakarta Sans)'
                }
                title="Ganti cepat Mode Font Baca: Nyaman (Plus Jakarta Sans) vs Pixel (VT323)"
                className="pixel-btn px-2.5 py-1.5 bg-[#16112b] text-[#3ac5eb] border-[#3ac5eb] font-vt text-base sm:text-lg whitespace-nowrap"
              >
                Aa: {readingFont === 'comfortable' ? 'Nyaman' : 'Pixel'}
              </button>
              <MusicHudIndicator />
              <button
                type="button"
                onClick={handleToggleSound}
                aria-label={soundEnabled ? 'Matikan Efek Suara 8-Bit' : 'Nyalakan Efek Suara 8-Bit'}
                className={`pixel-btn px-2.5 py-1.5 font-vt text-base sm:text-lg whitespace-nowrap ${
                  soundEnabled
                    ? 'bg-[#1d8a3d] text-[#f4f1ea]'
                    : 'bg-[#16112b] text-[#c0b8dd]'
                }`}
              >
                {soundEnabled ? 'Suara: ON' : 'Suara: OFF'}
              </button>
            </div>
          </div>

          {/* Desktop Navigation Strip */}
          <nav
            aria-label="Menu Utama Game"
            className="mt-3 pt-2.5 border-t-2 border-[#3a306e] flex flex-wrap items-center gap-2"
          >
            {navItems.map((item) => {
              const isActive = currentView === item.id;
              const isTowerItem = item.id === 'tower';
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleNav(item.id)}
                  className={`pixel-btn px-3 py-1.5 font-vt text-lg sm:text-xl whitespace-nowrap gap-1.5 ${
                    isActive
                      ? 'bg-[#38d864] text-[#0d0a1a] font-bold border-[#f4f1ea]'
                      : 'bg-[#16112b] text-[#f4f1ea] hover:bg-[#2b2352]'
                  }`}
                >
                  {isTowerItem && !towerUnlocked && <PixelLockSprite size={14} />}
                  <span>{item.label.trim()}</span>
                  {item.badge && (
                    <span
                      className={`font-pixel text-[10px] px-1.5 py-0.5 ${
                        isActive
                          ? 'bg-[#0d0a1a] text-[#38d864]'
                          : 'bg-[#0d0a1a] text-[#f5b935]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
};

export const XPBar = React.memo(XPBarBase);
XPBar.displayName = 'XPBar';
