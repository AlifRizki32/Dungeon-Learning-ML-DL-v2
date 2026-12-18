import React, { useEffect, useRef, useState } from 'react';
import { AVATARS } from '../data/roadmap';
import { useGameStore } from '../store/useGameStore';
import { MAX_SAVE_FILE_BYTES, getLocalDateKey } from '../game/campTracker';
import { AVATAR_PERKS, getAvatarPerk } from '../game/spellbookEngine';
import { AvatarSprite } from '../components/PixelSprites';
import { MusicSettingsPanel } from '../components/MusicControls';
import { musicManager, stopMusicPreview } from '../audio/musicManager';
import { usePerformanceMode } from '../hooks/usePerformanceMode';
import { useSound } from '../hooks/useSound';

export const SettingsPage: React.FC = () => {
  const playerName = useGameStore((s) => s.playerName);
  const avatarId = useGameStore((s) => s.avatarId);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const reduceMotion = useGameStore((s) => s.reduceMotion);
  const readingFont = useGameStore((s) => s.readingFont);
  const crtScanlines = useGameStore((s) => s.crtScanlines);
  const unlockedDlcPreview = useGameStore((s) => s.unlockedDlcPreview);
  const intervalScale = useGameStore((s) => s.settings?.intervalScale ?? 1);

  const toggleSound = useGameStore((s) => s.toggleSound);
  const toggleReduceMotion = useGameStore((s) => s.toggleReduceMotion);
  const setReadingFont = useGameStore((s) => s.setReadingFont);
  const toggleCrtScanlines = useGameStore((s) => s.toggleCrtScanlines);
  const setPerformanceMode = useGameStore((s) => s.setPerformanceMode);
  const setUnlockedDlcPreview = useGameStore((s) => s.setUnlockedDlcPreview);
  const setIntervalScale = useGameStore((s) => s.setIntervalScale);
  const updateProfile = useGameStore((s) => s.updateProfile);
  const exportSaveJSON = useGameStore((s) => s.exportSaveJSON);
  const importSaveJSON = useGameStore((s) => s.importSaveJSON);
  const resetProgress = useGameStore((s) => s.resetProgress);
  const setView = useGameStore((s) => s.setView);

  const { mode: performanceMode, isLowSpec, detectedLowSpec, reason: hardwareReason } =
    usePerformanceMode();
  const { playClick, playLevelUp } = useSound();

  const [nameDraft, setNameDraft] = useState(playerName);
  const [avatarDraft, setAvatarDraft] = useState(avatarId);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Play confirmation chime immediately after soundEnabled flips ON
  const chimeRequestedRef = useRef(false);
  useEffect(() => {
    if (soundEnabled && chimeRequestedRef.current) {
      chimeRequestedRef.current = false;
      playClick();
    }
  }, [soundEnabled, playClick]);

  // Cleanly stop any track preview when leaving SettingsPage
  useEffect(() => {
    return () => {
      stopMusicPreview();
    };
  }, []);

  // JSON Export / Import state
  const [jsonText, setJsonText] = useState<string>('');
  const [transferStatus, setTransferStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleToggleSound = () => {
    if (!soundEnabled) {
      musicManager.notifyUserInteraction(true);
      chimeRequestedRef.current = true;
    }
    toggleSound();
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    playClick();
    updateProfile(nameDraft, avatarDraft);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleExportDownload = () => {
    playClick();
    try {
      const serialized = exportSaveJSON();
      setJsonText(serialized);
      const blob = new Blob([serialized], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `dungeon-ml-dl-save-${getLocalDateKey()}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setTransferStatus({
        type: 'success',
        message: 'File JSON simpanan berhasil diunduh dan ditampilkan di kotak teks di bawah!',
      });
    } catch {
      const serialized = exportSaveJSON();
      setJsonText(serialized);
      setTransferStatus({
        type: 'success',
        message: 'Data JSON berhasil dibuat! Silakan salin dari kotak teks di bawah.',
      });
    }
  };

  const handleCopyJSON = async () => {
    playClick();
    const serialized = exportSaveJSON();
    setJsonText(serialized);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(serialized);
        setTransferStatus({
          type: 'success',
          message: 'Data JSON simpanan berhasil disalin ke Clipboard!',
        });
        return;
      }
    } catch {
      // Fallback: textarea already populated
    }
    setTransferStatus({
      type: 'success',
      message: 'Data JSON telah ditampilkan di kotak teks. Silakan salin secara manual.',
    });
  };

  const handleImportFromText = () => {
    playClick();
    const result = importSaveJSON(jsonText);
    if (result.success) {
      playLevelUp();
      const updatedState = useGameStore.getState();
      setNameDraft(updatedState.playerName);
      setAvatarDraft(updatedState.avatarId);
      setTransferStatus({
        type: 'success',
        message: result.message,
      });
    } else {
      setTransferStatus({
        type: 'error',
        message: result.message,
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_SAVE_FILE_BYTES) {
      setTransferStatus({
        type: 'error',
        message: 'Ukuran file terlalu besar (maksimal 1 MB). File simpanan ditolak.',
      });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setJsonText(content);
      const result = importSaveJSON(content);
      if (result.success) {
        playLevelUp();
        const updatedState = useGameStore.getState();
        setNameDraft(updatedState.playerName);
        setAvatarDraft(updatedState.avatarId);
        setTransferStatus({
          type: 'success',
          message: `${result.message} (File: ${file.name})`,
        });
      } else {
        setTransferStatus({
          type: 'error',
          message: result.message,
        });
      }
    };
    reader.onerror = () => {
      setTransferStatus({
        type: 'error',
        message: 'Gagal membaca file JSON yang dipilih.',
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 pb-14 space-y-6">
      {/* Section 1: Audio, Reading Typography & Accessibility Preferences */}
      <section aria-label="Pengaturan Suara, Tipografi dan Animasi" className="pixel-box p-4 sm:p-6">
        <h1 className="font-pixel text-sm sm:text-base text-[#f5b935] border-b-2 border-[#3a306e] pb-3 mb-4">
          PENGATURAN GAME &amp; AKSESIBILITAS
        </h1>

        <div className="space-y-4">
          {/* Dynamic Background Music, 7-Track Preview Cards & SFX Volume Panel */}
          <MusicSettingsPanel />

          {/* Sound Effects Toggle */}
          <div className="bg-[#120d26] border-2 border-[#5c4e99] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-pixel text-xs text-[#f4f1ea]">
                EFEK SUARA 8-BIT (WEB AUDIO API)
              </div>
              <p className="font-vt text-xl text-[#c0b8dd] mt-1">
                Suara sintetis retro untuk tombol, serangan, level up, dan kekalahan monster (Default: OFF).
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              aria-label="Aktifkan atau matikan efek suara 8-bit"
              onClick={handleToggleSound}
              className={`pixel-btn px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                soundEnabled
                  ? 'bg-[#38d864] text-[#0d0a1a]'
                  : 'bg-[#16112b] text-[#c0b8dd]'
              }`}
            >
              {soundEnabled ? 'AKTIF (ON)' : 'MATI (OFF)'}
            </button>
          </div>

          {/* Comfortable Reading Font Toggle (Plus Jakarta Sans vs Retro VT323) */}
          <div
            data-testid="settings-reading-font-section"
            className="bg-[#120d26] border-2 border-[#3ac5eb] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <div className="font-pixel text-xs text-[#3ac5eb]">
                📖 MODE FONT BACA NYAMAN
              </div>
              <p className="font-vt text-xl text-[#c0b8dd] mt-1">
                Gunakan font modern <strong className="text-[#f4f1ea]">Plus Jakarta Sans</strong> untuk
                paragraf materi, soal kuis, dan Mentor AI agar mata tetap nyaman belajar lama,
                atau beralih ke <strong className="text-[#f5b935]">Retro Pixel (VT323)</strong>.
                Judul &amp; lencana RPG tetap memakai <code>Press Start 2P</code>.
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="Pilih mode font baca"
              className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0"
            >
              <button
                type="button"
                role="radio"
                data-testid="settings-font-comfortable"
                aria-checked={readingFont === 'comfortable'}
                onClick={() => {
                  playClick();
                  setReadingFont('comfortable');
                }}
                className={`pixel-btn px-3.5 py-2 font-pixel text-[10px] whitespace-nowrap ${
                  readingFont === 'comfortable'
                    ? 'bg-[#38d864] text-[#0d0a1a]'
                    : 'bg-[#16112b] text-[#c0b8dd]'
                }`}
              >
                Nyaman (Sans)
              </button>
              <button
                type="button"
                role="radio"
                data-testid="settings-font-pixel"
                aria-checked={readingFont === 'pixel'}
                onClick={() => {
                  playClick();
                  setReadingFont('pixel');
                }}
                className={`pixel-btn px-3.5 py-2 font-pixel text-[10px] whitespace-nowrap ${
                  readingFont === 'pixel'
                    ? 'bg-[#f5b935] text-[#0d0a1a]'
                    : 'bg-[#16112b] text-[#c0b8dd]'
                }`}
              >
                Retro (VT323)
              </button>
            </div>
          </div>

          {/* Separate CRT Scanlines Toggle (Default: OFF) */}
          <div
            data-testid="settings-crt-section"
            className="bg-[#120d26] border-2 border-[#5c4e99] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <div className="font-pixel text-xs text-[#f4f1ea]">
                📺 EFEK CRT SCANLINES
              </div>
              <p className="font-vt text-xl text-[#c0b8dd] mt-1">
                Tampilkan lapisan garis tabung TV retro CRT (Default: OFF agar teks tetap tajam).
                Otomatis nonaktif bila Kurangi Animasi aktif.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              data-testid="settings-crt-toggle"
              aria-checked={crtScanlines}
              aria-label="Aktifkan atau matikan efek garis CRT scanlines"
              onClick={() => {
                playClick();
                toggleCrtScanlines();
              }}
              className={`pixel-btn px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                crtScanlines
                  ? 'bg-[#3ac5eb] text-[#0d0a1a]'
                  : 'bg-[#16112b] text-[#c0b8dd]'
              }`}
            >
              {crtScanlines ? 'AKTIF (ON)' : 'MATI (OFF)'}
            </button>
          </div>

          {/* Performance & Low-Spec Device Mode Selector */}
          <div
            data-testid="settings-performance-mode-section"
            className="bg-[#120d26] border-2 border-[#38d864] p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-pixel text-xs text-[#38d864]">
                    ⚡ MODE PERFORMA &amp; PERANGKAT HEMAT
                  </span>
                  <span
                    data-testid="settings-perf-status-badge"
                    className={`font-pixel text-[10px] px-2 py-0.5 border ${
                      isLowSpec
                        ? 'bg-[#0a1714] border-[#38d864] text-[#38d864]'
                        : 'bg-[#0d0a1a] border-[#3ac5eb] text-[#3ac5eb]'
                    }`}
                  >
                    {isLowSpec ? 'AKTIF: MODE HEMAT' : 'AKTIF: PERFORMA PENUH'}
                  </span>
                </div>
                <p className="font-vt text-xl text-[#c0b8dd] mt-1">
                  Menghemat baterai, CPU, dan GPU pada ponsel/laptop spesifikasi rendah dengan
                  menyederhanakan latar gradien, menonaktifkan kilau/efek berat, dan menurunkan
                  beban Portal 3D.
                </p>
                <div
                  data-testid="settings-hardware-detect-info"
                  className="mt-1.5 inline-block bg-[#0d0a1a] border border-[#5c4e99] px-2.5 py-1 font-vt text-base text-[#cbd5e1]"
                >
                  Deteksi perangkat otomatis:{' '}
                  <strong className={detectedLowSpec ? 'text-[#f5b935]' : 'text-[#38d864]'}>
                    {detectedLowSpec ? 'Perangkat Hemat Terdeteksi' : 'Perangkat Standar'}
                  </strong>{' '}
                  ({hardwareReason})
                </div>
              </div>
            </div>

            <div
              role="radiogroup"
              aria-label="Pilih mode performa perangkat"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1"
            >
              {(
                [
                  {
                    id: 'auto',
                    label: 'Otomatis',
                    hint: 'Ikuti deteksi perangkat',
                    activeClass: 'bg-[#3ac5eb] text-[#0d0a1a] border-[#f4f1ea]',
                  },
                  {
                    id: 'low',
                    label: 'Mode Hemat (Spek Rendah)',
                    hint: 'Ringan, cepat & hemat baterai',
                    activeClass: 'bg-[#38d864] text-[#0d0a1a] border-[#f4f1ea]',
                  },
                  {
                    id: 'high',
                    label: 'Penuh',
                    hint: 'Efek visual & 3D maksimal',
                    activeClass: 'bg-[#f5b935] text-[#0d0a1a] border-[#f4f1ea]',
                  },
                ] as const
              ).map((option) => {
                const selected = performanceMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    data-testid={`settings-perf-${option.id}`}
                    aria-checked={selected}
                    onClick={() => {
                      playClick();
                      setPerformanceMode(option.id);
                    }}
                    className={`pixel-btn px-3 py-2 flex flex-col items-center text-center gap-0.5 ${
                      selected
                        ? option.activeClass
                        : 'bg-[#16112b] text-[#c0b8dd]'
                    }`}
                  >
                    <span className="font-pixel text-[10px] leading-snug">{option.label}</span>
                    <span
                      className={`font-vt text-sm leading-tight ${
                        selected ? 'text-[#0d0a1a]' : 'text-[#a8b3cf]'
                      }`}
                    >
                      {option.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reduce Motion Toggle */}
          <div className="bg-[#120d26] border-2 border-[#5c4e99] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-pixel text-xs text-[#f4f1ea]">
                KURANGI ANIMASI (REDUCE MOTION)
              </div>
              <p className="font-vt text-xl text-[#c0b8dd] mt-1">
                Ubah guncangan layar bos, partikel mantra, dan animasi transisi menjadi tampilan
                sederhana. Juga otomatis mengikuti pengaturan OS <code>prefers-reduced-motion</code>.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={reduceMotion}
              aria-label="Aktifkan atau matikan mode kurangi animasi"
              onClick={() => {
                playClick();
                toggleReduceMotion();
              }}
              className={`pixel-btn px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                reduceMotion
                  ? 'bg-[#f5b935] text-[#0d0a1a]'
                  : 'bg-[#16112b] text-[#c0b8dd]'
              }`}
            >
              {reduceMotion ? 'AKTIF (ON)' : 'MATI (OFF)'}
            </button>
          </div>

          {/* Optional DLC Floor 7 Preview Unlock Toggle */}
          <div className="bg-[#120d26] border-2 border-[#5c4e99] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-pixel text-xs text-[#22d3ee]">
                ✦ PRATINJAU BEBAS EKSPANSI GENAI &amp; AGEN (LANTAI 7)
              </div>
              <p className="font-vt text-xl text-[#c0b8dd] mt-1">
                Secara normal terbuka setelah menaklukkan Bos Lantai 3 (Hydra Arsitek Neural).
                Aktifkan untuk langsung menjelajahi modul opsional LLM, RAG, Agen ReAct &amp; LoRA kapan saja.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={unlockedDlcPreview}
              aria-label="Aktifkan pratinjau bebas ekspansi GenAI Lantai 7"
              onClick={() => {
                playClick();
                setUnlockedDlcPreview(!unlockedDlcPreview);
              }}
              className={`pixel-btn px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                unlockedDlcPreview
                  ? 'bg-[#22d3ee] text-[#0d0a1a]'
                  : 'bg-[#16112b] text-[#c0b8dd]'
              }`}
            >
              {unlockedDlcPreview ? 'TERBUKA' : 'NORMAL'}
            </button>
          </div>

          {/* Spaced Review Interval Scale (0.5 - 2.0, default 1.0) */}
          <div className="bg-[#120d26] border-2 border-[#5c4e99] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="settings-interval-scale"
                className="font-pixel text-xs text-[#f4f1ea]"
              >
                SKALA INTERVAL ULASAN HARIAN (0.5x – 2.0x)
              </label>
              <span
                data-testid="settings-interval-scale-value"
                className="font-pixel text-xs text-[#f5b935] bg-[#0d0a1a] px-2.5 py-1 border border-[#f5b935] tabular-nums"
              >
                {intervalScale.toFixed(1)}x
              </span>
            </div>
            <p className="font-vt text-xl text-[#c0b8dd]">
              Mengalikan interval hari dasar <code>[1, 3, 7, 14, 30]</code> pada fitur{' '}
              <strong>Ulasan Harian</strong> (0.5x = lebih sering diulas, 2.0x = jeda lebih panjang).
            </p>
            <div className="flex items-center gap-3">
              <input
                id="settings-interval-scale"
                data-testid="settings-interval-scale-slider"
                type="range"
                min={0.5}
                max={2}
                step={0.1}
                value={intervalScale}
                onChange={(e) => setIntervalScale(parseFloat(e.target.value))}
                className="flex-1 accent-[#f5b935] cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setIntervalScale(1);
                }}
                className="pixel-btn px-3 py-1 bg-[#16112b] text-[#c0b8dd] font-pixel text-[10px]"
              >
                Reset (1.0x)
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: JSON Export / Import Save Data Across Devices */}
      <section
        aria-label="Ekspor dan Impor Data Simpanan JSON"
        className="pixel-box-gold p-4 sm:p-6 space-y-4"
      >
        <div>
          <div className="font-pixel text-[10px] text-[#3ac5eb] mb-1">
            CADANGAN &amp; PINDAH PERANGKAT
          </div>
          <h2 className="font-pixel text-sm text-[#f5b935] border-b-2 border-[#3a306e] pb-3">
            EKSPOR &amp; IMPOR SIMPANAN (JSON)
          </h2>
          <p className="font-vt text-xl text-[#c0b8dd] mt-2">
            Pindahkan seluruh progres ruangan, bos, relik, skor Jurus Rahasia, dan jurnal sesi{' '}
            <strong>Camp Api Unggun</strong> antar perangkat menggunakan file atau teks JSON.
          </p>
        </div>

        {transferStatus && (
          <div
            role="status"
            aria-live="polite"
            className={`p-3 border-2 font-vt text-xl ${
              transferStatus.type === 'success'
                ? 'bg-[#0a1714] border-[#38d864] text-[#38d864]'
                : 'bg-[#291324] border-[#e83b47] text-[#ff6b7a]'
            }`}
          >
            {transferStatus.message}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportDownload}
            className="pixel-btn px-4 py-2.5 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs"
          >
            Unduh Simpanan (.JSON)
          </button>

          <button
            type="button"
            onClick={handleCopyJSON}
            className="pixel-btn px-4 py-2.5 bg-[#f5b935] text-[#0d0a1a] font-pixel text-xs"
          >
            Tampilkan &amp; Salin JSON
          </button>

          <label
            htmlFor="json-file-upload"
            className="pixel-btn px-4 py-2.5 bg-[#3ac5eb] text-[#0d0a1a] font-pixel text-xs cursor-pointer"
          >
            Unggah File JSON...
            <input
              id="json-file-upload"
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>

        <div>
          <label
            htmlFor="save-json-textarea"
            className="block font-pixel text-[10px] text-[#f5b935] mb-1.5"
          >
            KOTAK DATA JSON (TEMPEL JSON DI SINI UNTUK IMPOR ATAU SALIN HASIL EKSPOR)
          </label>
          <textarea
            id="save-json-textarea"
            rows={6}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder='{"version":3,"state":{"playerName":"Petualang Tensor","xp":450,...}}'
            className="w-full bg-[#0d0a1a] border-2 border-[#5c4e99] focus:border-[#38d864] p-3 font-mono text-xs text-[#f4f1ea] outline-none"
          />
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              onClick={handleImportFromText}
              className="pixel-btn px-4 py-2 bg-[#16112b] text-[#38d864] border-[#38d864] font-pixel text-xs"
            >
              Impor dari Teks JSON di Atas
            </button>
          </div>
        </div>
      </section>

      {/* Section 3: Character Profile Edit (uses updateProfile — stays right in Settings!) */}
      <section aria-label="Ubah Profil Petualang" className="pixel-box p-4 sm:p-6">
        <h2 className="font-pixel text-sm text-[#38d864] border-b-2 border-[#3a306e] pb-3 mb-4">
          PROFIL PETUALANG &amp; KELAS AVATAR
        </h2>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <label
              htmlFor="settings-name-input"
              className="block font-pixel text-xs text-[#f5b935] mb-1.5"
            >
              NAMA KARAKTER
            </label>
            <input
              id="settings-name-input"
              type="text"
              maxLength={28}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full bg-[#0d0a1a] border-2 border-[#5c4e99] focus:border-[#38d864] px-3 py-2 font-vt text-2xl text-[#f4f1ea] outline-none"
            />
          </div>

          <div>
            <div className="font-pixel text-xs text-[#f5b935] mb-2">
              PILIH KELAS AVATAR &amp; KEAHLIAN AKTIF
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {AVATARS.map((av) => {
                const perk = AVATAR_PERKS[av.id] ?? getAvatarPerk(av.id);
                const selected = avatarDraft === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      playClick();
                      setAvatarDraft(av.id);
                    }}
                    className={`p-3 flex flex-col items-center text-center gap-1.5 ${
                      selected ? 'pixel-box-gold' : 'pixel-box'
                    }`}
                  >
                    <AvatarSprite avatarId={av.id} size={40} />
                    <span className="font-pixel text-[10px] text-[#f4f1ea]">
                      {av.name}
                    </span>
                    <span className="font-pixel text-[10px] text-[#38d864]">
                      ★ {perk.perkName}
                    </span>
                    <span className="font-vt text-sm text-[#c0b8dd] leading-tight">
                      {perk.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                playClick();
                setView('title');
              }}
              className="pixel-btn px-4 py-2 bg-[#16112b] text-[#f4f1ea] font-pixel text-xs"
            >
              Ke Layar Judul
            </button>

            <div className="flex items-center gap-3">
              {savedNotice && (
                <span role="status" className="font-vt text-xl text-[#38d864]">
                  ✓ Profil tersimpan!
                </span>
              )}
              <button
                type="submit"
                className="pixel-btn px-4 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-xs"
              >
                Simpan Profil
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Section 4: Reset Progress with Confirmation */}
      <section aria-label="Reset Progres Permainan" className="pixel-box-red p-4 sm:p-6">
        <h2 className="font-pixel text-sm text-[#ff6b7a] mb-2">
          ZONA BAHAYA: RESET PROGRES
        </h2>
        <p className="font-vt text-xl text-[#f4f1ea] mb-4">
          Menghapus seluruh progres ruang topik, bos, XP, level, streak, lencana, relik, dan log
          sesi belajar yang tersimpan di penyimpanan lokal (<code>dungeon-ml-dl:v1</code>).
        </p>

        {!confirmResetOpen ? (
          <button
            type="button"
            onClick={() => {
              playClick();
              setConfirmResetOpen(true);
            }}
            className="pixel-btn px-4 py-2.5 bg-[#e83b47] text-[#f4f1ea] font-pixel text-xs"
          >
            Reset Progres Permainan...
          </button>
        ) : (
          <div
            role="alertdialog"
            aria-label="Konfirmasi Reset Progres"
            className="bg-[#120d26] border-2 border-[#f5b935] p-4 space-y-3"
          >
            <div className="font-pixel text-xs text-[#f5b935]">
              KONFIRMASI: YAKIN INGIN MENGHAPUS SELURUH PROGRES?
            </div>
            <p className="font-vt text-xl text-[#c0b8dd]">
              Tindakan ini tidak dapat dibatalkan. Kamu akan kembali ke Layar Judul di Level 1.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  playClick();
                  resetProgress();
                  setConfirmResetOpen(false);
                }}
                className="pixel-btn px-4 py-2 bg-[#e83b47] text-[#f4f1ea] font-pixel text-xs"
              >
                Ya, Hapus Semua Progres
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setConfirmResetOpen(false);
                }}
                className="pixel-btn px-4 py-2 bg-[#1f193d] text-[#f4f1ea] font-pixel text-xs"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
