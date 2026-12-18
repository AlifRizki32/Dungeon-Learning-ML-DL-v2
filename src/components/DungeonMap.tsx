import React, { useCallback, useEffect } from 'react';
import { m } from 'framer-motion';
import {
  ALL_FLOORS_WITH_DLC,
  CORE_BOSS_IDS,
  DLC_FLOOR,
  FLOORS,
  TOWER_FLOOR,
} from '../data/roadmap';
import { useGameStore } from '../store/useGameStore';
import {
  BOSS_XP,
  calculateRoomXP,
  isBossUnlocked,
  isFloorUnlocked,
  isRoomUnlocked,
} from '../game/formulas';
import { getTopicContent } from '../game/spellbookEngine';
import { useFloorContentOnly } from '../game/contentLoader';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { RoomNode } from './RoomNode';
import {
  AvatarSprite,
  DungeonDoorSprite,
  MonsterSprite,
  PixelLockSprite,
  PixelSwordSprite,
  RelicSprite,
} from './PixelSprites';
import { useSound } from '../hooks/useSound';

export const DungeonMap: React.FC = () => {
  const activeFloorId = useGameStore((s) => s.activeFloorId);
  const completedRooms = useGameStore((s) => s.completedRooms);
  const defeatedBosses = useGameStore((s) => s.defeatedBosses);
  const completedTowerQuests = useGameStore((s) => s.completedTowerQuests);
  const quizBestScores = useGameStore((s) => s.quizBestScores);
  const evidenceNotes = useGameStore((s) => s.evidenceNotes);
  const avatarId = useGameStore((s) => s.avatarId);
  const activeNodeByFloor = useGameStore((s) => s.activeNodeByFloor);
  const newlyUnlockedIds = useGameStore((s) => s.newlyUnlockedIds);
  const unlockedDlcPreview = useGameStore((s) => s.unlockedDlcPreview);

  const selectFloor = useGameStore((s) => s.selectFloor);
  const openRoomBattle = useGameStore((s) => s.openRoomBattle);
  const openBossBattle = useGameStore((s) => s.openBossBattle);
  const clearNewlyUnlocked = useGameStore((s) => s.clearNewlyUnlocked);
  const setUnlockedDlcPreview = useGameStore((s) => s.setUnlockedDlcPreview);

  const reduceMotion = useReducedMotion();
  const { playClick, playBossAppear } = useSound();

  const unlockOptions = { freeExploreDlc: unlockedDlcPreview };

  const currentFloor =
    ALL_FLOORS_WITH_DLC.find((f) => f.id === activeFloorId) || FLOORS[0];
  const isDlcFloorActive = currentFloor.id === DLC_FLOOR.id;

  // Dynamically load active floor content metadata ONLY (skips large lessons JSON while viewing map)
  const floorContentLoaded = useFloorContentOnly(currentFloor.id);

  useEffect(() => {
    if (newlyUnlockedIds.length > 0) {
      const timer = setTimeout(() => {
        clearNewlyUnlocked();
      }, 1400);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [newlyUnlockedIds, clearNewlyUnlocked]);

  const coreDefeatedCount = CORE_BOSS_IDS.filter((id) =>
    defeatedBosses.includes(id)
  ).length;
  const dlcBossDefeated = defeatedBosses.includes(DLC_FLOOR.boss.id);
  const dlcDoneCount = DLC_FLOOR.topics.filter((t) =>
    completedRooms.includes(t.id)
  ).length;
  const dlcNaturallyUnlocked = isFloorUnlocked(DLC_FLOOR.id, defeatedBosses);
  const dlcUnlocked = isFloorUnlocked(
    DLC_FLOOR.id,
    defeatedBosses,
    unlockOptions
  );

  const floorBossUnlocked = isBossUnlocked(
    currentFloor.id,
    currentFloor.topics,
    completedRooms,
    defeatedBosses,
    unlockOptions
  );
  const floorBossDefeated = defeatedBosses.includes(currentFloor.boss.id);
  const activeNodeId =
    activeNodeByFloor[currentFloor.id] || currentFloor.topics[0].id;
  const completedOnFloor = currentFloor.topics.filter((t) =>
    completedRooms.includes(t.id)
  ).length;

  const handleSelectDoor = (floorId: number, unlocked: boolean) => {
    if (!unlocked) return;
    playClick();
    selectFloor(floorId);
  };

  const handleToggleDlcPreview = () => {
    playClick();
    const nextValue = !unlockedDlcPreview;
    setUnlockedDlcPreview(nextValue);
    if (!nextValue && !dlcNaturallyUnlocked && activeFloorId === DLC_FLOOR.id) {
      selectFloor(1);
    }
  };

  const handleOpenRoom = useCallback(
    (topicId: string) => {
      playClick();
      openRoomBattle(topicId);
    },
    [playClick, openRoomBattle]
  );

  const handleOpenBoss = () => {
    if (!floorBossUnlocked) return;
    playBossAppear();
    openBossBattle(currentFloor.id);
  };

  const floorBorderAccent =
    currentFloor.id === 2
      ? '#1d8a3d'
      : currentFloor.id === 3
      ? '#9b5de5'
      : currentFloor.id === 4
      ? '#3ac5eb'
      : currentFloor.id === 5
      ? '#fb923c'
      : currentFloor.id === 7
      ? '#22d3ee'
      : currentFloor.themeColor;

  const floorBgClass =
    currentFloor.id === 1
      ? 'bg-[#111e24]'
      : currentFloor.id === 2
      ? 'bg-[#141f16]'
      : currentFloor.id === 3
      ? 'bg-[#1a102b]'
      : currentFloor.id === 4
      ? 'bg-[#0a1924]'
      : currentFloor.id === 5
      ? 'bg-[#210d14]'
      : currentFloor.id === 7
      ? 'bg-[#0b1626]'
      : '';

  return (
    <div className="w-full max-w-6xl mx-auto px-3 pb-14 space-y-6">
      {/* Section 1: 6 Core Dungeon Doors + Optional DLC Wing Portal */}
      <section aria-label="Pilihan Pintu Lantai Dungeon" className="pixel-box p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h1 className="font-pixel text-xs sm:text-sm text-[#f5b935]">
              GERBANG DUNGEON (6 LANTAI INTI + SAYAP EKSPANSI)
            </h1>
            <p className="font-vt text-lg sm:text-xl text-[#c8c0e4]">
              Pilih pintu lantai untuk menjelajahi ruang topik. Lantai 1 dan Lantai 5 (Aula Guild) terbuka sejak awal!
            </p>
          </div>
          <div className="font-vt text-base sm:text-lg text-[#4ade80] tabular-nums shrink-0">
            Bos Inti: {coreDefeatedCount}/5
            {dlcBossDefeated ? ' · ★ Bos GenAI' : ''}
          </div>
        </div>

        {/* 6 Core Dungeon Doors */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {FLOORS.map((floor) => {
            const unlocked = isFloorUnlocked(floor.id, defeatedBosses);
            const doneCount = floor.topics.filter((t) =>
              completedRooms.includes(t.id)
            ).length;
            const totalCount = floor.topics.length;
            const bossDone = defeatedBosses.includes(floor.boss.id);
            const isSelected = currentFloor.id === floor.id;

            return (
              <button
                key={floor.id}
                type="button"
                disabled={!unlocked}
                onClick={() => handleSelectDoor(floor.id, unlocked)}
                aria-label={`Pintu Lantai ${floor.floorNumber}: ${floor.phaseTitle}. Progres ${doneCount} dari ${totalCount} ruang. Estimasi ${floor.weeks.min}-${floor.weeks.max} minggu. ${
                  unlocked ? 'Terbuka' : 'Terkunci'
                }`}
                className={`p-2.5 text-left transition-transform flex flex-col justify-between ${
                  isSelected
                    ? 'pixel-box-gold'
                    : bossDone
                    ? 'pixel-box-green'
                    : unlocked
                    ? 'pixel-box'
                    : 'pixel-box bg-[#100c20] border-[#4f4382]'
                } ${
                  unlocked
                    ? 'cursor-pointer hover:-translate-y-0.5'
                    : 'cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <DungeonDoorSprite
                    unlocked={unlocked}
                    completed={bossDone}
                    accentColor={floor.themeColor}
                    size={34}
                  />
                  <div className="text-right">
                    <span
                      className={`font-pixel text-[10px] block ${
                        unlocked ? 'text-[#f5b935]' : 'text-[#d8d3ec]'
                      }`}
                    >
                      LANTAI {floor.floorNumber}
                    </span>
                    <span className="font-vt text-sm text-[#c8c0e4] tabular-nums">
                      {floor.weeks.min}-{floor.weeks.max} mgg
                    </span>
                  </div>
                </div>

                <div>
                  <div
                    className={`font-pixel text-[10px] leading-snug line-clamp-2 ${
                      unlocked ? 'text-[#f4f1ea]' : 'text-[#cbd5e1]'
                    }`}
                  >
                    {floor.isGuildHall ? 'Aula Guild (F5)' : `Fase ${floor.floorNumber}`}
                  </div>
                  <div className="font-vt text-base mt-1 tabular-nums flex items-center justify-between">
                    <span className={unlocked ? 'text-[#4ade80]' : 'text-[#cbd5e1]'}>
                      {doneCount}/{totalCount}
                    </span>
                    <span
                      className={
                        bossDone
                          ? 'text-[#f5b935]'
                          : unlocked
                          ? 'text-[#4ade80]'
                          : 'text-[#cbd5e1]'
                      }
                    >
                      {bossDone ? '★ BOS' : unlocked ? 'BUKA' : 'KUNCI'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}

          {/* Door 6: Menara Master */}
          {(() => {
            const towerUnlocked = isFloorUnlocked(6, defeatedBosses);
            const towerDoneCount = completedTowerQuests.length;
            const towerTotal = TOWER_FLOOR.quests.length;

            return (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  selectFloor(6);
                }}
                aria-label={`Pintu Lantai 6: Menara Master. Progres ${towerDoneCount} dari ${towerTotal} quest. ${
                  towerUnlocked ? 'Terbuka' : 'Terkunci hingga 5 Bos inti dikalahkan'
                }`}
                className={`p-2.5 text-left transition-transform flex flex-col justify-between ${
                  towerDoneCount === towerTotal
                    ? 'pixel-box-green'
                    : towerUnlocked
                    ? 'pixel-box'
                    : 'pixel-box bg-[#100c20] border-[#5c4e99]'
                } cursor-pointer hover:-translate-y-0.5`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <DungeonDoorSprite
                    unlocked={towerUnlocked}
                    completed={towerDoneCount === towerTotal}
                    accentColor="#c084fc"
                    size={34}
                  />
                  <div className="text-right">
                    <span className="font-pixel text-[10px] text-[#c084fc] block">
                      LANTAI 6
                    </span>
                    <span className="font-vt text-sm text-[#c8c0e4]">Endgame</span>
                  </div>
                </div>

                <div>
                  <div className="font-pixel text-[10px] text-[#f4f1ea] leading-snug">
                    Menara Master
                  </div>
                  <div className="font-vt text-base text-[#f5b935] mt-1 tabular-nums flex items-center justify-between">
                    <span>
                      {towerDoneCount}/{towerTotal}
                    </span>
                    <span>{towerUnlocked ? 'BUKA' : '5 BOS'}</span>
                  </div>
                </div>
              </button>
            );
          })()}
        </div>

        {/* Optional DLC Wing Portal ("Sayap GenAI & Agen — Opsional L3.5") */}
        <div
          data-testid="dlc-wing-portal"
          className={`p-3.5 border-2 transition-colors ${
            isDlcFloorActive
              ? 'bg-[#0b1626] border-[#22d3ee] shadow-[0_0_16px_rgba(34,211,238,0.28)]'
              : 'bg-[#0e1525] border-[#3b5b76] hover:border-[#22d3ee]'
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <DungeonDoorSprite
                unlocked={dlcUnlocked}
                completed={dlcBossDefeated}
                accentColor="#22d3ee"
                size={40}
              />
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-pixel text-[10px] sm:text-xs text-[#22d3ee]">
                    ✨ Sayap GenAI &amp; Agen — Opsional L3.5
                  </span>
                  <span className="px-2 py-0.5 bg-[#120d26] border border-[#22d3ee] font-pixel text-[10px] text-[#67e8f9]">
                    OPSIONAL · Tidak menghalangi Lantai 4/Menara
                  </span>
                </div>
                <p className="font-vt text-lg text-[#d8d3ec] leading-snug">
                  6 Ruang Modern (Tokenisasi, LLM, RAG, ReAct/MCP, LoRA/Diffusion, RL &amp; Keamanan) + Bos{' '}
                  <strong className="text-[#f5b935]">{DLC_FLOOR.boss.name}</strong> ·{' '}
                  <span className="text-[#4ade80] tabular-nums">
                    Ruang: {dlcDoneCount}/{DLC_FLOOR.topics.length}
                  </span>{' '}
                  · {dlcBossDefeated ? '★ Bos Takluk' : dlcNaturallyUnlocked ? 'Terbuka (Bos L3 Takluk)' : unlockedDlcPreview ? 'Mode Pratinjau Aktif' : 'Otomatis terbuka pasca Bos L3'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!dlcNaturallyUnlocked && (
                <button
                  type="button"
                  onClick={handleToggleDlcPreview}
                  aria-pressed={unlockedDlcPreview}
                  className={`pixel-btn px-3 py-2 font-pixel text-[10px] ${
                    unlockedDlcPreview
                      ? 'bg-[#16112b] text-[#f5b935] border-[#f5b935]'
                      : 'bg-[#16112b] text-[#67e8f9] border-[#22d3ee]'
                  }`}
                >
                  {unlockedDlcPreview ? '🔓 Pratinjau: AKTIF' : '🔓 Jelajah Bebas (Pratinjau)'}
                </button>
              )}

              <button
                type="button"
                disabled={!dlcUnlocked}
                onClick={() => handleSelectDoor(DLC_FLOOR.id, dlcUnlocked)}
                className={`pixel-btn px-3.5 py-2 font-pixel text-[10px] ${
                  isDlcFloorActive
                    ? 'bg-[#f5b935] text-[#0d0a1a]'
                    : dlcUnlocked
                    ? 'bg-[#22d3ee] text-[#0d0a1a]'
                    : 'bg-[#16112b] text-[#cbd5e1]'
                }`}
              >
                {isDlcFloorActive
                  ? '★ SEDANG DI SAYAP GENAI'
                  : dlcUnlocked
                  ? 'MASUK SAYAP GENAI →'
                  : 'TERKUNCI (PASCA BOS L3)'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Active Floor Dungeon Chamber & Zigzag Path / Guild Hall */}
      <m.section
        key={currentFloor.id}
        initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: reduceMotion ? 0.1 : 0.25 }}
        aria-label={`Peta ${currentFloor.phaseTitle}`}
        style={{ borderColor: floorBorderAccent }}
        className={`pixel-box p-4 sm:p-6 relative overflow-hidden ${floorBgClass}`}
      >
        {/* Floor Header Banner */}
        <div
          className="border-b-2 pb-4 mb-6"
          style={{
            borderColor:
              currentFloor.id === 2
                ? '#a87312'
                : currentFloor.id === 4
                ? '#0891b2'
                : floorBorderAccent,
          }}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div
                className="font-pixel text-[10px] mb-1"
                style={{
                  color:
                    currentFloor.id === 2
                      ? '#4ade80'
                      : currentFloor.id === 3
                      ? '#c084fc'
                      : currentFloor.id === 4
                      ? '#3ac5eb'
                      : currentFloor.id === 5
                      ? '#fb923c'
                      : currentFloor.id === 7
                      ? '#22d3ee'
                      : currentFloor.themeColor,
                }}
              >
                {isDlcFloorActive
                  ? `SAYAP EKSPANSI OPSIONAL (L3.5) · KELUARGA MONSTER: ${currentFloor.monsterFamily.toUpperCase()}`
                  : `LANTAI ${currentFloor.floorNumber} · KELUARGA MONSTER: ${currentFloor.monsterFamily.toUpperCase()}`}
              </div>
              <h2 className="font-pixel text-sm sm:text-base text-[#f4f1ea] leading-relaxed">
                {currentFloor.phaseTitle} ({currentFloor.weeks.min}-{currentFloor.weeks.max} minggu
                {isDlcFloorActive ? ' · opsional' : ''})
              </h2>
              <p className="font-vt text-xl text-[#c8c0e4] mt-1">{currentFloor.subtitle}</p>
            </div>

            <div
              className="bg-[#120d26] border-2 px-3.5 py-2 shrink-0 self-start md:self-center"
              style={{
                borderColor: currentFloor.id === 2 ? '#a87312' : floorBorderAccent,
              }}
            >
              <div className="font-pixel text-[10px] text-[#4ade80] tabular-nums">
                PROGRES: {completedOnFloor}/{currentFloor.topics.length} RUANG
              </div>
              <div className="font-vt text-lg text-[#f5b935] mt-0.5">
                Bos:{' '}
                {floorBossDefeated
                  ? 'Sudah Dikalahkan ✓'
                  : floorBossUnlocked
                  ? 'Siap Ditantang!'
                  : 'Terkunci'}
              </div>
            </div>
          </div>

          {currentFloor.parallelTag && (
            <div
              className={`mt-3 border-2 px-3 py-2 font-vt text-lg sm:text-xl ${
                currentFloor.id === 5
                  ? 'bg-[#291324] border-[#fb923c] text-[#fb923c]'
                  : currentFloor.id === 7
                  ? 'bg-[#07222b] border-[#22d3ee] text-[#67e8f9]'
                  : 'bg-[#132924] border-[#38d864] text-[#4ade80]'
              }`}
            >
              {isDlcFloorActive ? '✨ Catatan Ekspansi:' : '⚡ Aturan Paralel:'}{' '}
              <span className="text-[#f4f1ea]">{currentFloor.parallelTag}</span>
            </div>
          )}

          {!floorContentLoaded && (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 bg-[#120d26] border border-[#3ac5eb] px-3 py-1.5 font-pixel text-[10px] text-[#3ac5eb]"
            >
              ⏳ Memuat gulungan &amp; bank soal {currentFloor.shortTitle}...
            </div>
          )}
        </div>

        {/* FLOOR 5: GUILD HALL (8 QUEST DOORS GRID + CENTRAL BOSS DOOR) */}
        {currentFloor.isGuildHall ? (
          <div className="space-y-6" data-testid="guild-hall-layout">
            {/* Central Boss Door Banner at the Center of the Guild Hall */}
            <div
              data-testid="guild-hall-boss-door"
              className={`w-full p-4 sm:p-5 border-4 transition-transform ${
                floorBossDefeated
                  ? 'bg-[#0a1714] border-[#38d864]'
                  : floorBossUnlocked
                  ? 'bg-[#291324] border-[#fb923c] shadow-[0_0_20px_rgba(232,59,71,0.35)]'
                  : 'bg-[#16101f] border-[#e83b47]'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-4">
                  <div
                    className={`w-20 h-20 shrink-0 border-2 flex items-center justify-center relative ${
                      floorBossDefeated
                        ? 'bg-[#0a1714] border-[#38d864]'
                        : floorBossUnlocked
                        ? 'bg-[#210d14] border-[#fb923c]'
                        : 'bg-[#120d26] border-[#e83b47]'
                    }`}
                  >
                    {floorBossUnlocked || floorBossDefeated ? (
                      <MonsterSprite
                        type={currentFloor.boss.spriteType}
                        size={68}
                        state={floorBossDefeated ? 'defeated' : 'idle'}
                      />
                    ) : (
                      <PixelLockSprite size={36} />
                    )}
                    <span className="absolute -top-2.5 -left-2 bg-[#c81e2b] border border-[#f4f1ea] px-1.5 py-0.5 font-pixel text-[10px] leading-none text-[#f4f1ea]">
                      BOS L5
                    </span>
                  </div>

                  <div>
                    <div className="font-pixel text-xs sm:text-sm text-[#fb923c]">
                      PINTU TENGAH AULA GUILD: {currentFloor.boss.name.toUpperCase()}
                    </div>
                    <div className="font-vt text-lg sm:text-xl text-[#f5b935]">
                      {currentFloor.boss.title} · Hadiah: +{BOSS_XP} XP,{' '}
                      {currentFloor.boss.badge.name} &amp; Relik {currentFloor.boss.relic.name}
                    </div>
                    <p className="font-vt text-lg text-[#f4f1ea] mt-1">
                      {floorBossDefeated
                        ? `${currentFloor.boss.name} telah dikalahkan! Bos Inti dikalahkan: ${coreDefeatedCount}/5.`
                        : floorBossUnlocked
                        ? `Seluruh 8 Guild Quest telah ditaklukkan! Pintu Tengah ${currentFloor.boss.name} kini terbuka!`
                        : `Pintu Tengah Bos terbuka setelah seluruh 8 Guild Quest di Aula ini ditaklukkan (${completedOnFloor}/8 selesai).`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                  {activeNodeId === currentFloor.boss.id && (
                    <div className="flex items-center gap-1.5 bg-[#0d0a1a] border-2 border-[#38d864] px-2 py-1">
                      <AvatarSprite avatarId={avatarId} size={28} />
                      <span className="font-pixel text-[10px] text-[#38d864]">POSISI</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <RelicSprite iconType={currentFloor.boss.relic.iconType} size={34} />
                    <button
                      type="button"
                      disabled={!floorBossUnlocked}
                      onClick={handleOpenBoss}
                      className={`pixel-btn px-4 py-2.5 font-pixel text-[10px] sm:text-xs gap-2 whitespace-nowrap ${
                        floorBossDefeated
                          ? 'bg-[#1d8a3d] text-[#f4f1ea]'
                          : floorBossUnlocked
                          ? 'bg-[#e83b47] text-[#f4f1ea]'
                          : 'bg-[#16112b] text-[#d8d3ec]'
                      }`}
                    >
                      <PixelSwordSprite size={16} />
                      <span>
                        {floorBossDefeated
                          ? 'LIHAT TANTANGAN BOS'
                          : floorBossUnlocked
                          ? `TANTANG ${currentFloor.boss.name.toUpperCase()}!`
                          : `BOS TERKUNCI (${completedOnFloor}/8)`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 8 Guild Quest Doors Grid (All Unlocked from the Start, Any Order) */}
            <div
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
              aria-label="Grid 8 Pintu Guild Quest Lantai 5"
            >
              {currentFloor.topics.map((topic) => {
                const unlocked = isRoomUnlocked(
                  topic,
                  currentFloor.topics,
                  completedRooms,
                  defeatedBosses,
                  unlockOptions
                );
                const completed = completedRooms.includes(topic.id);
                const isPlayerHere = activeNodeId === topic.id;
                const bestQuizScore = quizBestScores[topic.id];
                const roomXP = calculateRoomXP(topic.weeks);
                const topicContent = getTopicContent(topic.id);
                const relicDisplayName = topic.relic?.name || 'Relik Quest';
                const savedEvidenceNote = (evidenceNotes[topic.id] || '').trim();

                return (
                  <div
                    key={topic.id}
                    data-testid={`guild-quest-card-${topic.number}`}
                    className={`perf-contain-card flex flex-col justify-between border-4 p-4 transition-transform ${
                      completed
                        ? 'bg-[#0a1714] border-[#38d864]'
                        : 'bg-[#160b12] border-[#e83b47] hover:border-[#fb923c]'
                    } shadow-[0_4px_0_0_#070510]`}
                  >
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => handleOpenRoom(topic.id)}
                      aria-label={`Pintu Guild Quest ${topic.number}: ${topic.name}. Status: ${
                        completed ? 'Sudah Ditaklukkan' : 'Terbuka, Siap Diserang'
                      }`}
                      className="w-full text-left flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-3 focus-visible:outline-dashed focus-visible:outline-[#f5b935]"
                    >
                      {/* Top Door Header: Door Sprite + Recommended Floor Badge + Status */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-14 h-14 shrink-0 border-2 flex items-center justify-center relative ${
                              completed
                                ? 'bg-[#0a1714] border-[#38d864]'
                                : 'bg-[#291324] border-[#fb923c]'
                            }`}
                          >
                            <DungeonDoorSprite
                              unlocked={unlocked}
                              completed={completed}
                              accentColor="#e83b47"
                              size={36}
                            />
                            <span className="absolute -top-2.5 -left-2 bg-[#c81e2b] border border-[#f4f1ea] px-1.5 py-0.5 font-pixel text-[10px] leading-none text-[#f4f1ea]">
                              #{topic.number}
                            </span>
                          </div>

                          <div className="space-y-1">
                            {topic.recommendedFloor !== undefined && (
                              <div className="inline-block bg-[#120d26] border border-[#3ac5eb] px-2 py-0.5 font-pixel text-[10px] text-[#3ac5eb]">
                                📌 Rekomendasi: Pasangan Lantai {topic.recommendedFloor}
                              </div>
                            )}
                            <div className="block bg-[#291324] border border-[#fb923c] px-2 py-0.5 font-vt text-sm sm:text-base text-[#fb923c]">
                              {topic.parallelNote ||
                                'paling efektif paralel dengan Fase 2–4 lewat proyek'}
                            </div>
                            <h3 className="font-pixel text-xs sm:text-sm text-[#f4f1ea] leading-snug">
                              {topic.name}
                            </h3>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`px-2.5 py-1 font-pixel text-[10px] border ${
                              completed
                                ? 'bg-[#1d8a3d] text-[#f4f1ea] border-[#38d864]'
                                : 'bg-[#c81e2b] text-[#f4f1ea] border-[#fb923c]'
                            }`}
                          >
                            {completed ? '✓ TAKLUK' : 'TERBUKA'}
                          </span>
                          {isPlayerHere && (
                            <span className="font-pixel text-[10px] text-[#38d864] bg-[#0d0a1a] border border-[#38d864] px-1.5 py-0.5">
                              POSISI
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Middle Info: Scope, Weeks, XP, Relic */}
                      <div className="space-y-1.5 border-t border-[#3a2030] pt-2.5">
                        <div className="font-vt text-lg sm:text-xl text-[#c8c0e4] leading-snug">
                          Cakupan: <span className="text-[#f4f1ea]">{topic.scope}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-vt text-base sm:text-lg text-[#f5b935] tabular-nums">
                          <span>
                            Estimasi: <strong>{topic.weeks.min}-{topic.weeks.max} minggu</strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#4ade80]">+{roomXP} XP</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#fb923c]">Relik: {relicDisplayName}</span>
                          {bestQuizScore !== undefined && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#3ac5eb]">Skor: {bestQuizScore}%</span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    {/* Plain-text "Catatan bukti" rendered under the quest card */}
                    <div
                      data-testid={`guild-quest-evidence-${topic.number}`}
                      className="mt-3 pt-2.5 border-t-2 border-[#3a2030] bg-[#0d0a1a] px-3 py-2"
                    >
                      <div className="font-pixel text-[10px] text-[#fb923c] mb-0.5">
                        CATATAN BUKTI (TEKS BIASA):
                      </div>
                      {savedEvidenceNote ? (
                        <p className="font-vt text-lg text-[#f4f1ea] break-words">
                          {savedEvidenceNote}
                        </p>
                      ) : (
                        <p className="font-vt text-base text-[#c8c0e4] italic">
                          Belum ada catatan bukti ({topicContent?.evidenceHint || 'opsional'}).
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* FLOORS 1-4 & OPTIONAL DLC FLOOR 7: Zigzag Room Nodes Path */
          <div className="space-y-4 relative">
            {currentFloor.topics.map((topic, idx) => {
              const unlocked = isRoomUnlocked(
                topic,
                currentFloor.topics,
                completedRooms,
                defeatedBosses,
                unlockOptions
              );
              const completed = completedRooms.includes(topic.id);
              const isPlayerHere = activeNodeId === topic.id;
              const newlyUnlocked = newlyUnlockedIds.includes(topic.id);
              const bestQuizScore = quizBestScores[topic.id];

              const zigzagPattern: ('left' | 'center' | 'right')[] = [
                'left',
                'center',
                'right',
                'center',
              ];
              const zigzagAlign = zigzagPattern[idx % zigzagPattern.length];

              return (
                <React.Fragment key={topic.id}>
                  <RoomNode
                    topic={topic}
                    monsterType={currentFloor.monsterType}
                    unlocked={unlocked}
                    completed={completed}
                    isPlayerHere={isPlayerHere}
                    newlyUnlocked={newlyUnlocked}
                    avatarId={avatarId}
                    reduceMotion={reduceMotion}
                    bestQuizScore={bestQuizScore}
                    zigzagAlign={zigzagAlign}
                    onSelect={handleOpenRoom}
                  />

                  {/* Stepped Stone Path Connector Styled with Floor Accent */}
                  <div className="flex justify-center py-0.5" aria-hidden="true">
                    <div className="flex flex-col items-center gap-1">
                      <div
                        className="w-2.5 h-2.5"
                        style={{
                          backgroundColor: completed
                            ? floorBorderAccent
                            : unlocked
                            ? currentFloor.id === 2
                              ? '#a87312'
                              : currentFloor.id === 3
                              ? '#c084fc'
                              : currentFloor.id === 4
                              ? '#2dd4bf'
                              : currentFloor.id === 7
                              ? '#a855f7'
                              : '#f5b935'
                            : '#5c4e99',
                        }}
                      />
                      <div
                        className="w-2.5 h-2.5"
                        style={{
                          backgroundColor: completed
                            ? currentFloor.id === 2
                              ? '#a87312'
                              : currentFloor.id === 3
                              ? '#7e22ce'
                              : currentFloor.id === 4
                              ? '#0891b2'
                              : currentFloor.id === 7
                              ? '#22d3ee'
                              : currentFloor.themeColor
                            : '#5c4e99',
                        }}
                      />
                    </div>
                  </div>
                </React.Fragment>
              );
            })}

            {/* Boss Chamber Node at the End of the Floor */}
            <div className="pt-2">
              <div
                className={`w-full p-4 sm:p-5 transition-transform ${
                  floorBossDefeated
                    ? 'pixel-box-green'
                    : floorBossUnlocked
                    ? isDlcFloorActive
                      ? 'pixel-box border-[#22d3ee] bg-[#0b1626]'
                      : 'pixel-box-red'
                    : 'pixel-box bg-[#100c20] border-[#4f4382]'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start sm:items-center gap-4">
                    <div
                      className={`w-20 h-20 shrink-0 border-2 flex items-center justify-center relative ${
                        floorBossDefeated
                          ? 'bg-[#0a1714] border-[#38d864]'
                          : floorBossUnlocked
                          ? isDlcFloorActive
                            ? 'bg-[#0b1626] border-[#22d3ee]'
                            : 'bg-[#170914] border-[#e83b47]'
                          : 'bg-[#120d26] border-[#6455a8]'
                      }`}
                    >
                      {floorBossUnlocked || floorBossDefeated ? (
                        <MonsterSprite
                          type={currentFloor.boss.spriteType}
                          size={68}
                          state={floorBossDefeated ? 'defeated' : 'idle'}
                        />
                      ) : (
                        <PixelLockSprite size={36} />
                      )}
                      <span
                        className={`absolute -top-2.5 -left-2 border border-[#f4f1ea] px-1.5 py-0.5 font-pixel text-[10px] leading-none ${
                          isDlcFloorActive
                            ? 'bg-[#0891b2] text-[#f4f1ea]'
                            : 'bg-[#c81e2b] text-[#f4f1ea]'
                        }`}
                      >
                        {isDlcFloorActive ? 'BOS DLC' : `BOS L${currentFloor.floorNumber}`}
                      </span>
                    </div>

                    <div>
                      <div
                        className={`font-pixel text-xs sm:text-sm ${
                          isDlcFloorActive ? 'text-[#22d3ee]' : 'text-[#ff6b7a]'
                        }`}
                      >
                        KAMAR BOS: {currentFloor.boss.name.toUpperCase()}
                      </div>
                      <div className="font-vt text-lg sm:text-xl text-[#f5b935]">
                        {currentFloor.boss.title} · Hadiah: +{BOSS_XP} XP,{' '}
                        {currentFloor.boss.badge.name} &amp; Relik {currentFloor.boss.relic.name}
                      </div>
                      <p className="font-vt text-lg text-[#d8d3ec] mt-1">
                        {floorBossDefeated
                          ? currentFloor.id === 4
                            ? 'Bos lantai ini telah dikalahkan! Aula Guild (Lantai 5) menunggu dengan 8 quest paralel.'
                            : currentFloor.id === 3
                            ? 'Hydra Arsitek Neural telah ditaklukkan! Pintu Lantai 4 DAN Sayap Ekspansi GenAI & Agen (Opsional) kini terbuka!'
                            : isDlcFloorActive
                            ? `${currentFloor.boss.name} telah dikalahkan! Prisma Kebenaran GenAI kini bersinar di Inventaris-mu.`
                            : 'Bos lantai ini telah berhasil kamu kalahkan! Pintu lantai berikutnya telah terbuka.'
                          : floorBossUnlocked
                          ? 'Semua ruang di lantai ini sudah takluk! Gerbang Kamar Bos kini terbuka.'
                          : `Kalahkan seluruh ${currentFloor.topics.length} ruang di lantai ini terlebih dahulu untuk membuka segel Kamar Bos (${completedOnFloor}/${currentFloor.topics.length} selesai).`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                    {activeNodeId === currentFloor.boss.id && (
                      <div className="flex items-center gap-1.5 bg-[#0d0a1a] border-2 border-[#38d864] px-2 py-1">
                        <AvatarSprite avatarId={avatarId} size={28} />
                        <span className="font-pixel text-[10px] text-[#38d864]">POSISI</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <RelicSprite iconType={currentFloor.boss.relic.iconType} size={32} />
                      <button
                        type="button"
                        disabled={!floorBossUnlocked}
                        onClick={handleOpenBoss}
                        className={`pixel-btn px-4 py-2.5 font-pixel text-[10px] sm:text-xs gap-2 whitespace-nowrap ${
                          floorBossDefeated
                            ? 'bg-[#1d8a3d] text-[#f4f1ea]'
                            : floorBossUnlocked
                            ? isDlcFloorActive
                              ? 'bg-[#22d3ee] text-[#0d0a1a]'
                              : 'bg-[#e83b47] text-[#f4f1ea]'
                            : 'bg-[#16112b] text-[#d8d3ec]'
                        }`}
                      >
                        <PixelSwordSprite size={16} />
                        <span>
                          {floorBossDefeated
                            ? 'LIHAT TANTANGAN BOS'
                            : floorBossUnlocked
                            ? 'TANTANG BOS!'
                            : 'BOS TERKUNCI'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </m.section>
    </div>
  );
};
