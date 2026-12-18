import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_TOPICS_WITH_DLC,
  FLOORS,
  TOWER_FLOOR,
  getFloorById,
  getTopicById,
} from '../../data/roadmap';
import { useGameStore } from '../../store/useGameStore';
import {
  DUNGEON_3D_FLOOR_BEACONS,
  DUNGEON_3D_ZONE_LIST,
  DUNGEON_3D_ZONES,
  FLOOR_BEACON_BY_ID,
  computeDungeonProgressSnapshot,
  getDefaultZoneForFloor,
  isWebGLAvailable,
  resolveDungeon3DTier,
} from './sceneConfig';
import type {
  Dungeon3DRenderTier,
  Dungeon3DZoneId,
} from './sceneConfig';
import { createDungeonSceneManager } from './SceneManager';
import type { DungeonSceneController } from './SceneManager';

export interface Dungeon3DProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional callback triggered when the user jumps to a floor (1–7) from the 3D diorama. */
  onJumpToFloor?: (floorId: number) => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function getTierBadgeInfo(
  tier: Dungeon3DRenderTier,
  reduceMotion: boolean,
  lite2DMode: boolean
): { label: string; title: string; className: string } {
  if (lite2DMode) {
    return {
      label: '⚡ Mode Ringan 2D',
      title: 'Mode navigasi cepat 2D tanpa WebGL (0% beban GPU)',
      className: 'text-[#38d864] border-[#38d864] bg-[#10261b]',
    };
  }
  if (reduceMotion) {
    return {
      label: '⏸ Mode Hemat Statis',
      title: 'Render on-demand (0fps saat diam — hanya render ulang saat kamera digeser)',
      className: 'text-[#3ac5eb] border-[#3ac5eb] bg-[#0d1c29]',
    };
  }
  if (tier === 'software') {
    return {
      label: '⚡ Mode Ringan 18fps',
      title: 'Software WebGL terdeteksi — dibatasi 18fps, DPR 1×, tanpa bayangan/IBL',
      className: 'text-[#f5b935] border-[#f5b935] bg-[#241c0d]',
    };
  }
  if (tier === 'low') {
    return {
      label: '⚡ Mode Ringan 30fps',
      title: 'Mode hemat GPU — 30fps, DPR 1×, bayangan 512px, material ringan',
      className: 'text-[#f5b935] border-[#f5b935] bg-[#241c0d]',
    };
  }
  return {
    label: '✦ Mode 3D Penuh',
    title: 'Akselerasi GPU penuh dengan pencahayaan IBL & antialiasing',
    className: 'text-[#c7bfe3] border-[#5c4e99] bg-[#0d0a1a]',
  };
}

export const Dungeon3D: React.FC<Dungeon3DProps> = ({
  isOpen,
  onClose,
  onJumpToFloor,
}) => {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DungeonSceneController | null>(null);

  const activeFloorId = useGameStore((s) => s.activeFloorId);
  const activeNodeByFloor = useGameStore((s) => s.activeNodeByFloor);
  const selectedTopicId = useGameStore((s) => s.selectedTopicId);
  const scrollOnlyTopicId = useGameStore((s) => s.scrollOnlyTopicId);
  const selectedBossFloorId = useGameStore((s) => s.selectedBossFloorId);
  const currentView = useGameStore((s) => s.currentView);
  const completedRooms = useGameStore((s) => s.completedRooms);
  const defeatedBosses = useGameStore((s) => s.defeatedBosses);
  const completedTowerQuests = useGameStore((s) => s.completedTowerQuests);
  const towerCompleted = useGameStore((s) => s.towerCompleted);
  const relics = useGameStore((s) => s.relics);
  const specialization = useGameStore((s) => s.specialization);
  const storeReduceMotion = useGameStore((s) => s.reduceMotion);
  const performanceMode = useGameStore((s) => s.performanceMode ?? 'auto');
  const selectFloor = useGameStore((s) => s.selectFloor);
  const setView = useGameStore((s) => s.setView);

  // Combine OS prefers-reduced-motion with store reduceMotion directly (zero cross-module race)
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    try {
      const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
      setOsReducedMotion(mql.matches);
      const onChange = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    } catch {
      return undefined;
    }
  }, []);

  const effectiveReduceMotion = storeReduceMotion || osReducedMotion;

  const renderTier = useMemo<Dungeon3DRenderTier>(
    () => resolveDungeon3DTier(performanceMode),
    [performanceMode]
  );

  const [selectedZoneId, setSelectedZoneId] = useState<Dungeon3DZoneId>('overview');
  const [selectedFloorId, setSelectedFloorId] = useState<number>(activeFloorId || 1);
  const [hoveredZoneId, setHoveredZoneId] = useState<Dungeon3DZoneId | null>(null);
  const [hoveredFloorId, setHoveredFloorId] = useState<number | null>(null);
  const [isDockCollapsed, setIsDockCollapsed] = useState(false);
  const [autoRotate, setAutoRotate] = useState(
    !effectiveReduceMotion && renderTier !== 'software'
  );
  const [lite2DMode, setLite2DMode] = useState(false);
  const [webglSupported, setWebglSupported] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const selectedFloorIdRef = useRef<number>(selectedFloorId);
  selectedFloorIdRef.current = selectedFloorId;

  // Lightweight floor/topic badge derived directly from roadmap.ts (zero chatService coupling!)
  const activeBadge = useMemo(() => {
    const isTowerView =
      !selectedBossFloorId &&
      !selectedTopicId &&
      !scrollOnlyTopicId &&
      (currentView === 'tower' || activeFloorId === 6);

    if (isTowerView) {
      return {
        floorNumber: 6,
        label: specialization
          ? `Menara Master (Spesialisasi: ${specialization})`
          : TOWER_FLOOR.title,
      };
    }

    const explicitTopicId = selectedTopicId || scrollOnlyTopicId || null;
    const explicitTopic = explicitTopicId
      ? ALL_TOPICS_WITH_DLC.find((t) => t.id === explicitTopicId) ||
        getTopicById(explicitTopicId) ||
        null
      : null;

    const resolvedFloorId =
      selectedBossFloorId ||
      explicitTopic?.floorId ||
      (activeFloorId === 7 || (activeFloorId >= 1 && activeFloorId <= 5)
        ? activeFloorId
        : 1);

    const floor = getFloorById(resolvedFloorId) || FLOORS[0];
    const fallbackTopicId =
      explicitTopic?.id ||
      activeNodeByFloor?.[floor.id] ||
      floor.topics[0]?.id ||
      null;
    const activeTopic =
      explicitTopic ||
      (fallbackTopicId
        ? ALL_TOPICS_WITH_DLC.find((t) => t.id === fallbackTopicId)
        : undefined) ||
      floor.topics[0] ||
      null;

    return {
      floorNumber: floor.floorNumber,
      label: activeTopic?.name || floor.shortTitle || floor.phaseTitle,
    };
  }, [
    activeFloorId,
    activeNodeByFloor,
    currentView,
    scrollOnlyTopicId,
    selectedBossFloorId,
    selectedTopicId,
    specialization,
  ]);

  // Map ALL 6 Core Floors + Optional DLC Floor 7 to a starting 3D zone
  const effectiveFloorFor3D =
    currentView === 'tower'
      ? 6
      : activeFloorId >= 1 && activeFloorId <= 7
      ? activeFloorId
      : 1;

  const defaultZoneForFloor = useMemo<Dungeon3DZoneId>(
    () => getDefaultZoneForFloor(effectiveFloorFor3D),
    [effectiveFloorFor3D]
  );

  const progressSnapshot = useMemo(
    () =>
      computeDungeonProgressSnapshot({
        activeFloorId: effectiveFloorFor3D,
        completedRooms,
        defeatedBosses,
        relics,
        completedTowerQuests,
        towerCompleted,
      }),
    [
      effectiveFloorFor3D,
      completedRooms,
      defeatedBosses,
      relics,
      completedTowerQuests,
      towerCompleted,
    ]
  );

  const progressSnapshotRef = useRef(progressSnapshot);
  progressSnapshotRef.current = progressSnapshot;

  const handleJumpToFloor = useCallback(
    (floorId: number) => {
      if (onJumpToFloor) {
        onJumpToFloor(floorId);
        return;
      }
      if (floorId === 6) {
        setView('tower');
      } else {
        selectFloor(floorId);
        setView('dungeon');
      }
      onClose();
    },
    [onJumpToFloor, onClose, selectFloor, setView]
  );

  const handleJumpToFloorRef = useRef(handleJumpToFloor);
  handleJumpToFloorRef.current = handleJumpToFloor;

  // Mount & manage Three.js WebGL scene with cached capability probe + tier budget + lite 2D bypass
  useEffect(() => {
    if (!isOpen) return;

    const supported = isWebGLAvailable();
    setWebglSupported(supported);
    setWebglError(null);
    setContextLost(false);
    setSelectedZoneId(defaultZoneForFloor);
    setSelectedFloorId(effectiveFloorFor3D);
    setAutoRotate(!effectiveReduceMotion && renderTier !== 'software');

    if (lite2DMode || !supported || !canvasContainerRef.current) return;

    let controller: DungeonSceneController | null = null;
    try {
      controller = createDungeonSceneManager({
        container: canvasContainerRef.current,
        initialZone: defaultZoneForFloor,
        initialProgress: progressSnapshotRef.current,
        reduceMotion: effectiveReduceMotion,
        tier: renderTier,
        onSelectZone: (zoneId) => {
          setSelectedZoneId(zoneId);
        },
        onHoverZone: (zoneId) => {
          setHoveredZoneId(zoneId);
        },
        onSelectFloor: (floorId, fromBeacon) => {
          // Clicking an already-focused 3D floor beacon jumps straight to that floor
          if (fromBeacon && selectedFloorIdRef.current === floorId && onJumpToFloor) {
            handleJumpToFloorRef.current(floorId);
            return;
          }
          setSelectedFloorId(floorId);
        },
        onHoverFloor: (floorId) => {
          setHoveredFloorId(floorId);
        },
        onContextLost: () => {
          setContextLost(true);
        },
        onContextRestored: () => {
          setContextLost(false);
          setWebglError(null);
        },
      });
      controllerRef.current = controller;
    } catch {
      setWebglError(
        'Terjadi kendala saat menginisialisasi kanvas 3D WebGL di peramban Anda.'
      );
      controllerRef.current = null;
      return;
    }

    return () => {
      controller?.dispose();
      controllerRef.current = null;
    };
  }, [
    isOpen,
    lite2DMode,
    renderTier,
    defaultZoneForFloor,
    effectiveFloorFor3D,
    retryToken,
  ]);

  // Live-sync progress updates to 3D beacons & orbiting relics without re-creating WebGL
  useEffect(() => {
    if (!isOpen || lite2DMode) return;
    controllerRef.current?.updateProgress(progressSnapshot);
  }, [isOpen, lite2DMode, progressSnapshot]);

  // Live-sync combined OS + store reduceMotion preference
  useEffect(() => {
    controllerRef.current?.setReduceMotion(effectiveReduceMotion);
    if (effectiveReduceMotion) {
      setAutoRotate(false);
    }
  }, [effectiveReduceMotion]);

  // Focus management, body scroll lock, Escape close, Tab trap, and safe H shortcut
  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus close button or modal container for keyboard accessibility
    const focusTimer = window.setTimeout(() => {
      if (closeBtnRef.current) {
        closeBtnRef.current.focus();
      } else {
        modalRef.current?.focus();
      }
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      const targetEditable =
        isEditableElement(e.target) || isEditableElement(document.activeElement);

      if (e.key === 'Escape') {
        // Don't hijack Escape if user is actively typing in an external overlay input
        if (
          targetEditable &&
          modalRef.current &&
          document.activeElement instanceof Node &&
          !modalRef.current.contains(document.activeElement)
        ) {
          return;
        }
        e.preventDefault();
        onClose();
        return;
      }

      // Fix global H shortcut: ignore when typing inside INPUT, TEXTAREA, SELECT, or contentEditable
      if (
        (e.key === 'h' || e.key === 'H') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !targetEditable
      ) {
        e.preventDefault();
        setIsDockCollapsed((prev) => !prev);
        return;
      }

      // Basic focus trap inside 3D modal
      if (e.key === 'Tab' && modalRef.current) {
        // Allow tabbing freely if user has opened an external floating widget (e.g. AI Chatbot)
        if (
          document.activeElement instanceof Node &&
          !modalRef.current.contains(document.activeElement) &&
          document.activeElement !== document.body
        ) {
          return;
        }
        const focusable = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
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
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeZone = DUNGEON_3D_ZONES[selectedZoneId] || DUNGEON_3D_ZONES.overview;
  const hoveredZone = hoveredZoneId ? DUNGEON_3D_ZONES[hoveredZoneId] : null;
  const hoveredFloorCfg = hoveredFloorId ? FLOOR_BEACON_BY_ID[hoveredFloorId] : null;
  const selectedFloorInfo =
    progressSnapshot.floors.find((f) => f.floorId === selectedFloorId) ||
    progressSnapshot.floors[0];
  const selectedFloorCfg =
    FLOOR_BEACON_BY_ID[selectedFloorId] || DUNGEON_3D_FLOOR_BEACONS[0];

  const handleSelectZone = (zoneId: Dungeon3DZoneId) => {
    setSelectedZoneId(zoneId);
    const zone = DUNGEON_3D_ZONES[zoneId];
    if (zone?.primaryFloorId) {
      setSelectedFloorId(zone.primaryFloorId);
    }
    controllerRef.current?.focusZone(zoneId);
  };

  const handleSelectFloorBeacon = (floorId: number) => {
    const cfg = FLOOR_BEACON_BY_ID[floorId];
    if (selectedFloorId === floorId) {
      handleJumpToFloor(floorId);
      return;
    }
    setSelectedFloorId(floorId);
    if (cfg) {
      setSelectedZoneId(cfg.zoneId);
    }
    controllerRef.current?.focusFloor(floorId);
  };

  const handleResetCamera = () => {
    setSelectedZoneId('overview');
    controllerRef.current?.resetCamera();
  };

  const handleToggleAutoRotate = () => {
    if (effectiveReduceMotion) return;
    const next = !autoRotate;
    setAutoRotate(next);
    controllerRef.current?.setAutoRotate(next);
  };

  const showFallback = !webglSupported || Boolean(webglError);
  const showLite2D = lite2DMode && !showFallback;
  const tierBadge = getTierBadgeInfo(renderTier, effectiveReduceMotion, showLite2D);

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Portal Dimensi 3D Dungeon Belajar ML & DL"
      data-testid="dungeon-3d-modal"
      data-render-tier={showLite2D ? 'lite-2d' : renderTier}
      className="fixed inset-0 z-50 bg-[#0d0a1a] overflow-hidden select-none no-print outline-none"
    >
      {/* Dedicated Three.js Canvas Mount Container, Lite 2D Portal, or WebGL Fallback */}
      {showLite2D ? (
        <div
          data-testid="dungeon-3d-lite-2d"
          className="w-full h-full flex items-center justify-center p-4 sm:p-6 pt-20 overflow-y-auto"
        >
          <div className="pixel-box-gold max-w-3xl w-full p-5 sm:p-6 bg-[#16112b] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b2352] pb-3">
              <div>
                <h2 className="font-pixel text-xs sm:text-sm text-[#38d864]">
                  ⚡ MODE RINGAN 2D (TANPA WEBGL)
                </h2>
                <p className="font-vt text-lg sm:text-xl text-[#c7bfe3] mt-0.5">
                  0% beban GPU — pilih langsung salah satu dari 7 lantai Dungeon ML &amp; DL.
                </p>
              </div>
              <span className="font-vt text-base text-[#f5b935] bg-[#0d0a1a] px-2.5 py-1 border border-[#5c4e99]">
                ✦ {progressSnapshot.relicIds.length} Relik ·{' '}
                {Math.round(progressSnapshot.overallRatio * 100)}% Progres Inti
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-left">
              {progressSnapshot.floors.map((floor) => {
                const cfg = FLOOR_BEACON_BY_ID[floor.floorId];
                return (
                  <button
                    key={floor.floorId}
                    type="button"
                    data-testid={`lite-2d-floor-btn-${floor.floorId}`}
                    onClick={() => handleJumpToFloor(floor.floorId)}
                    className={`p-3 border-2 text-left transition-colors cursor-pointer ${
                      floor.isCleared
                        ? 'bg-[#2a2110] border-[#f5b935] text-[#f5b935] hover:bg-[#362a14]'
                        : floor.isActive
                        ? 'bg-[#1a2c24] border-[#38d864] text-[#f4f1ea] hover:bg-[#223a2f]'
                        : 'bg-[#0d0a1a] border-[#3a306e] text-[#c7bfe3] hover:border-[#7b6fa6] hover:bg-[#16112b]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-pixel text-[10px]">
                        {floor.shortLabel} {floor.isCleared ? '★' : ''}
                      </span>
                      <span className="font-vt text-sm tabular-nums text-[#3ac5eb]">
                        {floor.completedCount}/{floor.totalCount}{' '}
                        {floor.floorId === 6 ? 'quest' : 'ruang'}
                      </span>
                    </div>
                    <div className="font-vt text-lg text-[#f4f1ea] leading-tight mt-1">
                      {cfg?.title || floor.title}
                    </div>
                    {cfg?.subtitle && (
                      <div className="font-vt text-sm text-[#9c91c4] leading-snug mt-0.5">
                        {cfg.subtitle}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2 border-t border-[#2b2352]">
              <button
                type="button"
                data-testid="enable-3d-from-lite-btn"
                onClick={() => setLite2DMode(false)}
                className="pixel-btn px-4 py-2 bg-[#3ac5eb] text-[#0d0a1a] font-pixel text-xs"
              >
                AKTIFKAN DIORAMA 3D WEBGL
              </button>
              <button
                type="button"
                onClick={onClose}
                className="pixel-btn px-4 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs"
              >
                KEMBALI KE PETA DUNGEON 2D
              </button>
            </div>
          </div>
        </div>
      ) : !showFallback ? (
        <div
          ref={canvasContainerRef}
          data-testid="dungeon-3d-canvas-container"
          className="w-full h-full"
        />
      ) : (
        <div
          data-testid="dungeon-3d-fallback"
          className="w-full h-full flex items-center justify-center p-6 overflow-y-auto"
        >
          <div className="pixel-box-gold max-w-2xl w-full p-6 bg-[#16112b] text-center space-y-4">
            <h2 className="font-pixel text-sm text-[#f5b935]">
              {webglError
                ? 'KENDALA KANVAS 3D WEBGL'
                : 'MODE 3D TIDAK TERSEDIA DI PERANGKAT INI'}
            </h2>
            <p className="font-vt text-xl text-[#f4f1ea]">
              {webglError ||
                'Peramban atau kartu grafis Anda belum mengaktifkan akselerasi WebGL.'}{' '}
              Seluruh progres petualangan 2D Dungeon Belajar ML &amp; DL Anda tetap
              aman dan dapat dimainkan sepenuhnya.
            </p>

            {/* Progress summary remains navigable even without WebGL */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-left pt-2">
              {progressSnapshot.floors.map((floor) => (
                <button
                  key={floor.floorId}
                  type="button"
                  onClick={() => handleJumpToFloor(floor.floorId)}
                  className={`p-2 border font-vt text-base transition-colors ${
                    floor.isCleared
                      ? 'bg-[#2a2110] border-[#f5b935] text-[#f5b935]'
                      : floor.isActive
                      ? 'bg-[#1a2c24] border-[#38d864] text-[#f4f1ea]'
                      : 'bg-[#0d0a1a] border-[#3a306e] text-[#c7bfe3] hover:border-[#7b6fa6]'
                  }`}
                >
                  <div className="font-pixel text-[10px]">
                    {floor.shortLabel} {floor.isCleared ? '★' : ''}
                  </div>
                  <div className="text-sm">
                    {floor.completedCount}/{floor.totalCount} ruang
                  </div>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {webglError && (
                <button
                  type="button"
                  data-testid="retry-3d-btn"
                  onClick={() => {
                    setWebglError(null);
                    setRetryToken((n) => n + 1);
                  }}
                  className="pixel-btn px-4 py-2 bg-[#3ac5eb] text-[#0d0a1a] font-pixel text-xs"
                >
                  COBA MUAT ULANG 3D
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="pixel-btn px-4 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs"
              >
                KEMBALI KE PETA DUNGEON 2D
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WebGL Context Lost Overlay */}
      {contextLost && !showFallback && !showLite2D && (
        <div
          role="alert"
          data-testid="dungeon-3d-context-lost"
          className="absolute inset-0 z-20 flex items-center justify-center bg-[#0d0a1a]/90 p-6"
        >
          <div className="pixel-box-gold max-w-md p-5 bg-[#16112b] text-center space-y-3">
            <h2 className="font-pixel text-xs text-[#f5b935]">
              KONTEKS GRAFIS 3D TERJEDA
            </h2>
            <p className="font-vt text-xl text-[#f4f1ea]">
              Sistem grafis perangkat sedang memulihkan konteks WebGL. Progres belajarmu
              100% aman.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setRetryToken((n) => n + 1)}
                className="pixel-btn px-3 py-2 bg-[#3ac5eb] text-[#0d0a1a] font-pixel text-[10px]"
              >
                MUAT ULANG 3D
              </button>
              <button
                type="button"
                onClick={() => setLite2DMode(true)}
                className="pixel-btn px-3 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px]"
              >
                MODE RINGAN 2D
              </button>
              <button
                type="button"
                onClick={onClose}
                className="pixel-btn px-3 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px]"
              >
                KEMBALI KE 2D
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top HUD Bar (Solid dark pixel-art bar, no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 p-2.5 sm:p-3.5 flex flex-wrap items-start justify-between gap-2">
        {/* Left: Title, Active Zone Card & Live Floor Progress (hidden in Lite 2D card view) */}
        {!showLite2D ? (
          <div className="pointer-events-auto max-w-md bg-[#120d26] border-2 border-[#f5b935] p-2.5 sm:p-3 shadow-[4px_4px_0_#05030a]">
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
              <span className="font-pixel text-[10px] text-[#f5b935] tracking-wider">
                ✦ {activeZone.badge}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-testid="dungeon-3d-tier-badge"
                  title={tierBadge.title}
                  className={`font-vt text-xs sm:text-sm px-2 py-0.5 border ${tierBadge.className}`}
                >
                  {tierBadge.label}
                </span>
                <span
                  data-testid="dungeon-3d-relic-count"
                  className="font-vt text-sm sm:text-base text-[#f5b935] bg-[#0d0a1a] px-2 py-0.5 border border-[#5c4e99]"
                  title="Relik yang terkumpul muncul mengorbit di sekitar Portal Inti"
                >
                  ✦ {progressSnapshot.relicIds.length} Relik
                </span>
                <span className="font-vt text-sm sm:text-base text-[#38d864] bg-[#0d0a1a] px-2 py-0.5 border border-[#3a306e]">
                  L{activeBadge.floorNumber}: {activeBadge.label}
                </span>
              </div>
            </div>
            <h2
              data-testid="dungeon-3d-zone-title"
              className="font-pixel text-[11px] sm:text-xs text-[#f4f1ea] leading-snug"
            >
              {activeZone.title}
            </h2>
            <p className="font-vt text-base sm:text-lg text-[#3ac5eb] leading-tight mt-0.5">
              {activeZone.subtitle}
            </p>
            <p className="font-vt text-sm sm:text-base text-[#d9d2f0] leading-snug mt-1.5">
              {activeZone.description}
            </p>

            {/* Selected Floor Progress & Direct Navigation CTA */}
            {selectedFloorInfo && selectedFloorCfg && (
              <div className="mt-2 pt-2 border-t border-[#2b2352] flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-pixel text-[10px] text-[#f5b935] truncate">
                    {selectedFloorCfg.title}
                  </div>
                  <div className="font-vt text-sm text-[#c7bfe3]">
                    Progres:{' '}
                    <strong className="text-[#f4f1ea]">
                      {selectedFloorInfo.completedCount}/{selectedFloorInfo.totalCount}
                    </strong>{' '}
                    {selectedFloorInfo.floorId === 6 ? 'quest' : 'ruang'} ·{' '}
                    {selectedFloorInfo.isCleared ? (
                      <span className="text-[#f5b935]">★ Ditaklukkan</span>
                    ) : selectedFloorInfo.completedCount > 0 ? (
                      <span className="text-[#38d864]">Sedang Dijelajahi</span>
                    ) : (
                      <span>Belum Dimulai</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="jump-to-floor-btn"
                  onClick={() => handleJumpToFloor(selectedFloorInfo.floorId)}
                  className="pixel-btn px-2.5 py-1 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px] whitespace-nowrap"
                >
                  Masuk {selectedFloorInfo.shortLabel} →
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="pointer-events-auto flex items-center gap-1.5">
            <span
              data-testid="dungeon-3d-tier-badge"
              title={tierBadge.title}
              className={`font-vt text-sm px-2.5 py-1 border ${tierBadge.className}`}
            >
              {tierBadge.label}
            </span>
          </div>
        )}

        {/* Right: Hover Indicator, Low-Spec 2D Quick Toggle & Close Button */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
          {!showLite2D &&
            (hoveredFloorCfg || (hoveredZone && hoveredZone.id !== selectedZoneId)) && (
              <div className="hidden sm:block bg-[#120d26] border-2 border-[#3ac5eb] px-3 py-1.5 font-vt text-base text-[#f4f1ea]">
                {hoveredFloorCfg ? (
                  <>
                    Klik Suar:{' '}
                    <span className="text-[#f5b935] font-bold">
                      {hoveredFloorCfg.title}
                    </span>
                  </>
                ) : (
                  <>
                    Klik Monumen:{' '}
                    <span className="text-[#38d864] font-bold">
                      {hoveredZone?.title}
                    </span>
                  </>
                )}
              </div>
            )}
          {!showFallback && (
            <button
              type="button"
              data-testid="toggle-lite-2d-btn"
              onClick={() => setLite2DMode((prev) => !prev)}
              className={`pixel-btn px-2.5 py-2 font-vt text-base sm:text-lg whitespace-nowrap ${
                showLite2D
                  ? 'bg-[#3ac5eb] text-[#0d0a1a] font-bold'
                  : 'bg-[#16112b] text-[#f5b935] border-[#5c4e99] hover:border-[#f5b935]'
              }`}
              title={
                showLite2D
                  ? 'Kembali ke tampilan 3D WebGL'
                  : 'Matikan WebGL & gunakan panel cepat 2D untuk perangkat hemat'
              }
            >
              {showLite2D ? '✦ Kembali ke 3D' : 'Mode Ringan 2D (Tanpa WebGL)'}
            </button>
          )}
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            data-testid="close-dungeon-3d-btn"
            className="pixel-btn px-3 py-2 bg-[#e83b47] text-[#f4f1ea] font-pixel text-[10px] sm:text-xs"
            title="Tutup Portal Dimensi 3D (Esc)"
          >
            ✕ TUTUP 3D
          </button>
        </div>
      </div>

      {/* Bottom Collapsible Camera, 7-Floor Progress & Zone Control Dock (hidden in Lite 2D) */}
      {!showLite2D && (
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 p-2.5 sm:p-3.5 flex flex-col items-center">
          <div className="pointer-events-auto w-full max-w-4xl bg-[#120d26] border-2 border-[#5c4e99] shadow-[4px_4px_0_#05030a]">
            {/* Dock Header Bar */}
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#16112b] border-b border-[#2b2352]">
              <span className="font-pixel text-[10px] text-[#c7bfe3] truncate">
                DIORAMA PROGRES 3D · DRAG: PUTAR · SCROLL: ZOOM · KLIK SUAR 2×: LOMPAT LANTAI
              </span>
              <button
                type="button"
                onClick={() => setIsDockCollapsed((prev) => !prev)}
                data-testid="toggle-3d-dock-btn"
                className="font-vt text-base text-[#f5b935] hover:text-[#38d864] px-2 py-0.5 border border-[#3a306e] bg-[#0d0a1a] shrink-0"
              >
                {isDockCollapsed
                  ? '▴ Tampilkan Kontrol (H)'
                  : '▾ Sembunyikan Kontrol (H)'}
              </button>
            </div>

            {/* Dock Controls Body */}
            {!isDockCollapsed && (
              <div className="p-2.5 space-y-2">
                {/* Row 1: All 6 Core Floors + Optional DLC Floor 7 Navigable Beacons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-pixel text-[10px] text-[#c7bfe3] mr-1">
                    SUAR LANTAI:
                  </span>
                  {progressSnapshot.floors.map((floor) => {
                    const isFocused = selectedFloorId === floor.floorId;
                    return (
                      <button
                        key={floor.floorId}
                        type="button"
                        data-testid={`floor-beacon-btn-${floor.floorId}`}
                        onClick={() => handleSelectFloorBeacon(floor.floorId)}
                        title={`${floor.title} (${floor.completedCount}/${floor.totalCount}) — klik untuk fokus, klik lagi untuk masuk lantai`}
                        className={`pixel-btn px-2 py-0.5 font-vt text-sm sm:text-base flex items-center gap-1 ${
                          isFocused
                            ? 'bg-[#f5b935] text-[#0d0a1a] font-bold border-[#f4f1ea]'
                            : floor.isCleared
                            ? 'bg-[#2a2110] text-[#f5b935] border-[#f5b935]'
                            : floor.isActive
                            ? 'bg-[#1a2c24] text-[#38d864] border-[#38d864]'
                            : 'bg-[#16112b] text-[#c7bfe3] hover:bg-[#2b2352]'
                        }`}
                      >
                        <span>{floor.shortLabel}</span>
                        <span className="text-xs opacity-90 tabular-nums">
                          {floor.isCleared
                            ? '★'
                            : `${floor.completedCount}/${floor.totalCount}`}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Row 2: Monument Camera Presets + Camera Toggles */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#2b2352]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {DUNGEON_3D_ZONE_LIST.map((zone) => {
                      const isActive = selectedZoneId === zone.id;
                      const shortLabels: Record<Dungeon3DZoneId, string> = {
                        overview: '1. Pulau & Portal',
                        portal: '2. Portal & Relik',
                        neural: '3. Jaringan Saraf (NN)',
                        clusters: '4. Klaster Data (ML)',
                        deeplearning: '5. Lapisan DL & Master',
                      };
                      return (
                        <button
                          key={zone.id}
                          type="button"
                          data-testid={`zone-btn-${zone.id}`}
                          onClick={() => handleSelectZone(zone.id)}
                          className={`pixel-btn px-2.5 py-1 font-vt text-base sm:text-lg ${
                            isActive
                              ? 'bg-[#38d864] text-[#0d0a1a] font-bold border-[#f4f1ea]'
                              : 'bg-[#1f193d] text-[#f4f1ea] hover:bg-[#2b2352]'
                          }`}
                        >
                          {shortLabels[zone.id]}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleAutoRotate}
                      disabled={effectiveReduceMotion}
                      data-testid="toggle-autorotate-btn"
                      className={`pixel-btn px-2.5 py-1 font-vt text-base ${
                        autoRotate && !effectiveReduceMotion
                          ? 'bg-[#1d8a3d] text-[#f4f1ea]'
                          : 'bg-[#16112b] text-[#c7bfe3]'
                      }`}
                    >
                      {autoRotate && !effectiveReduceMotion
                        ? 'Putar Otomatis: ON'
                        : 'Putar Otomatis: OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetCamera}
                      data-testid="reset-3d-camera-btn"
                      className="pixel-btn px-2.5 py-1 bg-[#291324] text-[#f5b935] font-vt text-base"
                    >
                      Reset Kamera
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
