<div align="center">

# ⚔️ Dungeon Learning ML & DL — v2.1

**Belajar Machine Learning & Deep Learning lewat petualangan RPG 16-bit — mudah dipahami, interaktif, ringan di perangkat spek rendah, dan siap deploy di Free Tier.**

[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000)](https://react.dev/)
[![TypeScript 7](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=fff)](https://www.typescriptlang.org/)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=fff)](https://vite.dev/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=fff)](https://tailwindcss.com/)
[![Tests 88/88](https://img.shields.io/badge/Tests-88%2F88_Passing-22C55E)](#verifikasi--quality-gate)
[![Security 0 Vuln](https://img.shields.io/badge/npm_audit-0_Vulnerabilities-22C55E)](#keamanan-backend--ai-dungeon-mentor-v2)
[![Deploy Free Tier](https://img.shields.io/badge/Free_Tier-Cloudflare_%7C_Vercel_%7C_Static-F38020)](#panduan-deploy-free-tier)

[✨ Fitur Utama](#-fitur-utama) · [🗺️ Peta Kurikulum](#️-peta-kurikulum-6-lantai--dlc-genai) · [🎮 Mini-Lab & RPG](#-9-format-latihan-interaktif--12-mini-lab) · [📊 Benchmark & Optimasi](#-audit-pembaruan--benchmark-performa-v20--v21) · [☁️ Deploy Free Tier](#️-panduan-deploy-free-tier) · [🚀 Quick Start](#-quick-start-lokal)

</div>

---

**Dungeon Learning ML & DL** mengubah peta belajar Machine Learning, Deep Learning, MLOps/Edge AI, Rekayasa Dunia Nyata, hingga **GenAI & AI Agents modern** menjadi gim dungeon crawler berbahasa Indonesia yang dipandu oleh **Pemandu Rune**. Setiap topik adalah ruangan yang berisi potongan belajar ringkas (*micro-lesson*), Mini-Lab interaktif, pertarungan mantra, dan Bos multi-fase — dirancang agar tetap **mudah dipahami** sambil menjaga jalur **bermain sembari belajar**.

---

## ✨ Fitur Utama

| Pilar | Deskripsi |
|---|---|
| 🗺️ **6 Lantai Inti + DLC Opsional GenAI (L3.5)** | 28 topik inti + 7 Quest Menara Master (`m1`–`m7`) + 6 topik modern opsional (**Sayap GenAI & Agen**, terbuka setelah Lantai 3 atau via mode pratinjau bebas tanpa memperberat jalur inti 66–88 minggu). |
| 📖 **166 Micro-Lesson (100% Visual) & 530 Latihan** | Seluruh 166 potongan pelajaran punya visual interaktif/diagram (`100%` coverage), 9 tipe latihan (*slider*, *spot-the-bug*, *pipeline builder*, *scenario branch*, *SVG sandbox*, dll.), `hint` anti-spoiler di percobaan pertama, dan **148 referensi gratis terverifikasi** berlabel `Pemula / Visual` vs `Lanjutan / Opsional`. |
| 🛡️ **Mekanik RPG Nyata (Bukan Kosmetik)** | 4 Kelas Avatar dengan *perk* mekanis aktif, Relik Bos/Guild yang memberi **Ramuan Ingatan ekstra**, **Lensa Eliminasi**, **Perisai Streak Mingguan**, dan bonus **XP Ulasan Harian**. |
| 👹 **Pertarungan Bos Multi-Fase Interaktif** | 6 Bos kanonik (termasuk **Ilusionis Halusinasi Agung** di DLC) yang memadukan pemilihan mantra, perhitungan dengan **Ramuan Ingatan aktif di Langkah 2**, serta fase interaktif non-pilihan-ganda (*Slider Lab*, *Deteksi Bug*, *Skenario Krisis*). |
| 🔁 **Retensi & Kebiasaan Belajar** | **Ulasan Harian Leitner** (batas 10 kartu/sesi, `+3 XP`/kartu + refill `+1 Ramuan Ingatan` tiap 10 kartu), **3 Misi Mikro Harian**, **Pomodoro Global** yang tetap berjalan lintas halaman, dan **Jurnal Ringkasan Pribadi** yang bisa diekspor ke Markdown (`.md`). |
| 🧙 **AI Dungeon Mentor v2 (3-Tier Fallback)** | Tutor Sokratis dengan render rumus **KaTeX**, anti-spoiler otomatis saat kuis ruang & bos, status koneksi jujur, dan berjalan mulus di **Gemini REST `v1beta`**, **Edge/Server Offline Kurikulum**, maupun **Mode Statis Lokal Browser** tanpa backend. |
| ⚡ **Ringan di HP/Laptop Spek Rendah** | Deteksi hardware otomatis (`Mode Hemat`), `<LazyMotion>`, lazy-loading per lantai, KaTeX & musik dimuat *on-demand*, debounce `localStorage` 250ms, CSS `content-visibility: auto`, serta **Portal 3D Three.js** dengan render *on-demand*, cap 30/18fps, dan **Mode Ringan 2D (0% GPU)**. |
| ♿ **Nyaman untuk Sesi Studi Panjang** | **Mode Font Baca Nyaman** (`Plus Jakarta Sans`) vs retro piksel (`VT323`), toggle **CRT Scanlines** terpisah (default OFF), kontras warna **WCAG AA ≥ 4,5:1**, nav drawer mobile, `prefers-reduced-motion`, dan `ChunkErrorBoundary`. |

---

## 🗺️ Peta Kurikulum (6 Lantai + DLC GenAI)

| Lantai | Tema & Jembatan Materi Baru | Topik / Quest | Chunk / Visual | Bos Kanonik & Relik |
|---|---|---|---:|---|
| **L1 — Katakomba Fondasi** | Pre-aljabar, **`e^x` / `ln` / `log₂`**, probabilitas, statistik (CI & A/B test), aljabar linear (**SVD** & perkalian matriks), kalkulus (**Gradient Descent**), **Python Dasar Kilat**, NumPy & Pandas | Topik 1–6 | 26 / 26 (100%) | **Raja Matematika** · *Mahkota Kristal Bayes* |
| **L2 — Hutan Golem Klasik** | Alur kerja ML (`Train/Val/Test`, Data Leakage, Data-Centric AI), regresi + **Softmax Multi-Kelas**, evaluasi (**kurva Train vs Val**, **MAE/RMSE/`R²`**, **ROC vs PR-AUC**, **L1/L2 & Early Stopping**), pohon (**Entropi & SVM**), unsupervised | Topik 7–11 | 28 / 28 (100%) | **Golem Hutan Keputusan** · *Kompas Cabang Hutan* |
| **L3 — Kuil Hydra Neural** | Neural net dari nol (**MLP 2 lapis**, bobot nol, mini-batch/epoch), **PyTorch (`nn.Module`, `DataLoader`, `state_dict`)**, CNN (**Augmentasi & ResNet**), RNN/LSTM, Transformer (**Multi-Head Attention, LayerNorm & Causal Masking**), praktik training (**`AdamW`**) | Topik 12–17 | 31 / 31 (100%) | **Hydra Arsitek Neural** · *Mata Prisma Attention* |
| **L3.5 — Sayap GenAI & Agen *(DLC Opsional)*** | **Tokenisasi & Embeddings**, **LLM Decoder-Only (`Temperature`/`Top-p` & Alignment `Pretraining→SFT→RLHF/DPO`)**, **Prompting & RAG Anti-Halusinasi**, **AI Agents (ReAct, Guardrails & MCP)**, **LoRA/QLoRA, Diffusion & Multimodal**, **RL Gridworld 4×4 & Keamanan GenAI** | Topik 29–34 | 18 / 18 (100%) | **Ilusionis Halusinasi Agung** · *Prisma Kebenaran GenAI* |
| **L4 — Bengkel Mecha-Bot IoT** | MLOps & experiment tracking, Edge AI / TinyML (**kuantisasi palet pixel-art & LiteRT INT8**), proyek end-to-end & **Model Cards** | Topik 18–20 | 13 / 13 (100%) | **Kolosus Mecha-IoT** · *Inti Mikro Kuantisasi* |
| **L5 — Aula Guild (Dunia Nyata)** | Software eng & Git, data nyata, elektronika/ESP32, evaluasi, debugging, komunikasi, manajemen MVP, keamanan & etika (**OWASP LLM Prompt Injection & Model Cards**). Dilengkapi lencana *Rekomendasi Pasangan Lantai*. | Topik 21–28 | 30 / 30 (100%) | **Raja Deadline Agung** · *Jam Pasir Abadi Proyek* |
| **L6 — Menara Master** | 7 Quest *Road to Master* (`m1`–`m7`): teori mendalam, kursus, replikasi paper, portofolio, kompetisi/OSS, **panduan perbandingan 5 spesialisasi (`m6`)**, mengajar & Cermin Puncak | Quest `m1`–`m7` | 20 / 20 (100%) | **Cermin Puncak & Piagam Master** |

> **Total konten tervalidasi:** **166 chunk** (100% bervisual, ≤30 kata/langkah) · **530 latihan** (100% ber-`hint`) · **170 kuis ruang** (anti-bias panjang) · **206 kartu ulasan Leitner** · **148 referensi gratis terverifikasi** (`0` URL kosong, `0` istilah glosarium yatim).

---

## 🎮 9 Format Latihan Interaktif & 12 Mini-Lab

Untuk menghilangkan dominasi soal hitungan statis, [InteractiveLabs.tsx](src/components/InteractiveLabs.tsx) dan [LessonChunkPlayer.tsx](src/components/LessonChunkPlayer.tsx) menghadirkan 9 mekanik latihan:

1. **`sliderChallenge` (12 Mini-Lab Bertarget)**: `expLog` (`e^x` & `-ln(p)`), `svd` (kompresi sprite piksel 8×8 Rank-`k`), `gradient` (*Turun Lembah Berkabut*), `overfit` (kurva Train vs Val + L1/L2 + *Early Stopping*), `neuron`, `softmax`, `quant` (palet warna 32/16/8/4-bit + Flash/RAM), `latency`, `llmSampling` (*Tungku Suhu Mantra*), `lora` (anggaran 8 GB VRAM), `rlGrid` (*Slime Explorer 4×4*), dan `diffusion` (denoising `t=50→0`).
2. **`predictSandbox` (7 Kanvas SVG Interaktif)**: `matrix-mult` (sorot baris×kolom), `regression-mse`, `threshold-roc-pr` (toggle Seimbang vs Timpang 1:99 + tab Outlier MAE vs RMSE/`R²`), `svm-margin`, `backprop-flow` (graf 3-node maju/mundur), `attention-web` (*Senter Perpustakaan Sihir* + toggle Kepala Hydra & `÷√d_k`), dan `causal-mask` (matriks segitiga atas `−∞`).
3. **`spotTheBug` (*Deteksi Jebakan Mimik*)**: Klik baris kode/pipeline yang bocor (`optimizer.zero_grad()`, data leakage, infinite loop agen, hardcoded API key, Prompt Injection).
4. **`pipelineBuilder`**: Susun alur ML/CNN/RAG dengan validasi *real-time* (alarm merah `⚠ Data Leakage!` bila urutan keliru).
5. **`scenarioBranch`**: Simulasi krisis 2–3 giliran dengan indikator **Kredibilitas** & **Waktu Tersisa** (menggantikan aritmetika buatan di Lantai 5–6 & Bos 5).
6. **`choice`**, **`fillNumber`**, **`order`**, dan **`match`** (dengan validasi bijeksi 1-ke-1, acak opsi Tahap 3 `guess`, dan `hint` terpisah dari penjelasan penuh `why` pada kesalahan pertama).

### Mekanik Aktif Kelas Avatar & Relik

| Kelas Avatar | Keahlian Aktif | Efek Nyata di Dalam Gim |
|---|---|---|
| **Penyihir Tensor** | *Mata Grimoire* | 1× Intip Rumus gratis di tiap pertarungan Bos tanpa mengurangi Ramuan Ingatan |
| **Ksatria Data** | *Disiplin Ulasan* | `+50%` XP Ulasan Harian (beserta kenaikan batas harian) untuk retensi jangka panjang |
| **Pemanah Sensor** | *Radar Petunjuk* | `+1` Perisai Petunjuk (*Auto-Hint*) konseptual tanpa spoiler pada pertarungan ruang |
| **Insinyur Sirkuit** | *Kapasitor Cadangan* | `+1` Ramuan Ingatan ekstra di setiap pertarungan Bos |

Relik Bos & Guild turut membuka **Lensa Eliminasi** (menyingkirkan 1 pengecoh di pertarungan), tambahan kapasitas **Ramuan Ingatan**, **Perisai Streak Mingguan**, dan bonus XP ulasan.

---

## 📊 Audit, Pembaruan & Benchmark Performa (v2.0 → v2.1)

Seluruh peningkatan di bawah ini telah diaudit secara empiris dan diverifikasi otomatis lewat build produksi, uji unit, serta uji browser desktop (`1280×720`) dan mobile (`360×740`):

| Aspek / Metrik | Sebelum (v2.0) | Sesudah (v2.1 Terverifikasi) | Peningkatan |
|---|---:|---:|---|
| **Keamanan Dependency (`npm audit`)** | 1 CRITICAL (`vite` RCE) + 1 HIGH (`ws` DoS) | **0 vulnerabilities** (`vite@8.4.4`, `ws@8.23.3`) | **100% bersih** |
| **TypeScript (`npm run lint`)** | Gagal (**16 error TS**) | **0 error** (`tsconfig.app.json` + `tsconfig.node.json`) | **Strict clean** |
| **Startup Produksi (`npm start`)** | Crash (`SyntaxError` Node 22) | **Boot native Node 22+** (`0` stderr) | **Stabil** |
| **Total Ukuran `dist/`** | 97 file · 4.106 KiB (1.725 KiB gz) | **63 file · 3.310 KiB (1.136 KiB gz)** | **−34 file · −34% gz** |
| **Bundle Awal `index.js`** | 1.284,5 KiB (345,8 KiB gz) | **~242 KiB** (boot total **169 KiB gz**) | **Code-split penuh** |
| **Beban Masuk Peta Dungeon** | 1.133 KiB (324 KiB gz) | **653 KiB (185 KiB gz)** | **−43% transfer** |
| **Font KaTeX Legacy (`.ttf`/`.woff`)** | 40 file legacy (~798 KiB) | **0 file legacy** (19 `.woff2` *on-demand* saja) | **−798 KiB** |
| **Cloudflare Pages Worker (`/api/chat`)** | Tidak kompatibel (`node:fs` + 13 MB SDK) | **48,6 KiB gz** (~0,93 ms CPU offline) | **~1,6% batas Free 3 MiB** |
| **Kualitas Kuis (Bot Buta Opsi Terpanjang)** | 83,6% bias (lulus **15/28 ruang**) | **14,7% bias** (lulus **0/34 ruang**, skor 1,8%) | **Anti-tebak** |
| **Cakupan Visual / Glosarium / Referensi** | 61% visual · 27 yatim · 16 URL `null` | **100% visual · 0 yatim · 0 URL `null`** | **148 URL aktif** |
| **Automated Test Suite (`npm test`)** | 43 tes (0 tes server/store/edge) | **88/88 PASS** (6 suite, ~1,9 detik) | **+45 tes baru** |

### ⚡ Optimasi Khusus Perangkat Spek Rendah (Anti-Lag)
- **Deteksi Perangkat Otomatis ([usePerformanceMode.ts](src/hooks/usePerformanceMode.ts))**: Mendeteksi `hardwareConcurrency <= 4`, `deviceMemory <= 4`, `saveData`, dan `prefers-reduced-motion`, dengan kontrol manual **`Otomatis / Mode Hemat / Penuh`** di **Pengaturan**.
- **Hemat RAM & Main-Thread**: Debounce penulisan `localStorage` `250ms` (+ flush otomatis saat pindah tab) agar mengetik catatan tidak patah di eMMC HP murah; `AIChatbotLauncher` super ringan tanpa memuat KaTeX/chatService sebelum diklik; isolasi timer Pomodoro 1 detik & XP tick di komponen daun `React.memo`; `React.memo` pada seluruh 14 sprite piksel & kartu; serta CSS `content-visibility: auto`.
- **Hemat Bandwidth & Jaringan 3G**: Hapus preload Lantai 1 di Title Screen, ganti unduhan 1 MB sekaligus dengan loader granuler (`useFloorContentOnly`, `useAllFloorContentsOnly`, `useFloorsNeeded`), lazy-load `InteractiveLabs` (`122 KiB`) & `musicTracks` (`24 KiB`), Google Fonts non-render-blocking aman CSP, serta `ChunkErrorBoundary` bila koneksi terputus saat pindah halaman.
- **Portal 3D & Audio Hemat GPU/CPU**: Render *on-demand* 0% CPU idle saat `reduceMotion`, cap 30fps (low-tier) / 18fps (software WebGL), DPR cap `1.0`/`1.5`, lewati `PMREMGenerator` IBL & kurangi partikel pada GPU lemah, tombol cepat **Mode Ringan 2D (Tanpa WebGL)**, dan 4 bus `BiquadFilterNode` audio persisten (`0` alokasi filter/detik).

---

## 🏗️ Arsitektur Multi-Target Deployment

Satu inti runtime-agnostik ([src/server/mentorCore.ts](src/server/mentorCore.ts)) + indeks kurikulum kompak ([src/server/curriculumIndex.generated.mjs](src/server/curriculumIndex.generated.mjs), ~37,5 KiB gzip) melayani seluruh target deploy tanpa duplikasi logika:

```mermaid
flowchart LR
    Data["src/data/*.json (14 file)"] --> Gen["scripts/build-curriculum-index.mjs"]
    Gen --> Index["curriculumIndex.generated.mjs (~38 KiB gz)"]
    Index --> Core["src/server/mentorCore.ts (Web Fetch · 0 Node deps)"]
    Core --> CF["Cloudflare Pages Functions (functions/api/*)"]
    Core --> VC["Vercel Serverless Functions (api/*)"]
    Core --> Node["Local Node 22 Express (server.ts)"]
    UI["Vite 8 SPA (dist/)"] -->|"Online / Server Offline"| Core
    UI -->|"Pure Static (No Backend)"| Browser["localBrowserMentor.ts (Browser-Local JSON)"]
```

---

## ☁️ Panduan Deploy Free Tier

### 1. Cloudflare Pages (Free Tier — Direkomendasikan)
- **Keunggulan Free Tier**: Bandwidth & request aset statis *unlimited* (`0` Worker invocation untuk aset statis), `100.000` Function request/hari untuk `/api/*`, ukuran bundle Worker hanya **48,6 KiB gzip** (~1,6% dari batas 3 MiB), dan CPU offline **~0,93 ms** (batas 10 ms).
- **Langkah Deploy**:
  1. Buka **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
  2. Atur **Build command:** `npm run build`
  3. Atur **Build output directory:** `dist`
  4. Tambahkan Environment Variable `NODE_VERSION=22` (dan secret opsional `GEMINI_API_KEY`; jika dikosongkan, AI Mentor tetap aktif dalam mode offline kurikulum).
- **File siap pakai**: `wrangler.jsonc`, `functions/api/chat.ts`, `functions/api/chat/health.ts`, `functions/api/[[path]].ts`, `public/_headers`, dan `public/assets/404.html` (`public/_redirects` sengaja tidak dipakai agar SPA fallback native Cloudflare bebas redirect loop).

### 2. Vercel (Hobby / Free Tier)
- **Keunggulan Free Tier**: Hanya memakai **3 Web Standard Functions** (`api/chat.ts`, `api/chat/health.ts`, `api/[...path].ts` — jauh di bawah batas 12 fungsi Hobby), `maxDuration: 30`, Node 22.x, tanpa dependensi `@vercel/node`.
- **Langkah Deploy**:
  1. Import repositori ini di **Vercel Dashboard → Add New Project**.
  2. [vercel.json](vercel.json) otomatis mengatur `framework: "vite"`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`, header keamanan/caching, serta rewrite SPA yang mengecualikan `/api` dan `/assets/*`.
  3. *(Opsional)* Tambahkan `GEMINI_API_KEY` di **Project Settings → Environment Variables**.

### 3. Hosting Statis Murni (GitHub Pages / Netlify Drop / `vite preview`)
- Jalankan `npm run build` lalu unggah folder `dist/` ke hosting statis mana pun tanpa server backend.
- Saat endpoint `/api/chat` tidak tersedia, AI Dungeon Mentor otomatis beralih ke **`MODE OFFLINE · Lokal Browser`** ([localBrowserMentor.ts](src/components/AIChatbot/localBrowserMentor.ts)), memuat hanya 1 lantai relevan secara *on-demand* dengan guardrail Sokratis tetap aktif.

### 4. Local / Self-Hosted Node 22 (`server.ts`)
```bash
npm ci
npm run build
# Opsional: salin .env.example ke .env lalu isi GEMINI_API_KEY
npm start
```
Menjalankan `NODE_ENV=production node server.ts` secara native di Node 22+ lengkap dengan `helmet`, `express-rate-limit`, `Cache-Control: public, max-age=31536000, immutable` pada `/assets/*`, dan `no-cache` pada `index.html`.

---

## 🤖 Keamanan Backend & AI Dungeon Mentor v2

AI Mentor mendukung 3 mode transparan yang ditampilkan jujur lewat badge status:
- **🟢 `ONLINE · Gemini`** — Terhubung ke Gemini REST `v1beta` (`x-goog-api-key`, `AbortSignal.timeout(25_000)`, `maxOutputTokens: 1024`, filter token `thought: true`).
- **🟡 `MODE OFFLINE · Basis Kurikulum`** — Backend aktif tanpa API key / saat upstream gangguan; menjawab dari indeks kurikulum terkurasi.
- **🟡 `MODE OFFLINE · Lokal Browser`** — Deploy statis murni tanpa backend; menjawab langsung di browser dari JSON lantai aktif.

### Environment Variables (`.env.example`)

| Variabel | Default | Cakupan | Keterangan |
|---|---|---|---|
| `GEMINI_API_KEY` | *(kosong — mode offline)* | Semua backend | API key Google Gemini untuk mode AI Mentor online |
| `GEMINI_MODEL_GENERAL` | `gemini-3.8-flash` | Semua backend | Model default penjelasan umum |
| `GEMINI_MODEL_COMPLEX` | `gemini-4-carbon` | Semua backend | Model penalaran mendalam (fallback ke `gemini-4-neon`) |
| `GEMINI_MODEL_LITE` | `gemini-3.5-flash-lite` | Semua backend | Model cepat untuk petunjuk singkat |
| `HOST` | `127.0.0.1` (dev) / `0.0.0.0` (prod) | Node 22 lokal | Interface bind Express `server.ts` |
| `PORT` | `3000` | Node 22 lokal | Port HTTP Express `server.ts` |

### Lapisan Keamanan Terpasang
- **Anti System Prompt Injection**: Klien hanya mengirim ID ter-allowlist (`floorId`, `topicId`, `activeChunkId`, `activeStage`, `isInRoomQuiz`, `isBossChallenge`); seluruh judul/cakupan materi dicari di sisi server.
- **Guardrail Sokratis Anti-Spoiler**: Otomatis aktif saat Kuis Ruang maupun Pertarungan Bos agar AI membimbing dengan analogi/rumus tanpa membocorkan jawaban.
- **Proteksi Abuse & Header**: Rate limiter per-IP (`25 req/menit` + `RateLimit-*` / `Retry-After`), batas stream body `64 KB` (`413 JSON`), respons error JSON konsisten (`400`/`404`/`405`/`429`), dan paritas CSP 3-arah (`server.ts`, `vercel.json`, `public/_headers`).

---

## 🚀 Quick Start (Lokal)

**Persyaratan:** **Node.js 22.12+** dan **npm** (lockfile tunggal `package-lock.json`).

```bash
# 1. Install dependensi secara reprodusibel
npm ci

# 2. Jalankan dev server (Vite HMR + Express backend di 127.0.0.1:3000)
npm run dev
```

### Verifikasi & Quality Gate

```bash
npm run build:index    # Bangun ulang indeks kurikulum kompak untuk Edge/Server
npm run lint           # Cek TypeScript penuh (tsconfig.app.json + tsconfig.node.json)
npm run check:lessons  # Validasi 14 file JSON, ID unik, bias opsi, glosarium & URL
npm test               # Jalankan seluruh 88 tes otomatis (game, store, audio, chatbot, edge, server)
npm run build          # Build index + produksi Vite 8 (dist/)
npm audit              # Audit kerentanan dependensi
```

---

## 📁 Struktur Proyek

```text
.github/workflows/ci.yml                 # GitHub Actions CI (ci, lint, check:lessons, test, build, audit)
scripts/
├── build-curriculum-index.mjs           # Generator indeks kurikulum kompak (~38 KiB gz)
└── check-lessons.mjs                    # Validator 14 JSON + diagnostik bias, glosarium & URL
api/                                     # Vercel Web Standard Functions (chat, chat/health, [...path])
functions/api/                           # Cloudflare Pages Functions (chat, chat/health, [[path]])
public/
├── _headers                             # Header keamanan & Cache-Control Cloudflare Pages
└── assets/404.html                      # 404 khusus aset hilang tanpa memutus SPA fallback
vercel.json                              # Konfigurasi deploy, CSP & rewrite Vercel Hobby
wrangler.jsonc                           # Konfigurasi Cloudflare Pages (./dist)
server.ts                                # Express lokal Node 22+ (Vite HMR dev + prod static)
server.test.ts                           # Uji keamanan, guardrail & fallback Express
vite.config.ts                           # Vite 8 + codeSplitting + strip legacy KaTeX fonts
src/
├── App.tsx                              # Shell utama: LazyMotion, ChunkErrorBoundary, lazy routes/modals
├── server/
│   ├── mentorCore.ts                    # Inti AI Mentor lintas-runtime (Web Fetch, Gemini REST, rate limit)
│   ├── mentorCore.test.ts               # Uji inti, indeks kompak & adapter Cloudflare/Vercel
│   └── curriculumIndex.generated.mjs    # Indeks kurikulum kompak siap Edge
├── audio/                               # 7 track chiptune 16-bar lazy, 4 bus filter persisten, tab pause
├── components/
│   ├── AIChatbot/                       # AIChatbotLauncher ringan, lazy KaTeX, localBrowserMentor
│   ├── Dungeon3D/                       # Portal 3D progres nyata + on-demand render + Mode Ringan 2D
│   ├── InteractiveLabs.tsx              # 12 Mini-Lab slider, 7 SVG sandbox, spotTheBug, pipeline, scenario
│   ├── LessonChunkPlayer.tsx            # Player 8 tahap Pemandu Rune + laci 148 referensi terverifikasi
│   ├── BattleModal.tsx / BossModal.tsx  # Pertarungan ruangan & Bos interaktif + Ramuan & Relik aktif
│   └── XPBar.tsx / PixelSprites.tsx     # Header adaptif mobile/desktop + sprite memoized
├── data/
│   ├── roadmap.ts                       # Single source of truth: Lantai 1–6 + DLC Lantai 7, Bos & Relik
│   ├── floor*.content.json (+ dlc)      # Mantra, referensi, kuis ruang & bos per lantai
│   └── lessons/                         # 166 potongan pelajaran interaktif (Lantai 1–6 + DLC)
├── game/                                # contentLoader granuler, formulas, lessonEngine, spellbookEngine, campTracker
├── hooks/                               # usePerformanceMode, useReducedMotion, useSound, useBackgroundMusic
├── pages/                               # Title, Dashboard, Camp, Grimoire, Review, Settings, Tower
└── store/useGameStore.ts                # Zustand + debounced localStorage + sanitasi save & anti-exploit
```

---

## 🤝 Kontribusi

Menemukan typo, ide analogi baru, atau bug? Pastikan seluruh gerbang kualitas lulus sebelum membuka Pull Request:

```bash
npm run build:index && npm run lint && npm run check:lessons && npm test && npm run build && npm audit --audit-level=high
```

**Selamat menjelajah dungeon — dan selamat belajar ML & DL!** 🗡️📖
