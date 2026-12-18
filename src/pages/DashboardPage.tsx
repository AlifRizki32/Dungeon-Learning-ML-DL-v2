import React, { useMemo, useState } from 'react';
import {
  ALL_BADGES_WITH_DLC,
  ALL_RELICS_WITH_DLC,
  ALL_TOPICS,
  ALL_TOPICS_WITH_DLC,
  CORE_BOSS_IDS,
  DLC_FLOOR,
  FLOORS,
  ROADMAP_ASSUMPTIONS,
  TOWER_FLOOR,
} from '../data/roadmap';
import {
  DAILY_QUEST_REWARD_XP,
  getDailyQuestSummary,
  useGameStore,
} from '../store/useGameStore';
import {
  inferFloorIdFromIdentifier,
  useFloorsNeeded,
} from '../game/contentLoader';
import {
  calculateWeeksConquered,
  getDisplayStreak,
  getLevelProgress,
  isFloorUnlocked,
} from '../game/formulas';
import { getLocalDateKey } from '../game/campTracker';
import { getDueReviewItems, getLessonChunkById } from '../game/lessonEngine';
import {
  getActiveRelicEffects,
  getAvatarPerk,
  getFloor6Content,
  getTopicContent,
  getWeakestTopics,
  TOWER_RELICS,
} from '../game/spellbookEngine';
import { AvatarSprite, BadgeSprite, RelicSprite } from '../components/PixelSprites';
import { useSound } from '../hooks/useSound';

interface JournalSummaryEntry {
  chunkId: string;
  sourceLabel: string;
  chunkTitle: string;
  prompt: string;
  summaryText: string;
}

function resolveJournalEntry(chunkId: string, summaryText: string): JournalSummaryEntry {
  const chunk = getLessonChunkById(chunkId);
  const topicMatch = /^t(\d+)c/i.exec(chunkId);
  const questMatch = /^(m\d+)c/i.exec(chunkId);
  const dlcMatch = /^d(\d+)c/i.exec(chunkId);

  let sourceLabel = chunkId.toUpperCase();
  if (topicMatch) {
    const num = Number(topicMatch[1]);
    const topic = ALL_TOPICS_WITH_DLC.find((t) => t.number === num);
    sourceLabel = topic ? `Lantai ${topic.floorId} · Topik #${num}: ${topic.name}` : `Topik #${num}`;
  } else if (dlcMatch) {
    const dlcIdx = Number(dlcMatch[1]);
    const topic = DLC_FLOOR.topics[dlcIdx - 1];
    sourceLabel = topic
      ? `Ekspansi GenAI · Topik #${topic.number}: ${topic.name}`
      : `Ekspansi GenAI · Modul ${dlcIdx}`;
  } else if (questMatch) {
    const qId = questMatch[1].toLowerCase();
    const quest = getFloor6Content().quests.find((q) => q.id === qId);
    sourceLabel = quest
      ? `Menara Master (${qId.toUpperCase()}): ${quest.title}`
      : `Menara Master (${qId.toUpperCase()})`;
  }

  return {
    chunkId,
    sourceLabel,
    chunkTitle: chunk?.title || `Potongan ${chunkId}`,
    prompt: chunk?.summaryPrompt || 'Ringkasan pribadi (Tahap 7)',
    summaryText: summaryText.trim(),
  };
}

export const DashboardPage: React.FC = () => {
  const playerName = useGameStore((s) => s.playerName);
  const avatarId = useGameStore((s) => s.avatarId);
  const xp = useGameStore((s) => s.xp);
  const streak = useGameStore((s) => s.streak);
  const lastActiveDate = useGameStore((s) => s.lastActiveDate);
  const streakShield = useGameStore((s) => s.streakShield);
  const completedRooms = useGameStore((s) => s.completedRooms);
  const defeatedBosses = useGameStore((s) => s.defeatedBosses);
  const towerCompleted = useGameStore((s) => s.towerCompleted);
  const specialization = useGameStore((s) => s.specialization);
  const certificateIssuedAt = useGameStore((s) => s.certificateIssuedAt);
  const quizBestScores = useGameStore((s) => s.quizBestScores);
  const reviewQueue = useGameStore((s) => s.reviewQueue);
  const dailyQuests = useGameStore((s) => s.dailyQuests);
  const summaries = useGameStore((s) => s.summaries);
  const badges = useGameStore((s) => s.badges);
  const relics = useGameStore((s) => s.relics);
  const evidenceNotes = useGameStore((s) => s.evidenceNotes);
  const unlockedDlcPreview = useGameStore((s) => s.unlockedDlcPreview);

  const selectFloor = useGameStore((s) => s.selectFloor);
  const openRoomBattle = useGameStore((s) => s.openRoomBattle);
  const setView = useGameStore((s) => s.setView);
  const { playClick } = useSound();

  // Granular loading: fetch lessons ONLY for floors referenced in reviewQueue/summaries (fallback [1])
  const neededLessonFloorIds = useMemo(() => {
    const ids = new Set<number>();
    for (const reviewId of Object.keys(reviewQueue || {})) {
      const floorId = inferFloorIdFromIdentifier(reviewId);
      if (floorId !== null) ids.add(floorId);
    }
    for (const [chunkId, text] of Object.entries(summaries || {})) {
      if (typeof text === 'string' && text.trim().length > 0) {
        const floorId = inferFloorIdFromIdentifier(chunkId);
        if (floorId !== null) ids.add(floorId);
      }
    }
    if (ids.size === 0) ids.add(1);
    return Array.from(ids).sort((a, b) => a - b);
  }, [reviewQueue, summaries]);

  // Content-only for Guild Hall (F5), Menara Master (F6), and any floors in quizBestScores
  const neededContentFloorIds = useMemo(() => {
    const ids = new Set<number>([5, 6]);
    for (const topicId of Object.keys(quizBestScores || {})) {
      const floorId = inferFloorIdFromIdentifier(topicId);
      if (floorId !== null) ids.add(floorId);
    }
    return Array.from(ids).sort((a, b) => a - b);
  }, [quizBestScores]);

  const lessonsReady = useFloorsNeeded(neededLessonFloorIds, true);
  const contentReady = useFloorsNeeded(neededContentFloorIds, false);
  const allContentLoaded = lessonsReady && contentReady;
  const floor6Content = getFloor6Content();

  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const todayKey = getLocalDateKey();
  const levelInfo = getLevelProgress(xp);
  const avatarPerk = useMemo(() => getAvatarPerk(avatarId), [avatarId]);
  const relicEffects = useMemo(() => getActiveRelicEffects(relics), [relics]);
  const activeStreak = getDisplayStreak(streak, lastActiveDate, todayKey, {
    lastShieldUsedWeek: streakShield?.lastUsedWeek ?? null,
    relicShieldEnabled: relicEffects.streakShieldEnabled,
  });

  const coreCompletedRoomsCount = useMemo(
    () => ALL_TOPICS.filter((t) => completedRooms.includes(t.id)).length,
    [completedRooms]
  );
  const coreDefeatedBossesCount = useMemo(
    () => CORE_BOSS_IDS.filter((id) => defeatedBosses.includes(id)).length,
    [defeatedBosses]
  );
  const dlcCompletedRoomsCount = useMemo(
    () => DLC_FLOOR.topics.filter((t) => completedRooms.includes(t.id)).length,
    [completedRooms]
  );
  const dlcBossDefeated = defeatedBosses.includes(DLC_FLOOR.boss.id);
  const dlcUnlocked = isFloorUnlocked(DLC_FLOOR.id, defeatedBosses, {
    freeExploreDlc: unlockedDlcPreview,
  });

  const weeksStats = calculateWeeksConquered(completedRooms);
  const weakestTopics = getWeakestTopics(quizBestScores, 6);
  const guildFloor = FLOORS.find((f) => f.id === 5);
  const totalRelicsAvailable = ALL_RELICS_WITH_DLC.length + TOWER_RELICS.length;

  const dueReviewCount = useMemo(
    () => getDueReviewItems(reviewQueue, todayKey, 10).totalDueCount,
    [reviewQueue, todayKey, allContentLoaded]
  );

  const dailyQuestItems = useMemo(
    () => getDailyQuestSummary(dailyQuests, todayKey),
    [dailyQuests, todayKey]
  );
  const claimedDailyQuestsCount = dailyQuestItems.filter((q) => q.claimed).length;

  const journalEntries = useMemo<JournalSummaryEntry[]>(() => {
    return Object.entries(summaries || {})
      .filter(([, text]) => typeof text === 'string' && text.trim().length > 0)
      .sort(([idA], [idB]) => idA.localeCompare(idB, undefined, { numeric: true }))
      .map(([chunkId, text]) => resolveJournalEntry(chunkId, text));
  }, [summaries, allContentLoaded]);

  const handleExportJournalMarkdown = () => {
    playClick();
    if (journalEntries.length === 0) return;

    const lines: string[] = [
      `# Jurnal Ringkasan Belajar — Dungeon Belajar ML & DL`,
      ``,
      `- **Petualang:** ${playerName}`,
      `- **Kelas Avatar:** ${avatarPerk.avatarName} (${avatarPerk.perkName})`,
      `- **Level & Gelar:** Level ${levelInfo.level} — ${levelInfo.title} (${xp} XP)`,
      `- **Spesialisasi:** ${specialization || 'Belum dipilih'}`,
      `- **Diekspor pada:** ${todayKey}`,
      `- **Total Ringkasan:** ${journalEntries.length} catatan`,
      ``,
      `---`,
      ``,
    ];

    for (const entry of journalEntries) {
      lines.push(`## ${entry.sourceLabel}`);
      lines.push(`### ${entry.chunkTitle} (\`${entry.chunkId}\`)`);
      lines.push(`> *Pertanyaan panduan:* ${entry.prompt}`);
      lines.push(``);
      lines.push(entry.summaryText);
      lines.push(``);
    }

    const markdown = lines.join('\n');
    try {
      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `jurnal-ringkasan-ml-dl-${todayKey}.md`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setExportNotice(`Jurnal berisi ${journalEntries.length} ringkasan berhasil diunduh (.md)!`);
    } catch {
      setExportNotice('Gagal mengunduh file secara otomatis di browser ini.');
    }
    window.setTimeout(() => setExportNotice(null), 3500);
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-3 pb-14 space-y-6">
      {/* Section 1: Hero Summary & Key Metrics */}
      <section aria-label="Ringkasan Karakter dan Progres" className="pixel-box p-4 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b-2 border-[#3a306e] pb-4 mb-5">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 bg-[#120d26] border-2 border-[#f5b935] flex items-center justify-center shrink-0">
              <AvatarSprite avatarId={avatarId} size={64} />
            </div>
            <div>
              <div className="font-pixel text-sm sm:text-base text-[#f4f1ea]">
                {playerName}
              </div>
              <div className="font-vt text-2xl text-[#38d864]">
                Level {levelInfo.level} · Gelar: {levelInfo.title}
              </div>
              <div className="font-vt text-lg text-[#c0b8dd] tabular-nums">
                Total EXP: {xp} XP · Target Lv.{levelInfo.level + 1}: {levelInfo.nextLevelXP} XP · Kelas:{' '}
                <strong className="text-[#3ac5eb]">{avatarPerk.avatarName}</strong> ({avatarPerk.perkName})
              </div>
              <div className="font-vt text-lg text-[#f5b935] mt-0.5">
                Spesialisasi Pilihan:{' '}
                <strong className="text-[#f4f1ea]">
                  {specialization || 'Belum dipilih (Pilih di Quest #6 Menara Master)'}
                </strong>
                {certificateIssuedAt ? (
                  <span className="ml-2 text-[#38d864]">· ★ Piagam Diterbitkan</span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="bg-[#120d26] border-2 border-[#5c4e99] px-3 py-2 text-center">
              <div className="font-pixel text-[10px] text-[#c0b8dd]">STREAK</div>
              <div className="font-pixel text-sm text-[#f5b935] mt-1 tabular-nums">
                {activeStreak} hr
              </div>
            </div>
            <div className="bg-[#120d26] border-2 border-[#5c4e99] px-3 py-2 text-center">
              <div className="font-pixel text-[10px] text-[#c0b8dd]">RUANG INTI</div>
              <div className="font-pixel text-sm text-[#38d864] mt-1 tabular-nums">
                {coreCompletedRoomsCount}/{ALL_TOPICS.length}
              </div>
            </div>
            <div className="bg-[#120d26] border-2 border-[#5c4e99] px-3 py-2 text-center">
              <div className="font-pixel text-[10px] text-[#c0b8dd]">BOS INTI</div>
              <div className="font-pixel text-sm text-[#ff6b7a] mt-1 tabular-nums">
                {coreDefeatedBossesCount}/{CORE_BOSS_IDS.length}
              </div>
            </div>
            <div className="bg-[#120d26] border-2 border-[#5c4e99] px-3 py-2 text-center">
              <div className="font-pixel text-[10px] text-[#c0b8dd]">RELIK</div>
              <div className="font-pixel text-sm text-[#3ac5eb] mt-1 tabular-nums">
                {relics.length}/{totalRelicsAvailable}
              </div>
            </div>
            <button
              type="button"
              data-testid="dashboard-review-badge-btn"
              onClick={() => {
                playClick();
                setView('review');
              }}
              className="bg-[#120d26] border-2 border-[#f5b935] hover:bg-[#1f193d] px-3 py-2 text-center cursor-pointer"
            >
              <div className="font-pixel text-[10px] text-[#f5b935]">ULASAN</div>
              <div
                data-testid="dashboard-review-due-count"
                className="font-pixel text-xs text-[#38d864] mt-1 tabular-nums"
              >
                {dueReviewCount} jatuh tempo
              </div>
            </button>
          </div>
        </div>

        {/* Weeks Conquered vs Total Estimated Weeks */}
        <div className="pixel-box-gold p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <div>
              <h2 className="font-pixel text-xs sm:text-sm text-[#f5b935]">
                MINGGU DITAKLUKKAN VS TOTAL ESTIMASI MINGGU
              </h2>
              <p className="font-vt text-lg text-[#c0b8dd]">
                Akumulasi beban minggu dari 28 topik inti (Lantai 1–5) yang sudah kamu taklukkan.
              </p>
            </div>
            <div className="font-pixel text-xs text-[#38d864] tabular-nums">
              {weeksStats.conqueredMin}-{weeksStats.conqueredMax} / {weeksStats.rawTotalMin}-{weeksStats.rawTotalMax} minggu ({weeksStats.percentConquered}%)
            </div>
          </div>

          <div
            className="w-full h-5 bg-[#0d0a1a] border-2 border-[#f5b935] p-0.5 mb-2"
            role="progressbar"
            aria-valuenow={weeksStats.percentConquered}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Persentase minggu kurikulum yang telah ditaklukkan"
          >
            <div
              className="h-full bg-[#38d864] transition-[width] duration-300"
              style={{ width: `${weeksStats.percentConquered}%` }}
            />
          </div>

          <div className="font-vt text-lg text-[#f4f1ea] tabular-nums">
            Setara progres efektif (setelah overlap paralel):{' '}
            <strong className="text-[#38d864]">
              ~{weeksStats.effectiveConqueredMin}-{weeksStats.effectiveConqueredMax} minggu
            </strong>{' '}
            dari total efektif <strong className="text-[#f5b935]">66-88 minggu</strong>.
          </div>
        </div>
      </section>

      {/* Section 1.5: Daily Micro-Quests Panel (3 Daily Quests -> +15 XP each) */}
      <section
        aria-label="Misi Mikro Harian"
        data-testid="dashboard-daily-quests"
        className="pixel-box p-4 sm:p-6 border-[#38d864]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-[#38d864] pb-3 mb-4">
          <div>
            <div className="font-pixel text-[10px] text-[#3ac5eb] mb-1">
              MISI MIKRO HARIAN · {todayKey}
            </div>
            <h2 className="font-pixel text-xs sm:text-sm text-[#38d864]">
              TARGET HARIAN PETUALANG (+{DAILY_QUEST_REWARD_XP} XP / MISI)
            </h2>
          </div>
          <span className="font-pixel text-[10px] px-2.5 py-1 bg-[#0d0a1a] border border-[#f5b935] text-[#f5b935] tabular-nums">
            SELESAI: {claimedDailyQuestsCount}/{dailyQuestItems.length} (+
            {claimedDailyQuestsCount * DAILY_QUEST_REWARD_XP} XP)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {dailyQuestItems.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
            const actionLabel =
              q.id === 'chunk'
                ? 'Pelajari Potongan →'
                : q.id === 'review'
                ? 'Buka Ulasan Harian →'
                : 'Masuk Pertarungan / Dojo →';
            const handleAction = () => {
              playClick();
              if (q.id === 'review') {
                setView('review');
              } else if (q.id === 'battle') {
                setView('grimoire');
              } else {
                setView('dungeon');
              }
            };

            return (
              <div
                key={q.id}
                data-testid={`daily-quest-card-${q.id}`}
                className={`p-4 border-2 flex flex-col justify-between gap-3 ${
                  q.completed
                    ? 'bg-[#0a1714] border-[#38d864]'
                    : 'bg-[#120d26] border-[#5c4e99]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-pixel text-[10px] px-2 py-0.5 border ${
                        q.completed
                          ? 'bg-[#132924] text-[#38d864] border-[#38d864]'
                          : 'bg-[#0d0a1a] text-[#f5b935] border-[#f5b935]'
                      }`}
                    >
                      {q.completed ? `✓ +${q.xpReward} XP DIRAIH` : `HADIAH +${q.xpReward} XP`}
                    </span>
                    <span className="font-pixel text-[10px] text-[#3ac5eb] tabular-nums">
                      {q.progress}/{q.target}
                    </span>
                  </div>
                  <div className="font-vt text-xl text-[#f4f1ea] font-semibold leading-snug">
                    {q.title}
                  </div>
                  <div className="w-full h-2.5 bg-[#0d0a1a] border border-[#5c4e99] overflow-hidden">
                    <div
                      className="h-full transition-[width] duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: q.completed ? '#38d864' : '#f5b935',
                      }}
                    />
                  </div>
                </div>

                {!q.completed && (
                  <button
                    type="button"
                    onClick={handleAction}
                    className="pixel-btn w-full py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]"
                  >
                    {actionLabel}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: "Kelemahan" — Lowest-Scoring Topics from Jurus Rahasia Quiz Engine */}
      <section
        aria-label="Analisis Kelemahan dan Rekor Kuis Jurus Rahasia"
        className="pixel-box-red p-4 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-[#e83b47] pb-3 mb-4">
          <div>
            <h2 className="font-pixel text-sm text-[#f5b935]">
              KELEMAHAN &amp; EVALUASI JURUS RAHASIA
            </h2>
            <p className="font-vt text-xl text-[#f4f1ea]">
              Menyoroti topik dengan skor kuis terendah agar kamu tahu konsep mana yang perlu diperkuat.
            </p>
          </div>
          <span className="font-pixel text-[10px] text-[#3ac5eb] tabular-nums">
            Topik Diuji: {Object.keys(quizBestScores).length}
          </span>
        </div>

        {weakestTopics.length === 0 ? (
          <div className="bg-[#120d26] border-2 border-[#5c4e99] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="font-vt text-xl text-[#c0b8dd]">
              Belum ada rekor kuis Jurus Rahasia yang tercatat. Masuk ke Ruang Lantai 1 dan tantang monster untuk menguji pemahaman konsepmu!
            </p>
            <button
              type="button"
              onClick={() => {
                playClick();
                selectFloor(1);
              }}
              className="pixel-btn px-3.5 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px] whitespace-nowrap shrink-0"
            >
              MULAI DI LANTAI 1 →
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {weakestTopics.map((item, idx) => {
              const isWeak = item.bestScorePercent < 80;
              const isLowest = idx === 0 && item.bestScorePercent < 100;
              return (
                <div
                  key={item.topicId}
                  className={`p-3.5 border-2 flex flex-col justify-between gap-3 ${
                    isWeak
                      ? 'bg-[#291324] border-[#e83b47]'
                      : item.bestScorePercent < 100
                      ? 'bg-[#16101f] border-[#f5b935]'
                      : 'bg-[#132924] border-[#38d864]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-pixel text-[10px] text-[#f5b935]">
                        LANTAI {item.floorId} · TOPIK #{item.number}
                      </span>
                      <span
                        className={`font-pixel text-[10px] px-1.5 py-0.5 border tabular-nums ${
                          isWeak
                            ? 'bg-[#0d0a1a] text-[#ff6b7a] border-[#e83b47]'
                            : item.bestScorePercent < 100
                            ? 'bg-[#0d0a1a] text-[#f5b935] border-[#f5b935]'
                            : 'bg-[#0d0a1a] text-[#38d864] border-[#38d864]'
                        }`}
                      >
                        Skor: {item.bestScorePercent}%
                      </span>
                    </div>

                    <div className="font-pixel text-xs text-[#f4f1ea] leading-snug">
                      {item.name}
                    </div>

                    <div className="font-vt text-lg text-[#c0b8dd] mt-1">
                      {isWeak
                        ? '⚠ Prioritas Kelemahan Utama: Skor masih di bawah 80%. Latih kembali konsep ini!'
                        : isLowest
                        ? '⚡ Area Peningkatan: Topik dengan skor terendah dari seluruh percobaanmu.'
                        : item.bestScorePercent < 100
                        ? 'Cukup kuat (80%), tantang ulang untuk meraih 100% sempurna!'
                        : '✓ Penguasaan Sempurna (100% Kritikal)!'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      selectFloor(item.floorId);
                      openRoomBattle(item.topicId);
                    }}
                    className="pixel-btn w-full py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]"
                  >
                    LATIH ULANG TOPIK #{item.number} →
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Per-Phase Progress (Core L1-L6 + Optional DLC Floor 7) */}
      <section aria-label="Progres Per Fase dan Lantai" className="pixel-box p-4 sm:p-6">
        <h2 className="font-pixel text-sm text-[#f5b935] mb-4">
          PROGRES PER FASE (LANTAI 1–6 &amp; EKSPANSI OPSIONAL)
        </h2>

        <div className="space-y-3.5">
          {FLOORS.map((floor) => {
            const doneCount = floor.topics.filter((t) => completedRooms.includes(t.id)).length;
            const totalCount = floor.topics.length;
            const pct = Math.round((doneCount / totalCount) * 100);
            const bossDone = defeatedBosses.includes(floor.boss.id);
            const floorUnlocked = isFloorUnlocked(floor.id, defeatedBosses);

            return (
              <div
                key={floor.id}
                className="bg-[#120d26] border-2 border-[#5c4e99] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="font-pixel text-xs text-[#f4f1ea]">
                      {floor.phaseTitle}
                    </span>
                    <span className="font-vt text-lg text-[#f5b935] tabular-nums">
                      Estimasi: {floor.weeks.min}-{floor.weeks.max} minggu · {doneCount}/{totalCount} ruang ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-3.5 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
                    <div
                      className="h-full transition-[width] duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: floor.themeColor,
                      }}
                    />
                  </div>
                  <div className="font-vt text-base text-[#c0b8dd] mt-1">
                    Bos Lantai ({floor.boss.name}):{' '}
                    <span className={bossDone ? 'text-[#38d864]' : 'text-[#ff6b7a]'}>
                      {bossDone ? 'Sudah Dikalahkan ✓' : 'Belum Dikalahkan'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!floorUnlocked}
                  onClick={() => {
                    if (!floorUnlocked) return;
                    playClick();
                    selectFloor(floor.id);
                  }}
                  className="pixel-btn px-3 py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px] self-start md:self-center whitespace-nowrap"
                >
                  {floorUnlocked ? `BUKA LANTAI ${floor.floorNumber}` : 'TERKUNCI'}
                </button>
              </div>
            );
          })}

          {/* Floor 6: Menara Master Progress */}
          <div className="bg-[#120d26] border-2 border-[#f5b935] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="font-pixel text-xs text-[#f4f1ea]">
                  {TOWER_FLOOR.title} (Road to Master)
                </span>
                <span className="font-vt text-lg text-[#38d864] tabular-nums">
                  {towerCompleted.length}/{floor6Content.quests.length} Quest Selesai
                </span>
              </div>
              <div className="w-full h-3.5 bg-[#0d0a1a] border border-[#f5b935] p-0.5">
                <div
                  className="h-full bg-[#f5b935] transition-[width] duration-300"
                  style={{
                    width: `${Math.round(
                      (towerCompleted.length / Math.max(1, floor6Content.quests.length)) * 100
                    )}%`,
                  }}
                />
              </div>
              <div className="font-vt text-base text-[#c0b8dd] mt-1">
                Status Pintu Menara:{' '}
                <span
                  className={
                    coreDefeatedBossesCount >= CORE_BOSS_IDS.length
                      ? 'text-[#38d864]'
                      : 'text-[#f5b935]'
                  }
                >
                  {coreDefeatedBossesCount >= CORE_BOSS_IDS.length
                    ? 'Terbuka ✓ (5/5 Boss Inti Dikalahkan)'
                    : `Terkunci — Boss Inti dikalahkan: ${coreDefeatedBossesCount}/${CORE_BOSS_IDS.length}`}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                playClick();
                selectFloor(6);
              }}
              className="pixel-btn px-3 py-1.5 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px] self-start md:self-center whitespace-nowrap"
            >
              KE MENARA
            </button>
          </div>

          {/* Optional DLC Floor 7: Sayap GenAI & Agen */}
          <div className="bg-[#0d1b2a] border-2 border-[#22d3ee] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-pixel text-[10px] px-2 py-0.5 bg-[#0d0a1a] border border-[#22d3ee] text-[#22d3ee]">
                    OPSIONAL DLC
                  </span>
                  <span className="font-pixel text-xs text-[#f4f1ea]">
                    {DLC_FLOOR.shortTitle}
                  </span>
                </div>
                <span className="font-vt text-lg text-[#22d3ee] tabular-nums">
                  {dlcCompletedRoomsCount}/{DLC_FLOOR.topics.length} ruang (
                  {Math.round((dlcCompletedRoomsCount / DLC_FLOOR.topics.length) * 100)}%)
                </span>
              </div>
              <div className="w-full h-3.5 bg-[#0d0a1a] border border-[#22d3ee] p-0.5">
                <div
                  className="h-full bg-[#22d3ee] transition-[width] duration-300"
                  style={{
                    width: `${Math.round(
                      (dlcCompletedRoomsCount / DLC_FLOOR.topics.length) * 100
                    )}%`,
                  }}
                />
              </div>
              <div className="font-vt text-base text-[#c0b8dd] mt-1">
                Bos Ekspansi ({DLC_FLOOR.boss.name}):{' '}
                <span className={dlcBossDefeated ? 'text-[#38d864]' : 'text-[#f5b935]'}>
                  {dlcBossDefeated ? 'Sudah Dikalahkan ✓' : 'Belum Dikalahkan'}
                </span>{' '}
                · Tidak memblokir Lantai 4 maupun Menara Master.
              </div>
            </div>
            <button
              type="button"
              disabled={!dlcUnlocked}
              onClick={() => {
                if (!dlcUnlocked) return;
                playClick();
                selectFloor(DLC_FLOOR.id);
              }}
              className="pixel-btn px-3 py-1.5 bg-[#12263a] text-[#22d3ee] border-[#22d3ee] font-pixel text-[10px] self-start md:self-center whitespace-nowrap"
            >
              {dlcUnlocked ? 'BUKA SAYAP GENAI' : 'KALAHKAN BOS L3'}
            </button>
          </div>
        </div>
      </section>

      {/* Section 4: Personal Learning Summary Journal (Stage 7 Summaries + Markdown Export) */}
      <section
        aria-label="Jurnal Ringkasan Pribadi"
        data-testid="dashboard-summary-journal"
        className="pixel-box p-4 sm:p-6 border-[#3ac5eb]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-[#3ac5eb] pb-3 mb-4">
          <div>
            <h2 className="font-pixel text-xs sm:text-sm text-[#3ac5eb]">
              📓 JURNAL RINGKASAN PRIBADI ({journalEntries.length} CATATAN)
            </h2>
            <p className="font-vt text-xl text-[#c0b8dd] mt-0.5">
              Seluruh ringkasan Tahap 7 yang kamu tulis sendiri saat belajar potongan materi di Dungeon.
            </p>
          </div>
          <button
            type="button"
            data-testid="export-journal-md-btn"
            disabled={journalEntries.length === 0}
            onClick={handleExportJournalMarkdown}
            className="pixel-btn px-4 py-2 bg-[#3ac5eb] text-[#0d0a1a] font-pixel text-[10px] whitespace-nowrap shrink-0"
          >
            ⬇ Ekspor Jurnal (.md)
          </button>
        </div>

        {exportNotice && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 bg-[#0a1714] border-2 border-[#38d864] px-3.5 py-2 font-vt text-lg text-[#38d864]"
          >
            ✓ {exportNotice}
          </div>
        )}

        {journalEntries.length === 0 ? (
          <div className="bg-[#120d26] border-2 border-[#5c4e99] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="font-vt text-xl text-[#c0b8dd]">
              Belum ada ringkasan pribadi tersimpan. Saat mempelajari potongan materi, tulis pemahamanmu dengan kata-katamu sendiri pada{' '}
              <strong className="text-[#f4f1ea]">Tahap 7 (Ringkasan)</strong> agar terkumpul di jurnal ini!
            </p>
            <button
              type="button"
              onClick={() => {
                playClick();
                setView('dungeon');
              }}
              className="pixel-btn px-3.5 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px] whitespace-nowrap shrink-0"
            >
              MULAI BELAJAR →
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[28rem] overflow-y-auto pr-1">
            {journalEntries.map((entry) => (
              <article
                key={entry.chunkId}
                className="perf-contain-card bg-[#120d26] border-2 border-[#5c4e99] p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-pixel text-[10px] text-[#3ac5eb]">
                    {entry.sourceLabel}
                  </span>
                  <span className="font-mono text-xs text-[#94a3b8]">
                    {entry.chunkId}
                  </span>
                </div>
                <div className="font-pixel text-xs text-[#f5b935] leading-snug">
                  {entry.chunkTitle}
                </div>
                <p className="font-vt text-base text-[#94a3b8] italic leading-snug">
                  {entry.prompt}
                </p>
                <div className="bg-[#0d0a1a] border border-[#3a306e] p-2.5">
                  <p className="font-vt text-lg text-[#f4f1ea] leading-relaxed break-words">
                    {entry.summaryText}
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Section 5: Total Time Table (79-104 -> 75-100 -> 66-88 weeks) */}
      <section aria-label="Tabel Perhitungan Total Waktu Belajar" className="pixel-box p-4 sm:p-6">
        <h2 className="font-pixel text-sm text-[#3ac5eb] mb-2">
          TABEL RINGKASAN TOTAL WAKTU BELAJAR (66-88 MINGGU SETELAH OVERLAP)
        </h2>
        <p className="font-vt text-xl text-[#c0b8dd] mb-4">
          {ROADMAP_ASSUMPTIONS.disclaimer}
        </p>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse font-vt text-lg sm:text-xl text-left">
            <thead>
              <tr className="bg-[#120d26] border-b-2 border-[#5c4e99] text-[#f5b935] font-pixel text-[10px]">
                <th className="p-3">TAHAP PERHITUNGAN</th>
                <th className="p-3">RENTANG MINGGU</th>
                <th className="p-3">KETERANGAN</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3a306e] tabular-nums">
              <tr className="bg-[#16112b]">
                <td className="p-3 text-[#f4f1ea] font-bold">
                  1. Total Sebelum Paralel (Fase 1 - Fase 5 Berurutan)
                </td>
                <td className="p-3 text-[#f5b935] font-bold">79 - 104 minggu</td>
                <td className="p-3 text-[#c0b8dd]">
                  Penjumlahan mentah Fase 1 (17-23), Fase 2 (13-16), Fase 3 (18-22), Fase 4 (13-18), dan Fase 5 (18-25).
                </td>
              </tr>
              <tr className="bg-[#120d26]">
                <td className="p-3 text-[#f4f1ea] font-bold">
                  2. Setelah Python (No. 6) Berjalan Paralel
                </td>
                <td className="p-3 text-[#3ac5eb] font-bold">75 - 100 minggu</td>
                <td className="p-3 text-[#c0b8dd]">
                  Topik 6 (Python untuk data, 3-4 minggu) dipelajari paralel bersama Topik 2-3 di Fase 1.
                </td>
              </tr>
              <tr className="bg-[#132924]">
                <td className="p-3 text-[#38d864] font-bold">
                  3. Total Efektif Setelah Fase 5 Paralel Lewat Proyek
                </td>
                <td className="p-3 text-[#38d864] font-bold">
                  66 - 88 minggu (15-20 bulan @ 8-10 jam/minggu)
                </td>
                <td className="p-3 text-[#f4f1ea]">
                  Fase 5 paling efektif dikerjakan paralel bersama Fase 2-4 melalui proyek nyata. Pada 20 jam/minggu durasinya kira-kira separuhnya.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 6: Portofolio Bukti (Floor 5 Guild Quests & Floor 6 Menara Master Evidence Notes) */}
      {guildFloor && (
        <section
          aria-label="Portofolio bukti"
          className="pixel-box p-4 sm:p-6 border-[#fb923c]"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-[#fb923c] pb-3 mb-4">
            <div>
              <h2 className="font-pixel text-sm text-[#fb923c]">
                PORTOFOLIO BUKTI (GUILD HALL LANTAI 5 &amp; MENARA MASTER LANTAI 6)
              </h2>
              <p className="font-vt text-xl text-[#f4f1ea]">
                Catatan bukti nyata dari 8 Guild Quest (Topik #21–#28) dan 7 Quest Menara Master (m1–m7).
              </p>
            </div>
            <span className="font-vt text-base text-[#c0b8dd] bg-[#120d26] border border-[#fb923c] px-2.5 py-1">
              Catatan ini hanya tersimpan di browser ini.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {guildFloor.topics.map((topic) => {
              const isCompleted = completedRooms.includes(topic.id);
              const note = (
                evidenceNotes[topic.id] ||
                evidenceNotes[String(topic.number)] ||
                ''
              ).trim();
              const topicContent = getTopicContent(topic.id);
              const relicName = topic.relic?.name || topicContent?.relic || 'Relik Guild';

              return (
                <div
                  key={topic.id}
                  className={`perf-contain-card p-3.5 border-2 flex flex-col justify-between gap-2.5 ${
                    isCompleted
                      ? 'bg-[#132924] border-[#38d864]'
                      : 'bg-[#120d26] border-[#fb923c]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-pixel text-[10px] text-[#fb923c]">
                        QUEST #{topic.number} · {relicName.toUpperCase()}
                      </span>
                      <span
                        className={`font-pixel text-[10px] px-1.5 py-0.5 border ${
                          isCompleted
                            ? 'bg-[#0a1714] text-[#38d864] border-[#38d864]'
                            : 'bg-[#0d0a1a] text-[#f5b935] border-[#f5b935]'
                        }`}
                      >
                        {isCompleted ? 'SELESAI ✓' : 'TERBUKA'}
                      </span>
                    </div>

                    <div className="font-pixel text-xs text-[#f4f1ea] leading-snug">
                      {topic.name}
                    </div>

                    <div className="mt-2 bg-[#0d0a1a] border border-[#5c4e99] p-2.5">
                      <div className="font-pixel text-[10px] text-[#f5b935] mb-1">
                        CATATAN BUKTI:
                      </div>
                      {note ? (
                        <p className="font-vt text-lg text-[#f4f1ea] break-words leading-snug">
                          {note}
                        </p>
                      ) : (
                        <p className="font-vt text-base text-[#94a3b8] italic">
                          Belum ada catatan bukti ({topicContent?.evidenceHint || 'opsional'}).
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      selectFloor(5);
                      openRoomBattle(topic.id);
                    }}
                    className="pixel-btn w-full py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]"
                  >
                    {note ? 'UBAH CATATAN / BUKA QUEST →' : 'ISI CATATAN BUKTI DI GUILD HALL →'}
                  </button>
                </div>
              );
            })}

            {floor6Content.quests.map((quest, idx) => {
              const isCompleted = towerCompleted.includes(quest.id);
              const note = (evidenceNotes[quest.id] || '').trim();
              return (
                <div
                  key={quest.id}
                  className={`perf-contain-card p-3.5 border-2 flex flex-col justify-between gap-2.5 ${
                    isCompleted
                      ? 'bg-[#132924] border-[#38d864]'
                      : 'bg-[#120d26] border-[#f5b935]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-pixel text-[10px] text-[#f5b935]">
                        MENARA #{idx + 1} ({quest.id.toUpperCase()}) · {quest.relic.toUpperCase()}
                      </span>
                      <span
                        className={`font-pixel text-[10px] px-1.5 py-0.5 border ${
                          isCompleted
                            ? 'bg-[#0a1714] text-[#38d864] border-[#38d864]'
                            : 'bg-[#0d0a1a] text-[#f5b935] border-[#f5b935]'
                        }`}
                      >
                        {isCompleted ? 'SELESAI ✓' : 'MENARA'}
                      </span>
                    </div>

                    <div className="font-pixel text-xs text-[#f4f1ea] leading-snug">
                      {quest.title}
                    </div>

                    <div className="mt-2 bg-[#0d0a1a] border border-[#5c4e99] p-2.5">
                      <div className="font-pixel text-[10px] text-[#f5b935] mb-1">
                        CATATAN BUKTI:
                      </div>
                      {note ? (
                        <p className="font-vt text-lg text-[#f4f1ea] break-words leading-snug">
                          {note}
                        </p>
                      ) : (
                        <p className="font-vt text-base text-[#94a3b8] italic">
                          Belum ada catatan bukti ({quest.evidenceHint || 'opsional'}).
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      selectFloor(6);
                    }}
                    className="pixel-btn w-full py-1.5 bg-[#1f193d] text-[#f5b935] font-pixel text-[10px]"
                  >
                    {note ? 'UBAH CATATAN DI MENARA MASTER →' : 'BUKA MENARA MASTER →'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 7: Quick Badges & Canonical Relics Preview */}
      <section aria-label="Koleksi Lencana dan Relik Singkat" className="pixel-box p-4 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="font-pixel text-xs sm:text-sm text-[#f5b935]">
            LENCANA &amp; RELIK YANG TELAH DIRAIH
          </h2>
          <button
            type="button"
            onClick={() => {
              playClick();
              setView('inventory');
            }}
            className="pixel-btn px-3 py-1.5 bg-[#1f193d] text-[#3ac5eb] font-vt text-lg"
          >
            Lihat Inventori Lengkap →
          </button>
        </div>

        <div className="flex flex-wrap gap-3">
          {ALL_BADGES_WITH_DLC.map((b) => {
            const owned = badges.includes(b.id);
            return (
              <div
                key={b.id}
                className={`perf-contain-card flex items-center gap-2 px-3 py-2 border-2 ${
                  owned
                    ? 'bg-[#120d26] border-[#f5b935] text-[#f4f1ea]'
                    : 'bg-[#120d26] border-[#3a306e] text-[#94a3b8] opacity-65'
                }`}
              >
                <BadgeSprite badgeId={b.id} size={24} />
                <span className="font-vt text-lg">{b.name}</span>
              </div>
            );
          })}
          {ALL_RELICS_WITH_DLC.filter((r) => relics.includes(r.id)).map((r) => (
            <div
              key={r.id}
              className="perf-contain-card flex items-center gap-2 px-3 py-2 border-2 bg-[#132924] border-[#38d864] text-[#f4f1ea]"
            >
              <RelicSprite iconType={r.iconType} size={24} />
              <span className="font-vt text-lg">{r.name}</span>
            </div>
          ))}
          {TOWER_RELICS.filter((r) => relics.includes(r.id)).map((r) => (
            <div
              key={r.id}
              className="perf-contain-card flex items-center gap-2 px-3 py-2 border-2 bg-[#241b2f] border-[#f5b935] text-[#f4f1ea]"
            >
              <RelicSprite iconType={r.iconType} size={24} />
              <span className="font-vt text-lg">{r.name}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
