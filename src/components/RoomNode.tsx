import React from 'react';
import { m } from 'framer-motion';
import type { TopicItem } from '../data/roadmap';
import { calculateRoomXP } from '../game/formulas';
import { AvatarSprite, MonsterSprite, PixelLockSprite, PixelSwordSprite } from './PixelSprites';

interface RoomNodeProps {
  topic: TopicItem;
  monsterType: string;
  unlocked: boolean;
  completed: boolean;
  isPlayerHere: boolean;
  newlyUnlocked: boolean;
  avatarId: string;
  reduceMotion?: boolean;
  bestQuizScore?: number;
  zigzagAlign: 'left' | 'center' | 'right';
  onSelect: (topicId: string) => void;
}

const RoomNodeBase: React.FC<RoomNodeProps> = ({
  topic,
  monsterType,
  unlocked,
  completed,
  isPlayerHere,
  newlyUnlocked,
  avatarId,
  reduceMotion = false,
  bestQuizScore,
  zigzagAlign,
  onSelect,
}) => {
  const roomXP = calculateRoomXP(topic.weeks);
  const isDlcTopic = topic.floorId === 7;

  const alignmentClass =
    zigzagAlign === 'left'
      ? 'md:mr-auto md:ml-4'
      : zigzagAlign === 'right'
      ? 'md:ml-auto md:mr-4'
      : 'md:mx-auto';

  const statusBorderClass = completed
    ? 'pixel-box-green'
    : unlocked
    ? isDlcTopic
      ? 'pixel-box border-[#22d3ee] bg-[#0d1c2e]'
      : 'pixel-box-gold'
    : 'pixel-box bg-[#100c20] border-[#4f4382]';

  return (
    <m.div
      initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
      animate={
        newlyUnlocked && !reduceMotion
          ? { opacity: 1, y: 0, scale: [1, 1.05, 1] }
          : { opacity: 1, y: 0, scale: 1 }
      }
      transition={{ duration: reduceMotion ? 0.1 : 0.25 }}
      className={`perf-contain-card relative w-full md:w-[76%] lg:w-[68%] ${alignmentClass}`}
    >
      <button
        type="button"
        disabled={!unlocked}
        onClick={() => onSelect(topic.id)}
        aria-label={`Ruang Topik ${topic.number}: ${topic.name}. Status: ${
          completed ? 'Sudah Ditaklukkan' : unlocked ? 'Terbuka, Siap Diserang' : 'Terkunci'
        }`}
        className={`w-full text-left p-3.5 sm:p-4 transition-transform ${statusBorderClass} ${
          unlocked
            ? 'cursor-pointer hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-dashed focus-visible:outline-[#f5b935]'
            : 'cursor-not-allowed'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Left: Monster or Lock Sprite + Topic Info */}
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
            <div
              className={`w-14 h-14 shrink-0 border-2 flex items-center justify-center relative ${
                completed
                  ? 'bg-[#0a1714] border-[#38d864]'
                  : unlocked
                  ? isDlcTopic
                    ? 'bg-[#0b1626] border-[#22d3ee]'
                    : 'bg-[#16101f] border-[#f5b935]'
                  : 'bg-[#120d26] border-[#6455a8]'
              }`}
            >
              {unlocked ? (
                <MonsterSprite
                  type={monsterType}
                  size={44}
                  state={completed ? 'defeated' : 'idle'}
                />
              ) : (
                <PixelLockSprite size={28} />
              )}

              {/* Room Number Corner Tag (>= 10px readable pixel badge) */}
              <span className="absolute -top-2.5 -left-2 bg-[#0d0a1a] border border-[#f4f1ea] px-1.5 py-0.5 font-pixel text-[10px] leading-none text-[#f5b935]">
                #{topic.number}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              {/* Parallel / Guild Quest / DLC Kicker */}
              {topic.parallel && (
                <div className="font-pixel text-[10px] text-[#3ac5eb] mb-1 leading-snug">
                  {topic.floorId === 1
                    ? '★ SIDE QUEST PARALEL (TERBUKA SEJAK AWAL LANTAI 1)'
                    : '★ GUILD QUEST PARALEL (EFEKTIF BERSAMA FASE 2–4)'}
                </div>
              )}

              {isDlcTopic && (
                <div className="font-pixel text-[10px] text-[#22d3ee] mb-1 leading-snug">
                  ✨ EKSPANSI GENAI &amp; AGEN (OPSIONAL)
                </div>
              )}

              {topic.recommendedFloor !== undefined && (
                <div className="inline-block bg-[#16112b] border border-[#3ac5eb] px-2 py-0.5 font-pixel text-[10px] text-[#3ac5eb] mb-1">
                  📌 Rekomendasi: Pasangan Lantai {topic.recommendedFloor}
                </div>
              )}

              <div
                className={`font-pixel text-xs sm:text-sm leading-snug ${
                  unlocked ? 'text-[#f4f1ea]' : 'text-[#d8d3ec]'
                }`}
              >
                {topic.name}
              </div>

              <div
                className={`font-vt text-lg sm:text-xl mt-0.5 leading-snug ${
                  unlocked ? 'text-[#c8c0e4]' : 'text-[#b3aad1]'
                }`}
              >
                Cakupan: {topic.scope}
              </div>

              <div className="font-vt text-base sm:text-lg text-[#f5b935] mt-1 flex flex-wrap items-center gap-x-2 tabular-nums">
                <span className={unlocked ? 'text-[#f5b935]' : 'text-[#cbd5e1]'}>
                  Monster: {topic.monsterName}
                </span>
                <span aria-hidden="true">·</span>
                <span className={unlocked ? 'text-[#f5b935]' : 'text-[#cbd5e1]'}>
                  Estimasi: {topic.weeks.min}-{topic.weeks.max} minggu
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[#4ade80]">+{roomXP} XP</span>
                {bestQuizScore !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={bestQuizScore >= 70 ? 'text-[#3ac5eb]' : 'text-[#ff6b7a]'}>
                      Skor Kuis Terbaik: {bestQuizScore}%
                    </span>
                  </>
                )}
                {topic.relic && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#3ac5eb]">Relik: {topic.relic.name}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right: Player Sprite Presence & Action CTA Badge */}
          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 border-t sm:border-t-0 border-[#3a306e] pt-2 sm:pt-0">
            {isPlayerHere && (
              <m.div
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: reduceMotion ? 0 : 0.22 }}
                className="flex items-center gap-1.5 bg-[#0d0a1a] border-2 border-[#38d864] px-2 py-1"
                title="Posisi Petualang Saat Ini"
              >
                <AvatarSprite avatarId={avatarId} size={28} />
                <span className="font-pixel text-[10px] text-[#38d864]">POSISI</span>
              </m.div>
            )}

            <div
              className={`px-3 py-1.5 font-pixel text-[10px] border-2 flex items-center gap-1.5 whitespace-nowrap ${
                completed
                  ? 'bg-[#1d8a3d] text-[#f4f1ea] border-[#f4f1ea]'
                  : unlocked
                  ? isDlcTopic
                    ? 'bg-[#22d3ee] text-[#0d0a1a] border-[#f4f1ea]'
                    : 'bg-[#f5b935] text-[#0d0a1a] border-[#f4f1ea]'
                  : 'bg-[#16112b] text-[#d8d3ec] border-[#6455a8]'
              }`}
            >
              {completed ? (
                <span>✓ TAKLUK</span>
              ) : unlocked ? (
                <>
                  <PixelSwordSprite size={14} />
                  <span>MASUK RUANG</span>
                </>
              ) : (
                <span>TERKUNCI</span>
              )}
            </div>
          </div>
        </div>
      </button>
    </m.div>
  );
};

export const RoomNode = React.memo(RoomNodeBase);
RoomNode.displayName = 'RoomNode';
