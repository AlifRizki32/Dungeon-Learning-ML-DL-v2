import React from 'react';
import {
  ALL_BADGES,
  ALL_RELICS,
  AVATARS,
  DLC_BADGES,
  DLC_RELICS,
} from '../data/roadmap';
import { useGameStore } from '../store/useGameStore';
import {
  TOWER_RELICS,
  getActiveRelicEffects,
  getAvatarPerk,
} from '../game/spellbookEngine';
import { useFloorContentOnly } from '../game/contentLoader';
import { AvatarSprite, BadgeSprite, PixelLockSprite, RelicSprite } from './PixelSprites';

function getSingleRelicEffectText(relicId: string): string | null {
  const res = getActiveRelicEffects([relicId]);
  return res.activeSources[0]?.effectSummary ?? null;
}

export const Inventory: React.FC = () => {
  const relics = useGameStore((s) => s.relics);
  const badges = useGameStore((s) => s.badges);
  const avatarId = useGameStore((s) => s.avatarId);
  const playerName = useGameStore((s) => s.playerName);
  const reviewMemoryPotions = useGameStore((s) => s.reviewMemoryPotions);

  // Load ONLY Floor 6 content JSON (skips lessons) so Tower relic descriptions stay synced
  useFloorContentOnly(6);

  const bossRelics = ALL_RELICS.filter((r) => r.id.startsWith('relic-boss-'));
  const guildRelics = ALL_RELICS.filter((r) => r.id.startsWith('relic-gq-'));
  const dlcRelic = DLC_RELICS[0];
  const dlcBadge = DLC_BADGES[0];

  const avatarPerk = getAvatarPerk(avatarId);
  const avatarMeta = AVATARS.find((a) => a.id === avatarPerk.id) ?? AVATARS[0];
  const relicEffects = getActiveRelicEffects(relics);

  const ownedCoreBadges = ALL_BADGES.filter((b) => badges.includes(b.id)).length;
  const ownedDlcBadge = dlcBadge ? badges.includes(dlcBadge.id) : false;
  const ownedCoreBossRelics = bossRelics.filter((r) => relics.includes(r.id)).length;
  const ownedDlcRelic = dlcRelic ? relics.includes(dlcRelic.id) : false;

  return (
    <div className="w-full max-w-6xl mx-auto px-3 pb-14 space-y-6">
      {/* Section 0: Active Class Perk & Combined Mechanical Relic Effects */}
      <section
        aria-label="Efek Aktif Kelas Avatar dan Relik"
        className="pixel-box-gold p-4 sm:p-6 bg-[#130f26]"
      >
        <div className="border-b-2 border-[#5c4e99] pb-3 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h1 className="font-pixel text-sm sm:text-base text-[#f5b935]">
              ⚡ EFEK MEKANIK AKTIF: KELAS &amp; RELIK
            </h1>
            <p className="font-vt text-xl text-[#c8c0e4]">
              Setiap kelas petualang dan relik yang kamu kumpulkan memberikan manfaat nyata dalam pertarungan &amp; ulasan harian.
            </p>
          </div>
          <span className="font-pixel text-[10px] px-2.5 py-1 bg-[#0d0a1a] border border-[#38d864] text-[#38d864] self-start sm:self-center">
            TOTAL RELIK: {relics.length}/{ALL_RELICS.length + DLC_RELICS.length + TOWER_RELICS.length}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Active Avatar Perk Card */}
          <div className="lg:col-span-5 bg-[#120d26] border-2 border-[#9b5de5] p-4 flex items-start gap-3.5">
            <div
              className="w-16 h-16 bg-[#0d0a1a] border-2 flex items-center justify-center shrink-0"
              style={{ borderColor: avatarMeta.color }}
            >
              <AvatarSprite avatarId={avatarId} size={50} />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="font-pixel text-[10px] text-[#c084fc]">
                KEUNGGULAN KELAS AKTIF · {playerName.toUpperCase()}
              </div>
              <div className="font-pixel text-xs text-[#f4f1ea]">
                {avatarPerk.avatarName} —{' '}
                <span className="text-[#f5b935]">{avatarPerk.perkName}</span>
              </div>
              <p className="font-vt text-lg text-[#f4f1ea] leading-snug">
                {avatarPerk.description}
              </p>
            </div>
          </div>

          {/* Combined Active Relic Bonuses Grid */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="bg-[#120d26] border-2 border-[#3ac5eb] p-3">
              <div className="font-pixel text-[10px] text-[#3ac5eb]">
                🧪 RAMUAN INGATAN EKSTRA (BOS)
              </div>
              <div className="font-vt text-2xl text-[#f4f1ea] tabular-nums mt-0.5">
                +{relicEffects.extraMemoryPotions}{' '}
                <span className="text-lg text-[#c8c0e4]">dari Relik (maks +3)</span>
              </div>
              <div className="font-vt text-base text-[#38d864]">
                {avatarPerk.extraBossPotions > 0
                  ? `+${avatarPerk.extraBossPotions} bonus Kelas · `
                  : ''}
                {avatarPerk.freeFormulaPeekPerBoss > 0
                  ? '1× Intip Gratis Kelas · '
                  : ''}
                Cadangan Ulasan Harian: +{reviewMemoryPotions}
              </div>
            </div>

            <div className="bg-[#120d26] border-2 border-[#22d3ee] p-3">
              <div className="font-pixel text-[10px] text-[#22d3ee]">
                🔍 LENSA ELIMINASI (RUANG &amp; BOS)
              </div>
              <div className="font-vt text-2xl text-[#f4f1ea] tabular-nums mt-0.5">
                {relicEffects.eliminationLensUses}×{' '}
                <span className="text-lg text-[#c8c0e4]">pemakaian (maks 3×)</span>
              </div>
              <div className="font-vt text-base text-[#c8c0e4]">
                Menghapus 1 opsi pengecoh salah di soal pilihan ganda Ruang (1×/ruang) &amp; Bos.
              </div>
            </div>

            <div className="bg-[#120d26] border-2 border-[#38d864] p-3">
              <div className="font-pixel text-[10px] text-[#38d864]">
                🛡 PERISAI STREAK MINGGUAN
              </div>
              <div className="font-vt text-2xl text-[#f4f1ea] mt-0.5">
                {relicEffects.streakShieldEnabled ? (
                  <span className="text-[#38d864]">AKTIF (Jeda 2 Hari)</span>
                ) : (
                  <span className="text-[#cbd5e1]">Standar (Jeda 1 Hari)</span>
                )}
              </div>
              <div className="font-vt text-base text-[#c8c0e4]">
                {relicEffects.streakShieldEnabled
                  ? 'Relik Perisai melindungi streak hingga jeda 2 hari (1×/minggu).'
                  : 'Kumpulkan relik Perisai (Bos L5 / GQ #25 / Menara m5) untuk proteksi 2 hari.'}
              </div>
            </div>

            <div className="bg-[#120d26] border-2 border-[#f5b935] p-3">
              <div className="font-pixel text-[10px] text-[#f5b935]">
                ✨ BONUS XP ULASAN HARIAN
              </div>
              <div className="font-vt text-2xl text-[#f4f1ea] tabular-nums mt-0.5">
                +{relicEffects.bonusReviewXpPct}%{' '}
                <span className="text-lg text-[#c8c0e4]">dari Relik (maks +50%)</span>
              </div>
              <div className="font-vt text-base text-[#c8c0e4]">
                {avatarPerk.reviewXpMultiplier > 1
                  ? 'Digabungkan dengan ×1.5 Disiplin Ulasan (Ksatria Data)!'
                  : 'Memperbesar XP & batas harian di halaman Ulasan Harian.'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 1: 5 Core Floor Boss Badges + Optional DLC Badge */}
      <section aria-label="Koleksi Lencana Bos Lantai" className="pixel-box p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b-2 border-[#3a306e] pb-3 mb-4">
          <div>
            <h2 className="font-pixel text-sm sm:text-base text-[#f5b935]">
              LENCANA PENAKLUK BOS ({ownedCoreBadges}/{ALL_BADGES.length} INTI
              {dlcBadge ? ` · ${ownedDlcBadge ? 1 : 0}/1 EKSPANSI` : ''})
            </h2>
            <p className="font-vt text-xl text-[#c8c0e4]">
              Diraih dengan mengalahkan Bos Lantai 1 hingga Lantai 5, ditambah Lencana Ekspansi Opsional GenAI (Lantai 7).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ALL_BADGES.map((badge) => {
            const owned = badges.includes(badge.id);
            return (
              <div
                key={badge.id}
                className={`perf-contain-card p-3.5 flex flex-col justify-between ${
                  owned ? 'pixel-box-gold' : 'pixel-box bg-[#100c20] border-[#4f4382]'
                }`}
              >
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-12 h-12 bg-[#120d26] border-2 border-[#f5b935] flex items-center justify-center shrink-0">
                    {owned ? (
                      <BadgeSprite badgeId={badge.id} size={36} />
                    ) : (
                      <PixelLockSprite size={24} />
                    )}
                  </div>
                  <div>
                    <div className="font-pixel text-[10px] text-[#f4f1ea] leading-snug">
                      {badge.name}
                    </div>
                    <span
                      className={`font-pixel text-[10px] ${
                        owned ? 'text-[#38d864]' : 'text-[#cbd5e1]'
                      }`}
                    >
                      {owned ? '✓ DIMILIKI' : 'TERKUNCI'}
                    </span>
                  </div>
                </div>
                <p className="font-vt text-lg text-[#c8c0e4] leading-snug">{badge.description}</p>
              </div>
            );
          })}

          {dlcBadge && (
            <div
              key={dlcBadge.id}
              className={`perf-contain-card p-3.5 flex flex-col justify-between ${
                ownedDlcBadge
                  ? 'pixel-box border-[#22d3ee] bg-[#0b1626]'
                  : 'pixel-box bg-[#0e1324] border-[#3b5b76]'
              }`}
            >
              <div className="flex items-center gap-3 mb-2">
                <div className="w-12 h-12 bg-[#0d0a1a] border-2 border-[#22d3ee] flex items-center justify-center shrink-0">
                  {ownedDlcBadge ? (
                    <BadgeSprite badgeId={dlcBadge.id} size={36} />
                  ) : (
                    <PixelLockSprite size={24} />
                  )}
                </div>
                <div>
                  <span className="font-pixel text-[10px] text-[#22d3ee] block">
                    ✨ EKSPANSI OPSIONAL L7
                  </span>
                  <div className="font-pixel text-[10px] text-[#f4f1ea] leading-snug">
                    {dlcBadge.name}
                  </div>
                  <span
                    className={`font-pixel text-[10px] ${
                      ownedDlcBadge ? 'text-[#38d864]' : 'text-[#cbd5e1]'
                    }`}
                  >
                    {ownedDlcBadge ? '✓ DIMILIKI' : 'TERKUNCI'}
                  </span>
                </div>
              </div>
              <p className="font-vt text-lg text-[#c8c0e4] leading-snug">{dlcBadge.description}</p>
            </div>
          )}
        </div>
      </section>

      {/* Section 2: 5 Core Boss Relics + DLC Floor 7 Relic ("Prisma Kebenaran GenAI") */}
      <section aria-label="Relik Agung Bos Lantai" className="pixel-box p-4 sm:p-6">
        <div className="border-b-2 border-[#3a306e] pb-3 mb-4">
          <h2 className="font-pixel text-sm sm:text-base text-[#38d864]">
            RELIK AGUNG BOS LANTAI ({ownedCoreBossRelics}/{bossRelics.length} INTI
            {dlcRelic ? ` · ${ownedDlcRelic ? 1 : 0}/1 EKSPANSI` : ''})
          </h2>
          <p className="font-vt text-xl text-[#c8c0e4]">
            Artefak utama yang dijatuhkan oleh kelima Bos Lantai inti dan Bos Ekspansi Sayap GenAI.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {bossRelics.map((relic) => {
            const owned = relics.includes(relic.id);
            const effectText = getSingleRelicEffectText(relic.id);
            return (
              <div
                key={relic.id}
                className={`perf-contain-card p-4 flex items-start gap-3.5 ${
                  owned ? 'pixel-box-green' : 'pixel-box bg-[#100c20] border-[#4f4382]'
                }`}
              >
                <div className="w-14 h-14 bg-[#120d26] border-2 border-[#38d864] flex items-center justify-center shrink-0">
                  {owned ? (
                    <RelicSprite iconType={relic.iconType} size={42} />
                  ) : (
                    <PixelLockSprite size={26} />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-pixel text-xs text-[#f4f1ea] leading-snug">{relic.name}</div>
                  <div className="font-vt text-base text-[#f5b935]">{relic.source}</div>
                  {effectText && (
                    <div
                      className={`inline-block px-2 py-0.5 border font-vt text-base leading-snug ${
                        owned
                          ? 'bg-[#0a1714] border-[#38d864] text-[#4ade80]'
                          : 'bg-[#16112b] border-[#5c4e99] text-[#cbd5e1]'
                      }`}
                    >
                      ⚡ {owned ? 'Aktif' : 'Efek'}: {effectText}
                    </div>
                  )}
                  <p className="font-vt text-lg text-[#c8c0e4] leading-snug">
                    {owned
                      ? relic.description
                      : 'Kalahkan Bos terkait untuk membuka segel relik ini.'}
                  </p>
                </div>
              </div>
            );
          })}

          {dlcRelic && (
            <div
              key={dlcRelic.id}
              className={`perf-contain-card p-4 flex items-start gap-3.5 ${
                ownedDlcRelic
                  ? 'pixel-box border-[#22d3ee] bg-[#0b1626]'
                  : 'pixel-box bg-[#0e1324] border-[#3b5b76]'
              }`}
            >
              <div className="w-14 h-14 bg-[#0d0a1a] border-2 border-[#22d3ee] flex items-center justify-center shrink-0">
                {ownedDlcRelic ? (
                  <RelicSprite iconType={dlcRelic.iconType} size={42} />
                ) : (
                  <PixelLockSprite size={26} />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <span className="font-pixel text-[10px] text-[#22d3ee] block">
                  ✨ RELIK EKSPANSI OPSIONAL (L7)
                </span>
                <div className="font-pixel text-xs text-[#f4f1ea] leading-snug">
                  {dlcRelic.name}
                </div>
                <div className="font-vt text-base text-[#f5b935]">{dlcRelic.source}</div>
                {(() => {
                  const effectText = getSingleRelicEffectText(dlcRelic.id);
                  return effectText ? (
                    <div
                      className={`inline-block px-2 py-0.5 border font-vt text-base leading-snug ${
                        ownedDlcRelic
                          ? 'bg-[#07222b] border-[#22d3ee] text-[#67e8f9]'
                          : 'bg-[#16112b] border-[#5c4e99] text-[#cbd5e1]'
                      }`}
                    >
                      ⚡ {ownedDlcRelic ? 'Aktif' : 'Efek'}: {effectText}
                    </div>
                  ) : null;
                })()}
                <p className="font-vt text-lg text-[#c8c0e4] leading-snug">
                  {ownedDlcRelic
                    ? dlcRelic.description
                    : 'Taklukkan Ilusionis Halusinasi Agung di Sayap GenAI & Agen (Opsional) untuk membuka relik ini.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 3: 8 Guild Quest Relics (Floor 5) */}
      <section aria-label="Relik Guild Quest Lantai 5" className="pixel-box p-4 sm:p-6">
        <div className="border-b-2 border-[#3a306e] pb-3 mb-4">
          <h2 className="font-pixel text-sm sm:text-base text-[#3ac5eb]">
            RELIK GUILD QUEST LANTAI 5 (
            {guildRelics.filter((r) => relics.includes(r.id)).length}/{guildRelics.length})
          </h2>
          <p className="font-vt text-xl text-[#c8c0e4]">
            Dijatuhkan oleh setiap ruang kompetensi dunia nyata (Topik 21–28) di Lantai 5: Aula Guild.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {guildRelics.map((relic) => {
            const owned = relics.includes(relic.id);
            const effectText = getSingleRelicEffectText(relic.id);
            return (
              <div
                key={relic.id}
                className={`perf-contain-card p-3.5 flex flex-col justify-between gap-2 ${
                  owned ? 'pixel-box-gold' : 'pixel-box bg-[#100c20] border-[#4f4382]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 bg-[#120d26] border-2 border-[#fb923c] flex items-center justify-center shrink-0">
                      {owned ? (
                        <RelicSprite iconType={relic.iconType} size={36} />
                      ) : (
                        <PixelLockSprite size={24} />
                      )}
                    </div>
                    <div>
                      <div className="font-pixel text-[10px] text-[#f4f1ea] leading-snug">
                        {relic.name}
                      </div>
                      <div className="font-vt text-base text-[#fb923c]">{relic.source}</div>
                    </div>
                  </div>
                  {effectText && (
                    <div
                      className={`px-2 py-0.5 border font-vt text-base leading-snug ${
                        owned
                          ? 'bg-[#0a1714] border-[#38d864] text-[#4ade80]'
                          : 'bg-[#16112b] border-[#5c4e99] text-[#cbd5e1]'
                      }`}
                    >
                      ⚡ {effectText}
                    </div>
                  )}
                </div>
                <p className="font-vt text-lg text-[#c8c0e4] leading-snug">
                  {owned
                    ? relic.description
                    : 'Selesaikan Guild Quest terkait di Lantai 5 untuk memperoleh relik ini.'}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 4: 7 Menara Master Relics (Floor 6) */}
      <section aria-label="Relik Menara Master Lantai 6" className="pixel-box p-4 sm:p-6">
        <div className="border-b-2 border-[#3a306e] pb-3 mb-4">
          <h2 className="font-pixel text-sm sm:text-base text-[#f5b935]">
            RELIK MENARA MASTER LANTAI 6 (
            {TOWER_RELICS.filter((r) => relics.includes(r.id)).length}/{TOWER_RELICS.length})
          </h2>
          <p className="font-vt text-xl text-[#c8c0e4]">
            Dijatuhkan oleh 7 Quest Menara Master (Road to Master) di Lantai 6.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {TOWER_RELICS.map((relic) => {
            const owned = relics.includes(relic.id);
            const effectText = getSingleRelicEffectText(relic.id);
            return (
              <div
                key={relic.id}
                className={`perf-contain-card p-3.5 flex flex-col justify-between gap-2 ${
                  owned ? 'pixel-box-gold' : 'pixel-box bg-[#100c20] border-[#4f4382]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 bg-[#120d26] border-2 border-[#f5b935] flex items-center justify-center shrink-0">
                      {owned ? (
                        <RelicSprite iconType={relic.iconType} size={36} />
                      ) : (
                        <PixelLockSprite size={24} />
                      )}
                    </div>
                    <div>
                      <div className="font-pixel text-[10px] text-[#f4f1ea] leading-snug">
                        {relic.name}
                      </div>
                      <div className="font-vt text-base text-[#f5b935]">{relic.source}</div>
                    </div>
                  </div>
                  {effectText && (
                    <div
                      className={`px-2 py-0.5 border font-vt text-base leading-snug ${
                        owned
                          ? 'bg-[#0a1714] border-[#38d864] text-[#4ade80]'
                          : 'bg-[#16112b] border-[#5c4e99] text-[#cbd5e1]'
                      }`}
                    >
                      ⚡ {effectText}
                    </div>
                  )}
                </div>
                <p className="font-vt text-lg text-[#c8c0e4] leading-snug">
                  {owned
                    ? relic.description
                    : 'Selesaikan Quest Menara Master terkait di Lantai 6 untuk memperoleh relik ini.'}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
