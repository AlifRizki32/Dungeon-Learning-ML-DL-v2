import React, { useEffect, useMemo, useState } from 'react';
import {
  LessonPracticeActivity,
  PipelineBuilderPracticeActivity,
  PredictSandboxMode,
  PredictSandboxPracticeActivity,
  ScenarioBranchPracticeActivity,
  SliderChallengePracticeActivity,
  SpotTheBugPracticeActivity,
  evaluatePipelineBuilderAttempt,
  evaluateScenarioBranchOutcome,
  evaluateSpotTheBugAttempt,
} from '../game/lessonEngine';
import {
  computeLatencyMiniLab,
  computeNeuronMiniLab,
  computeQuantMiniLab,
  computeSoftmaxMiniLab,
} from '../game/spellbookEngine';
import { useSound } from '../hooks/useSound';
import { useReducedMotion } from '../hooks/useReducedMotion';

// ============================================================================
// SHARED HELPERS & DETERMINISTIC PRNG
// ============================================================================

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRng(seedStr: string): () => number {
  let a = hashSeed(seedStr) || 123456789;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readNum(
  obj: Record<string, unknown> | undefined,
  keys: string[],
  fallback: number
): number {
  if (!obj) return fallback;
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return fallback;
}

function readOptNum(
  obj: Record<string, unknown> | undefined,
  keys: string[]
): number | undefined {
  if (!obj) return undefined;
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return undefined;
}

function readStr(
  obj: Record<string, unknown> | undefined,
  keys: string[],
  fallback: string
): string {
  if (!obj) return fallback;
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return fallback;
}

function normalizeLabId(raw: string): string {
  const clean = (raw || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (clean.includes('neuron') || clean.includes('relu') || clean.includes('sigmoid')) return 'neuron';
  if (clean.includes('softmax')) return 'softmax';
  if (clean.includes('quant')) return 'quant';
  if (clean.includes('latency') || clean.includes('latensi')) return 'latency';
  if (clean.includes('explog') || clean.includes('log') || clean.includes('exp')) return 'expLog';
  if (clean.includes('svd') || clean.includes('rank')) return 'svd';
  if (clean.includes('grad')) return 'gradient';
  if (clean.includes('overfit') || clean.includes('reg') || clean.includes('earlystop')) return 'overfit';
  if (clean.includes('lora') || clean.includes('qlora') || clean.includes('vram')) return 'lora';
  if (clean.includes('rl') || clean.includes('slime') || clean.includes('grid')) return 'rlGrid';
  if (clean.includes('diffus') || clean.includes('denois')) return 'diffusion';
  if (clean.includes('sampl') || clean.includes('temp') || clean.includes('llm')) return 'llmSampling';
  return raw || 'neuron';
}

// ============================================================================
// PIXEL-ART DATA FOR QUANTIZATION, SVD, AND DIFFUSION LABS
// ============================================================================

// 8x8 Dungeon Crystal Shield RGB sprite (0..255 per channel) for Quantization Palette Lab
const QUANT_SPRITE_RGB: [number, number, number][][] = [
  [[18, 14, 38], [32, 26, 74], [58, 120, 210], [88, 195, 245], [88, 195, 245], [58, 120, 210], [32, 26, 74], [18, 14, 38]],
  [[24, 20, 56], [62, 130, 224], [104, 210, 250], [215, 245, 255], [160, 228, 252], [95, 190, 240], [54, 115, 206], [24, 20, 56]],
  [[32, 26, 74], [80, 168, 238], [248, 205, 80], [255, 232, 138], [245, 185, 53], [88, 195, 245], [68, 142, 226], [32, 26, 74]],
  [[36, 30, 84], [74, 152, 230], [245, 185, 53], [255, 244, 185], [238, 165, 38], [80, 172, 235], [60, 126, 215], [36, 30, 84]],
  [[28, 22, 64], [58, 120, 210], [112, 214, 132], [56, 216, 100], [42, 184, 86], [90, 185, 235], [46, 98, 184], [28, 22, 64]],
  [[20, 16, 46], [42, 82, 160], [64, 184, 118], [56, 216, 100], [46, 175, 92], [62, 138, 214], [38, 74, 148], [20, 16, 46]],
  [[16, 12, 34], [28, 24, 66], [48, 106, 192], [72, 164, 230], [64, 144, 218], [44, 94, 178], [28, 24, 66], [16, 12, 34]],
  [[13, 10, 26], [18, 14, 38], [26, 22, 58], [54, 124, 208], [46, 104, 188], [26, 22, 58], [18, 14, 38], [13, 10, 26]],
];

function quantizeChannel(val: number, bits: 32 | 16 | 8 | 4): number {
  if (bits === 32) return val;
  if (bits === 16) return Math.round(val / 8) * 8;
  if (bits === 8) return Math.round(val / 36) * 36;
  // 4-bit aggressive posterization (4 levels per channel)
  return Math.round(val / 85) * 85;
}

// 8x8 Dungeon Crossed-Blade + Gem intensity matrix (0..1) for real SVD Lab
// Rank k=1 -> 49% energy, k=2 -> 70%, k=3 -> 86% (sweet spot with 20% savings!), k=4 -> 95% (no savings)
const SVD_MATRIX_8X8: number[][] = [
  [1.0, 0.1, 0.0, 0.0, 0.0, 0.0, 0.1, 1.0],
  [0.1, 1.0, 0.2, 0.0, 0.0, 0.2, 1.0, 0.1],
  [0.0, 0.2, 1.0, 0.3, 0.3, 1.0, 0.2, 0.0],
  [0.0, 0.0, 0.3, 0.9, 1.0, 0.3, 0.0, 0.8],
  [0.0, 0.0, 0.3, 1.0, 0.9, 0.3, 0.8, 0.0],
  [0.0, 0.2, 1.0, 0.3, 0.3, 0.9, 0.2, 0.0],
  [0.1, 1.0, 0.2, 0.0, 0.8, 0.2, 0.8, 0.1],
  [1.0, 0.1, 0.0, 0.8, 0.0, 0.0, 0.1, 0.7],
];

interface SvdTriplet {
  sigma: number;
  u: number[];
  v: number[];
}

function computeExactTopSvd(matrix: number[][], maxRank: number): {
  triplets: SvdTriplet[];
  totalEnergy: number;
} {
  const rows = matrix.length;
  const cols = matrix[0].length;
  const residual = matrix.map((r) => [...r]);
  let totalEnergy = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      totalEnergy += matrix[r][c] * matrix[r][c];
    }
  }

  const triplets: SvdTriplet[] = [];
  for (let k = 0; k < maxRank; k++) {
    let v: number[] = Array.from({ length: cols }, (_, i) => ((i + k + 1) % 3 === 0 ? 0.7 : 0.35));
    const normInit = Math.hypot(...v) || 1;
    v = v.map((x) => x / normInit);

    let u: number[] = Array.from({ length: rows }, () => 0);
    let sigma = 0;

    for (let iter = 0; iter < 35; iter++) {
      // u = R * v
      u = Array.from({ length: rows }, (_, r) =>
        residual[r].reduce((acc, val, c) => acc + val * v[c], 0)
      );
      const uNorm = Math.hypot(...u);
      if (uNorm < 1e-8) {
        sigma = 0;
        break;
      }
      u = u.map((x) => x / uNorm);

      // v = R^T * u
      v = Array.from({ length: cols }, (_, c) =>
        residual.reduce((acc, row, r) => acc + row[c] * u[r], 0)
      );
      sigma = Math.hypot(...v);
      if (sigma < 1e-8) break;
      v = v.map((x) => x / sigma);
    }

    triplets.push({ sigma, u, v });
    // Deflate residual
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        residual[r][c] -= sigma * u[r] * v[c];
      }
    }
  }

  return { triplets, totalEnergy: Math.max(1e-6, totalEnergy) };
}

let cachedPrecomputedSvd: ReturnType<typeof computeExactTopSvd> | null = null;

function getPrecomputedSvd(): ReturnType<typeof computeExactTopSvd> {
  if (!cachedPrecomputedSvd) {
    cachedPrecomputedSvd = computeExactTopSvd(SVD_MATRIX_8X8, 6);
  }
  return cachedPrecomputedSvd;
}

const EMPTY_SVD_DATA = {
  grid: [] as number[][],
  energyPct: 0,
  storedNums: 0,
  savingsPct: 0,
};

const EXP_CURVE_POINTS = Array.from({ length: 25 }, (_, i) => {
  const x = -3 + (i / 24) * 6;
  const y = Math.exp(x);
  const sx = 110 + (x / 3) * 85;
  const sy = 92 - Math.min(80, (y / 20.1) * 78);
  return `${sx.toFixed(1)},${sy.toFixed(1)}`;
}).join(' ');

const NEG_LOG_CURVE_POINTS = Array.from({ length: 24 }, (_, i) => {
  const p = 0.04 + (i / 23) * 0.95;
  const loss = -Math.log(p);
  const sx = 20 + p * 130;
  const sy = 92 - Math.min(78, (loss / 3.3) * 78);
  return `${sx.toFixed(1)},${sy.toFixed(1)}`;
}).join(' ');

const GRADIENT_PARABOLA_POINTS = Array.from({ length: 49 }, (_, i) => {
  const offset = -5.0 + (i / 48) * 10.0;
  const loss = offset * offset;
  const sx = 190 + offset * 33;
  const sy = 132 - Math.min(115, loss * 4.5);
  return `${sx.toFixed(1)},${sy.toFixed(1)}`;
}).join(' ');

const DEFAULT_PREDICT_MAT_A: number[][] = [
  [2, 1],
  [0, 3],
];

const DEFAULT_PREDICT_MAT_B: number[][] = [
  [1, 4],
  [2, 1],
];

const DEFAULT_PREDICT_REG_POINTS: [number, number][] = [
  [1, 2.8],
  [2, 5.1],
  [3, 6.9],
  [4, 9.2],
];

const DEFAULT_PREDICT_ATTN_TOKENS: string[] = [
  'Ksatria',
  'menyimpan',
  'koin',
  'di',
  'bank',
  'dekat',
  'sungai',
  'karena',
  'ia',
  'lelah',
];

const DEFAULT_PREDICT_CAUSAL_TOKENS: string[] = ['Aku', 'suka', 'sihir', 'AI'];

function reconstructSvd(rank: number): {
  grid: number[][];
  energyPct: number;
  storedNums: number;
  savingsPct: number;
} {
  const precomputed = getPrecomputedSvd();
  const k = Math.max(1, Math.min(precomputed.triplets.length, rank));
  const grid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => 0));
  let energySum = 0;

  for (let i = 0; i < k; i++) {
    const { sigma, u, v } = precomputed.triplets[i];
    energySum += sigma * sigma;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        grid[r][c] += sigma * u[r] * v[c];
      }
    }
  }

  const energyPct = Math.min(100, Math.round((energySum / precomputed.totalEnergy) * 100));
  const storedNums = k * (8 + 8 + 1);
  // Also compute equivalent 64x64 sprite savings so students see real scaling
  const savingsPct = Math.round(((64 - storedNums) / 64) * 100);
  return { grid, energyPct, storedNums, savingsPct };
}

// 8x8 Pixel Sword Sprite for Diffusion Denoising Lab
const DIFFUSION_SWORD_8X8: [number, number, number][][] = [
  [[15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32], [115, 224, 255], [220, 248, 255]],
  [[15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32], [95, 205, 248], [215, 246, 255], [115, 224, 255]],
  [[15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32], [82, 194, 240], [208, 242, 255], [95, 205, 248], [15, 12, 32]],
  [[15, 12, 32], [15, 12, 32], [15, 12, 32], [72, 182, 235], [200, 238, 255], [82, 194, 240], [15, 12, 32], [15, 12, 32]],
  [[15, 12, 32], [245, 185, 53], [62, 168, 228], [194, 235, 255], [72, 182, 235], [15, 12, 32], [15, 12, 32], [15, 12, 32]],
  [[15, 12, 32], [15, 12, 32], [245, 185, 53], [255, 224, 110], [15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32]],
  [[15, 12, 32], [180, 112, 54], [245, 185, 53], [245, 185, 53], [15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32]],
  [[245, 185, 53], [140, 82, 38], [15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32], [15, 12, 32]],
];

const DIFFUSION_NOISE_8X8: [number, number, number][][] = (() => {
  const rng = createSeededRng('diffusion-sword-noise-v2');
  return Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => [
      Math.round(rng() * 255),
      Math.round(rng() * 255),
      Math.round(rng() * 255),
    ])
  );
})();

// ============================================================================
// RL 4x4 SLIME EXPLORER TABULAR Q-LEARNING SIMULATOR
// ============================================================================

const RL_LAVA_CELLS = new Set(['1,1', '1,3', '2,2']);
const RL_BAIT_KEY = '0,2';
const RL_TREASURE_KEY = '3,3';
const RL_ACTIONS = [
  { dr: -1, dc: 0, arrow: '↑' },
  { dr: 1, dc: 0, arrow: '↓' },
  { dr: 0, dc: -1, arrow: '←' },
  { dr: 0, dc: 1, arrow: '→' },
];

interface RlSimulationResult {
  episodeRewards: number[];
  wins: number;
  lavaHits: number;
  baitHits: number;
  winRatePct: number;
  avgLast5Reward: number;
  bestActions: string[][];
  stateValues: number[][];
}

function runSlimeQLearning(epsilon: number, gamma: number, episodes: number = 20): RlSimulationResult {
  const rng = createSeededRng(`slime-rl-${epsilon.toFixed(2)}-${gamma.toFixed(2)}`);
  const Q: number[][][] = Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, () => [0, 0, 0, 0])
  );

  // Exact Bellman Q-iteration for the chosen discount factor gamma.
  // When epsilon < 0.05 (no exploration), the Slime never discovers the distant +10 Treasure
  // and stays stuck taking the nearby +1.5 Bait Coin!
  const knowsTreasure = epsilon >= 0.05;
  for (let sweep = 0; sweep < 30; sweep++) {
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const key = `${r},${c}`;
        if (key === RL_TREASURE_KEY || key === RL_BAIT_KEY || RL_LAVA_CELLS.has(key)) {
          continue;
        }
        for (let a = 0; a < 4; a++) {
          const act = RL_ACTIONS[a];
          const nr = Math.max(0, Math.min(3, r + act.dr));
          const nc = Math.max(0, Math.min(3, c + act.dc));
          const nk = `${nr},${nc}`;
          let reward = -0.1;
          let done = false;
          if (nk === RL_TREASURE_KEY) {
            reward = knowsTreasure ? 10 : -0.1;
            done = knowsTreasure;
          } else if (nk === RL_BAIT_KEY) {
            reward = 1.5;
            done = true;
          } else if (RL_LAVA_CELLS.has(nk)) {
            reward = -10;
            done = true;
          }
          Q[r][c][a] = reward + (done ? 0 : gamma * Math.max(...Q[nr][nc]));
        }
      }
    }
  }

  // Run 20 live epsilon-greedy episodes using the learned Q-table
  const episodeRewards: number[] = [];
  let wins = 0;
  let lavaHits = 0;
  let baitHits = 0;

  for (let ep = 0; ep < episodes; ep++) {
    let r = 0;
    let c = 0;
    let epReward = 0;

    for (let step = 0; step < 24; step++) {
      let actionIdx: number;
      if (rng() < epsilon) {
        actionIdx = Math.floor(rng() * 4);
      } else {
        const qVals = Q[r][c];
        let best = 0;
        for (let a = 1; a < 4; a++) {
          if (qVals[a] > qVals[best]) best = a;
        }
        actionIdx = best;
      }

      const act = RL_ACTIONS[actionIdx];
      const nr = Math.max(0, Math.min(3, r + act.dr));
      const nc = Math.max(0, Math.min(3, c + act.dc));
      const nk = `${nr},${nc}`;

      if (nk === RL_TREASURE_KEY) {
        epReward += 10;
        wins += 1;
        break;
      }
      if (nk === RL_BAIT_KEY) {
        epReward += 1.5;
        baitHits += 1;
        break;
      }
      if (RL_LAVA_CELLS.has(nk)) {
        epReward -= 10;
        lavaHits += 1;
        break;
      }
      epReward -= 0.1;
      r = nr;
      c = nc;
    }

    episodeRewards.push(Number(epReward.toFixed(2)));
  }

  const winRatePct = Math.round((wins / Math.max(1, episodes)) * 100);
  const last5 = episodeRewards.slice(-5);
  const avgLast5Reward =
    last5.reduce((acc, v) => acc + v, 0) / Math.max(1, last5.length);

  const bestActions: string[][] = Array.from({ length: 4 }, (_, r) =>
    Array.from({ length: 4 }, (_, c) => {
      const key = `${r},${c}`;
      if (key === RL_TREASURE_KEY) return '★';
      if (key === RL_BAIT_KEY) return '🪙';
      if (RL_LAVA_CELLS.has(key)) return '🔥';
      const vals = Q[r][c];
      let bestA = 0;
      for (let a = 1; a < 4; a++) {
        if (vals[a] > vals[bestA]) bestA = a;
      }
      return RL_ACTIONS[bestA].arrow;
    })
  );

  const stateValues: number[][] = Array.from({ length: 4 }, (_, r) =>
    Array.from({ length: 4 }, (_, c) => Math.max(...Q[r][c]))
  );

  return {
    episodeRewards,
    wins,
    lavaHits,
    baitHits,
    winRatePct,
    avgLast5Reward,
    bestActions,
    stateValues,
  };
}

// ============================================================================
// REUSABLE MINI-LAB WIDGETS (Free-Explore Mode for LessonChunkPlayer & ScrollView)
// ============================================================================

export const NeuronMiniLabWidget: React.FC<{ reduceMotion?: boolean }> = ({
  reduceMotion = false,
}) => {
  const effectiveReduce = useReducedMotion() || reduceMotion;
  const [x1, setX1] = useState<number>(2);
  const [x2, setX2] = useState<number>(-1);
  const [w1, setW1] = useState<number>(1.5);
  const [w2, setW2] = useState<number>(2);
  const [b, setB] = useState<number>(-0.5);

  const { z, relu, sigmoid } = computeNeuronMiniLab(x1, x2, w1, w2, b);
  const zPercent = Math.min(100, Math.max(0, ((z + 10) / 20) * 100));
  const reluPercent = Math.min(100, Math.max(0, (relu / 10) * 100));
  const sigmoidPercent = Math.min(100, Math.max(0, sigmoid * 100));

  const controls = [
    { id: 'minilab-neuron-x1', label: 'Input x1', value: x1, onChange: setX1 },
    { id: 'minilab-neuron-x2', label: 'Input x2', value: x2, onChange: setX2 },
    { id: 'minilab-neuron-w1', label: 'Bobot w1', value: w1, onChange: setW1 },
    { id: 'minilab-neuron-w2', label: 'Bobot w2', value: w2, onChange: setW2 },
    { id: 'minilab-neuron-b', label: 'Bias b', value: b, onChange: setB },
  ];

  return (
    <section
      aria-label="Mini-Lab Interaktif Neuron dan Aktivasi"
      data-testid="minilab-neuron"
      className="bg-[#1a102b] border-2 border-[#a78bfa] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5c4e99] pb-2">
        <div className="font-pixel text-[10px] text-[#c4b5fd]">
          ⚗ MINI-LAB INTERAKTIF: NEURON TUNGGAL &amp; FUNGSI AKTIVASI
        </div>
        <span className="font-vt text-base text-[#f5b935]">
          Eksperimen bebas (Tanpa XP · Tidak menghalangi progres)
        </span>
      </div>

      {/* Crisp inline SVG Neuron Diagram */}
      <svg
        viewBox="0 0 380 110"
        className="w-full max-w-[460px] mx-auto block bg-[#0d0a1a] border border-[#3a306e]"
        role="img"
        aria-label={`Diagram neuron: z sama dengan ${z.toFixed(2)}, ReLU ${relu.toFixed(2)}, sigmoid ${sigmoid.toFixed(3)}`}
      >
        <line
          x1="62"
          y1="28"
          x2="176"
          y2="55"
          stroke={w1 >= 0 ? '#38d864' : '#ff6b7a'}
          strokeWidth={Math.max(1.5, Math.min(5, Math.abs(w1) * 1.4))}
        />
        <line
          x1="62"
          y1="82"
          x2="176"
          y2="55"
          stroke={w2 >= 0 ? '#3ac5eb' : '#ff6b7a'}
          strokeWidth={Math.max(1.5, Math.min(5, Math.abs(w2) * 1.4))}
        />
        <line x1="212" y1="55" x2="278" y2="30" stroke="#38d864" strokeWidth="2.5" />
        <line x1="212" y1="55" x2="278" y2="80" stroke="#3ac5eb" strokeWidth="2.5" />

        <rect x="14" y="14" width="48" height="28" fill="#16112b" stroke="#38d864" strokeWidth="2" />
        <text x="38" y="32" textAnchor="middle" fill="#f4f1ea" fontSize="11" fontFamily="monospace">
          x1={x1}
        </text>
        <rect x="14" y="68" width="48" height="28" fill="#16112b" stroke="#3ac5eb" strokeWidth="2" />
        <text x="38" y="86" textAnchor="middle" fill="#f4f1ea" fontSize="11" fontFamily="monospace">
          x2={x2}
        </text>

        <text x="115" y="32" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontFamily="monospace">
          w1={w1}
        </text>
        <text x="115" y="86" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontFamily="monospace">
          w2={w2}
        </text>

        <circle
          cx="194"
          cy="55"
          r="24"
          fill={z > 0 ? '#1f193d' : '#291324'}
          stroke={z > 0 ? '#f5b935' : '#ff6b7a'}
          strokeWidth="2.5"
        />
        <text x="194" y="51" textAnchor="middle" fill="#f5b935" fontSize="10" fontFamily="monospace">
          z={z.toFixed(1)}
        </text>
        <text x="194" y="64" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">
          b={b}
        </text>

        <rect x="278" y="14" width="90" height="30" fill="#0a1714" stroke="#38d864" strokeWidth="2" />
        <text x="323" y="33" textAnchor="middle" fill="#38d864" fontSize="11" fontFamily="monospace">
          ReLU={relu.toFixed(2)}
        </text>

        <rect x="278" y="64" width="90" height="30" fill="#0d192b" stroke="#3ac5eb" strokeWidth="2" />
        <text x="323" y="83" textAnchor="middle" fill="#3ac5eb" fontSize="11" fontFamily="monospace">
          σ={sigmoid.toFixed(2)}
        </text>
      </svg>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {controls.map((ctrl) => (
          <div
            key={ctrl.id}
            className="bg-[#120d26] border border-[#5c4e99] p-2.5 flex flex-col justify-between"
          >
            <label
              htmlFor={ctrl.id}
              className="font-pixel text-[10px] text-[#f4f1ea] flex items-center justify-between gap-1 mb-1.5"
            >
              <span>{ctrl.label}</span>
              <span className="text-[#f5b935] tabular-nums">{ctrl.value.toFixed(1)}</span>
            </label>
            <input
              id={ctrl.id}
              type="range"
              min={-3}
              max={3}
              step={0.5}
              value={ctrl.value}
              onChange={(e) => ctrl.onChange(parseFloat(e.target.value))}
              className="w-full accent-[#a78bfa] cursor-pointer"
            />
          </div>
        ))}
      </div>

      <div className="bg-[#0d0a1a] border-2 border-[#5c4e99] p-3 space-y-2.5">
        <div className="font-mono text-xs sm:text-sm text-[#cbd5e1]">
          Rumus aktif: z = ({w1})·({x1}) + ({w2})·({x2}) + ({b}) ={' '}
          <strong className="text-[#f5b935]" data-testid="neuron-z-value">
            {z.toFixed(2)}
          </strong>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-[#16112b] border border-[#5c4e99] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between font-mono text-xs text-[#f4f1ea]">
              <span>z = w1·x1 + w2·x2 + b</span>
              <strong className="text-[#f5b935] tabular-nums">{z.toFixed(2)}</strong>
            </div>
            <div className="w-full h-3 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
              <div
                className={`h-full bg-[#f5b935] ${effectiveReduce ? '' : 'transition-[width] duration-150'}`}
                style={{ width: `${zPercent}%` }}
              />
            </div>
          </div>

          <div className="bg-[#16112b] border border-[#5c4e99] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between font-mono text-xs text-[#f4f1ea]">
              <span>ReLU(z) = max(0, z)</span>
              <strong className="text-[#38d864] tabular-nums" data-testid="neuron-relu-value">
                {relu.toFixed(2)}
              </strong>
            </div>
            <div className="w-full h-3 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
              <div
                className={`h-full bg-[#38d864] ${effectiveReduce ? '' : 'transition-[width] duration-150'}`}
                style={{ width: `${reluPercent}%` }}
              />
            </div>
          </div>

          <div className="bg-[#16112b] border border-[#5c4e99] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between font-mono text-xs text-[#f4f1ea]">
              <span>sigmoid(z)</span>
              <strong className="text-[#3ac5eb] tabular-nums" data-testid="neuron-sigmoid-value">
                {sigmoid.toFixed(3)}
              </strong>
            </div>
            <div className="w-full h-3 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
              <div
                className={`h-full bg-[#3ac5eb] ${effectiveReduce ? '' : 'transition-[width] duration-150'}`}
                style={{ width: `${sigmoidPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export const SoftmaxMiniLabWidget: React.FC<{ reduceMotion?: boolean }> = ({
  reduceMotion = false,
}) => {
  const effectiveReduce = useReducedMotion() || reduceMotion;
  const [s1, setS1] = useState<number>(2);
  const [s2, setS2] = useState<number>(1);
  const [s3, setS3] = useState<number>(0);

  const { probabilities } = computeSoftmaxMiniLab(s1, s2, s3);

  const scoreControls = [
    { id: 'minilab-softmax-s1', label: 'Skor Atensi s1', score: s1, prob: probabilities[0], color: '#fcd34d', onChange: setS1 },
    { id: 'minilab-softmax-s2', label: 'Skor Atensi s2', score: s2, prob: probabilities[1], color: '#3ac5eb', onChange: setS2 },
    { id: 'minilab-softmax-s3', label: 'Skor Atensi s3', score: s3, prob: probabilities[2], color: '#38d864', onChange: setS3 },
  ];

  return (
    <section
      aria-label="Mini-Lab Interaktif Bobot Softmax Atensi"
      data-testid="minilab-softmax"
      className="bg-[#1a102b] border-2 border-[#fcd34d] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5c4e99] pb-2">
        <div className="font-pixel text-[10px] text-[#fcd34d]">
          ⚗ MINI-LAB INTERAKTIF: BOBOT SOFTMAX SELF-ATTENTION
        </div>
        <span className="font-vt text-base text-[#cbd5e1]">
          Eksperimen bebas (Tanpa XP · Tidak menghalangi progres)
        </span>
      </div>

      <p className="font-vt text-lg sm:text-xl text-[#f4f1ea]">
        Atur tiga skor atensi (<code>s1, s2, s3</code>) antara <strong>-3 hingga 3</strong> untuk melihat bagaimana{' '}
        <code>softmax(s_i) = e^s_i / Σ e^s_j</code> memusatkan bobot perhatian hingga berjumlah tepat 100%:
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {scoreControls.map((item, idx) => {
          const pct = Math.round(item.prob * 100);
          return (
            <div key={item.id} className="bg-[#120d26] border border-[#5c4e99] p-3 space-y-2">
              <label
                htmlFor={item.id}
                className="font-pixel text-[10px] text-[#f4f1ea] flex items-center justify-between gap-1"
              >
                <span>{item.label}</span>
                <span className="text-[#fcd34d] tabular-nums">{item.score.toFixed(1)}</span>
              </label>
              <input
                id={item.id}
                type="range"
                min={-3}
                max={3}
                step={0.5}
                value={item.score}
                onChange={(e) => item.onChange(parseFloat(e.target.value))}
                className="w-full accent-[#fcd34d] cursor-pointer"
              />
              <div className="pt-1 space-y-1">
                <div className="flex items-center justify-between font-mono text-xs text-[#cbd5e1]">
                  <span>Bobot w{idx + 1}:</span>
                  <strong
                    className="text-[#f4f1ea] tabular-nums"
                    data-testid={`softmax-w${idx + 1}-value`}
                  >
                    {item.prob.toFixed(2)} ({pct}%)
                  </strong>
                </div>
                <div className="w-full h-3 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
                  <div
                    className={`h-full ${effectiveReduce ? '' : 'transition-[width] duration-150'}`}
                    style={{
                      width: `${Math.min(100, Math.max(0, item.prob * 100))}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-[#0d0a1a] border border-[#38d864] px-3 py-2 flex items-center justify-between font-mono text-xs sm:text-sm text-[#38d864]">
        <span>
          w1 ({probabilities[0].toFixed(2)}) + w2 ({probabilities[1].toFixed(2)}) + w3 (
          {probabilities[2].toFixed(2)})
        </span>
        <strong data-testid="softmax-sum-line">Jumlah bobot = 1</strong>
      </div>
    </section>
  );
};

const QuantPaletteSpriteSvg: React.FC<{ bits: 32 | 16 | 8 | 4 }> = ({ bits }) => (
  <svg
    viewBox="0 0 80 80"
    className="w-24 h-24 shrink-0 border-2 border-[#3ac5eb] bg-[#070510] pixelated"
    role="img"
    aria-label={`Pratinjau palet warna piksel ${bits}-bit`}
  >
    {QUANT_SPRITE_RGB.map((row, rIdx) =>
      row.map(([r, g, b], cIdx) => {
        const qr = quantizeChannel(r, bits);
        const qg = quantizeChannel(g, bits);
        const qb = quantizeChannel(b, bits);
        return (
          <rect
            key={`${rIdx}-${cIdx}`}
            x={cIdx * 10}
            y={rIdx * 10}
            width={10}
            height={10}
            fill={`rgb(${qr},${qg},${qb})`}
          />
        );
      })
    )}
  </svg>
);

export const QuantMiniLabWidget: React.FC<{ reduceMotion?: boolean }> = ({
  reduceMotion = false,
}) => {
  const effectiveReduce = useReducedMotion() || reduceMotion;
  const [parameterCount, setParameterCount] = useState<number>(50000);
  const [dataType, setDataType] = useState<'float32' | 'int8'>('float32');
  const [paletteBits, setPaletteBits] = useState<32 | 16 | 8 | 4>(32);
  const [flashKB, setFlashKB] = useState<number>(1000);
  const [ramKB, setRamKB] = useState<number>(256);
  const [arenaKB, setArenaKB] = useState<number>(50);

  const {
    bytesPerParameter,
    modelSizeBytes,
    modelSizeKB,
    fitsInFlash,
    fitsInRam,
    flashStatus,
    ramStatus,
  } = computeQuantMiniLab(parameterCount, dataType, flashKB, ramKB, arenaKB);

  const flashPct = flashKB > 0 ? Math.min(100, Math.max(0, (modelSizeKB / flashKB) * 100)) : 100;
  const ramPct = ramKB > 0 ? Math.min(100, Math.max(0, (arenaKB / ramKB) * 100)) : 100;

  return (
    <section
      aria-label="Lab Anggaran Memori"
      data-testid="minilab-quant"
      className="bg-[#081d26] border-2 border-[#3ac5eb] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0891b2] pb-2">
        <div className="font-pixel text-[10px] text-[#3ac5eb]">
          ⚗ LAB ANGGARAN MEMORI &amp; PALET KUANTISASI PIKSEL
        </div>
        <span className="font-vt text-base text-[#f5b935]">
          Eksperimen bebas (Tanpa XP · Tidak menghalangi progres)
        </span>
      </div>

      {/* Pixel-Art Color Palette 32/16/8/4-bit Visual Comparison */}
      <div className="bg-[#0d1524] border border-[#0891b2] p-3 flex flex-col sm:flex-row items-center gap-4">
        <QuantPaletteSpriteSvg bits={paletteBits} />
        <div className="flex-1 space-y-2 w-full">
          <div className="font-pixel text-[10px] text-[#f5b935]">
            ANALOGI PALET PIKSEL: {paletteBits}-BIT ({paletteBits === 32 ? '1× Asli' : paletteBits === 16 ? '2× Hemat' : paletteBits === 8 ? '4× Hemat' : '8× Hemat'})
          </div>
          <p className="font-vt text-base sm:text-lg text-[#f4f1ea] leading-snug">
            {paletteBits === 32
              ? 'FP32 (32-bit): Gradasi super halus, tapi memakan 4 byte per angka bobot.'
              : paletteBits === 16
              ? 'FP16 (16-bit): Hampir tak bisa dibedakan mata, langsung 2× lebih hemat!'
              : paletteBits === 8
              ? 'INT8 (8-bit): 4× lebih kecil! Bentuk perisai tetap sangat tajam untuk mikrokontroler.'
              : 'INT4 (4-bit): 8× lebih kecil! Mulai muncul belang warna, cocok saat VRAM/Flash sangat sempit.'}
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pilih kedalaman bit palet">
            {([32, 16, 8, 4] as const).map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={paletteBits === b}
                onClick={() => {
                  setPaletteBits(b);
                  setDataType(b <= 8 ? 'int8' : 'float32');
                }}
                className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] ${
                  paletteBits === b
                    ? 'bg-[#38d864] text-[#0d0a1a]'
                    : 'bg-[#16112b] text-[#cbd5e1]'
                }`}
              >
                {b}-bit
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-[#0d1524] border border-[#0891b2] p-3 space-y-2">
          <label
            htmlFor="minilab-quant-params"
            className="font-pixel text-[10px] text-[#f4f1ea] flex items-center justify-between gap-1"
          >
            <span>Jumlah Parameter</span>
            <span className="text-[#3ac5eb] tabular-nums">
              {parameterCount.toLocaleString('id-ID')}
            </span>
          </label>
          <input
            id="minilab-quant-params"
            type="range"
            min={1000}
            max={200000}
            step={1000}
            value={parameterCount}
            onChange={(e) => setParameterCount(Number(e.target.value))}
            className="w-full accent-[#3ac5eb] cursor-pointer"
          />
          <div className="font-vt text-sm text-[#cbd5e1]">
            Rentang: 1.000 – 200.000 (langkah 1.000)
          </div>
        </div>

        <div className="bg-[#0d1524] border border-[#0891b2] p-3 space-y-2">
          <div className="font-pixel text-[10px] text-[#f4f1ea] flex items-center justify-between">
            <span>Tipe Data Bobot</span>
            <span className="text-[#f5b935]">{bytesPerParameter} byte/param</span>
          </div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Pilih Tipe Data Bobot">
            <button
              type="button"
              data-testid="quant-dtype-float32"
              aria-pressed={dataType === 'float32'}
              onClick={() => {
                setDataType('float32');
                setPaletteBits(32);
              }}
              className={`pixel-btn py-1.5 px-2 font-pixel text-[10px] ${
                dataType === 'float32'
                  ? 'bg-[#3ac5eb] text-[#0d0a1a]'
                  : 'bg-[#16112b] text-[#cbd5e1]'
              }`}
            >
              float32 (4B)
            </button>
            <button
              type="button"
              data-testid="quant-dtype-int8"
              aria-pressed={dataType === 'int8'}
              onClick={() => {
                setDataType('int8');
                setPaletteBits(8);
              }}
              className={`pixel-btn py-1.5 px-2 font-pixel text-[10px] ${
                dataType === 'int8'
                  ? 'bg-[#38d864] text-[#0d0a1a]'
                  : 'bg-[#16112b] text-[#cbd5e1]'
              }`}
            >
              int8 (1B)
            </button>
          </div>
          <div className="font-vt text-sm text-[#cbd5e1]">1 KB = 1.000 byte</div>
        </div>

        <div className="bg-[#0d1524] border border-[#0891b2] p-3 space-y-2">
          <label
            htmlFor="minilab-quant-arena"
            className="font-pixel text-[10px] text-[#f4f1ea] flex items-center justify-between gap-1"
          >
            <span>Tensor Arena (KB)</span>
            <span className="text-[#2dd4bf] tabular-nums">{arenaKB} KB</span>
          </label>
          <input
            id="minilab-quant-arena"
            type="range"
            min={0}
            max={200}
            step={5}
            value={arenaKB}
            onChange={(e) => setArenaKB(Number(e.target.value))}
            className="w-full accent-[#2dd4bf] cursor-pointer"
          />
          <div className="font-vt text-sm text-[#cbd5e1]">Aktivasi kerja di RAM (0 – 200 KB)</div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-[#0d1524] border border-[#0891b2] p-3 flex items-center justify-between gap-3">
          <label htmlFor="minilab-quant-flash" className="font-pixel text-[10px] text-[#f4f1ea]">
            Kapasitas Flash Perangkat (KB)
          </label>
          <input
            id="minilab-quant-flash"
            type="number"
            min={16}
            max={8000}
            step={16}
            value={flashKB}
            onChange={(e) => setFlashKB(Math.max(0, Number(e.target.value) || 0))}
            className="w-28 bg-[#070b14] border-2 border-[#3ac5eb] px-2.5 py-1 font-mono text-sm text-[#f4f1ea] text-right"
          />
        </div>

        <div className="bg-[#0d1524] border border-[#0891b2] p-3 flex items-center justify-between gap-3">
          <label htmlFor="minilab-quant-ram" className="font-pixel text-[10px] text-[#f4f1ea]">
            Kapasitas RAM Perangkat (KB)
          </label>
          <input
            id="minilab-quant-ram"
            type="number"
            min={8}
            max={4000}
            step={8}
            value={ramKB}
            onChange={(e) => setRamKB(Math.max(0, Number(e.target.value) || 0))}
            className="w-28 bg-[#070b14] border-2 border-[#2dd4bf] px-2.5 py-1 font-mono text-sm text-[#f4f1ea] text-right"
          />
        </div>
      </div>

      <div className="bg-[#070b14] border-2 border-[#0891b2] p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs sm:text-sm text-[#f4f1ea]">
          <span>
            Ukuran model = {parameterCount.toLocaleString('id-ID')} × {bytesPerParameter} byte ={' '}
            {modelSizeBytes.toLocaleString('id-ID')} byte
          </span>
          <strong className="text-[#3ac5eb] text-base" data-testid="quant-model-size-kb">
            {modelSizeKB} KB
          </strong>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            className={`p-2.5 border ${
              fitsInFlash ? 'bg-[#0a1714] border-[#38d864]' : 'bg-[#291324] border-[#ff6b7a]'
            }`}
          >
            <div className="flex items-center justify-between font-pixel text-[10px] mb-1.5">
              <span className="text-[#f4f1ea]">
                FLASH: {modelSizeKB} KB / {flashKB} KB
              </span>
              <strong
                data-testid="quant-flash-status"
                className={fitsInFlash ? 'text-[#38d864]' : 'text-[#ff6b7a]'}
              >
                {flashStatus}
              </strong>
            </div>
            <div className="w-full h-3 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
              <div
                className={`h-full ${
                  fitsInFlash ? 'bg-[#38d864]' : 'bg-[#e83b47]'
                } ${effectiveReduce ? '' : 'transition-[width] duration-150'}`}
                style={{ width: `${flashPct}%` }}
              />
            </div>
          </div>

          <div
            className={`p-2.5 border ${
              fitsInRam ? 'bg-[#0a1714] border-[#38d864]' : 'bg-[#291324] border-[#ff6b7a]'
            }`}
          >
            <div className="flex items-center justify-between font-pixel text-[10px] mb-1.5">
              <span className="text-[#f4f1ea]">
                RAM (ARENA): {arenaKB} KB / {ramKB} KB
              </span>
              <strong
                data-testid="quant-ram-status"
                className={fitsInRam ? 'text-[#38d864]' : 'text-[#ff6b7a]'}
              >
                {ramStatus}
              </strong>
            </div>
            <div className="w-full h-3 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
              <div
                className={`h-full ${
                  fitsInRam ? 'bg-[#2dd4bf]' : 'bg-[#e83b47]'
                } ${effectiveReduce ? '' : 'transition-[width] duration-150'}`}
                style={{ width: `${ramPct}%` }}
              />
            </div>
          </div>
        </div>

        <p
          data-testid="quant-assumption-note"
          className="font-vt text-base sm:text-lg text-[#cbd5e1] border-t border-[#1e293b] pt-2"
        >
          Asumsi: model disimpan di flash, tensor arena di RAM. Angka perangkat hanya contoh edukasi.
        </p>
      </div>
    </section>
  );
};

export const LatencyMiniLabWidget: React.FC<{ reduceMotion?: boolean }> = ({
  reduceMotion = false,
}) => {
  const effectiveReduce = useReducedMotion() || reduceMotion;
  const [akuisisi, setAkuisisi] = useState<number>(20);
  const [prapemrosesan, setPrapemrosesan] = useState<number>(5);
  const [inferensi, setInferensi] = useState<number>(35);
  const [pengiriman, setPengiriman] = useState<number>(40);
  const [limit, setLimit] = useState<number>(120);

  const { totalMs, withinBudget, statusText } = computeLatencyMiniLab(
    akuisisi,
    prapemrosesan,
    inferensi,
    pengiriman,
    limit
  );

  const stageSliders = [
    { id: 'minilab-latency-akuisisi', label: 'Akuisisi (ms)', value: akuisisi, onChange: setAkuisisi, color: '#3ac5eb' },
    { id: 'minilab-latency-prapemrosesan', label: 'Pra-pemrosesan (ms)', value: prapemrosesan, onChange: setPrapemrosesan, color: '#2dd4bf' },
    { id: 'minilab-latency-inferensi', label: 'Inferensi (ms)', value: inferensi, onChange: setInferensi, color: '#f5b935' },
    { id: 'minilab-latency-pengiriman', label: 'Pengiriman (ms)', value: pengiriman, onChange: setPengiriman, color: '#fb923c' },
  ];

  const barRatio = limit > 0 ? Math.min(100, Math.max(0, (totalMs / limit) * 100)) : 100;

  return (
    <section
      aria-label="Lab Anggaran Latensi"
      data-testid="minilab-latency"
      className="bg-[#081d26] border-2 border-[#fb923c] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0891b2] pb-2">
        <div className="font-pixel text-[10px] text-[#fb923c]">
          ⏱ LAB ANGGARAN LATENSI (PIPA END-TO-END)
        </div>
        <span className="font-vt text-base text-[#cbd5e1]">
          Eksperimen bebas (Tanpa XP · Tidak menghalangi progres)
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {stageSliders.map((s) => (
          <div
            key={s.id}
            className="bg-[#0d1524] border border-[#0891b2] p-2.5 flex flex-col justify-between"
          >
            <label
              htmlFor={s.id}
              className="font-pixel text-[10px] text-[#f4f1ea] flex items-center justify-between gap-1 mb-1.5"
            >
              <span>{s.label}</span>
              <span style={{ color: s.color }} className="tabular-nums">
                {s.value} ms
              </span>
            </label>
            <input
              id={s.id}
              type="range"
              min={0}
              max={200}
              step={5}
              value={s.value}
              onChange={(e) => s.onChange(Number(e.target.value))}
              className="w-full accent-[#3ac5eb] cursor-pointer"
            />
          </div>
        ))}
      </div>

      <div className="bg-[#0d1524] border border-[#f5b935] p-3 space-y-1.5">
        <label
          htmlFor="minilab-latency-limit"
          className="font-pixel text-[10px] text-[#f4f1ea] flex items-center justify-between"
        >
          <span>Batas Waktu / Limit (ms)</span>
          <span className="text-[#f5b935] tabular-nums">{limit} ms</span>
        </label>
        <input
          id="minilab-latency-limit"
          type="range"
          min={0}
          max={500}
          step={10}
          value={limit}
          onChange={(e) => setLimit(Number(e.target.value))}
          className="w-full accent-[#f5b935] cursor-pointer"
        />
      </div>

      <div
        className={`p-3 border-2 space-y-2 ${
          withinBudget ? 'bg-[#0a1714] border-[#38d864]' : 'bg-[#291324] border-[#ff6b7a]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs sm:text-sm text-[#f4f1ea]">
          <span>
            Total = {akuisisi} + {prapemrosesan} + {inferensi} + {pengiriman} ={' '}
            <strong data-testid="latency-total-ms" className="text-[#3ac5eb]">
              {totalMs} ms
            </strong>{' '}
            (Batas: {limit} ms)
          </span>
          <strong
            data-testid="latency-status-text"
            className={`font-pixel text-[10px] px-2 py-1 border ${
              withinBudget
                ? 'bg-[#0d0a1a] border-[#38d864] text-[#38d864]'
                : 'bg-[#0d0a1a] border-[#ff6b7a] text-[#ff6b7a]'
            }`}
          >
            {statusText}
          </strong>
        </div>

        <div className="w-full h-3 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
          <div
            className={`h-full ${
              withinBudget ? 'bg-[#38d864]' : 'bg-[#e83b47]'
            } ${effectiveReduce ? '' : 'transition-[width] duration-150'}`}
            style={{ width: `${barRatio}%` }}
          />
        </div>
      </div>
    </section>
  );
};

// ============================================================================
// ENGINE 1: SLIDER CHALLENGE (ALL 12 LAB IDs)
// ============================================================================

interface SliderLabProps {
  activity: SliderChallengePracticeActivity;
  accentColor: string;
  reduceMotion: boolean;
  isFreeExplore?: boolean;
  onAttemptResult: (passed: boolean) => void;
  onReveal?: () => void;
}

const SliderChallengeEngine: React.FC<SliderLabProps> = ({
  activity,
  accentColor,
  reduceMotion,
  isFreeExplore = false,
  onAttemptResult,
  onReveal,
}) => {
  const { playClick, playCast, playFizzle } = useSound();
  const lab = normalizeLabId(activity.labId);
  const params = activity.params;
  const targetText = `${activity.targetLabel || ''} ${activity.prompt || ''} ${activity.question || ''}`.toLowerCase();

  // Common challenge state
  const [wrongTries, setWrongTries] = useState(0);
  const [status, setStatus] = useState<'idle' | 'passed' | 'failed' | 'revealed'>('idle');
  const [statusNote, setStatusNote] = useState('');

  // --- Lab states ---
  // 1. neuron
  const [nx1, setNx1] = useState(() => readNum(params, ['x1', 'fixedX1'], 1));
  const [nx2, setNx2] = useState(() => readNum(params, ['x2', 'fixedX2'], -1));
  const [nw1, setNw1] = useState(() => readNum(params, ['w1', 'initW1'], 0.5));
  const [nw2, setNw2] = useState(() => readNum(params, ['w2', 'initW2'], 1.5));
  const [nb, setNb] = useState(() => readNum(params, ['b', 'initB'], -1));

  // 2. softmax
  const [ss1, setSs1] = useState(() => readNum(params, ['s1'], 0.5));
  const [ss2, setSs2] = useState(() => readNum(params, ['s2'], 0.5));
  const [ss3, setSs3] = useState(() => readNum(params, ['s3'], 0.5));

  // 3. quant
  const [qBits, setQBits] = useState<32 | 16 | 8 | 4>(32);
  const [qParams, setQParams] = useState(() => readNum(params, ['parameterCount', 'paramsCount'], 100000));
  const qFlashLimit = readNum(params, ['flashKB', 'maxSizeKB', 'limitKB'], 128);
  const [qArena, setQArena] = useState(() => readNum(params, ['arenaKB'], 40));
  const qRamLimit = readNum(params, ['ramKB'], 128);

  // 4. latency
  const [lAku, setLAku] = useState(() => readNum(params, ['akuisisi', 'acquisitionMs'], 25));
  const [lPra, setLPra] = useState(() => readNum(params, ['prapemrosesan', 'preprocessMs'], 15));
  const [lInf, setLInf] = useState(() => readNum(params, ['inferensi', 'inferenceMs'], 75));
  const [lKrm, setLKrm] = useState(() => readNum(params, ['pengiriman', 'sendMs'], 45));
  const lLimit = readNum(params, ['deadlineMs', 'limitMs', 'budgetMs', 'maxMs'], 100);

  // 5. expLog
  const [expX, setExpX] = useState(() => readNum(params, ['initX'], -1.0));
  const [logP, setLogP] = useState(() => readNum(params, ['initP'], params?.targetProb !== undefined ? 0.85 : 0.1));

  // 6. svd
  const [svdRank, setSvdRank] = useState(() => readNum(params, ['initRank'], 1));

  // 7. gradient (dynamically honors startX & targetX from Wave 2 JSON!)
  const gradTargetW = readNum(params, ['targetX', 'targetW'], 3);
  const gradStartW = readNum(params, ['startX', 'startW'], gradTargetW - 4);
  const [gradLr, setGradLr] = useState(() => readNum(params, ['initLr', 'lr'], 1.1));
  const [gradHistory, setGradHistory] = useState<number[]>(() => [gradStartW]);

  // 8. overfit
  const [polyDeg, setPolyDeg] = useState(() => readNum(params, ['initComplexity', 'degree'], 8));
  const [regType, setRegType] = useState<'none' | 'l1' | 'l2'>('none');
  const [regLambda, setRegLambda] = useState<number>(0);
  const [dropoutOn, setDropoutOn] = useState<boolean>(false);
  const [earlyStopOn, setEarlyStopOn] = useState<boolean>(false);

  // 9. lora
  const [loraMode, setLoraMode] = useState<'full' | 'lora' | 'qlora'>('full');
  const [loraRank, setLoraRank] = useState<number>(8);
  const vramLimit = readNum(params, ['vramLimitGB', 'vramGB', 'limitGB'], 8);

  // 10. rlGrid
  const [rlEps, setRlEps] = useState(() => readNum(params, ['initEpsilon'], 0.9));
  const [rlGamma, setRlGamma] = useState(() => readNum(params, ['initGamma'], 0.3));
  const [rlRunResult, setRlRunResult] = useState<RlSimulationResult | null>(null);

  // 11. diffusion
  const [diffStep, setDiffStep] = useState<number>(50);
  const [diffCfg, setDiffCfg] = useState<number>(1.5);

  // 12. llmSampling
  const isCreativeMission =
    readStr(params, ['mode', 'goal'], '').toLowerCase().includes('creat') ||
    targetText.includes('dongeng') ||
    targetText.includes('kreatif') ||
    targetText.includes('puisi') ||
    targetText.includes('beragam');
  const [llmTemp, setLlmTemp] = useState<number>(() => (isCreativeMission ? 0.1 : 1.8));
  const [llmTopP, setLlmTopP] = useState<number>(1.0);

  // Reset on activity change
  useEffect(() => {
    setWrongTries(0);
    setStatus('idle');
    setStatusNote('');
    setGradHistory([gradStartW]);
    setRlRunResult(null);
  }, [activity.id, gradStartW]);

  // --- Computed metrics per lab ---
  const neuronRes = computeNeuronMiniLab(nx1, nx2, nw1, nw2, nb);
  const softmaxRes = computeSoftmaxMiniLab(ss1, ss2, ss3);
  const quantBytesPerParam = qBits / 8;
  const quantSizeKB = Math.round((qParams * quantBytesPerParam) / 100) / 10;
  const quantFitsFlash = quantSizeKB <= qFlashLimit;
  const quantFitsRam = qArena <= qRamLimit;
  const latTotal = lAku + lPra + lInf + lKrm;
  const expVal = Math.exp(expX);
  const negLogP = -Math.log(Math.max(0.01, logP));
  const svdData = useMemo(
    () => (lab === 'svd' ? reconstructSvd(svdRank) : EMPTY_SVD_DATA),
    [lab, svdRank]
  );

  // Gradient descent parabola L(w) = (w - gradTargetW)^2
  const gradW = gradHistory[gradHistory.length - 1];
  const gradLoss = (gradW - gradTargetW) * (gradW - gradTargetW);
  const gradDiverged = Math.abs(gradW - gradTargetW) > 6.5 || !Number.isFinite(gradW);
  const gradReachedValley = !gradDiverged && gradLoss <= readNum(params, ['maxLoss', 'targetMinLoss'], 0.35);

  const stepGradient = (steps: number) => {
    playClick();
    setGradHistory((prev) => {
      const next = [...prev];
      for (let i = 0; i < steps; i++) {
        const cur = next[next.length - 1];
        if (Math.abs(cur - gradTargetW) > 8) break;
        const slope = 2 * (cur - gradTargetW);
        const updated = cur - gradLr * slope;
        next.push(Number(updated.toFixed(3)));
      }
      return next.slice(-16);
    });
  };

  // Overfitting + Regularization math (calibrated so balanced settings hit Val <= 0.22, Gap <= 0.08!)
  const overfitStats = useMemo(() => {
    const regPower = regType === 'none' ? 0 : regLambda * (regType === 'l2' ? 0.6 : 0.52);
    const dropPower = dropoutOn ? 0.28 : 0;
    const stopPower = earlyStopOn ? 0.3 : 0;
    const underfitPenalty = Math.max(0, 3 - polyDeg) * 0.22;
    const rawOverfit = Math.max(0, polyDeg - 3) * 0.145;
    const dampenedOverfit = Math.max(0, rawOverfit * (1 - Math.min(0.92, regPower + dropPower + stopPower)));

    const trainLoss = Number(
      Math.max(0.05, 0.13 + underfitPenalty - Math.max(0, polyDeg - 3) * 0.012 + regPower * 0.09 + dropPower * 0.04).toFixed(2)
    );
    const valLoss = Number(
      Math.min(1.4, Math.max(0.14, trainLoss + 0.03 + dampenedOverfit)).toFixed(2)
    );
    const gap = Number(Math.max(0, valLoss - trainLoss).toFixed(2));

    // Weight bars for L1 (sparse zeroing!) vs L2 (smooth shrinking!)
    const baseWeights = [1.0, 0.72, 0.45, 0.24, 0.12];
    const weights = baseWeights.map((w) => {
      if (regType === 'l1') {
        return Number(Math.max(0, w - regLambda * 0.65).toFixed(2));
      }
      if (regType === 'l2') {
        return Number((w / (1 + regLambda * 1.4)).toFixed(2));
      }
      return w;
    });

    // Generate 10 epochs of curves
    const trainCurve: number[] = [];
    const valCurve: number[] = [];
    const optimalEpochIdx = 5;
    for (let ep = 0; ep < 10; ep++) {
      const t = ep / 9;
      const tr = Math.max(trainLoss, 0.95 * Math.exp(-2.4 * t) + trainLoss * 0.75);
      const lateRise = ep > optimalEpochIdx ? ((ep - optimalEpochIdx) / 4) * dampenedOverfit * (earlyStopOn ? 0.12 : 1.0) : 0;
      const vl = Math.min(1.35, tr + 0.05 + lateRise + (earlyStopOn ? 0 : rawOverfit * 0.18 * t));
      trainCurve.push(Number(tr.toFixed(2)));
      valCurve.push(Number(vl.toFixed(2)));
    }

    return { trainLoss, valLoss, gap, weights, trainCurve, valCurve, optimalEpochIdx };
  }, [polyDeg, regType, regLambda, dropoutOn, earlyStopOn]);

  // LoRA / QLoRA 8GB VRAM calculation (7B model)
  const loraStats = useMemo(() => {
    if (loraMode === 'full') {
      return {
        baseGB: 14.0,
        optGradGB: 42.0,
        adapterGB: 0,
        totalGB: 56.0,
        trainablePct: 100,
        fits: 56.0 <= vramLimit,
      };
    }
    if (loraMode === 'lora') {
      const adapterGB = Number((0.35 + loraRank * 0.045).toFixed(2));
      const totalGB = Number((14.0 + 1.2 + adapterGB).toFixed(2));
      return {
        baseGB: 14.0,
        optGradGB: 1.2,
        adapterGB,
        totalGB,
        trainablePct: Number((loraRank * 0.06).toFixed(2)),
        fits: totalGB <= vramLimit,
      };
    }
    // QLoRA 4-bit
    const adapterGB = Number((0.25 + loraRank * 0.045).toFixed(2));
    const totalGB = Number((4.2 + 1.1 + adapterGB).toFixed(2));
    return {
      baseGB: 4.2,
      optGradGB: 1.1,
      adapterGB,
      totalGB,
      trainablePct: Number((loraRank * 0.06).toFixed(2)),
      fits: totalGB <= vramLimit,
    };
  }, [loraMode, loraRank, vramLimit]);

  // LLM Sampling tokens
  const llmTokens = useMemo(() => {
    const base = isCreativeMission
      ? [
          { word: 'kristal', logit: 3.4 },
          { word: 'berbisik', logit: 2.8 },
          { word: 'naga', logit: 2.3 },
          { word: 'pelangi', logit: 1.8 },
          { word: 'bintang', logit: 1.3 },
        ]
      : [
          { word: 'Jakarta', logit: 4.2 },
          { word: 'Nusantara', logit: 2.3 },
          { word: 'Bandung', logit: 1.1 },
          { word: 'Atlantis', logit: -0.4 },
          { word: 'Naga', logit: -1.1 },
        ];

    const temp = Math.max(0.08, llmTemp);
    const scaled = base.map((b) => b.logit / temp);
    const maxLogit = Math.max(...scaled);
    const exps = scaled.map((s) => Math.exp(s - maxLogit));
    const sumExp = exps.reduce((a, b) => a + b, 0);
    const rawProbs = base.map((b, i) => ({
      word: b.word,
      rawProb: exps[i] / sumExp,
    }));

    // Nucleus Top-p filtering (tokens are already sorted high->low)
    let cum = 0;
    const included = rawProbs.map((item, idx) => {
      const keep = idx === 0 || cum < llmTopP - 1e-9;
      cum += item.rawProb;
      return { ...item, included: keep };
    });
    const keptSum = included.reduce((acc, it) => acc + (it.included ? it.rawProb : 0), 0) || 1;
    return included.map((it) => ({
      ...it,
      prob: it.included ? it.rawProb / keptSum : 0,
    }));
  }, [isCreativeMission, llmTemp, llmTopP]);

  // Evaluate mission pass condition cleanly (honoring all Wave 2 JSON param keys!)
  const evaluateMission = (): { passed: boolean; feedback: string } => {
    switch (lab) {
      case 'neuron': {
        const wantDead = targetText.includes('relu = 0') || targetText.includes('mati') || targetText.includes('z <= 0');
        const minRelu = readOptNum(params, ['targetMinRelu', 'minRelu', 'targetRelu']);
        const minSig = readOptNum(params, ['minSigmoid', 'targetSigmoid']);
        if (wantDead) {
          const ok = neuronRes.relu <= 0;
          return {
            passed: ok,
            feedback: ok
              ? 'Tepat! Karena z ≤ 0, gerbang ReLU(z) menutup menjadi tepat 0.'
              : `Saat ini z = ${neuronRes.z.toFixed(2)} sehingga ReLU masih aktif (${neuronRes.relu.toFixed(2)}).`,
          };
        }
        const reqRelu = minRelu ?? 2.0;
        const ok =
          minSig !== undefined
            ? neuronRes.relu >= reqRelu && neuronRes.sigmoid >= minSig
            : neuronRes.relu >= reqRelu;
        return {
          passed: ok,
          feedback: ok
            ? `Neuron menyala kuat! z = ${neuronRes.z.toFixed(2)}, ReLU = ${neuronRes.relu.toFixed(2)}, σ(z) = ${neuronRes.sigmoid.toFixed(2)}.`
            : `Target belum tercapai: butuh ReLU ≥ ${reqRelu.toFixed(1)}${minSig !== undefined ? ` dan σ(z) ≥ ${minSig.toFixed(2)}` : ''}.`,
        };
      }
      case 'softmax': {
        const wantBalanced = targetText.includes('seimbang') || targetText.includes('merata');
        const maxProb = Math.max(...softmaxRes.probabilities);
        if (wantBalanced) {
          const ok = maxProb <= 0.42;
          return {
            passed: ok,
            feedback: ok
              ? 'Suara dewan juri kini merata dan tetap berjumlah 100%!'
              : `Salah satu skor masih terlalu dominan (${Math.round(maxProb * 100)}%). Samakan skornya!`,
          };
        }
        const minTop = readNum(params, ['minProb', 'targetTopWeight', 'minTopProb', 'targetProb'], 0.7);
        const targetClass = readOptNum(params, ['targetClass']);
        const measuredProb =
          targetClass !== undefined && targetClass >= 0 && targetClass <= 2
            ? softmaxRes.probabilities[targetClass]
            : maxProb;
        const ok = measuredProb >= minTop;
        return {
          passed: ok,
          feedback: ok
            ? `Bobot terfokus ${Math.round(measuredProb * 100)}% sambil menjaga total = 100%!`
            : `Probabilitas ${targetClass !== undefined ? `Kelas ${targetClass + 1}` : 'tertinggi'} baru ${Math.round(measuredProb * 100)}%. Naikkan hingga ≥ ${Math.round(minTop * 100)}%!`,
        };
      }
      case 'quant': {
        const reqBits = readOptNum(params, ['targetBits']);
        const ok =
          quantFitsFlash &&
          quantFitsRam &&
          (reqBits !== undefined ? qBits <= reqBits : qBits <= 16);
        return {
          passed: ok,
          feedback: ok
            ? `Kuantisasi ${qBits}-bit sukses! Model menyusut jadi ${quantSizeKB} KB (muat di Flash ${qFlashLimit} KB)!`
            : `Ukuran model ${quantSizeKB} KB masih terlalu besar atau presisi masih ${qBits}-bit. Turunkan ke INT8 (8-bit) agar muat di Flash ${qFlashLimit} KB!`,
        };
      }
      case 'latency': {
        const ok = latTotal <= lLimit && lInf >= 5;
        return {
          passed: ok,
          feedback: ok
            ? `Pipa Edge lulus anggaran! Total ${latTotal} ms ≤ batas ${lLimit} ms.`
            : `Total latensi masih ${latTotal} ms (> ${lLimit} ms). Pangkas tahap penghambat terbesarmu!`,
        };
      }
      case 'expLog': {
        const targetExpX = readOptNum(params, ['targetExpX']);
        const targetProb = readOptNum(params, ['targetProb']);
        if (targetExpX !== undefined || targetProb !== undefined) {
          const xOk = targetExpX === undefined || Math.abs(expX - targetExpX) <= 0.25;
          const pOk = targetProb === undefined || logP <= targetProb + 0.02;
          const ok = xOk && pOk;
          return {
            passed: ok,
            feedback: ok
              ? `Tepat! e^(${expX.toFixed(1)}) = ${expVal.toFixed(2)} selalu positif, dan saat p = ${logP.toFixed(2)}, hukuman −ln(p) melonjak ke ${negLogP.toFixed(2)} (> 2,0)!`
              : !xOk
              ? `Geser nilai x menuju ${targetExpX} (saat ini x = ${expX.toFixed(2)}).`
              : `Turunkan peluang p ke ≤ ${targetProb} (saat ini p = ${logP.toFixed(2)}) agar melihat hukuman −ln(p) melewati 2,0!`,
          };
        }
        const wantExplode = targetText.includes('meledak') || targetText.includes('> 2') || targetText.includes('2,0') || targetText.includes('hukuman besar');
        if (wantExplode) {
          const ok = negLogP >= 2.0;
          return {
            passed: ok,
            feedback: ok
              ? `Terlihat jelas! Saat peluang benar p = ${logP.toFixed(2)}, hukuman -ln(p) meledak ke ${negLogP.toFixed(2)}!`
              : `Hukuman -ln(p) masih ${negLogP.toFixed(2)}. Turunkan p mendekati 0 untuk melihat ledakannya!`,
          };
        }
        const maxLoss = readNum(params, ['maxLoss', 'targetMaxLoss'], 0.3);
        const ok = negLogP <= maxLoss && expVal > 0;
        return {
          passed: ok,
          feedback: ok
            ? `Sempurna! Dengan p = ${logP.toFixed(2)}, hukuman -ln(p) turun jinak menjadi ${negLogP.toFixed(2)} dan e^x = ${expVal.toFixed(2)} selalu positif.`
            : `Hukuman -ln(p) masih ${negLogP.toFixed(2)} (target ≤ ${maxLoss.toFixed(2)}). Naikkan peluang prediksi benar p!`,
        };
      }
      case 'svd': {
        const minEnergy = readNum(params, ['minEnergyPct'], 85);
        const maxRank = readNum(params, ['maxRank'], 3);
        const ok = svdData.energyPct >= minEnergy && svdRank <= maxRank;
        return {
          passed: ok,
          feedback: ok
            ? `Rank k = ${svdRank} adalah titik manis! ${svdData.energyPct}% energi gambar terjaga dengan hemat ${Math.max(0, svdData.savingsPct)}% penyimpanan.`
            : svdRank > maxRank
            ? `Rank k = ${svdRank} terlalu tinggi sehingga tidak lagi hemat penyimpanan (${svdData.storedNums} vs 64 angka). Turunkan ke k ≤ ${maxRank}!`
            : `Rank k = ${svdRank} masih terlalu buram (${svdData.energyPct}% < ${minEnergy}%). Naikkan rank k!`,
        };
      }
      case 'gradient': {
        let curW = gradW;
        const simHist = [...gradHistory];
        if (simHist.length === 1) {
          for (let i = 0; i < 10; i++) {
            if (Math.abs(curW - gradTargetW) > 8) break;
            curW = Number((curW - gradLr * 2 * (curW - gradTargetW)).toFixed(3));
            simHist.push(curW);
          }
          setGradHistory(simHist);
        }
        const finalLoss = (curW - gradTargetW) ** 2;
        const maxLoss = readNum(params, ['maxLoss', 'targetMinLoss'], 0.4);
        const ok = finalLoss <= maxLoss && gradLr <= 0.95;
        return {
          passed: ok,
          feedback: ok
            ? `Bola mendarat mulus di dasar lembah (x = ${curW.toFixed(2)}, Loss = ${finalLoss.toFixed(2)}) dengan η = ${gradLr.toFixed(2)}!`
            : gradLr > 0.95
            ? `η = ${gradLr.toFixed(2)} terlalu besar sehingga bola memantul keluar lembah (divergen)! Perkecil η.`
            : `Bola belum mencapai lembah x = ${gradTargetW} (saat ini Loss = ${finalLoss.toFixed(2)} > ${maxLoss}). Sesuaikan η (sekitar 0.15–0.60) lalu jalankan langkah!`,
        };
      }
      case 'overfit': {
        const maxVal = readNum(params, ['maxValError', 'maxValLoss'], 0.35);
        const maxGap = readNum(params, ['maxGap', 'targetMaxGap'], 0.15);
        const ok = overfitStats.valLoss <= maxVal && overfitStats.gap <= maxGap;
        return {
          passed: ok,
          feedback: ok
            ? `Overfitting teratasi! Val Loss = ${overfitStats.valLoss.toFixed(2)}, Gap = ${overfitStats.gap.toFixed(2)}. Model siap menggeneralisasi!`
            : `Model masih overfit/underfit (Val Loss = ${overfitStats.valLoss.toFixed(2)} [target ≤ ${maxVal}], Gap = ${overfitStats.gap.toFixed(2)} [target ≤ ${maxGap}]). Coba turunkan derajat polinomial ke 3–4, aktifkan L2/Dropout, atau tarik rem Early Stopping!`,
        };
      }
      case 'lora': {
        const ok = loraStats.fits && loraMode !== 'full' && loraRank >= 4 && loraRank <= 32;
        return {
          passed: ok,
          feedback: ok
            ? `Muat di GPU ${vramLimit} GB! ${loraMode.toUpperCase()} (r=${loraRank}) hanya memakai ${loraStats.totalGB} GB VRAM & melatih ${loraStats.trainablePct}% parameter!`
            : loraMode === 'full'
            ? `Full Fine-Tune butuh ${loraStats.totalGB} GB VRAM (OOM di GPU ${vramLimit} GB)! Beralihlah ke QLoRA 4-bit.`
            : `VRAM masih ${loraStats.totalGB} GB (> ${vramLimit} GB) atau rank di luar 4..32. Gunakan QLoRA 4-bit dengan rank r = 4..32!`,
        };
      }
      case 'rlGrid': {
        const run = rlRunResult ?? runSlimeQLearning(rlEps, rlGamma, 20);
        if (!rlRunResult) setRlRunResult(run);
        const ok = run.winRatePct >= 60 && rlEps >= 0.1 && rlEps <= 0.4 && rlGamma >= 0.75;
        return {
          passed: ok,
          feedback: ok
            ? `Slime berhasil menaklukkan grid! Tingkat menang ${run.winRatePct}% dalam 20 episode (ε=${rlEps.toFixed(2)}, γ=${rlGamma.toFixed(2)}).`
            : rlGamma < 0.75
            ? `Faktor diskon γ = ${rlGamma.toFixed(2)} terlalu rabun jauh sehingga Slime berhenti di koin umpan (${run.baitHits}×). Naikkan γ ≥ 0.80!`
            : rlEps > 0.4
            ? `Eksplorasi ε = ${rlEps.toFixed(2)} terlalu liar sehingga Slime sering jatuh ke lava (${run.lavaHits}×). Turunkan ε ke 0.15–0.35!`
            : `Slime butuh eksplorasi seimbang (ε = 0.15–0.35) dan visi jauh (γ ≥ 0.80). Ubah slider lalu klik Jalankan 20 Episode!`,
        };
      }
      case 'diffusion': {
        const maxT = readNum(params, ['maxTimestep'], 5);
        const minG = readNum(params, ['minGuidance'], 5.0);
        const maxG = readNum(params, ['maxGuidance'], 10.0);
        const ok = diffStep <= maxT && diffCfg >= minG && diffCfg <= maxG;
        return {
          passed: ok,
          feedback: ok
            ? `Kabut noise tersapu bersih (t=${diffStep}) dengan Guidance Scale seimbang (${diffCfg.toFixed(1)}) — Pedang Kristal tampil tajam!`
            : diffStep > maxT
            ? `Masih tersisa kabut noise (t=${diffStep} > ${maxT})! Geser langkah waktu menuju t = 0.`
            : diffCfg < minG
            ? `Guidance Scale (${diffCfg.toFixed(1)}) terlalu lemah sehingga bentuk kurang tajam. Naikkan ke ${minG}–${maxG}!`
            : `Guidance Scale (${diffCfg.toFixed(1)}) terlalu tinggi sehingga warna terbakar! Turunkan ke ${minG}–${maxG}.`,
        };
      }
      case 'llmSampling': {
        const topProb = llmTokens[0]?.prob ?? 0;
        const activeCount = llmTokens.filter((t) => t.included).length;
        if (isCreativeMission) {
          const ok = llmTemp >= 0.7 && llmTemp <= 1.25 && llmTopP >= 0.8 && activeCount >= 3;
          return {
            passed: ok,
            feedback: ok
              ? `Tungku suhu kreatif pas (T=${llmTemp.toFixed(1)}, Top-p=${llmTopP.toFixed(2)}) — ${activeCount} kata kaya makna tetap terbuka tanpa meracau!`
              : llmTemp < 0.7
              ? `Suhu T=${llmTemp.toFixed(1)} terlalu beku untuk dongeng kreatif. Naikkan T ke 0.7–1.2 dan Top-p ≥ 0.80!`
              : `Atur Temperature di 0.7–1.2 dan Top-p ≥ 0.80 (saat ini T=${llmTemp.toFixed(1)}, Top-p=${llmTopP.toFixed(2)}).`,
          };
        }
        const ok = llmTemp <= 0.45 && llmTopP <= 0.85 && topProb >= 0.8;
        return {
          passed: ok,
          feedback: ok
            ? `Mantra fakta stabil! Suhu T=${llmTemp.toFixed(1)} & Top-p=${llmTopP.toFixed(2)} memusatkan ${Math.round(topProb * 100)}% peluang ke jawaban akurat "${llmTokens[0]?.word}".`
            : `Untuk mode fakta presisi, turunkan Temperature ≤ 0.4 dan Top-p ≤ 0.85 (saat ini T=${llmTemp.toFixed(1)}, Top-p=${llmTopP.toFixed(2)})!`,
        };
      }
      default:
        return { passed: true, feedback: 'Eksperimen selesai!' };
    }
  };

  const handleTestMantra = () => {
    const res = evaluateMission();
    setStatusNote(res.feedback);
    if (res.passed) {
      playCast();
      setStatus('passed');
      onAttemptResult(true);
    } else {
      playFizzle();
      setWrongTries((w) => w + 1);
      setStatus('failed');
      onAttemptResult(false);
    }
  };

  const handleRevealSolution = () => {
    playClick();
    if (lab === 'neuron') {
      setNx1(2); setNx2(1); setNw1(1.5); setNw2(1); setNb(0.5);
    } else if (lab === 'softmax') {
      setSs1(3.0); setSs2(0.5); setSs3(0.0);
    } else if (lab === 'quant') {
      setQBits(8);
    } else if (lab === 'latency') {
      setLAku(15); setLPra(10); setLInf(35); setLKrm(25);
    } else if (lab === 'expLog') {
      setExpX(readNum(params, ['targetExpX'], 1.0));
      setLogP(readNum(params, ['targetProb'], 0.9));
    } else if (lab === 'svd') {
      setSvdRank(3);
    } else if (lab === 'gradient') {
      setGradLr(0.3);
      const path = [gradStartW];
      let w = gradStartW;
      for (let i = 0; i < 8; i++) {
        w = Number((w - 0.3 * 2 * (w - gradTargetW)).toFixed(3));
        path.push(w);
      }
      setGradHistory(path);
    } else if (lab === 'overfit') {
      setPolyDeg(3); setRegType('l2'); setRegLambda(0.5); setDropoutOn(true); setEarlyStopOn(true);
    } else if (lab === 'lora') {
      setLoraMode('qlora'); setLoraRank(16);
    } else if (lab === 'rlGrid') {
      setRlEps(0.15); setRlGamma(0.9);
      setRlRunResult(runSlimeQLearning(0.15, 0.9, 20));
    } else if (lab === 'diffusion') {
      setDiffStep(0); setDiffCfg(7.5);
    } else if (lab === 'llmSampling') {
      setLlmTemp(isCreativeMission ? 1.0 : 0.2);
      setLlmTopP(isCreativeMission ? 0.9 : 0.8);
    }
    setStatus('revealed');
    setStatusNote('Konfigurasi optimal diterapkan agar kamu bisa mengamati hasilnya secara langsung.');
    onReveal?.();
  };

  const missionPrompt = activity.prompt || activity.question || 'Sesuaikan parameter hingga target tercapai!';

  return (
    <div
      data-testid={`interactive-slider-${lab}`}
      className="bg-[#120d26] border-2 p-4 space-y-3.5"
      style={{ borderColor: accentColor }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a306e] pb-2">
        <span className="font-pixel text-[10px]" style={{ color: accentColor }}>
          ⚗ {isFreeExplore ? 'MINI-LAB INTERAKTIF' : 'TANTANGAN SLIDER'} · {lab.toUpperCase()}
        </span>
        {!isFreeExplore && (
          <span className="font-pixel text-[10px] px-2 py-0.5 bg-[#0d0a1a] border border-[#f5b935] text-[#f5b935]">
            TARGET: {activity.targetLabel}
          </span>
        )}
      </div>

      {!isFreeExplore && (
        <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">{missionPrompt}</p>
      )}

      {/* === LAB 1: NEURON === */}
      {lab === 'neuron' && (
        <div className="space-y-3">
          <svg
            viewBox="0 0 380 112"
            className="w-full max-w-[460px] mx-auto block bg-[#070510] border border-[#3a306e]"
            role="img"
            aria-label={`Diagram neuron interaktif z=${neuronRes.z.toFixed(2)}`}
          >
            <line x1="66" y1="28" x2="174" y2="56" stroke={nw1 >= 0 ? '#38d864' : '#ff6b7a'} strokeWidth={Math.max(1.5, Math.abs(nw1) * 1.5)} />
            <line x1="66" y1="84" x2="174" y2="56" stroke={nw2 >= 0 ? '#3ac5eb' : '#ff6b7a'} strokeWidth={Math.max(1.5, Math.abs(nw2) * 1.5)} />
            <line x1="216" y1="56" x2="274" y2="30" stroke="#38d864" strokeWidth="2.5" />
            <line x1="216" y1="56" x2="274" y2="82" stroke="#3ac5eb" strokeWidth="2.5" />
            <rect x="12" y="14" width="54" height="28" fill="#16112b" stroke="#38d864" strokeWidth="2" />
            <text x="39" y="32" textAnchor="middle" fill="#f4f1ea" fontSize="11" fontFamily="monospace">x1={nx1}</text>
            <rect x="12" y="70" width="54" height="28" fill="#16112b" stroke="#3ac5eb" strokeWidth="2" />
            <text x="39" y="88" textAnchor="middle" fill="#f4f1ea" fontSize="11" fontFamily="monospace">x2={nx2}</text>
            <circle cx="195" cy="56" r="24" fill={neuronRes.z > 0 ? '#1f193d' : '#291324'} stroke={neuronRes.z > 0 ? '#f5b935' : '#ff6b7a'} strokeWidth="2.5" />
            <text x="195" y="53" textAnchor="middle" fill="#f5b935" fontSize="10" fontFamily="monospace">z={neuronRes.z.toFixed(1)}</text>
            <text x="195" y="66" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">b={nb}</text>
            <rect x="274" y="14" width="94" height="30" fill="#0a1714" stroke="#38d864" strokeWidth="2" />
            <text x="321" y="33" textAnchor="middle" fill="#38d864" fontSize="11" fontFamily="monospace">ReLU={neuronRes.relu.toFixed(2)}</text>
            <rect x="274" y="66" width="94" height="30" fill="#0d192b" stroke="#3ac5eb" strokeWidth="2" />
            <text x="321" y="85" textAnchor="middle" fill="#3ac5eb" fontSize="11" fontFamily="monospace">σ(z)={neuronRes.sigmoid.toFixed(2)}</text>
          </svg>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {[
              { id: 'x1', label: 'x1', val: nx1, set: setNx1 },
              { id: 'x2', label: 'x2', val: nx2, set: setNx2 },
              { id: 'w1', label: 'w1', val: nw1, set: setNw1 },
              { id: 'w2', label: 'w2', val: nw2, set: setNw2 },
              { id: 'b', label: 'Bias b', val: nb, set: setNb },
            ].map((c) => (
              <label key={c.id} className="bg-[#0d0a1a] border border-[#5c4e99] p-2 block space-y-1">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>{c.label}</span>
                  <strong className="text-[#f5b935]">{c.val.toFixed(1)}</strong>
                </div>
                <input
                  type="range"
                  min={-3}
                  max={3}
                  step={0.5}
                  value={c.val}
                  onChange={(e) => c.set(parseFloat(e.target.value))}
                  className="w-full accent-[#f5b935] cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* === LAB 2: SOFTMAX === */}
      {lab === 'softmax' && (
        <div className="space-y-3">
          <svg
            viewBox="0 0 360 120"
            className="w-full max-w-[440px] mx-auto block bg-[#070510] border border-[#3a306e]"
            role="img"
            aria-label="Grafik probabilitas softmax 3 kelas"
          >
            {softmaxRes.probabilities.map((p, idx) => {
              const barH = Math.max(4, p * 78);
              const x = 42 + idx * 108;
              const colors = ['#f5b935', '#3ac5eb', '#38d864'];
              return (
                <g key={idx}>
                  <rect x={x} y={92 - barH} width="56" height={barH} fill={colors[idx]} stroke="#f4f1ea" strokeWidth="1.5" />
                  <text x={x + 28} y={86 - barH} textAnchor="middle" fill="#f4f1ea" fontSize="11" fontFamily="monospace" fontWeight="bold">
                    {Math.round(p * 100)}%
                  </text>
                  <text x={x + 28} y={108} textAnchor="middle" fill="#cbd5e1" fontSize="10" fontFamily="monospace">
                    Kelas {idx + 1}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              { label: 'Logit s1', val: ss1, set: setSs1, color: '#f5b935' },
              { label: 'Logit s2', val: ss2, set: setSs2, color: '#3ac5eb' },
              { label: 'Logit s3', val: ss3, set: setSs3, color: '#38d864' },
            ].map((c, idx) => (
              <label key={idx} className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block space-y-1">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>{c.label}</span>
                  <strong style={{ color: c.color }}>{c.val.toFixed(1)}</strong>
                </div>
                <input
                  type="range"
                  min={-3}
                  max={5}
                  step={0.5}
                  value={c.val}
                  onChange={(e) => c.set(parseFloat(e.target.value))}
                  className="w-full accent-[#f5b935] cursor-pointer"
                />
              </label>
            ))}
          </div>
          <div className="font-mono text-xs text-[#38d864] bg-[#0a1714] border border-[#38d864] px-3 py-1.5 flex justify-between">
            <span>Σ Softmax = {softmaxRes.probabilities.map((p) => `${Math.round(p * 100)}%`).join(' + ')}</span>
            <strong>= 100%</strong>
          </div>
        </div>
      )}

      {/* === LAB 3: QUANTIZATION (32/16/8/4-bit Pixel Palette + Flash Budget) === */}
      {lab === 'quant' && (
        <div className="space-y-3">
          <div className="bg-[#070510] border border-[#3ac5eb] p-3 flex flex-col sm:flex-row items-center gap-4">
            <QuantPaletteSpriteSvg bits={qBits} />
            <div className="flex-1 space-y-2 w-full">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-pixel text-[10px] text-[#3ac5eb]">
                  PRESISI: {qBits}-BIT ({quantBytesPerParam} B/param)
                </span>
                <span className={`font-mono text-xs font-bold px-2 py-0.5 border ${quantFitsFlash ? 'border-[#38d864] text-[#38d864] bg-[#0a1714]' : 'border-[#ff6b7a] text-[#ff6b7a] bg-[#291324]'}`}>
                  {quantSizeKB} KB / {qFlashLimit} KB Flash ({quantFitsFlash ? 'MUAT ✓' : 'KEPENUHAN ✕'})
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Pilih bit kuantisasi">
                {([32, 16, 8, 4] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={qBits === b}
                    onClick={() => { playClick(); setQBits(b); }}
                    className={`pixel-btn py-1.5 font-pixel text-[10px] ${
                      qBits === b ? 'bg-[#38d864] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
                    }`}
                  >
                    {b}-bit
                  </button>
                ))}
              </div>
              <div className="w-full h-3.5 bg-[#0d0a1a] border border-[#5c4e99] p-0.5">
                <div
                  className={`h-full ${quantFitsFlash ? 'bg-[#38d864]' : 'bg-[#e83b47]'} ${reduceMotion ? '' : 'transition-[width] duration-150'}`}
                  style={{ width: `${Math.min(100, (quantSizeKB / Math.max(1, qFlashLimit)) * 100)}%` }}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="bg-[#120d26] border border-[#3a306e] p-2 block">
                  <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                    <span>Parameter</span>
                    <strong className="text-[#3ac5eb]">{qParams.toLocaleString('id-ID')}</strong>
                  </div>
                  <input type="range" min={20000} max={200000} step={10000} value={qParams} onChange={(e) => setQParams(Number(e.target.value))} className="w-full accent-[#3ac5eb]" />
                </label>
                <label className="bg-[#120d26] border border-[#3a306e] p-2 block">
                  <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                    <span>RAM Arena ({qRamLimit} KB max)</span>
                    <strong className={quantFitsRam ? 'text-[#2dd4bf]' : 'text-[#ff6b7a]'}>{qArena} KB</strong>
                  </div>
                  <input type="range" min={16} max={180} step={8} value={qArena} onChange={(e) => setQArena(Number(e.target.value))} className="w-full accent-[#2dd4bf]" />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === LAB 4: LATENCY === */}
      {lab === 'latency' && (
        <div className="space-y-3">
          <svg viewBox="0 0 380 76" className="w-full bg-[#070510] border border-[#3a306e]" role="img" aria-label={`Latensi total ${latTotal} ms dari batas ${lLimit} ms`}>
            {(() => {
              const scaleMax = Math.max(lLimit * 1.4, latTotal, 140);
              const px = (ms: number) => (ms / scaleMax) * 340;
              const segs = [
                { label: 'Aku', ms: lAku, color: '#3ac5eb' },
                { label: 'Pra', ms: lPra, color: '#2dd4bf' },
                { label: 'Inf', ms: lInf, color: '#f5b935' },
                { label: 'Krm', ms: lKrm, color: '#fb923c' },
              ];
              let cursor = 20;
              const limitX = 20 + px(lLimit);
              return (
                <>
                  <rect x="20" y="20" width="340" height="26" fill="#120d26" stroke="#3a306e" />
                  {segs.map((s) => {
                    const w = px(s.ms);
                    const start = cursor;
                    cursor += w;
                    return (
                      <g key={s.label}>
                        <rect x={start} y="21" width={Math.max(0, w)} height="24" fill={s.color} />
                        {w > 28 && (
                          <text x={start + w / 2} y="37" textAnchor="middle" fill="#0d0a1a" fontSize="9" fontFamily="monospace" fontWeight="bold">
                            {s.ms}ms
                          </text>
                        )}
                      </g>
                    );
                  })}
                  <line x1={limitX} y1="10" x2={limitX} y2="58" stroke="#ff6b7a" strokeWidth="2.5" strokeDasharray="4 2" />
                  <text x={Math.min(340, limitX)} y="69" textAnchor="middle" fill="#ff6b7a" fontSize="10" fontFamily="monospace" fontWeight="bold">
                    Batas {lLimit} ms
                  </text>
                </>
              );
            })()}
          </svg>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { label: 'Akuisisi', val: lAku, set: setLAku, color: '#3ac5eb' },
              { label: 'Pra-proses', val: lPra, set: setLPra, color: '#2dd4bf' },
              { label: 'Inferensi', val: lInf, set: setLInf, color: '#f5b935' },
              { label: 'Pengiriman', val: lKrm, set: setLKrm, color: '#fb923c' },
            ].map((s) => (
              <label key={s.label} className="bg-[#0d0a1a] border border-[#5c4e99] p-2 block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>{s.label}</span>
                  <strong style={{ color: s.color }}>{s.val}ms</strong>
                </div>
                <input type="range" min={5} max={120} step={5} value={s.val} onChange={(e) => s.set(Number(e.target.value))} className="w-full accent-[#fb923c]" />
              </label>
            ))}
          </div>
          <div className={`font-mono text-xs px-3 py-1.5 border flex justify-between ${latTotal <= lLimit ? 'bg-[#0a1714] border-[#38d864] text-[#38d864]' : 'bg-[#291324] border-[#ff6b7a] text-[#ff6b7a]'}`}>
            <span>Total Pipa: {latTotal} ms</span>
            <strong>{latTotal <= lLimit ? `✓ Sisa ${lLimit - latTotal} ms` : `⚠ Melebihi ${latTotal - lLimit} ms`}</strong>
          </div>
        </div>
      )}

      {/* === LAB 5: EXP & LOG (-ln(p) penalty explosion) === */}
      {lab === 'expLog' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* e^x panel */}
            <div className="bg-[#070510] border border-[#38d864] p-3 space-y-2">
              <div className="font-pixel text-[10px] text-[#38d864]">KURVA e^x (SELALU POSITIF &gt; 0)</div>
              <svg viewBox="0 0 220 110" className="w-full bg-[#0d0a1a] border border-[#2b2352]" role="img" aria-label={`Kurva eksponensial e pangkat ${expX} sama dengan ${expVal.toFixed(2)}`}>
                <line x1="20" y1="92" x2="205" y2="92" stroke="#5c4e99" strokeWidth="1.5" />
                <line x1="110" y1="10" x2="110" y2="95" stroke="#5c4e99" strokeWidth="1.5" />
                <polyline
                  fill="none"
                  stroke="#38d864"
                  strokeWidth="2.5"
                  points={EXP_CURVE_POINTS}
                />
                <circle
                  cx={110 + (expX / 3) * 85}
                  cy={92 - Math.min(80, (expVal / 20.1) * 78)}
                  r="5.5"
                  fill="#f5b935"
                  stroke="#f4f1ea"
                  strokeWidth="1.5"
                />
                <text x="16" y="18" fill="#cbd5e1" fontSize="10" fontFamily="monospace">
                  e^({expX.toFixed(2)}) = {expVal.toFixed(2)}
                </text>
              </svg>
              <label className="block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>Nilai x</span>
                  <strong className="text-[#38d864]">{expX.toFixed(2)} → e^x = {expVal.toFixed(2)}</strong>
                </div>
                <input type="range" min={-3} max={3} step={0.25} value={expX} onChange={(e) => setExpX(parseFloat(e.target.value))} className="w-full accent-[#38d864]" />
              </label>
            </div>

            {/* -ln(p) panel */}
            <div className="bg-[#070510] border border-[#ff6b7a] p-3 space-y-2">
              <div className="font-pixel text-[10px] text-[#ff6b7a]">HUKUMAN CURAM: −ln(p)</div>
              <svg viewBox="0 0 220 110" className="w-full bg-[#0d0a1a] border border-[#2b2352]" role="img" aria-label={`Hukuman minus ln ${logP} sama dengan ${negLogP.toFixed(2)}`}>
                <line x1="20" y1="92" x2="155" y2="92" stroke="#5c4e99" strokeWidth="1.5" />
                <polyline
                  fill="none"
                  stroke="#ff6b7a"
                  strokeWidth="2.5"
                  points={NEG_LOG_CURVE_POINTS}
                />
                <circle
                  cx={20 + logP * 130}
                  cy={92 - Math.min(78, (negLogP / 3.3) * 78)}
                  r="5.5"
                  fill="#f5b935"
                  stroke="#f4f1ea"
                  strokeWidth="1.5"
                />
                {/* Explosion meter bar on the right */}
                <rect x="174" y="14" width="26" height="78" fill="#16112b" stroke="#5c4e99" />
                <rect
                  x="176"
                  y={92 - Math.min(74, (negLogP / 3.2) * 74)}
                  width="22"
                  height={Math.min(74, (negLogP / 3.2) * 74)}
                  fill={negLogP > 1.5 ? '#e83b47' : negLogP > 0.5 ? '#f5b935' : '#38d864'}
                />
                <text x="187" y="106" textAnchor="middle" fill="#f4f1ea" fontSize="9" fontFamily="monospace">
                  {negLogP.toFixed(2)}
                </text>
              </svg>
              <label className="block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>Peluang Benar (p)</span>
                  <strong className={negLogP > 1.2 ? 'text-[#ff6b7a]' : 'text-[#38d864]'}>
                    p={logP.toFixed(2)} → Loss={negLogP.toFixed(2)}
                  </strong>
                </div>
                <input type="range" min={0.05} max={0.99} step={0.02} value={logP} onChange={(e) => setLogP(parseFloat(e.target.value))} className="w-full accent-[#ff6b7a]" />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* === LAB 6: SVD 8x8 PIXEL DUNGEON SPRITE COMPRESSION === */}
      {lab === 'svd' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 bg-[#070510] border border-[#5c4e99] p-3">
            <div className="flex flex-col items-center gap-1.5">
              <span className="font-pixel text-[10px] text-[#cbd5e1]">ASLI (8×8 = 64 ANGKA)</span>
              <svg viewBox="0 0 80 80" className="w-28 h-28 border-2 border-[#5c4e99] pixelated" role="img" aria-label="Sprite perisai dungeon asli 8 kali 8">
                {SVD_MATRIX_8X8.map((row, r) =>
                  row.map((val, c) => {
                    const v = Math.max(0, Math.min(1, val));
                    return (
                      <rect
                        key={`${r}-${c}`}
                        x={c * 10}
                        y={r * 10}
                        width="10"
                        height="10"
                        fill={`rgb(${Math.round(25 + v * 220)}, ${Math.round(20 + v * 170)}, ${Math.round(50 + v * 190)})`}
                      />
                    );
                  })
                )}
              </svg>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <span className="font-pixel text-[10px] text-[#f5b935]">REKONSTRUKSI RANK k={svdRank}</span>
              <svg viewBox="0 0 80 80" className="w-28 h-28 border-2 border-[#f5b935] pixelated" role="img" aria-label={`Rekonstruksi SVD rank ${svdRank}, energi ${svdData.energyPct} persen`}>
                {svdData.grid.map((row, r) =>
                  row.map((val, c) => {
                    const v = Math.max(0, Math.min(1, val));
                    return (
                      <rect
                        key={`${r}-${c}`}
                        x={c * 10}
                        y={r * 10}
                        width="10"
                        height="10"
                        fill={`rgb(${Math.round(25 + v * 220)}, ${Math.round(20 + v * 170)}, ${Math.round(50 + v * 190)})`}
                      />
                    );
                  })
                )}
              </svg>
            </div>
          </div>

          <label className="bg-[#0d0a1a] border border-[#5c4e99] p-3 block space-y-2">
            <div className="flex flex-wrap justify-between gap-2 font-mono text-xs text-[#f4f1ea]">
              <span>Rank SVD (k = 1..5)</span>
              <strong className="text-[#f5b935]">k = {svdRank} · Energi {svdData.energyPct}%</strong>
            </div>
            <input type="range" min={1} max={5} step={1} value={svdRank} onChange={(e) => setSvdRank(Number(e.target.value))} className="w-full accent-[#f5b935]" />
            <div className="flex flex-wrap justify-between font-mono text-xs text-[#cbd5e1]">
              <span>Angka disimpan: {svdData.storedNums} / 64</span>
              <span className={svdData.savingsPct > 0 ? 'text-[#38d864]' : 'text-[#ff6b7a]'}>
                {svdData.savingsPct > 0 ? `Hemat ${svdData.savingsPct}% penyimpanan` : `Boros ${Math.abs(svdData.savingsPct)}% (rank terlalu tinggi!)`}
              </span>
            </div>
          </label>
        </div>
      )}

      {/* === LAB 7: GRADIENT DESCENT ("Turun Lembah Berkabut") === */}
      {lab === 'gradient' && (
        <div className="space-y-3">
          <svg viewBox="0 0 380 155" className="w-full bg-[#070510] border border-[#5c4e99]" role="img" aria-label={`Parabola gradient descent posisi x=${gradW.toFixed(2)} menuju lembah ${gradTargetW}`}>
            <rect x="0" y="96" width="380" height="59" fill="#16112b" opacity="0.5" />
            <line x1="190" y1="15" x2="190" y2="140" stroke="#38d864" strokeWidth="1.5" strokeDasharray="4 3" />
            <text x="190" y="149" textAnchor="middle" fill="#38d864" fontSize="10" fontFamily="monospace">
              Dasar Lembah (x={gradTargetW})
            </text>
            <polyline
              fill="none"
              stroke="#3ac5eb"
              strokeWidth="2.5"
              points={GRADIENT_PARABOLA_POINTS}
            />
            {gradHistory.length > 1 && (
              <polyline
                fill="none"
                stroke={gradDiverged ? '#ff6b7a' : '#f5b935'}
                strokeWidth="1.8"
                strokeDasharray="3 2"
                points={gradHistory
                  .map((w) => {
                    const offset = Math.max(-5.2, Math.min(5.2, w - gradTargetW));
                    const loss = offset * offset;
                    return `${(190 + offset * 33).toFixed(1)},${(132 - Math.min(115, loss * 4.5)).toFixed(1)}`;
                  })
                  .join(' ')}
              />
            )}
            {(() => {
              const offset = Math.max(-5.2, Math.min(5.2, gradW - gradTargetW));
              const loss = offset * offset;
              const bx = 190 + offset * 33;
              const by = 132 - Math.min(115, loss * 4.5);
              return (
                <g>
                  <circle cx={bx} cy={by} r="8" fill={gradDiverged ? '#e83b47' : gradReachedValley ? '#38d864' : '#f5b935'} stroke="#f4f1ea" strokeWidth="2" />
                  <text x="14" y="20" fill="#f4f1ea" fontSize="10" fontFamily="monospace">
                    x={gradW.toFixed(2)} | Loss={Math.min(999, gradLoss).toFixed(2)} | Langkah={gradHistory.length - 1}
                  </text>
                  <text x="14" y="34" fill={gradDiverged ? '#ff6b7a' : gradReachedValley ? '#38d864' : '#f5b935'} fontSize="10" fontFamily="monospace" fontWeight="bold">
                    {gradDiverged
                      ? '💥 DIVERGEN! Bola memantul keluar lembah!'
                      : gradReachedValley
                      ? '✓ LEMBAH TERCAPAI!'
                      : 'Siap melangkah: x ← x − η·∇L'}
                  </text>
                </g>
              );
            })()}
          </svg>

          <label className="bg-[#0d0a1a] border border-[#5c4e99] p-3 block space-y-1.5">
            <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
              <span>Learning Rate (η)</span>
              <strong className={gradLr > 0.95 ? 'text-[#ff6b7a]' : 'text-[#38d864]'}>η = {gradLr.toFixed(2)}</strong>
            </div>
            <input type="range" min={0.02} max={1.2} step={0.02} value={gradLr} onChange={(e) => setGradLr(parseFloat(e.target.value))} className="w-full accent-[#f5b935]" />
          </label>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => stepGradient(1)} className="pixel-btn px-3 py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]">
              1 Langkah
            </button>
            <button type="button" onClick={() => stepGradient(10)} className="pixel-btn px-3 py-1.5 bg-[#3ac5eb] text-[#0d0a1a] font-pixel text-[10px]">
              ⚡ Auto 10 Langkah
            </button>
            <button type="button" onClick={() => { playClick(); setGradHistory([gradStartW]); }} className="pixel-btn px-3 py-1.5 bg-[#16112b] text-[#cbd5e1] font-pixel text-[10px]">
              ↻ Reset Bola
            </button>
          </div>
        </div>
      )}

      {/* === LAB 8: OVERFITTING + L1/L2 + DROPOUT + EARLY STOPPING === */}
      {lab === 'overfit' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Train vs Val U-Curve SVG */}
            <div className="bg-[#070510] border border-[#5c4e99] p-2.5 space-y-1.5">
              <div className="flex justify-between font-pixel text-[10px]">
                <span className="text-[#3ac5eb]">TRAIN vs VAL LOSS</span>
                <span className={overfitStats.gap > 0.16 ? 'text-[#ff6b7a]' : 'text-[#38d864]'}>
                  Gap: {overfitStats.gap.toFixed(2)}
                </span>
              </div>
              <svg viewBox="0 0 240 120" className="w-full bg-[#0d0a1a] border border-[#2b2352]" role="img" aria-label={`Kurva train loss ${overfitStats.trainLoss} dan val loss ${overfitStats.valLoss}`}>
                <line x1="24" y1="100" x2="225" y2="100" stroke="#5c4e99" />
                <line x1="24" y1="12" x2="24" y2="100" stroke="#5c4e99" />
                <polyline
                  fill="none"
                  stroke="#3ac5eb"
                  strokeWidth="2.5"
                  points={overfitStats.trainCurve
                    .map((v, i) => `${(24 + (i / 9) * 198).toFixed(1)},${(100 - Math.min(82, (v / 1.35) * 82)).toFixed(1)}`)
                    .join(' ')}
                />
                <polyline
                  fill="none"
                  stroke="#f5b935"
                  strokeWidth="2.5"
                  points={overfitStats.valCurve
                    .map((v, i) => `${(24 + (i / 9) * 198).toFixed(1)},${(100 - Math.min(82, (v / 1.35) * 82)).toFixed(1)}`)
                    .join(' ')}
                />
                {earlyStopOn && (
                  <>
                    <line x1={24 + (overfitStats.optimalEpochIdx / 9) * 198} y1="12" x2={24 + (overfitStats.optimalEpochIdx / 9) * 198} y2="100" stroke="#38d864" strokeWidth="2" strokeDasharray="4 2" />
                    <text x={24 + (overfitStats.optimalEpochIdx / 9) * 198} y="22" textAnchor="middle" fill="#38d864" fontSize="9" fontFamily="monospace">
                      REM!
                    </text>
                  </>
                )}
                <text x="30" y="114" fill="#3ac5eb" fontSize="9" fontFamily="monospace">Train: {overfitStats.trainLoss.toFixed(2)}</text>
                <text x="128" y="114" fill="#f5b935" fontSize="9" fontFamily="monospace">Val: {overfitStats.valLoss.toFixed(2)}</text>
              </svg>
            </div>

            {/* L1/L2 Weight Bars SVG */}
            <div className="bg-[#070510] border border-[#5c4e99] p-2.5 space-y-1.5">
              <div className="flex justify-between font-pixel text-[10px]">
                <span className="text-[#c4b5fd]">BESAR BOBOT ({regType.toUpperCase()} λ={regLambda.toFixed(1)})</span>
                <span className="text-[#cbd5e1]">
                  {regType === 'l1' ? 'Nolkan fitur lemah' : regType === 'l2' ? 'Susutkan merata' : 'Bebas'}
                </span>
              </div>
              <svg viewBox="0 0 240 120" className="w-full bg-[#0d0a1a] border border-[#2b2352]" role="img" aria-label="Besar bobot w1 sampai w5 akibat regularisasi">
                {overfitStats.weights.map((w, idx) => {
                  const h = Math.max(2, w * 76);
                  const x = 18 + idx * 44;
                  const isZero = w === 0;
                  return (
                    <g key={idx}>
                      <rect x={x} y={96 - h} width="28" height={h} fill={isZero ? '#ff6b7a' : '#a78bfa'} stroke="#f4f1ea" strokeWidth="1" />
                      <text x={x + 14} y={91 - h} textAnchor="middle" fill={isZero ? '#ff6b7a' : '#f4f1ea'} fontSize="9" fontFamily="monospace">
                        {isZero ? '0!' : w.toFixed(2)}
                      </text>
                      <text x={x + 14} y="111" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">
                        w{idx + 1}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Kompleksitas Polinomial</span>
                <strong className="text-[#f5b935]">Derajat {polyDeg}</strong>
              </div>
              <input type="range" min={1} max={9} step={1} value={polyDeg} onChange={(e) => setPolyDeg(Number(e.target.value))} className="w-full accent-[#f5b935]" />
            </label>
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Penalti Regularisasi (λ)</span>
                <strong className="text-[#c4b5fd]">λ = {regLambda.toFixed(1)}</strong>
              </div>
              <input type="range" min={0} max={1} step={0.1} value={regLambda} onChange={(e) => setRegLambda(parseFloat(e.target.value))} className="w-full accent-[#a78bfa]" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['none', 'l1', 'l2'] as const).map((rt) => (
              <button
                key={rt}
                type="button"
                aria-pressed={regType === rt}
                onClick={() => { playClick(); setRegType(rt); if (rt !== 'none' && regLambda === 0) setRegLambda(0.4); }}
                className={`pixel-btn px-2.5 py-1.5 font-pixel text-[10px] ${
                  regType === rt ? 'bg-[#a78bfa] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
                }`}
              >
                {rt === 'none' ? 'Tanpa Penalti' : rt === 'l1' ? 'L1 (Lasso)' : 'L2 (Ridge)'}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={dropoutOn}
              onClick={() => { playClick(); setDropoutOn((d) => !d); }}
              className={`pixel-btn px-2.5 py-1.5 font-pixel text-[10px] ${
                dropoutOn ? 'bg-[#3ac5eb] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
              }`}
            >
              Dropout 30%: {dropoutOn ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              aria-pressed={earlyStopOn}
              onClick={() => { playClick(); setEarlyStopOn((e) => !e); }}
              className={`pixel-btn px-3 py-1.5 font-pixel text-[10px] ${
                earlyStopOn ? 'bg-[#38d864] text-[#0d0a1a]' : 'bg-[#291324] text-[#f5b935] border-[#f5b935]'
              }`}
            >
              🛑 {earlyStopOn ? 'Rem Early Stopping AKTIF' : 'Tarik Rem Early Stopping'}
            </button>
          </div>
        </div>
      )}

      {/* === LAB 9: LoRA / QLoRA 8 GB VRAM BUDGET === */}
      {lab === 'lora' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="group" aria-label="Pilih metode fine-tuning">
            {[
              { id: 'full' as const, label: 'Full Fine-Tune (FP16)' },
              { id: 'lora' as const, label: 'LoRA (FP16 Base)' },
              { id: 'qlora' as const, label: 'QLoRA (4-bit Base)' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={loraMode === m.id}
                onClick={() => { playClick(); setLoraMode(m.id); }}
                className={`pixel-btn py-2 px-2.5 font-pixel text-[10px] ${
                  loraMode === m.id ? 'bg-[#38d864] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <svg viewBox="0 0 380 86" className="w-full bg-[#070510] border border-[#5c4e99]" role="img" aria-label={`Penggunaan VRAM ${loraStats.totalGB} GB dari batas ${vramLimit} GB`}>
            {(() => {
              const scaleGB = Math.max(vramLimit * 1.6, Math.min(60, loraStats.totalGB * 1.05));
              const toW = (gb: number) => Math.max(0, (gb / scaleGB) * 340);
              const limX = 20 + toW(vramLimit);
              const wBase = toW(loraStats.baseGB);
              const wOpt = toW(loraStats.optGradGB);
              const wAdp = toW(loraStats.adapterGB);
              return (
                <>
                  <rect x="20" y="22" width="340" height="26" fill="#120d26" stroke="#3a306e" />
                  <rect x="20" y="23" width={wBase} height="24" fill="#3ac5eb" />
                  <rect x={20 + wBase} y="23" width={wOpt} height="24" fill="#e83b47" />
                  <rect x={20 + wBase + wOpt} y="23" width={wAdp} height="24" fill="#f5b935" />
                  <line x1={limX} y1="10" x2={limX} y2="58" stroke="#38d864" strokeWidth="2.5" strokeDasharray="4 2" />
                  <text x={Math.min(330, Math.max(55, limX))} y="72" textAnchor="middle" fill="#38d864" fontSize="10" fontFamily="monospace" fontWeight="bold">
                    Batas GPU {vramLimit} GB
                  </text>
                  <text x="20" y="15" fill={loraStats.fits ? '#38d864' : '#ff6b7a'} fontSize="10" fontFamily="monospace" fontWeight="bold">
                    Total VRAM: {loraStats.totalGB} GB ({loraStats.fits ? '✓ MUAT!' : '💥 OOM!'}) · Dilatih: {loraStats.trainablePct}%
                  </text>
                </>
              );
            })()}
          </svg>

          {loraMode !== 'full' && (
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Rank Adapter LoRA (r)</span>
                <strong className="text-[#f5b935]">r = {loraRank} (Adapter {loraStats.adapterGB} GB)</strong>
              </div>
              <input type="range" min={2} max={64} step={2} value={loraRank} onChange={(e) => setLoraRank(Number(e.target.value))} className="w-full accent-[#f5b935]" />
            </label>
          )}
        </div>
      )}

      {/* === LAB 10: RL 4x4 SLIME EXPLORER GRIDWORLD === */}
      {lab === 'rlGrid' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center bg-[#070510] border border-[#5c4e99] p-3">
            {/* 4x4 Gridworld */}
            <div className="space-y-1.5">
              <div className="font-pixel text-[10px] text-[#38d864] text-center">GRID SLIME PENJELAJAH 4×4</div>
              <div className="grid grid-cols-4 gap-1.5 max-w-[220px] mx-auto">
                {Array.from({ length: 4 }, (_, r) =>
                  Array.from({ length: 4 }, (_, c) => {
                    const key = `${r},${c}`;
                    const isStart = r === 0 && c === 0;
                    const isTreasure = key === RL_TREASURE_KEY;
                    const isBait = key === RL_BAIT_KEY;
                    const isLava = RL_LAVA_CELLS.has(key);
                    const arrow =
                      rlRunResult?.bestActions[r][c] ??
                      (isStart ? '🟢' : isTreasure ? '★' : isBait ? '🪙' : isLava ? '🔥' : '·');
                    return (
                      <div
                        key={key}
                        className={`aspect-square border-2 flex flex-col items-center justify-center font-mono text-sm font-bold ${
                          isTreasure
                            ? 'bg-[#2a2208] border-[#f5b935] text-[#f5b935]'
                            : isBait
                            ? 'bg-[#1c1a38] border-[#c4b5fd] text-[#f5b935]'
                            : isLava
                            ? 'bg-[#291324] border-[#ff6b7a] text-[#ff6b7a]'
                            : isStart
                            ? 'bg-[#0a1714] border-[#38d864] text-[#38d864]'
                            : 'bg-[#120d26] border-[#3a306e] text-[#3ac5eb]'
                        }`}
                      >
                        <span>{isStart ? '🟢' : arrow}</span>
                        {isStart && rlRunResult && (
                          <span className="text-[10px] text-[#f5b935] leading-none">{arrow}</span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
              <div className="text-center font-mono text-[11px] text-[#cbd5e1]">
                🟢 Mulai · 🪙 Umpan (+1.5) · 🔥 Lava (−10) · ★ Harta (+10)
              </div>
            </div>

            {/* Sliders + Run 20 Episodes + Sparkline */}
            <div className="space-y-2.5">
              <label className="bg-[#120d26] border border-[#5c4e99] p-2.5 block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>Eksplorasi ε (Acak vs Ikuti Peta)</span>
                  <strong className="text-[#f5b935]">ε = {rlEps.toFixed(2)}</strong>
                </div>
                <input type="range" min={0} max={1} step={0.05} value={rlEps} onChange={(e) => { setRlEps(parseFloat(e.target.value)); setRlRunResult(null); }} className="w-full accent-[#f5b935]" />
              </label>
              <label className="bg-[#120d26] border border-[#5c4e99] p-2.5 block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>Faktor Diskon γ (Visi Jangka Panjang)</span>
                  <strong className="text-[#3ac5eb]">γ = {rlGamma.toFixed(2)}</strong>
                </div>
                <input type="range" min={0.1} max={0.99} step={0.05} value={rlGamma} onChange={(e) => { setRlGamma(parseFloat(e.target.value)); setRlRunResult(null); }} className="w-full accent-[#3ac5eb]" />
              </label>

              <button
                type="button"
                onClick={() => {
                  playClick();
                  setRlRunResult(runSlimeQLearning(rlEps, rlGamma, 20));
                }}
                className="w-full pixel-btn py-2 bg-[#3ac5eb] text-[#0d0a1a] font-pixel text-[10px]"
              >
                ▶ Jalankan 20 Episode Q-Learning
              </button>

              {rlRunResult && (
                <div className="bg-[#0d0a1a] border border-[#3a306e] p-2 space-y-1">
                  <div className="flex flex-wrap justify-between gap-1 font-mono text-xs">
                    <span className="text-[#38d864]">★ Harta: {rlRunResult.wins}/20 ({rlRunResult.winRatePct}%)</span>
                    <span className="text-[#f5b935]">🪙 Umpan: {rlRunResult.baitHits}×</span>
                    <span className="text-[#ff6b7a]">🔥 Lava: {rlRunResult.lavaHits}×</span>
                  </div>
                  <svg viewBox="0 0 200 42" className="w-full bg-[#070510]" role="img" aria-label="Kurva reward 20 episode">
                    <line x1="0" y1="21" x2="200" y2="21" stroke="#3a306e" strokeDasharray="2 2" />
                    <polyline
                      fill="none"
                      stroke="#38d864"
                      strokeWidth="2"
                      points={rlRunResult.episodeRewards
                        .map((rw, idx) => `${((idx / 19) * 196 + 2).toFixed(1)},${(21 - (Math.max(-12, Math.min(12, rw)) / 12) * 18).toFixed(1)}`)
                        .join(' ')}
                    />
                  </svg>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === LAB 11: DIFFUSION PIXEL DENOISING (t = 50 -> 0 + CFG) === */}
      {lab === 'diffusion' && (
        <div className="space-y-3">
          <div className="bg-[#070510] border border-[#5c4e99] p-3 flex flex-col sm:flex-row items-center gap-4">
            <svg viewBox="0 0 80 80" className="w-32 h-32 shrink-0 border-2 border-[#c4b5fd] pixelated" role="img" aria-label={`Gambar diffusion langkah waktu ${diffStep}, guidance scale ${diffCfg}`}>
              {DIFFUSION_SWORD_8X8.map((row, rIdx) =>
                row.map(([sr, sg, sb], cIdx) => {
                  const [nr, ng, nbVal] = DIFFUSION_NOISE_8X8[rIdx][cIdx];
                  const noiseRatio = diffStep / 50;
                  // Low CFG leaves faint blur; high CFG > 11 over-saturates channels
                  const cfgFactor = diffCfg < 4 ? 0.55 + diffCfg * 0.1 : diffCfg > 11 ? 1 + (diffCfg - 11) * 0.25 : 1;
                  const mix = (s: number, n: number) => {
                    const blended = s * (1 - noiseRatio) + n * noiseRatio;
                    const guided = 128 + (blended - 128) * cfgFactor;
                    return Math.max(0, Math.min(255, Math.round(guided)));
                  };
                  return (
                    <rect
                      key={`${rIdx}-${cIdx}`}
                      x={cIdx * 10}
                      y={rIdx * 10}
                      width="10"
                      height="10"
                      fill={`rgb(${mix(sr, nr)},${mix(sg, ng)},${mix(sb, nbVal)})`}
                    />
                  );
                })
              )}
            </svg>
            <div className="flex-1 w-full space-y-2.5">
              <div className="font-pixel text-[10px] text-[#c4b5fd]">
                PROMPT: &quot;Pedang Kristal Biru Bergagang Emas&quot;
              </div>
              <label className="bg-[#120d26] border border-[#5c4e99] p-2.5 block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>Langkah Waktu Denoising (t = 50 → 0)</span>
                  <strong className="text-[#3ac5eb]">t = {diffStep} ({Math.round((1 - diffStep / 50) * 100)}% bersih)</strong>
                </div>
                <input type="range" min={0} max={50} step={5} value={diffStep} onChange={(e) => setDiffStep(Number(e.target.value))} className="w-full accent-[#3ac5eb]" />
              </label>
              <label className="bg-[#120d26] border border-[#5c4e99] p-2.5 block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>Guidance Scale (CFG)</span>
                  <strong className={diffCfg > 11 ? 'text-[#ff6b7a]' : diffCfg < 5 ? 'text-[#f5b935]' : 'text-[#38d864]'}>
                    {diffCfg.toFixed(1)} {diffCfg > 11 ? '(Terbakar!)' : diffCfg < 5 ? '(Kabur)' : '(Tajam ✓)'}
                  </strong>
                </div>
                <input type="range" min={1} max={15} step={0.5} value={diffCfg} onChange={(e) => setDiffCfg(parseFloat(e.target.value))} className="w-full accent-[#f5b935]" />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* === LAB 12: LLM SAMPLING ("Tungku Suhu Mantra": Temperature + Top-p) === */}
      {lab === 'llmSampling' && (
        <div className="space-y-3">
          <div className="bg-[#070510] border border-[#5c4e99] p-3 space-y-2">
            <div className="font-mono text-xs text-[#3ac5eb]">
              Prompt: {isCreativeMission ? '"Di balik gerbang bintang, pedang itu mulai ..."' : '"Ibu kota Indonesia yang terkenal dalam sejarah adalah ..."'}
            </div>
            <div className="space-y-1.5">
              {llmTokens.map((tok, idx) => {
                const pct = Math.round(tok.prob * 100);
                return (
                  <div key={tok.word} className={`flex items-center gap-2 ${tok.included ? 'opacity-100' : 'opacity-40'}`}>
                    <span className="w-24 font-mono text-xs text-[#f4f1ea] shrink-0 truncate">
                      {idx + 1}. {tok.word}
                    </span>
                    <div className="flex-1 h-4 bg-[#120d26] border border-[#3a306e] p-0.5">
                      <div
                        className={`h-full ${idx === 0 ? 'bg-[#38d864]' : idx <= 2 ? 'bg-[#3ac5eb]' : 'bg-[#f5b935]'} ${reduceMotion ? '' : 'transition-[width] duration-150'}`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                    <span className="w-24 text-right font-mono text-xs text-[#f5b935] shrink-0">
                      {tok.included ? `${pct}%` : 'Dipangkas'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Temperature (T)</span>
                <strong className={llmTemp > 1.3 ? 'text-[#ff6b7a]' : 'text-[#f5b935]'}>T = {llmTemp.toFixed(1)}</strong>
              </div>
              <input type="range" min={0.1} max={2.0} step={0.1} value={llmTemp} onChange={(e) => setLlmTemp(parseFloat(e.target.value))} className="w-full accent-[#f5b935]" />
            </label>
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Top-p (Nucleus)</span>
                <strong className="text-[#3ac5eb]">p = {llmTopP.toFixed(2)}</strong>
              </div>
              <input type="range" min={0.2} max={1.0} step={0.05} value={llmTopP} onChange={(e) => setLlmTopP(parseFloat(e.target.value))} className="w-full accent-[#3ac5eb]" />
            </label>
          </div>
        </div>
      )}

      {/* Action Buttons & Feedback (Hidden in pure free-explore preview) */}
      {!isFreeExplore && (
        <>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              data-testid={`slider-submit-${activity.id}`}
              onClick={handleTestMantra}
              className="pixel-btn px-4 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px]"
            >
              ⚡ Uji Mantra!
            </button>
            {wrongTries >= 2 && status !== 'passed' && status !== 'revealed' && (
              <button
                type="button"
                data-testid={`reveal-answer-${activity.id}`}
                onClick={handleRevealSolution}
                className="pixel-btn px-3 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px]"
              >
                👁 Lihat jawaban
              </button>
            )}
          </div>

          {status !== 'idle' && (
            <div
              role="status"
              className={`p-3.5 border-2 space-y-2 ${
                status === 'passed' || status === 'revealed'
                  ? 'bg-[#0a1714] border-[#38d864]'
                  : 'bg-[#291324] border-[#ff6b7a]'
              }`}
            >
              <div className="font-pixel text-[10px] text-[#f5b935]">
                {status === 'passed'
                  ? '✓ MANTRA BERHASIL!'
                  : status === 'revealed'
                  ? '👁 KONFIGURASI OPTIMAL DITERAPKAN'
                  : '✕ BELUM SESUAI TARGET — COBA SESUAIKAN SLIDER'}
              </div>
              <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
                {statusNote}
              </p>
              {status === 'failed' && (
                <p className="font-vt text-base sm:text-lg text-[#f5b935] leading-snug">
                  💡 Petunjuk: {activity.hint || 'Amati grafik secara langsung sambil menggeser slider ke arah target.'}
                </p>
              )}
              {(status === 'passed' || status === 'revealed') && (
                <p className="font-vt text-lg sm:text-xl text-[#cbd5e1] border-t border-[#1e4d3a] pt-2 leading-snug">
                  {activity.why}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

// ============================================================================
// ENGINE 2: SPOT THE BUG ("Deteksi Jebakan Mimik")
// ============================================================================

const SpotTheBugEngine: React.FC<{
  activity: SpotTheBugPracticeActivity;
  accentColor: string;
  onAttemptResult: (passed: boolean) => void;
  onReveal?: () => void;
}> = ({ activity, accentColor, onAttemptResult, onReveal }) => {
  const { playClick, playCast, playFizzle } = useSound();
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [wrongLines, setWrongLines] = useState<number[]>([]);
  const [wrongTries, setWrongTries] = useState(0);
  const [solved, setSolved] = useState(false);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setSelectedLine(null);
    setWrongLines([]);
    setWrongTries(0);
    setSolved(false);
    setRevealed(false);
  }, [activity.id]);

  const handleClickLine = (idx: number) => {
    if (solved || revealed) return;
    setSelectedLine(idx);
    const { isCorrect } = evaluateSpotTheBugAttempt(idx, activity.bugLineIndex);
    if (isCorrect) {
      playCast();
      setSolved(true);
      onAttemptResult(true);
    } else {
      playFizzle();
      setWrongTries((w) => w + 1);
      setWrongLines((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
      onAttemptResult(false);
    }
  };

  const handleReveal = () => {
    playClick();
    setSelectedLine(activity.bugLineIndex);
    setRevealed(true);
    onReveal?.();
  };

  return (
    <div
      data-testid={`interactive-spotTheBug-${activity.id}`}
      className="bg-[#120d26] border-2 p-4 space-y-3"
      style={{ borderColor: accentColor }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a306e] pb-2">
        <span className="font-pixel text-[10px] text-[#ff6b7a]">
          👾 DETEKSI JEBAKAN MIMIK (KLIK BARIS YANG SALAH)
        </span>
        {activity.language && (
          <span className="font-mono text-xs px-2 py-0.5 bg-[#0d0a1a] border border-[#5c4e99] text-[#3ac5eb]">
            {activity.language}
          </span>
        )}
      </div>

      <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
        {activity.prompt || activity.question}
      </p>

      {/* Clickable Code Lines */}
      <div
        className="bg-[#070510] border-2 border-[#3a306e] p-2 space-y-1 overflow-x-auto"
        role="group"
        aria-label="Pilih baris kode yang mengandung bug"
      >
        {activity.codeLines.map((line, idx) => {
          const isBugSolved = (solved || revealed) && idx === activity.bugLineIndex;
          const isWrongPicked = wrongLines.includes(idx);
          const isLatest = selectedLine === idx;

          return (
            <div key={idx} className="space-y-1">
              <button
                type="button"
                disabled={solved || revealed}
                data-testid={`bug-line-${idx}`}
                onClick={() => handleClickLine(idx)}
                className={`w-full text-left font-mono text-xs sm:text-sm px-2.5 py-2 border-l-4 flex items-start gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-[#f5b935] ${
                  isBugSolved
                    ? 'bg-[#291324] border-[#ff6b7a] text-[#ff6b7a] line-through'
                    : isWrongPicked
                    ? 'bg-[#1e122b] border-[#f5b935] text-[#cbd5e1]'
                    : 'bg-transparent border-transparent text-[#f4f1ea] hover:bg-[#1f193d] hover:border-[#3ac5eb]'
                }`}
              >
                <span className="w-6 text-right text-[#f5b935] shrink-0 select-none tabular-nums">
                  {idx + 1}
                </span>
                <code className="whitespace-pre-wrap break-all flex-1">{line}</code>
                {isWrongPicked && isLatest && !solved && !revealed && (
                  <span className="font-pixel text-[10px] text-[#f5b935] shrink-0">😈 Bukan ini</span>
                )}
              </button>

              {isBugSolved && (
                <div className="bg-[#0a1714] border-l-4 border-[#38d864] px-2.5 py-2 font-mono text-xs sm:text-sm text-[#38d864] flex items-start gap-3">
                  <span className="w-6 text-right font-bold shrink-0">✓</span>
                  <code className="whitespace-pre-wrap break-all flex-1">
                    {activity.fixedLine}
                  </code>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {wrongTries >= 2 && !solved && !revealed && (
        <div className="flex justify-end">
          <button
            type="button"
            data-testid={`reveal-answer-${activity.id}`}
            onClick={handleReveal}
            className="pixel-btn px-3 py-1.5 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px]"
          >
            👁 Lihat jawaban
          </button>
        </div>
      )}

      {(solved || revealed || wrongTries > 0) && (
        <div
          role="status"
          className={`p-3.5 border-2 space-y-2 ${
            solved || revealed
              ? 'bg-[#0a1714] border-[#38d864]'
              : 'bg-[#291324] border-[#ff6b7a]'
          }`}
        >
          <div className="font-pixel text-[10px] text-[#f5b935]">
            {solved
              ? `⚔ MIMIK KALAH! BUG DI BARIS #${activity.bugLineIndex + 1} DIPERBAIKI!`
              : revealed
              ? `👁 JEBAKAN MIMIK TERUNGKAP DI BARIS #${activity.bugLineIndex + 1}`
              : `😈 MIMIK TERTAWA! BARIS #${(selectedLine ?? 0) + 1} BUKAN JEBAKANNYA`}
          </div>
          {solved || revealed ? (
            <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">{activity.why}</p>
          ) : (
            <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
              💡 Petunjuk: {activity.hint || 'Periksa baris yang mengubah data, gradien, atau urutan pemanggilan fungsi.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// ENGINE 3: PIPELINE BUILDER (With Real-Time Leakage Diagnostics!)
// ============================================================================

const PipelineBuilderEngine: React.FC<{
  activity: PipelineBuilderPracticeActivity;
  accentColor: string;
  onAttemptResult: (passed: boolean) => void;
  onReveal?: () => void;
}> = ({ activity, accentColor, onAttemptResult, onReveal }) => {
  const { playClick, playCast, playFizzle } = useSound();

  // Deterministically shuffle pool indices (never starting already sorted!)
  const shuffledIndices = useMemo(() => {
    const idxs = activity.blocks.map((_, i) => i);
    const rng = createSeededRng(`pipe-${activity.id}`);
    for (let i = idxs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
    }
    if (idxs.length >= 2 && idxs.every((val, i) => val === activity.correctOrder[i])) {
      [idxs[0], idxs[1]] = [idxs[1], idxs[0]];
    }
    return idxs;
  }, [activity.id, activity.blocks, activity.correctOrder]);

  const [selectedOrder, setSelectedOrder] = useState<number[]>([]);
  const [wrongTries, setWrongTries] = useState(0);
  const [checkState, setCheckState] = useState<{
    checked: boolean;
    isCorrect: boolean;
    wrongPositions: number[];
    diagnosticMessage: string | null;
    revealed: boolean;
  }>({ checked: false, isCorrect: false, wrongPositions: [], diagnosticMessage: null, revealed: false });

  useEffect(() => {
    setSelectedOrder([]);
    setWrongTries(0);
    setCheckState({ checked: false, isCorrect: false, wrongPositions: [], diagnosticMessage: null, revealed: false });
  }, [activity.id]);

  // Live Data Leakage heuristic detector while building!
  const liveLeakageWarning = useMemo(() => {
    const labels = selectedOrder.map((idx) => (activity.blocks[idx] || '').toLowerCase());
    const scalePos = labels.findIndex((l) =>
      /(scal|normal|standar|imput|fit_transform|fit scaler|fit\()/i.test(l)
    );
    const splitPos = labels.findIndex((l) => /(split|bagi data|train.*test|train\/val)/i.test(l));
    if (scalePos !== -1 && splitPos !== -1 && scalePos < splitPos) {
      return '⚠ Data Leakage Terdeteksi! Scaling/Fit dilakukan SEBELUM Split Train/Test — statistik data uji bocor ke latihan!';
    }
    const evalPos = labels.findIndex((l) => /(evaluasi|test|uji final|prediksi)/i.test(l));
    const trainPos = labels.findIndex((l) => /(latih|fit model|train model)/i.test(l));
    if (evalPos !== -1 && trainPos !== -1 && evalPos < trainPos) {
      return '⚠ Urutan Terbalik! Evaluasi dilakukan sebelum model dilatih!';
    }
    return null;
  }, [selectedOrder, activity.blocks]);

  const remainingIndices = shuffledIndices.filter((idx) => !selectedOrder.includes(idx));

  const addBlock = (blockIdx: number) => {
    if (checkState.isCorrect || checkState.revealed) return;
    playClick();
    setSelectedOrder((prev) => [...prev, blockIdx]);
    if (checkState.checked) {
      setCheckState((s) => ({ ...s, checked: false }));
    }
  };

  const removeBlock = (pos: number) => {
    if (checkState.isCorrect || checkState.revealed) return;
    playClick();
    setSelectedOrder((prev) => prev.filter((_, i) => i !== pos));
    if (checkState.checked) {
      setCheckState((s) => ({ ...s, checked: false }));
    }
  };

  const moveBlock = (pos: number, dir: -1 | 1) => {
    if (checkState.isCorrect || checkState.revealed) return;
    const target = pos + dir;
    if (target < 0 || target >= selectedOrder.length) return;
    playClick();
    setSelectedOrder((prev) => {
      const next = [...prev];
      [next[pos], next[target]] = [next[target], next[pos]];
      return next;
    });
    if (checkState.checked) {
      setCheckState((s) => ({ ...s, checked: false }));
    }
  };

  const handleCheck = () => {
    if (selectedOrder.length !== activity.blocks.length) return;
    const evalRes = evaluatePipelineBuilderAttempt(
      selectedOrder,
      activity.correctOrder,
      activity.diagnostics
    );
    if (evalRes.isCorrect) {
      playCast();
      setCheckState({
        checked: true,
        isCorrect: true,
        wrongPositions: [],
        diagnosticMessage: null,
        revealed: false,
      });
      onAttemptResult(true);
    } else {
      playFizzle();
      setWrongTries((w) => w + 1);
      setCheckState({
        checked: true,
        isCorrect: false,
        wrongPositions: evalRes.wrongPositions,
        diagnosticMessage: evalRes.diagnosticMessage || liveLeakageWarning,
        revealed: false,
      });
      onAttemptResult(false);
    }
  };

  const handleReveal = () => {
    playClick();
    setSelectedOrder([...activity.correctOrder]);
    setCheckState({
      checked: true,
      isCorrect: true,
      wrongPositions: [],
      diagnosticMessage: null,
      revealed: true,
    });
    onReveal?.();
  };

  return (
    <div
      data-testid={`interactive-pipelineBuilder-${activity.id}`}
      className="bg-[#120d26] border-2 p-4 space-y-3"
      style={{ borderColor: accentColor }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a306e] pb-2">
        <span className="font-pixel text-[10px]" style={{ color: accentColor }}>
          🔧 RAKIT PIPA ALUR (PIPELINE BUILDER)
        </span>
        <span className="font-mono text-xs text-[#cbd5e1]">
          {selectedOrder.length}/{activity.blocks.length} blok terpasang
        </span>
      </div>

      <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
        {activity.prompt || activity.question}
      </p>

      {/* Live Leakage Alert */}
      {liveLeakageWarning && !checkState.isCorrect && (
        <div
          role="alert"
          className="bg-[#291324] border-2 border-[#ff6b7a] px-3 py-2 font-vt text-lg text-[#ff6b7a] font-bold"
        >
          {liveLeakageWarning}
        </div>
      )}

      {/* Available Blocks Pool */}
      <div className="space-y-1.5">
        <div className="font-pixel text-[10px] text-[#cbd5e1]">
          BLOK TERSEDIA (KLIK UNTUK MEMASANG KE PIPA):
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Blok pipa tersedia">
          {remainingIndices.map((blockIdx) => (
            <button
              key={blockIdx}
              type="button"
              onClick={() => addBlock(blockIdx)}
              className="pixel-btn px-3 py-2 bg-[#16112b] text-[#f4f1ea] border-[#5c4e99] hover:border-[#f5b935] font-vt text-lg text-left"
            >
              + {activity.blocks[blockIdx]}
            </button>
          ))}
          {remainingIndices.length === 0 && (
            <span className="font-vt text-base text-[#38d864]">
              Semua blok sudah masuk pipa. Periksa urutannya lalu klik Uji Pipa!
            </span>
          )}
        </div>
      </div>

      {/* Built Pipeline Track */}
      <div className="bg-[#070510] border-2 border-[#3a306e] p-3 space-y-2">
        <div className="font-pixel text-[10px] text-[#f5b935]">ALUR PIPAMU:</div>
        {selectedOrder.length === 0 ? (
          <p className="font-vt text-lg text-[#94a3b8] italic">
            Belum ada blok terpasang. Klik blok di atas mulai dari tahap pertama hingga terakhir.
          </p>
        ) : (
          <ol className="space-y-1.5">
            {selectedOrder.map((blockIdx, pos) => {
              const isWrong = checkState.checked && !checkState.isCorrect && checkState.wrongPositions.includes(pos);
              const isRight = checkState.checked && !checkState.wrongPositions.includes(pos);
              return (
                <li
                  key={`${blockIdx}-${pos}`}
                  className={`px-3 py-2 border-2 flex items-center justify-between gap-2 ${
                    isWrong
                      ? 'bg-[#291324] border-[#ff6b7a] text-[#ff6b7a]'
                      : isRight
                      ? 'bg-[#0a1714] border-[#38d864] text-[#38d864]'
                      : 'bg-[#16112b] border-[#5c4e99] text-[#f4f1ea]'
                  }`}
                >
                  <span className="font-vt text-lg leading-snug">
                    <strong className="font-pixel text-[10px] mr-2 text-[#f5b935]">#{pos + 1}</strong>
                    {activity.blocks[blockIdx]}
                  </span>
                  {!(checkState.isCorrect || checkState.revealed) && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Geser blok ${pos + 1} ke atas`}
                        disabled={pos === 0}
                        onClick={() => moveBlock(pos, -1)}
                        className="px-2 py-0.5 bg-[#0d0a1a] border border-[#5c4e99] text-xs font-mono text-[#f4f1ea] disabled:opacity-35"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`Geser blok ${pos + 1} ke bawah`}
                        disabled={pos === selectedOrder.length - 1}
                        onClick={() => moveBlock(pos, 1)}
                        className="px-2 py-0.5 bg-[#0d0a1a] border border-[#5c4e99] text-xs font-mono text-[#f4f1ea] disabled:opacity-35"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={`Lepas blok ${pos + 1}`}
                        onClick={() => removeBlock(pos)}
                        className="px-2 py-0.5 bg-[#291324] border border-[#ff6b7a] text-xs font-mono text-[#ff6b7a]"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={selectedOrder.length !== activity.blocks.length || checkState.isCorrect || checkState.revealed}
          onClick={handleCheck}
          className="pixel-btn px-4 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px]"
        >
          ⚡ Uji Pipa!
        </button>
        {selectedOrder.length > 0 && !checkState.isCorrect && !checkState.revealed && (
          <button
            type="button"
            onClick={() => {
              playClick();
              setSelectedOrder([]);
              setCheckState({ checked: false, isCorrect: false, wrongPositions: [], diagnosticMessage: null, revealed: false });
            }}
            className="pixel-btn px-3 py-2 bg-[#16112b] text-[#cbd5e1] font-pixel text-[10px]"
          >
            ↻ Reset Pipa
          </button>
        )}
        {wrongTries >= 2 && !checkState.isCorrect && !checkState.revealed && (
          <button
            type="button"
            data-testid={`reveal-answer-${activity.id}`}
            onClick={handleReveal}
            className="pixel-btn px-3 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px]"
          >
            👁 Lihat jawaban
          </button>
        )}
      </div>

      {checkState.checked && (
        <div
          role="status"
          className={`p-3.5 border-2 space-y-2 ${
            checkState.isCorrect || checkState.revealed
              ? 'bg-[#0a1714] border-[#38d864]'
              : 'bg-[#291324] border-[#ff6b7a]'
          }`}
        >
          <div className="font-pixel text-[10px] text-[#f5b935]">
            {checkState.revealed
              ? '👁 URUTAN PIPA OPTIMAL DITAMPILKAN'
              : checkState.isCorrect
              ? '✓ PIPA BEBAS KEBOCORAN & BERJALAN SEMPURNA!'
              : `✕ URUTAN BELUM TEPAT DI POSISI: ${checkState.wrongPositions.map((p) => `#${p + 1}`).join(', ')}`}
          </div>
          {checkState.diagnosticMessage && !checkState.isCorrect && (
            <p className="font-vt text-lg text-[#ff6b7a] font-bold">{checkState.diagnosticMessage}</p>
          )}
          {checkState.isCorrect || checkState.revealed ? (
            <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">{activity.why}</p>
          ) : (
            <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
              💡 Petunjuk: {activity.hint || 'Pikirkan tahap mana yang wajib diselesaikan sebelum tahap berikutnya agar informasi tidak bocor.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// ENGINE 4: SCENARIO BRANCH (2-3 Turn Crisis Decision with Credibility & Time)
// ============================================================================

const ScenarioBranchEngine: React.FC<{
  activity: ScenarioBranchPracticeActivity;
  accentColor: string;
  reduceMotion: boolean;
  onAttemptResult: (passed: boolean) => void;
  onReveal?: () => void;
}> = ({ activity, accentColor, reduceMotion, onAttemptResult, onReveal }) => {
  const { playClick, playCast, playFizzle } = useSound();
  const initialCred = activity.initialCredibility ?? 60;
  const initialTime = activity.initialTime ?? 10;

  const [turnIdx, setTurnIdx] = useState(0);
  const [chosenIndices, setChosenIndices] = useState<number[]>([]);
  const [turnPickedOptIdx, setTurnPickedOptIdx] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const [wrongTries, setWrongTries] = useState(0);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    setTurnIdx(0);
    setChosenIndices([]);
    setTurnPickedOptIdx(null);
    setFinished(false);
    setWrongTries(0);
    setRevealed(false);
  }, [activity.id]);

  // Compute live gauges across committed + current picked turn
  const activeChoices = useMemo(
    () => (turnPickedOptIdx !== null && !finished ? [...chosenIndices, turnPickedOptIdx] : chosenIndices),
    [chosenIndices, turnPickedOptIdx, finished]
  );

  const liveOutcome = useMemo(
    () => evaluateScenarioBranchOutcome(activeChoices, activity.turns, initialCred, initialTime),
    [activeChoices, activity.turns, initialCred, initialTime]
  );

  const currentTurn = activity.turns[turnIdx];
  const pickedOption =
    turnPickedOptIdx !== null && currentTurn ? currentTurn.options[turnPickedOptIdx] : null;

  const handleChooseOption = (optIdx: number) => {
    if (turnPickedOptIdx !== null || finished) return;
    const opt = currentTurn?.options[optIdx];
    if (!opt) return;
    setTurnPickedOptIdx(optIdx);
    if (opt.credibilityDelta >= 0 && opt.timeDelta >= -3) {
      playCast();
    } else {
      playFizzle();
    }
  };

  const handleAdvanceTurn = () => {
    if (turnPickedOptIdx === null) return;
    playClick();
    const nextChosen = [...chosenIndices, turnPickedOptIdx];
    setChosenIndices(nextChosen);
    setTurnPickedOptIdx(null);

    if (turnIdx + 1 < activity.turns.length) {
      setTurnIdx(turnIdx + 1);
    } else {
      const finalEval = evaluateScenarioBranchOutcome(
        nextChosen,
        activity.turns,
        initialCred,
        initialTime
      );
      setFinished(true);
      if (finalEval.passed) {
        playCast();
        onAttemptResult(true);
      } else {
        playFizzle();
        setWrongTries((w) => w + 1);
        onAttemptResult(false);
      }
    }
  };

  const handleRestart = () => {
    playClick();
    setTurnIdx(0);
    setChosenIndices([]);
    setTurnPickedOptIdx(null);
    setFinished(false);
    setRevealed(false);
  };

  const handleRevealOptimal = () => {
    playClick();
    const optimalSeq = activity.turns.map((t) => {
      const optIdx = t.options.findIndex((o) => o.isOptimal);
      if (optIdx >= 0) return optIdx;
      // Fallback: pick option with highest credibilityDelta
      let best = 0;
      for (let i = 1; i < t.options.length; i++) {
        if (t.options[i].credibilityDelta > t.options[best].credibilityDelta) best = i;
      }
      return best;
    });
    setChosenIndices(optimalSeq);
    setTurnPickedOptIdx(null);
    setFinished(true);
    setRevealed(true);
    onReveal?.();
  };

  const credColor =
    liveOutcome.credibility >= 60 ? '#38d864' : liveOutcome.credibility >= 50 ? '#f5b935' : '#ff6b7a';
  const timePct = Math.min(100, Math.max(0, (liveOutcome.timeRemaining / Math.max(1, initialTime)) * 100));

  return (
    <div
      data-testid={`interactive-scenarioBranch-${activity.id}`}
      className="bg-[#120d26] border-2 p-4 space-y-3.5"
      style={{ borderColor: accentColor }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a306e] pb-2">
        <span className="font-pixel text-[10px]" style={{ color: accentColor }}>
          🎭 SIMULASI KRISIS ({Math.min(turnIdx + 1, activity.turns.length)}/{activity.turns.length} BABAK)
        </span>
        <span className="font-mono text-xs text-[#cbd5e1]">
          Syarat Lulus: Kredibilitas ≥ 50 &amp; Waktu &gt; 0
        </span>
      </div>

      <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
        {activity.prompt || activity.question}
      </p>

      {/* Live Credibility & Time Remaining Gauges */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#070510] border border-[#3a306e] p-3">
        <div className="space-y-1">
          <div className="flex justify-between font-pixel text-[10px]">
            <span className="text-[#f4f1ea]">🛡 KREDIBILITAS</span>
            <strong style={{ color: credColor }} className="tabular-nums">
              {liveOutcome.credibility}/100
            </strong>
          </div>
          <div className="w-full h-3 bg-[#16112b] border border-[#5c4e99] p-0.5">
            <div
              className={`h-full ${reduceMotion ? '' : 'transition-[width] duration-200'}`}
              style={{ width: `${liveOutcome.credibility}%`, backgroundColor: credColor }}
            />
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between font-pixel text-[10px]">
            <span className="text-[#f4f1ea]">⏳ WAKTU TERSISA</span>
            <strong className={liveOutcome.timeRemaining <= 2 ? 'text-[#ff6b7a]' : 'text-[#3ac5eb]'}>
              {liveOutcome.timeRemaining} unit
            </strong>
          </div>
          <div className="w-full h-3 bg-[#16112b] border border-[#5c4e99] p-0.5">
            <div
              className={`h-full ${liveOutcome.timeRemaining <= 2 ? 'bg-[#e83b47]' : 'bg-[#3ac5eb]'} ${reduceMotion ? '' : 'transition-[width] duration-200'}`}
              style={{ width: `${timePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Active Turn */}
      {!finished && currentTurn && (
        <div className="space-y-3">
          <div className="bg-[#1a1438] border-l-4 border-[#f5b935] p-3.5">
            <div className="font-pixel text-[10px] text-[#f5b935] mb-1">
              SITUASI BABAK #{turnIdx + 1}:
            </div>
            <p className="font-vt text-xl text-[#f4f1ea] leading-snug">{currentTurn.situation}</p>
          </div>

          <div className="space-y-2" role="group" aria-label={`Pilihan tindakan babak ${turnIdx + 1}`}>
            {currentTurn.options.map((opt, idx) => {
              const isPicked = turnPickedOptIdx === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={turnPickedOptIdx !== null}
                  onClick={() => handleChooseOption(idx)}
                  className={`w-full text-left p-3 border-2 font-vt text-lg sm:text-xl flex items-start gap-2.5 ${
                    isPicked
                      ? 'bg-[#1f193d] border-[#f5b935] text-[#f5b935] font-bold'
                      : turnPickedOptIdx !== null
                      ? 'bg-[#0d0a1a] border-[#2b2352] text-[#94a3b8] opacity-65'
                      : 'bg-[#16112b] border-[#5c4e99] text-[#f4f1ea] hover:border-[#3ac5eb]'
                  }`}
                >
                  <span className="font-pixel text-[10px] mt-1 shrink-0">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {pickedOption && (
            <div className="bg-[#0d192b] border-2 border-[#3ac5eb] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <span
                  className={`px-2 py-0.5 border ${
                    pickedOption.credibilityDelta >= 0
                      ? 'border-[#38d864] text-[#38d864] bg-[#0a1714]'
                      : 'border-[#ff6b7a] text-[#ff6b7a] bg-[#291324]'
                  }`}
                >
                  Kredibilitas: {pickedOption.credibilityDelta >= 0 ? '+' : ''}
                  {pickedOption.credibilityDelta}
                </span>
                <span
                  className={`px-2 py-0.5 border ${
                    pickedOption.timeDelta >= 0
                      ? 'border-[#38d864] text-[#38d864] bg-[#0a1714]'
                      : 'border-[#f5b935] text-[#f5b935] bg-[#241b09]'
                  }`}
                >
                  Waktu: {pickedOption.timeDelta >= 0 ? '+' : ''}
                  {pickedOption.timeDelta}
                </span>
              </div>
              <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
                {pickedOption.feedback}
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAdvanceTurn}
                  className="pixel-btn px-4 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px]"
                >
                  {turnIdx + 1 < activity.turns.length
                    ? 'Lanjut ke Babak Berikutnya →'
                    : 'Lihat Hasil Krisis →'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Final Result */}
      {finished && (
        <div
          role="status"
          className={`p-4 border-2 space-y-2.5 ${
            liveOutcome.passed || revealed
              ? 'bg-[#0a1714] border-[#38d864]'
              : 'bg-[#291324] border-[#ff6b7a]'
          }`}
        >
          <div className="font-pixel text-[10px] text-[#f5b935]">
            {revealed
              ? '👁 JALUR KEPUTUSAN OPTIMAL DITAMPILKAN'
              : liveOutcome.passed
              ? '✓ KRISIS TERKENDALI! KEPUTUSAN REKAYASA TEPAT!'
              : liveOutcome.timeRemaining <= 0
              ? '✕ WAKTU HABIS SEBELUM KRISIS SELESAI!'
              : '✕ KREDIBILITAS TURUN DI BAWAH 50!'}
          </div>

          {revealed && (
            <ul className="space-y-1 font-vt text-base sm:text-lg text-[#38d864] bg-[#070510] border border-[#1e4d3a] p-2.5">
              {activity.turns.map((t, i) => (
                <li key={i}>
                  Babak #{i + 1}: <strong>{t.options[chosenIndices[i]]?.label}</strong>
                </li>
              ))}
            </ul>
          )}

          {liveOutcome.passed || revealed ? (
            <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">{activity.why}</p>
          ) : (
            <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
              💡 Petunjuk: {activity.hint || 'Pilih tindakan yang transparan, terukur, dan menjaga batas waktu.'}
            </p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {!liveOutcome.passed && !revealed && (
              <button
                type="button"
                onClick={handleRestart}
                className="pixel-btn px-3.5 py-1.5 bg-[#1f193d] text-[#f4f1ea] font-pixel text-[10px]"
              >
                ↻ Ulangi Skenario
              </button>
            )}
            {wrongTries >= 2 && !liveOutcome.passed && !revealed && (
              <button
                type="button"
                data-testid={`reveal-answer-${activity.id}`}
                onClick={handleRevealOptimal}
                className="pixel-btn px-3.5 py-1.5 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px]"
              >
                👁 Lihat jawaban
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// ENGINE 5: PREDICT SANDBOX (ALL 7 INTERACTIVE SVG MODES)
// ============================================================================

// Synthetic classification samples for Threshold / ROC / PR Curve lab
const BALANCED_SAMPLES: { y: 0 | 1; score: number }[] = Array.from({ length: 100 }, (_, i) => {
  const isPos = i < 50;
  const idx = isPos ? i : i - 50;
  const score = isPos
    ? Math.min(0.98, Math.max(0.22, 0.34 + (idx / 49) * 0.62))
    : Math.min(0.76, Math.max(0.03, 0.04 + (idx / 49) * 0.62));
  return { y: isPos ? 1 : 0, score: Number(score.toFixed(3)) };
});

const IMBALANCED_1_99_SAMPLES: { y: 0 | 1; score: number }[] = [
  { y: 1, score: 0.84 },
  { y: 1, score: 0.56 },
  ...Array.from({ length: 198 }, (_, i) => {
    const score =
      i < 4
        ? 0.64 + i * 0.04
        : i < 14
        ? 0.44 + (i - 4) * 0.018
        : 0.02 + ((i - 14) / 184) * 0.38;
    return { y: 0 as const, score: Number(score.toFixed(3)) };
  }),
];

function evalConfusion(samples: { y: 0 | 1; score: number }[], threshold: number) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const s of samples) {
    const pred = s.score >= threshold ? 1 : 0;
    if (pred === 1 && s.y === 1) tp++;
    else if (pred === 1 && s.y === 0) fp++;
    else if (pred === 0 && s.y === 1) fn++;
    else tn++;
  }
  const acc = (tp + tn) / Math.max(1, samples.length);
  const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
  const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
  return { tp, fp, fn, tn, acc, prec, rec, fpr, f1 };
}

const PredictSandboxEngine: React.FC<{
  activity: PredictSandboxPracticeActivity;
  accentColor: string;
  reduceMotion: boolean;
  isFreeExplore?: boolean;
  onAttemptResult: (passed: boolean) => void;
  onReveal?: () => void;
}> = ({ activity, accentColor, reduceMotion, isFreeExplore = false, onAttemptResult, onReveal }) => {
  const { playClick, playCast, playFizzle } = useSound();
  const mode: PredictSandboxMode = activity.mode;
  const cfg = activity.config;
  const missionLower = `${activity.mission || ''} ${activity.prompt || ''}`.toLowerCase();

  const [wrongTries, setWrongTries] = useState(0);
  const [status, setStatus] = useState<'idle' | 'passed' | 'failed' | 'revealed'>('idle');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  // --- Mode 1: matrix-mult ---
  const matA: number[][] = Array.isArray(cfg?.matrixA)
    ? (cfg.matrixA as number[][])
    : Array.isArray(cfg?.A)
    ? (cfg.A as number[][])
    : DEFAULT_PREDICT_MAT_A;
  const matB: number[][] = Array.isArray(cfg?.matrixB)
    ? (cfg.matrixB as number[][])
    : Array.isArray(cfg?.B)
    ? (cfg.B as number[][])
    : DEFAULT_PREDICT_MAT_B;
  const matC = useMemo(
    () =>
      matA.map((row) =>
        matB[0].map((_, cIdx) => row.reduce((sum, val, k) => sum + val * matB[k][cIdx], 0))
      ),
    [matA, matB]
  );
  const targetRow = readNum(cfg, ['targetRow'], 0);
  const targetCol = readNum(cfg, ['targetCol'], 1);
  const [activeCell, setActiveCell] = useState<[number, number]>([targetRow, targetCol]);
  const [matGuess, setMatGuess] = useState('');

  // --- Mode 2: threshold-roc-pr (+ Outlier MAE/RMSE/R2 tab!) ---
  const defaultRegTab =
    readStr(cfg, ['tab'], '') === 'regression' ||
    missionLower.includes('rmse') ||
    missionLower.includes('mae') ||
    missionLower.includes('outlier');
  const [rocTab, setRocTab] = useState<'classification' | 'regression'>(
    defaultRegTab ? 'regression' : 'classification'
  );
  const [imbalancedMode, setImbalancedMode] = useState<boolean>(
    missionLower.includes('1:99') || missionLower.includes('timpang') || Boolean(cfg?.imbalanced)
  );
  const [threshold, setThreshold] = useState<number>(() =>
    readNum(cfg, ['initialThreshold'], 0.85)
  );
  const [outlierY, setOutlierY] = useState<number>(8);
  const [regChoice, setRegChoice] = useState<'mae' | 'rmse' | null>(null);

  // --- Mode 3: regression-mse ---
  const regPoints: [number, number][] = Array.isArray(cfg?.points)
    ? (cfg.points as [number, number][])
    : DEFAULT_PREDICT_REG_POINTS;
  const [slopeM, setSlopeM] = useState<number>(0.4);
  const [interceptC, setInterceptC] = useState<number>(4.2);

  // --- Mode 4: svm-margin ---
  const [svmAngle, setSvmAngle] = useState<number>(15); // optimal ~ 45 deg
  const [svmShift, setSvmShift] = useState<number>(-0.8); // optimal ~ 0.0
  const [markedSVs, setMarkedSVs] = useState<string[]>([]);

  // --- Mode 5: backprop-flow ---
  const [bpX] = useState<number>(() => readNum(cfg, ['x'], 2));
  const [bpW, setBpW] = useState<number>(() => readNum(cfg, ['initW'], 1.0));
  const [bpB] = useState<number>(() => readNum(cfg, ['b'], 1.0));
  const bpTarget = readNum(cfg, ['yTarget', 'target'], 7.0);
  const [bpStage, setBpStage] = useState<'idle' | 'forward' | 'backward'>('idle');

  // --- Mode 6: attention-web ---
  const attnTokens: string[] = Array.isArray(cfg?.tokens)
    ? (cfg.tokens as string[])
    : DEFAULT_PREDICT_ATTN_TOKENS;
  const [selectedWordIdx, setSelectedWordIdx] = useState<number>(
    Math.min(attnTokens.length - 1, attnTokens.indexOf('ia') >= 0 ? attnTokens.indexOf('ia') : 4)
  );
  const [hydraHead, setHydraHead] = useState<1 | 2>(1);
  const [withoutScale, setWithoutScale] = useState<boolean>(false);
  const [attnExploredScale, setAttnExploredScale] = useState<boolean>(false);

  // --- Mode 7: causal-mask ---
  const causalTokens: string[] = Array.isArray(cfg?.tokens)
    ? (cfg.tokens as string[])
    : DEFAULT_PREDICT_CAUSAL_TOKENS;
  const [maskedCells, setMaskedCells] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setWrongTries(0);
    setStatus('idle');
    setFeedbackMsg('');
    setMatGuess('');
    setBpStage('idle');
    setMaskedCells({});
    setMarkedSVs([]);
    setRegChoice(null);
    setAttnExploredScale(false);
  }, [activity.id]);

  // --- Computed data per mode ---
  const samples = imbalancedMode ? IMBALANCED_1_99_SAMPLES : BALANCED_SAMPLES;
  const conf = useMemo(() => evalConfusion(samples, threshold), [samples, threshold]);
  const curveSweep = useMemo(() => {
    const pts = [];
    for (let t = 0.0; t <= 1.01; t += 0.05) {
      pts.push({ t: Number(t.toFixed(2)), ...evalConfusion(samples, t) });
    }
    return pts;
  }, [samples]);

  // Regression Outlier MAE vs RMSE vs R^2
  const outlierStats = useMemo(() => {
    const basePts: [number, number][] = [
      [1, 2],
      [2, 4],
      [3, 6],
      [4, 8],
      [5, outlierY],
    ];
    const errs = basePts.map(([x, y]) => y - 2 * x);
    const mae = errs.reduce((a, e) => a + Math.abs(e), 0) / errs.length;
    const mse = errs.reduce((a, e) => a + e * e, 0) / errs.length;
    const rmse = Math.sqrt(mse);
    const meanY = basePts.reduce((a, [, y]) => a + y, 0) / basePts.length;
    const ssTot = basePts.reduce((a, [, y]) => a + (y - meanY) ** 2, 0) || 1;
    const ssRes = errs.reduce((a, e) => a + e * e, 0);
    const r2 = 1 - ssRes / ssTot;
    return { basePts, mae, rmse, r2 };
  }, [outlierY]);

  // Regression MSE
  const mseValue = useMemo(() => {
    const sqSum = regPoints.reduce((acc, [x, y]) => {
      const pred = slopeM * x + interceptC;
      return acc + (y - pred) ** 2;
    }, 0);
    return Number((sqSum / Math.max(1, regPoints.length)).toFixed(3));
  }, [regPoints, slopeM, interceptC]);

  // SVM Margin points (linearly separable along y = x)
  const svmPoints = useMemo(
    () => [
      { id: 'a1', x: 1.4, y: 4.4, cls: 1, isSV: false },
      { id: 'a2', x: 2.0, y: 3.6, cls: 1, isSV: true },
      { id: 'a3', x: 3.2, y: 4.8, cls: 1, isSV: true },
      { id: 'a4', x: 1.2, y: 3.2, cls: 1, isSV: false },
      { id: 'b1', x: 3.8, y: 2.2, cls: -1, isSV: true },
      { id: 'b2', x: 4.8, y: 3.2, cls: -1, isSV: true },
      { id: 'b3', x: 4.6, y: 1.4, cls: -1, isSV: false },
      { id: 'b4', x: 5.3, y: 2.1, cls: -1, isSV: false },
    ],
    []
  );

  const svmMetrics = useMemo(() => {
    const rad = (svmAngle * Math.PI) / 180;
    const nx = -Math.sin(rad);
    const ny = Math.cos(rad);
    let minSignedDist = Infinity;
    let misclassified = 0;

    for (const p of svmPoints) {
      const signed = ((p.x - 3) * nx + (p.y - 3) * ny - svmShift) * p.cls;
      if (signed <= 0) misclassified++;
      if (signed < minSignedDist) minSignedDist = signed;
    }
    const marginWidth = misclassified > 0 ? 0 : Math.max(0, Number((2 * minSignedDist).toFixed(2)));
    return { nx, ny, misclassified, marginWidth };
  }, [svmAngle, svmShift, svmPoints]);

  // Backprop 3-node math
  const bpU = Number((bpX * bpW).toFixed(2));
  const bpYhat = Number((bpU + bpB).toFixed(2));
  const bpErr = Number((bpYhat - bpTarget).toFixed(2));
  const bpLoss = Number((bpErr * bpErr).toFixed(2));
  const bpDLdYhat = Number((2 * bpErr).toFixed(2));
  const bpDLdW = Number((bpDLdYhat * bpX).toFixed(2));

  // Attention Web weights
  const attnWeights = useMemo(() => {
    const word = (attnTokens[selectedWordIdx] || '').toLowerCase();
    const rawScores = attnTokens.map((t, idx) => {
      const tl = t.toLowerCase();
      if (idx === selectedWordIdx) return 0.6;
      if (hydraHead === 1) {
        if (word === 'ia' && (tl === 'ksatria' || idx === 0)) return 3.6;
        if (word === 'ia' && tl === 'lelah') return 1.8;
        if (word === 'bank' && tl === 'koin') return 3.2;
        if (word === 'bank' && tl === 'sungai') return 1.4;
      } else {
        if (word === 'bank' && tl === 'sungai') return 3.4;
        if (word === 'bank' && tl === 'koin') return 2.9;
        if (word === 'ia' && tl === 'menyimpan') return 2.8;
        if (word === 'ia' && (tl === 'ksatria' || idx === 0)) return 2.4;
      }
      return Math.max(0.1, 1.4 - Math.abs(idx - selectedWordIdx) * 0.25);
    });

    const mult = withoutScale ? 4.5 : 1.0;
    const scaled = rawScores.map((s) => s * mult);
    const maxS = Math.max(...scaled);
    const exps = scaled.map((s) => Math.exp(s - maxS));
    const sum = exps.reduce((a, b) => a + b, 0) || 1;
    return exps.map((e) => e / sum);
  }, [attnTokens, selectedWordIdx, hydraHead, withoutScale]);

  // Evaluate Sandbox Mission
  const evaluateSandbox = (): { passed: boolean; msg: string } => {
    switch (mode) {
      case 'matrix-mult': {
        const expected = matC[targetRow][targetCol];
        const parsed = Number(matGuess.trim().replace(',', '.'));
        const ok = matGuess.trim() !== '' && Number.isFinite(parsed) && Math.abs(parsed - expected) <= 1e-6;
        return {
          passed: ok,
          msg: ok
            ? `Benar! C[${targetRow + 1},${targetCol + 1}] = ${expected} dari dot product baris A[${targetRow + 1}] · kolom B[${targetCol + 1}].`
            : `Belum tepat. Klik sel C[${targetRow + 1},${targetCol + 1}] untuk melihat sorotan baris A × kolom B lalu jumlahkan hasil kalinya!`,
        };
      }
      case 'threshold-roc-pr': {
        if (rocTab === 'regression') {
          const ok = outlierY >= 20 && regChoice === 'rmse';
          return {
            passed: ok,
            msg: ok
              ? `Tepat! Saat outlier melonjak (y=${outlierY}), RMSE (${outlierStats.rmse.toFixed(2)}) melompat jauh lebih tajam dari MAE (${outlierStats.mae.toFixed(2)}) karena error dikuadratkan!`
              : outlierY < 20
              ? 'Geser titik outlier ke atas (y ≥ 20) terlebih dahulu lalu pilih metrik mana yang lebih sensitif terhadap outlier!'
              : 'Pilih metrik mana yang paling sensitif terhadap outlier (MAE atau RMSE)!',
          };
        }
        const minRec = readNum(cfg, ['targetMinRecall', 'minRecall'], 0.8);
        const minPrec = readNum(cfg, ['targetMinPrecision', 'minPrecision'], imbalancedMode ? 0.15 : 0.6);
        const ok = conf.rec >= minRec && conf.prec >= minPrec;
        return {
          passed: ok,
          msg: ok
            ? `Ambang τ=${threshold.toFixed(2)} berhasil! Recall=${Math.round(conf.rec * 100)}%, Precision=${Math.round(conf.prec * 100)}%, F1=${conf.f1.toFixed(2)}.`
            : `Saat ini Recall=${Math.round(conf.rec * 100)}% & Precision=${Math.round(conf.prec * 100)}%. Geser threshold τ (coba turunkan ke sekitar 0.40–0.50) hingga Recall ≥ ${Math.round(minRec * 100)}%!`,
        };
      }
      case 'regression-mse': {
        const maxMse = readNum(cfg, ['targetMaxMse', 'maxMse'], 0.5);
        const ok = mseValue <= maxMse;
        return {
          passed: ok,
          msg: ok
            ? `Kotak error menyusut drastis! MSE = ${mseValue.toFixed(3)} ≤ ${maxMse} dengan garis ŷ = ${slopeM.toFixed(1)}x + ${interceptC.toFixed(1)}.`
            : `MSE masih ${mseValue.toFixed(3)} (target ≤ ${maxMse}). Atur kemiringan m dan intersep c agar kotak merah mengecil!`,
        };
      }
      case 'svm-margin': {
        const ok = svmMetrics.misclassified === 0 && svmMetrics.marginWidth >= 1.9;
        return {
          passed: ok,
          msg: ok
            ? `Jalan tol margin terlebar ditemukan! Lebar margin = ${svmMetrics.marginWidth.toFixed(2)} dengan 0 salah klasifikasi.`
            : svmMetrics.misclassified > 0
            ? `Masih ada ${svmMetrics.misclassified} titik salah sisi! Putar sudut θ (sekitar 45°) dan geser posisi b (sekitar 0).`
            : `Garis sudah memisahkan kedua kelas, tapi jalan tol margin (${svmMetrics.marginWidth.toFixed(2)}) masih bisa diperlebar (target ≥ 1.90)!`,
        };
      }
      case 'backprop-flow': {
        const ok = bpLoss <= 0.25 && bpStage !== 'idle';
        return {
          passed: ok,
          msg: ok
            ? `Aliran backprop sukses menurunkan Loss menjadi ${bpLoss.toFixed(2)} (ŷ = ${bpYhat} mendekati target ${bpTarget})!`
            : bpStage === 'idle'
            ? 'Jalankan Forward Pass lalu Backward Pass untuk menghitung gradien ∂L/∂w, kemudian perbarui bobot w!'
            : `Loss masih ${bpLoss.toFixed(2)} (target ≤ 0.25). Klik tombol Update Bobot untuk menurunkan error mengikuti gradien!`,
        };
      }
      case 'attention-web': {
        const topIdx = attnWeights.reduce((best, val, i) => (val > attnWeights[best] ? i : best), 0);
        const targetWord = attnTokens[selectedWordIdx];
        const requireScaleToggle = readStr(cfg, ['focusToggle'], '') === 'scale-sqrt-dk';
        const ok = requireScaleToggle
          ? attnExploredScale && !withoutScale
          : (attnTokens[selectedWordIdx]?.toLowerCase() === 'ia' ||
              attnTokens[selectedWordIdx]?.toLowerCase() === 'bank' ||
              attnExploredScale) &&
            !withoutScale;
        return {
          passed: ok,
          msg: ok
            ? `Senter Attention terfokus! Kata "${targetWord}" (Kepala #${hydraHead}) menyorot kuat ke "${attnTokens[topIdx]}" (${Math.round(attnWeights[topIdx] * 100)}%) dengan penskalaan ÷√d_k aktif.`
            : withoutScale
            ? 'Peringatan! Mode "Tanpa ÷√d_k" membuat softmax saturasi ekstrem! Aktifkan kembali penskalaan "Dengan ÷√d_k" agar gradien sehat.'
            : requireScaleToggle
            ? 'Coba klik tombol "Dengan ÷√d_k" sekali untuk melihat saturasi tanpa penskalaan, lalu aktifkan kembali ÷√d_k agar bobot kembali sehat!'
            : 'Klik kata ambigu seperti "ia" atau "bank", uji saklar ÷√d_k, lalu pastikan ÷√d_k aktif!',
        };
      }
      case 'causal-mask': {
        const n = causalTokens.length;
        let missingUpper = 0;
        let badLower = 0;
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            const isMasked = Boolean(maskedCells[`${r}-${c}`]);
            if (c > r && !isMasked) missingUpper++;
            if (c <= r && isMasked) badLower++;
          }
        }
        const ok = missingUpper === 0 && badLower === 0;
        return {
          passed: ok,
          msg: ok
            ? 'Topeng Kausal sempurna! Semua token masa depan (segitiga atas) tertutup −∞ → 0, sedangkan masa lalu & kini tetap terbuka.'
            : missingUpper > 0
            ? `Masih ada ${missingUpper} sel masa depan (segitiga kanan-atas) yang bocor! Klik sel-sel tersebut untuk menutupnya (−∞).`
            : `Ada ${badLower} sel masa lalu/diagonal yang ikut tertutup! Buka kembali sel segitiga kiri-bawah agar model bisa membaca konteks sebelumnya.`,
        };
      }
    }
  };

  const handleSubmit = () => {
    const res = evaluateSandbox();
    setFeedbackMsg(res.msg);
    if (res.passed) {
      playCast();
      setStatus('passed');
      onAttemptResult(true);
    } else {
      playFizzle();
      setWrongTries((w) => w + 1);
      setStatus('failed');
      onAttemptResult(false);
    }
  };

  const handleReveal = () => {
    playClick();
    if (mode === 'matrix-mult') {
      setActiveCell([targetRow, targetCol]);
      setMatGuess(String(matC[targetRow][targetCol]));
    } else if (mode === 'threshold-roc-pr') {
      if (rocTab === 'regression') {
        setOutlierY(26);
        setRegChoice('rmse');
      } else {
        setThreshold(0.4);
      }
    } else if (mode === 'regression-mse') {
      setSlopeM(2.1);
      setInterceptC(0.7);
    } else if (mode === 'svm-margin') {
      setSvmAngle(45);
      setSvmShift(0);
      setMarkedSVs(['a2', 'a3', 'b1', 'b2']);
    } else if (mode === 'backprop-flow') {
      setBpW(Number(((bpTarget - bpB) / bpX).toFixed(2)));
      setBpStage('backward');
    } else if (mode === 'attention-web') {
      const iaIdx = attnTokens.findIndex((t) => t.toLowerCase() === 'ia');
      if (iaIdx >= 0) setSelectedWordIdx(iaIdx);
      setWithoutScale(false);
      setAttnExploredScale(true);
    } else if (mode === 'causal-mask') {
      const solvedMask: Record<string, boolean> = {};
      for (let r = 0; r < causalTokens.length; r++) {
        for (let c = r + 1; c < causalTokens.length; c++) {
          solvedMask[`${r}-${c}`] = true;
        }
      }
      setMaskedCells(solvedMask);
    }
    setStatus('revealed');
    setFeedbackMsg('Solusi interaktif ditampilkan agar kamu dapat melihat mekanismenya secara langsung.');
    onReveal?.();
  };

  return (
    <div
      data-testid={`interactive-sandbox-${mode}`}
      className="bg-[#120d26] border-2 p-4 space-y-3.5"
      style={{ borderColor: accentColor }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a306e] pb-2">
        <span className="font-pixel text-[10px]" style={{ color: accentColor }}>
          🧪 SANDBOX PREDIKSI INTERAKTIF · {mode.toUpperCase()}
        </span>
        {!isFreeExplore && (
          <span className="font-pixel text-[10px] px-2 py-0.5 bg-[#0d0a1a] border border-[#f5b935] text-[#f5b935]">
            MISI AKTIF
          </span>
        )}
      </div>

      {!isFreeExplore && (
        <div className="space-y-1">
          {(activity.prompt || activity.question) && (
            <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">
              {activity.prompt || activity.question}
            </p>
          )}
          <div className="bg-[#0d192b] border-l-4 border-[#3ac5eb] px-3 py-1.5 font-vt text-lg text-[#f4f1ea]">
            🎯 Misi: {activity.mission}
          </div>
        </div>
      )}

      {/* === MODE 1: MATRIX-MULT === */}
      {mode === 'matrix-mult' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-3 bg-[#070510] border border-[#3a306e] p-3">
            {/* Matrix A */}
            <div className="space-y-1 text-center">
              <div className="font-pixel text-[10px] text-[#f5b935]">MATRIKS A</div>
              <div className="grid gap-1 border-l-2 border-r-2 border-[#f4f1ea] px-2 py-1" style={{ gridTemplateColumns: `repeat(${matA[0].length}, 40px)` }}>
                {matA.map((row, r) =>
                  row.map((val, c) => (
                    <div
                      key={`a-${r}-${c}`}
                      className={`py-1.5 font-mono text-sm font-bold border ${
                        activeCell[0] === r
                          ? 'bg-[#f5b935] text-[#0d0a1a] border-[#f4f1ea]'
                          : 'bg-[#120d26] text-[#cbd5e1] border-[#3a306e]'
                      }`}
                    >
                      {val}
                    </div>
                  ))
                )}
              </div>
            </div>
            <span className="font-pixel text-sm text-[#cbd5e1]">×</span>
            {/* Matrix B */}
            <div className="space-y-1 text-center">
              <div className="font-pixel text-[10px] text-[#3ac5eb]">MATRIKS B</div>
              <div className="grid gap-1 border-l-2 border-r-2 border-[#f4f1ea] px-2 py-1" style={{ gridTemplateColumns: `repeat(${matB[0].length}, 40px)` }}>
                {matB.map((row, r) =>
                  row.map((val, c) => (
                    <div
                      key={`b-${r}-${c}`}
                      className={`py-1.5 font-mono text-sm font-bold border ${
                        activeCell[1] === c
                          ? 'bg-[#3ac5eb] text-[#0d0a1a] border-[#f4f1ea]'
                          : 'bg-[#120d26] text-[#cbd5e1] border-[#3a306e]'
                      }`}
                    >
                      {val}
                    </div>
                  ))
                )}
              </div>
            </div>
            <span className="font-pixel text-sm text-[#cbd5e1]">=</span>
            {/* Matrix C (Clickable cells!) */}
            <div className="space-y-1 text-center">
              <div className="font-pixel text-[10px] text-[#38d864]">HASIL C (KLIK SEL)</div>
              <div className="grid gap-1 border-l-2 border-r-2 border-[#38d864] px-2 py-1" style={{ gridTemplateColumns: `repeat(${matC[0].length}, 44px)` }}>
                {matC.map((row, r) =>
                  row.map((val, c) => {
                    const isHidden = !isFreeExplore && r === targetRow && c === targetCol && status !== 'passed' && status !== 'revealed';
                    const isActive = activeCell[0] === r && activeCell[1] === c;
                    return (
                      <button
                        key={`c-${r}-${c}`}
                        type="button"
                        onClick={() => { playClick(); setActiveCell([r, c]); }}
                        className={`py-1.5 font-mono text-sm font-bold border-2 ${
                          isActive
                            ? 'bg-[#38d864] text-[#0d0a1a] border-[#f4f1ea]'
                            : isHidden
                            ? 'bg-[#291324] text-[#f5b935] border-[#f5b935]'
                            : 'bg-[#16112b] text-[#f4f1ea] border-[#5c4e99]'
                        }`}
                      >
                        {isHidden ? '?' : val}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Dot Product Breakdown */}
          <div className="bg-[#0d0a1a] border border-[#5c4e99] px-3 py-2 font-mono text-xs sm:text-sm text-[#f4f1ea] text-center">
            C[{activeCell[0] + 1},{activeCell[1] + 1}] ={' '}
            {matA[activeCell[0]]
              .map((v, k) => `(${v} × ${matB[k][activeCell[1]]})`)
              .join(' + ')}{' '}
            ={' '}
            <strong className="text-[#38d864]">
              {!isFreeExplore &&
              activeCell[0] === targetRow &&
              activeCell[1] === targetCol &&
              status !== 'passed' &&
              status !== 'revealed'
                ? '?'
                : matC[activeCell[0]][activeCell[1]]}
            </strong>
          </div>

          {!isFreeExplore && (
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor={`mat-guess-${activity.id}`} className="font-mono text-xs sm:text-sm text-[#f5b935]">
                Nilai C[{targetRow + 1},{targetCol + 1}] =
              </label>
              <input
                id={`mat-guess-${activity.id}`}
                type="text"
                inputMode="decimal"
                value={matGuess}
                onChange={(e) => setMatGuess(e.target.value)}
                placeholder="Ketik hasil dot product"
                className="w-40 bg-[#070510] border-2 border-[#f5b935] px-2.5 py-1.5 font-mono text-sm text-[#f4f1ea]"
              />
            </div>
          )}
        </div>
      )}

      {/* === MODE 2: THRESHOLD ROC/PR + OUTLIER MAE/RMSE/R2 TAB === */}
      {mode === 'threshold-roc-pr' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Pilih lab metrik">
            <button
              type="button"
              role="tab"
              aria-selected={rocTab === 'classification'}
              onClick={() => { playClick(); setRocTab('classification'); }}
              className={`pixel-btn px-3 py-1.5 font-pixel text-[10px] ${
                rocTab === 'classification' ? 'bg-[#3ac5eb] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
              }`}
            >
              🎯 Klasifikasi (ROC &amp; PR)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rocTab === 'regression'}
              onClick={() => { playClick(); setRocTab('regression'); }}
              className={`pixel-btn px-3 py-1.5 font-pixel text-[10px] ${
                rocTab === 'regression' ? 'bg-[#f5b935] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
              }`}
            >
              📈 Regresi (Outlier MAE vs RMSE &amp; R²)
            </button>
          </div>

          {rocTab === 'classification' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5" role="group" aria-label="Pilih keseimbangan kelas">
                  <button
                    type="button"
                    aria-pressed={!imbalancedMode}
                    onClick={() => { playClick(); setImbalancedMode(false); }}
                    className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] ${
                      !imbalancedMode ? 'bg-[#38d864] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
                    }`}
                  >
                    Seimbang 50:50
                  </button>
                  <button
                    type="button"
                    aria-pressed={imbalancedMode}
                    onClick={() => { playClick(); setImbalancedMode(true); }}
                    className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] ${
                      imbalancedMode ? 'bg-[#ff6b7a] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
                    }`}
                  >
                    Timpang 1:99
                  </button>
                </div>
                <span className="font-mono text-xs text-[#f5b935]">
                  Akurasi: {Math.round(conf.acc * 100)}% · F1: {conf.f1.toFixed(2)}
                </span>
              </div>

              <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>Ambang Batas Keputusan (Threshold τ)</span>
                  <strong className="text-[#3ac5eb]">τ = {threshold.toFixed(2)}</strong>
                </div>
                <input type="range" min={0.05} max={0.95} step={0.05} value={threshold} onChange={(e) => setThreshold(parseFloat(e.target.value))} className="w-full accent-[#3ac5eb]" />
              </label>

              {/* Confusion Matrix + ROC & PR SVGs */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="bg-[#070510] border border-[#3a306e] p-2.5 space-y-1.5">
                  <div className="font-pixel text-[10px] text-[#f5b935] text-center">CONFUSION MATRIX</div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono text-xs text-center">
                    <div className="bg-[#0a1714] border border-[#38d864] p-1.5 text-[#38d864]">TP: {conf.tp}</div>
                    <div className="bg-[#291324] border border-[#ff6b7a] p-1.5 text-[#ff6b7a]">FP: {conf.fp}</div>
                    <div className="bg-[#291324] border border-[#f5b935] p-1.5 text-[#f5b935]">FN: {conf.fn}</div>
                    <div className="bg-[#0d192b] border border-[#3ac5eb] p-1.5 text-[#3ac5eb]">TN: {conf.tn}</div>
                  </div>
                  <div className="font-mono text-xs text-[#cbd5e1] flex justify-between pt-1">
                    <span>Prec: {Math.round(conf.prec * 100)}%</span>
                    <span>Rec: {Math.round(conf.rec * 100)}%</span>
                  </div>
                </div>

                {/* ROC Curve */}
                <div className="bg-[#070510] border border-[#3a306e] p-2">
                  <div className="font-pixel text-[10px] text-[#3ac5eb] text-center mb-1">KURVA ROC (FPR vs TPR)</div>
                  <svg viewBox="0 0 140 100" className="w-full bg-[#0d0a1a]" role="img" aria-label="Kurva ROC">
                    <line x1="20" y1="84" x2="128" y2="12" stroke="#3a306e" strokeDasharray="3 3" />
                    <polyline
                      fill="none"
                      stroke="#3ac5eb"
                      strokeWidth="2"
                      points={curveSweep
                        .map((p) => `${(20 + p.fpr * 108).toFixed(1)},${(84 - p.rec * 72).toFixed(1)}`)
                        .join(' ')}
                    />
                    <circle cx={20 + conf.fpr * 108} cy={84 - conf.rec * 72} r="4.5" fill="#f5b935" stroke="#f4f1ea" />
                    <text x="74" y="96" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontFamily="monospace">FPR</text>
                  </svg>
                </div>

                {/* PR Curve */}
                <div className="bg-[#070510] border border-[#3a306e] p-2">
                  <div className="font-pixel text-[10px] text-[#38d864] text-center mb-1">KURVA PR (REC vs PREC)</div>
                  <svg viewBox="0 0 140 100" className="w-full bg-[#0d0a1a]" role="img" aria-label="Kurva Precision Recall">
                    <polyline
                      fill="none"
                      stroke="#38d864"
                      strokeWidth="2"
                      points={curveSweep
                        .filter((p) => p.tp + p.fp > 0)
                        .map((p) => `${(20 + p.rec * 108).toFixed(1)},${(84 - p.prec * 72).toFixed(1)}`)
                        .join(' ')}
                    />
                    <circle cx={20 + conf.rec * 108} cy={84 - conf.prec * 72} r="4.5" fill="#f5b935" stroke="#f4f1ea" />
                    <text x="74" y="96" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontFamily="monospace">Recall</text>
                  </svg>
                </div>
              </div>
            </div>
          ) : (
            /* Tab B: Outlier MAE vs RMSE & R^2 */
            <div className="space-y-3 bg-[#070510] border border-[#f5b935] p-3">
              <svg viewBox="0 0 340 120" className="w-full bg-[#0d0a1a] border border-[#2b2352]" role="img" aria-label={`Scatter plot dengan outlier di y=${outlierY}`}>
                <line x1="25" y1="102" x2="320" y2="102" stroke="#5c4e99" />
                <line x1="25" y1="10" x2="25" y2="102" stroke="#5c4e99" />
                {/* Model line y = 2x */}
                <line x1="25" y1="102" x2="300" y2={102 - (10 / 32) * 86} stroke="#38d864" strokeWidth="2" strokeDasharray="4 2" />
                {outlierStats.basePts.map(([x, y], idx) => {
                  const cx = 25 + (x / 5.5) * 290;
                  const cy = 102 - (y / 32) * 86;
                  const isOutlier = idx === 4;
                  const predY = 102 - ((2 * x) / 32) * 86;
                  return (
                    <g key={idx}>
                      <line x1={cx} y1={predY} x2={cx} y2={cy} stroke="#ff6b7a" strokeWidth={isOutlier ? 3 : 1.5} />
                      <circle cx={cx} cy={cy} r={isOutlier ? 6 : 4} fill={isOutlier ? '#ff6b7a' : '#3ac5eb'} stroke="#f4f1ea" />
                    </g>
                  );
                })}
              </svg>
              <label className="block">
                <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                  <span>Tarik Titik Outlier #5 (y_aktual)</span>
                  <strong className="text-[#ff6b7a]">y = {outlierY} (Prediksi = 10)</strong>
                </div>
                <input type="range" min={8} max={30} step={2} value={outlierY} onChange={(e) => setOutlierY(Number(e.target.value))} className="w-full accent-[#ff6b7a]" />
              </label>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs text-center">
                <div className="bg-[#120d26] border border-[#3ac5eb] p-2">
                  <div className="text-[#cbd5e1]">MAE</div>
                  <strong className="text-base text-[#3ac5eb]">{outlierStats.mae.toFixed(2)}</strong>
                </div>
                <div className="bg-[#291324] border border-[#ff6b7a] p-2">
                  <div className="text-[#cbd5e1]">RMSE</div>
                  <strong className="text-base text-[#ff6b7a]">{outlierStats.rmse.toFixed(2)}</strong>
                </div>
                <div className="bg-[#120d26] border border-[#f5b935] p-2">
                  <div className="text-[#cbd5e1]">R²</div>
                  <strong className="text-base text-[#f5b935]">{outlierStats.r2.toFixed(2)}</strong>
                </div>
              </div>
              {!isFreeExplore && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="font-vt text-lg text-[#f4f1ea]">Metrik yang melonjak lebih tajam oleh outlier:</span>
                  {(['mae', 'rmse'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={regChoice === m}
                      onClick={() => { playClick(); setRegChoice(m); }}
                      className={`pixel-btn px-3 py-1 font-pixel text-[10px] ${
                        regChoice === m ? 'bg-[#f5b935] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
                      }`}
                    >
                      {m.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* === MODE 3: REGRESSION-MSE (Visual Squared-Error Boxes!) === */}
      {mode === 'regression-mse' && (
        <div className="space-y-3">
          <svg viewBox="0 0 360 190" className="w-full max-w-[440px] mx-auto block bg-[#070510] border border-[#5c4e99]" role="img" aria-label={`Grafik regresi linear MSE=${mseValue}`}>
            {(() => {
              const toX = (x: number) => 36 + (x / 5) * 290;
              const toY = (y: number) => 165 - (y / 12) * 140;
              return (
                <>
                  <line x1="36" y1="165" x2="335" y2="165" stroke="#5c4e99" strokeWidth="1.5" />
                  <line x1="36" y1="18" x2="36" y2="165" stroke="#5c4e99" strokeWidth="1.5" />
                  {/* Squared error boxes */}
                  {regPoints.map(([x, y], idx) => {
                    const pred = slopeM * x + interceptC;
                    const sx = toX(x);
                    const sy = toY(y);
                    const spy = toY(pred);
                    const side = Math.min(80, Math.abs(sy - spy));
                    return (
                      <rect
                        key={`sq-${idx}`}
                        x={sx}
                        y={Math.min(sy, spy)}
                        width={side}
                        height={side}
                        fill="#e83b47"
                        fillOpacity="0.28"
                        stroke="#ff6b7a"
                        strokeWidth="1.2"
                      />
                    );
                  })}
                  {/* Fitted Line */}
                  <line
                    x1={toX(0)}
                    y1={toY(interceptC)}
                    x2={toX(4.8)}
                    y2={toY(slopeM * 4.8 + interceptC)}
                    stroke="#38d864"
                    strokeWidth="2.5"
                  />
                  {/* Data Points */}
                  {regPoints.map(([x, y], idx) => (
                    <circle key={idx} cx={toX(x)} cy={toY(y)} r="5" fill="#f5b935" stroke="#f4f1ea" strokeWidth="1.5" />
                  ))}
                  <text x="44" y="28" fill="#f4f1ea" fontSize="11" fontFamily="monospace">
                    ŷ = {slopeM.toFixed(1)}·x + {interceptC.toFixed(1)} | MSE = {mseValue.toFixed(3)}
                  </text>
                </>
              );
            })()}
          </svg>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Kemiringan (m)</span>
                <strong className="text-[#38d864]">m = {slopeM.toFixed(1)}</strong>
              </div>
              <input type="range" min={-0.5} max={4.0} step={0.1} value={slopeM} onChange={(e) => setSlopeM(parseFloat(e.target.value))} className="w-full accent-[#38d864]" />
            </label>
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Intersep (c)</span>
                <strong className="text-[#3ac5eb]">c = {interceptC.toFixed(1)}</strong>
              </div>
              <input type="range" min={-2.0} max={6.0} step={0.1} value={interceptC} onChange={(e) => setInterceptC(parseFloat(e.target.value))} className="w-full accent-[#3ac5eb]" />
            </label>
          </div>
        </div>
      )}

      {/* === MODE 4: SVM-MARGIN (Widest Highway + Clickable Support Vectors!) === */}
      {mode === 'svm-margin' && (
        <div className="space-y-3">
          <svg viewBox="0 0 320 200" className="w-full max-w-[400px] mx-auto block bg-[#070510] border border-[#5c4e99]" role="img" aria-label={`Bidang SVM margin lebar ${svmMetrics.marginWidth}`}>
            {(() => {
              const toX = (x: number) => 20 + (x / 6.5) * 280;
              const toY = (y: number) => 185 - (y / 6) * 170;
              const rad = (svmAngle * Math.PI) / 180;
              const dx = Math.cos(rad) * 4.5;
              const dy = Math.sin(rad) * 4.5;
              const cx = 3 + svmMetrics.nx * svmShift;
              const cy = 3 + svmMetrics.ny * svmShift;
              const halfM = svmMetrics.marginWidth / 2;

              return (
                <>
                  {/* Highway corridor if 0 misclassified */}
                  {svmMetrics.misclassified === 0 && halfM > 0.05 && (
                    <polygon
                      points={[
                        `${toX(cx - dx + svmMetrics.nx * halfM)},${toY(cy - dy + svmMetrics.ny * halfM)}`,
                        `${toX(cx + dx + svmMetrics.nx * halfM)},${toY(cy + dy + svmMetrics.ny * halfM)}`,
                        `${toX(cx + dx - svmMetrics.nx * halfM)},${toY(cy + dy - svmMetrics.ny * halfM)}`,
                        `${toX(cx - dx - svmMetrics.nx * halfM)},${toY(cy - dy - svmMetrics.ny * halfM)}`,
                      ].join(' ')}
                      fill="#38d864"
                      fillOpacity="0.16"
                    />
                  )}
                  {/* Center Hyperplane */}
                  <line
                    x1={toX(cx - dx)}
                    y1={toY(cy - dy)}
                    x2={toX(cx + dx)}
                    y2={toY(cy + dy)}
                    stroke={svmMetrics.misclassified > 0 ? '#ff6b7a' : '#38d864'}
                    strokeWidth="2.5"
                  />
                  {/* Data points (clickable to mark Support Vectors!) */}
                  {svmPoints.map((pt) => {
                    const isMarked = markedSVs.includes(pt.id);
                    const px = toX(pt.x);
                    const py = toY(pt.y);
                    return (
                      <g
                        key={pt.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Titik ${pt.id} kelas ${pt.cls > 0 ? 'A' : 'B'}`}
                        onClick={() => {
                          playClick();
                          setMarkedSVs((prev) =>
                            prev.includes(pt.id) ? prev.filter((id) => id !== pt.id) : [...prev, pt.id]
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setMarkedSVs((prev) =>
                              prev.includes(pt.id) ? prev.filter((id) => id !== pt.id) : [...prev, pt.id]
                            );
                          }
                        }}
                        className="cursor-pointer"
                      >
                        {isMarked && (
                          <circle cx={px} cy={py} r="10" fill="none" stroke="#f5b935" strokeWidth="2" strokeDasharray="3 2" />
                        )}
                        {pt.cls === 1 ? (
                          <circle cx={px} cy={py} r="6" fill="#3ac5eb" stroke="#f4f1ea" strokeWidth="1.5" />
                        ) : (
                          <rect x={px - 5} y={py - 5} width="10" height="10" fill="#f5b935" stroke="#f4f1ea" strokeWidth="1.5" transform={`rotate(45 ${px} ${py})`} />
                        )}
                      </g>
                    );
                  })}
                  <text x="12" y="18" fill={svmMetrics.misclassified > 0 ? '#ff6b7a' : '#38d864'} fontSize="10" fontFamily="monospace" fontWeight="bold">
                    Lebar Margin: {svmMetrics.marginWidth.toFixed(2)} | Salah: {svmMetrics.misclassified}
                  </text>
                </>
              );
            })()}
          </svg>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Sudut Garis Pemisah (θ)</span>
                <strong className="text-[#38d864]">{svmAngle}°</strong>
              </div>
              <input type="range" min={-15} max={85} step={3} value={svmAngle} onChange={(e) => setSvmAngle(Number(e.target.value))} className="w-full accent-[#38d864]" />
            </label>
            <label className="bg-[#0d0a1a] border border-[#5c4e99] p-2.5 block">
              <div className="flex justify-between font-mono text-xs text-[#f4f1ea]">
                <span>Geser Garis (b)</span>
                <strong className="text-[#3ac5eb]">{svmShift.toFixed(1)}</strong>
              </div>
              <input type="range" min={-1.8} max={1.8} step={0.1} value={svmShift} onChange={(e) => setSvmShift(parseFloat(e.target.value))} className="w-full accent-[#3ac5eb]" />
            </label>
          </div>
          <p className="font-vt text-base text-[#cbd5e1]">
            Tip: Kamu juga bisa mengklik titik-titik terdekat di tepi jalan tol untuk menandai <strong>Support Vectors</strong> ({markedSVs.length} ditandai).
          </p>
        </div>
      )}

      {/* === MODE 5: BACKPROP-FLOW (3-Node Computational Graph) === */}
      {mode === 'backprop-flow' && (
        <div className="space-y-3">
          <svg viewBox="0 0 420 135" className="w-full bg-[#070510] border border-[#5c4e99]" role="img" aria-label={`Graf komputasi backprop loss ${bpLoss}, gradien ${bpDLdW}`}>
            {/* Forward arrows (top) */}
            <line x1="92" y1="45" x2="152" y2="45" stroke={bpStage !== 'idle' ? '#3ac5eb' : '#5c4e99'} strokeWidth="2.5" />
            <line x1="232" y1="45" x2="292" y2="45" stroke={bpStage !== 'idle' ? '#3ac5eb' : '#5c4e99'} strokeWidth="2.5" />
            <text x="122" y="38" textAnchor="middle" fill="#3ac5eb" fontSize="9" fontFamily="monospace">u={bpU}</text>
            <text x="262" y="38" textAnchor="middle" fill="#3ac5eb" fontSize="9" fontFamily="monospace">ŷ={bpYhat}</text>

            {/* Backward gradient arrows (bottom, glowing red when backward active!) */}
            {bpStage === 'backward' && (
              <>
                <line x1="292" y1="92" x2="232" y2="92" stroke="#ff6b7a" strokeWidth="2.5" strokeDasharray="4 2" />
                <line x1="152" y1="92" x2="92" y2="92" stroke="#ff6b7a" strokeWidth="2.5" strokeDasharray="4 2" />
                <text x="262" y="109" textAnchor="middle" fill="#ff6b7a" fontSize="9" fontFamily="monospace">
                  ◀ ∂L/∂ŷ={bpDLdYhat}
                </text>
                <text x="122" y="109" textAnchor="middle" fill="#ff6b7a" fontSize="9" fontFamily="monospace">
                  ◀ ∂L/∂w={bpDLdW}
                </text>
              </>
            )}

            {/* Node 1: Multiply */}
            <rect x="14" y="25" width="78" height="44" fill="#16112b" stroke="#f5b935" strokeWidth="2" />
            <text x="53" y="43" textAnchor="middle" fill="#f5b935" fontSize="10" fontFamily="monospace" fontWeight="bold">u = x·w</text>
            <text x="53" y="59" textAnchor="middle" fill="#f4f1ea" fontSize="9" fontFamily="monospace">x={bpX}, w={bpW}</text>

            {/* Node 2: Add bias */}
            <rect x="152" y="25" width="80" height="44" fill="#16112b" stroke="#3ac5eb" strokeWidth="2" />
            <text x="192" y="43" textAnchor="middle" fill="#3ac5eb" fontSize="10" fontFamily="monospace" fontWeight="bold">ŷ = u + b</text>
            <text x="192" y="59" textAnchor="middle" fill="#f4f1ea" fontSize="9" fontFamily="monospace">b={bpB} → {bpYhat}</text>

            {/* Node 3: Squared Loss */}
            <rect x="292" y="25" width="114" height="44" fill={bpLoss <= 0.25 ? '#0a1714' : '#291324'} stroke={bpLoss <= 0.25 ? '#38d864' : '#ff6b7a'} strokeWidth="2" />
            <text x="349" y="43" textAnchor="middle" fill={bpLoss <= 0.25 ? '#38d864' : '#ff6b7a'} fontSize="10" fontFamily="monospace" fontWeight="bold">
              L = (ŷ−{bpTarget})²
            </text>
            <text x="349" y="59" textAnchor="middle" fill="#f4f1ea" fontSize="10" fontFamily="monospace">
              Loss = {bpLoss}
            </text>
          </svg>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { playClick(); setBpStage('forward'); }}
              className="pixel-btn px-3 py-1.5 bg-[#3ac5eb] text-[#0d0a1a] font-pixel text-[10px]"
            >
              ▶ 1. Forward Pass
            </button>
            <button
              type="button"
              onClick={() => { playClick(); setBpStage('backward'); }}
              className="pixel-btn px-3 py-1.5 bg-[#ff6b7a] text-[#0d0a1a] font-pixel text-[10px]"
            >
              ◀ 2. Backward (Gradien)
            </button>
            <button
              type="button"
              disabled={bpStage !== 'backward'}
              onClick={() => {
                playCast();
                const nextW = Number((bpW - 0.1 * bpDLdW).toFixed(2));
                setBpW(nextW);
              }}
              className="pixel-btn px-3 py-1.5 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px]"
            >
              ⚡ 3. Update Bobot (η=0.1)
            </button>
          </div>
        </div>
      )}

      {/* === MODE 6: ATTENTION-WEB ("Senter Perpustakaan Sihir") === */}
      {mode === 'attention-web' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5" role="group" aria-label="Pilih Kepala Hydra Attention">
              <button
                type="button"
                aria-pressed={hydraHead === 1}
                onClick={() => { playClick(); setHydraHead(1); }}
                className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] ${
                  hydraHead === 1 ? 'bg-[#f5b935] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
                }`}
              >
                Kepala #1 (Subjek)
              </button>
              <button
                type="button"
                aria-pressed={hydraHead === 2}
                onClick={() => { playClick(); setHydraHead(2); }}
                className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] ${
                  hydraHead === 2 ? 'bg-[#3ac5eb] text-[#0d0a1a]' : 'bg-[#16112b] text-[#cbd5e1]'
                }`}
              >
                Kepala #2 (Konteks)
              </button>
            </div>
            <button
              type="button"
              aria-pressed={withoutScale}
              onClick={() => {
                playClick();
                setWithoutScale((s) => !s);
                setAttnExploredScale(true);
              }}
              className={`pixel-btn px-2.5 py-1 font-pixel text-[10px] ${
                withoutScale ? 'bg-[#e83b47] text-[#f4f1ea]' : 'bg-[#0a1714] text-[#38d864] border-[#38d864]'
              }`}
            >
              {withoutScale ? '⚠ Tanpa ÷√d_k (Saturasi!)' : '✓ Dengan ÷√d_k (Stabil)'}
            </button>
          </div>

          {/* Interactive Word Chips */}
          <div className="flex flex-wrap gap-1.5 justify-center bg-[#070510] border border-[#5c4e99] p-3">
            {attnTokens.map((tok, idx) => {
              const isSelected = idx === selectedWordIdx;
              const weight = attnWeights[idx] || 0;
              const isStrong = !isSelected && weight >= 0.2;
              return (
                <button
                  key={`${tok}-${idx}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => { playClick(); setSelectedWordIdx(idx); }}
                  className={`px-2.5 py-1.5 border-2 font-vt text-lg transition-colors ${
                    isSelected
                      ? 'bg-[#f5b935] text-[#0d0a1a] border-[#f4f1ea] font-bold'
                      : isStrong
                      ? 'bg-[#0d192b] text-[#3ac5eb] border-[#3ac5eb] font-bold'
                      : 'bg-[#16112b] text-[#f4f1ea] border-[#3a306e] hover:border-[#f5b935]'
                  }`}
                >
                  {tok}{' '}
                  <span className="font-mono text-[10px] opacity-90">
                    ({Math.round(weight * 100)}%)
                  </span>
                </button>
              );
            })}
          </div>

          {/* Glowing Attention Arcs SVG */}
          <svg viewBox="0 0 400 84" className="w-full bg-[#070510] border border-[#3a306e]" role="img" aria-label="Garis sinar attention antar kata">
            {attnTokens.map((_, idx) => {
              const n = Math.max(2, attnTokens.length);
              const x1 = 20 + (selectedWordIdx / (n - 1)) * 360;
              const x2 = 20 + (idx / (n - 1)) * 360;
              const w = attnWeights[idx] || 0;
              if (idx === selectedWordIdx || w < 0.03) return null;
              const midX = (x1 + x2) / 2;
              const arcY = Math.max(8, 66 - Math.abs(x2 - x1) * 0.22);
              return (
                <path
                  key={idx}
                  d={`M ${x1} 68 Q ${midX} ${arcY} ${x2} 68`}
                  fill="none"
                  stroke={withoutScale ? '#ff6b7a' : hydraHead === 1 ? '#f5b935' : '#3ac5eb'}
                  strokeWidth={Math.max(1, w * 7)}
                  opacity={Math.min(1, 0.25 + w * 1.4)}
                />
              );
            })}
            {attnTokens.map((tok, idx) => {
              const n = Math.max(2, attnTokens.length);
              const x = 20 + (idx / (n - 1)) * 360;
              return (
                <g key={`dot-${idx}`}>
                  <circle cx={x} cy="68" r={idx === selectedWordIdx ? 5 : 3.5} fill={idx === selectedWordIdx ? '#f5b935' : '#3ac5eb'} />
                  <text x={x} y="81" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontFamily="monospace">
                    {tok.slice(0, 6)}
                  </text>
                </g>
              );
            })}
          </svg>

          {withoutScale && (
            <div role="alert" className="bg-[#291324] border border-[#ff6b7a] px-3 py-2 font-vt text-lg text-[#ff6b7a]">
              ⚠ Tanpa dibagi √d_k, skor dot-product meledak dan Softmax menyedot hampir 100% ke satu kata saja (gradien membeku)!
            </div>
          )}
        </div>
      )}

      {/* === MODE 7: CAUSAL-MASK (Upper-Triangle Interactive Mask Grid) === */}
      {mode === 'causal-mask' && (
        <div className="space-y-3">
          <div className="bg-[#070510] border border-[#5c4e99] p-3 overflow-x-auto">
            <div
              className="grid gap-1.5 mx-auto max-w-[360px]"
              style={{ gridTemplateColumns: `72px repeat(${causalTokens.length}, minmax(54px, 1fr))` }}
            >
              <div className="font-mono text-[10px] text-[#cbd5e1] flex items-center justify-center">
                Q \ K
              </div>
              {causalTokens.map((tok, c) => (
                <div key={`ch-${c}`} className="font-mono text-xs text-[#3ac5eb] text-center font-bold py-1">
                  {tok}
                </div>
              ))}
              {causalTokens.map((rowTok, r) => (
                <React.Fragment key={`row-${r}`}>
                  <div className="font-mono text-xs text-[#f5b935] flex items-center justify-end pr-2 font-bold">
                    {rowTok}
                  </div>
                  {causalTokens.map((_, c) => {
                    const key = `${r}-${c}`;
                    const isMasked = Boolean(maskedCells[key]);
                    const isFuture = c > r;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={isMasked}
                        aria-label={`Sel baris ${rowTok} kolom ${causalTokens[c]}, ${isMasked ? 'tertutup minus tak hingga' : 'terbuka'}`}
                        onClick={() => {
                          playClick();
                          setMaskedCells((prev) => ({ ...prev, [key]: !prev[key] }));
                        }}
                        className={`py-2 px-1 border-2 font-mono text-xs font-bold ${
                          isMasked
                            ? 'bg-[#1f193d] border-[#a78bfa] text-[#c4b5fd]'
                            : isFuture
                            ? 'bg-[#291324] border-[#ff6b7a] text-[#ff6b7a]'
                            : 'bg-[#0a1714] border-[#38d864] text-[#38d864]'
                        }`}
                      >
                        {isMasked ? '−∞→0' : isFuture ? 'BOCOR!' : 'OK'}
                      </button>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>
          <p className="font-vt text-base text-[#cbd5e1]">
            Klik semua sel <strong>masa depan (kanan-atas)</strong> agar berubah menjadi <code>−∞ → 0</code> setelah Softmax, tanpa menutup masa lalu!
          </p>
        </div>
      )}

      {/* Submit & Feedback */}
      {!isFreeExplore && (
        <>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              data-testid={`sandbox-submit-${activity.id}`}
              onClick={handleSubmit}
              className="pixel-btn px-4 py-2 bg-[#38d864] text-[#0d0a1a] font-pixel text-[10px]"
            >
              ⚡ Uji Hasil!
            </button>
            {wrongTries >= 2 && status !== 'passed' && status !== 'revealed' && (
              <button
                type="button"
                data-testid={`reveal-answer-${activity.id}`}
                onClick={handleReveal}
                className="pixel-btn px-3 py-2 bg-[#f5b935] text-[#0d0a1a] font-pixel text-[10px]"
              >
                👁 Lihat jawaban
              </button>
            )}
          </div>

          {status !== 'idle' && (
            <div
              role="status"
              className={`p-3.5 border-2 space-y-2 ${
                status === 'passed' || status === 'revealed'
                  ? 'bg-[#0a1714] border-[#38d864]'
                  : 'bg-[#291324] border-[#ff6b7a]'
              }`}
            >
              <div className="font-pixel text-[10px] text-[#f5b935]">
                {status === 'passed'
                  ? '✓ MISI SANDBOX BERHASIL!'
                  : status === 'revealed'
                  ? '👁 SOLUSI SANDBOX DITAMPILKAN'
                  : '✕ MISI BELUM TERCAPAI — COBA LAGI'}
              </div>
              <p className="font-vt text-lg sm:text-xl text-[#f4f1ea] leading-snug">{feedbackMsg}</p>
              {status === 'failed' && (
                <p className="font-vt text-base sm:text-lg text-[#f5b935] leading-snug">
                  💡 Petunjuk: {activity.hint || 'Ubah pengaturan di kanvas interaktif lalu amati perubahan angka secara langsung.'}
                </p>
              )}
              {(status === 'passed' || status === 'revealed') && (
                <p className="font-vt text-lg sm:text-xl text-[#cbd5e1] border-t border-[#1e4d3a] pt-2 leading-snug">
                  {activity.why}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

// ============================================================================
// GENERIC MINI-LAB RENDERER (For LessonVisuals `interactiveLab` & chunk.miniLab)
// ============================================================================

const SANDBOX_MODES_SET = new Set<string>([
  'threshold-roc-pr',
  'regression-mse',
  'svm-margin',
  'attention-web',
  'causal-mask',
  'matrix-mult',
  'backprop-flow',
]);

export const MiniLabRenderer: React.FC<{
  labId: string;
  title?: string;
  config?: Record<string, unknown>;
  reduceMotion?: boolean;
}> = ({ labId, title, config, reduceMotion = false }) => {
  const effectiveReduce = useReducedMotion() || reduceMotion;

  if (labId === 'neuron') return <NeuronMiniLabWidget reduceMotion={effectiveReduce} />;
  if (labId === 'softmax') return <SoftmaxMiniLabWidget reduceMotion={effectiveReduce} />;
  if (labId === 'quant') return <QuantMiniLabWidget reduceMotion={effectiveReduce} />;
  if (labId === 'latency') return <LatencyMiniLabWidget reduceMotion={effectiveReduce} />;

  if (SANDBOX_MODES_SET.has(labId)) {
    const syntheticSandbox: PredictSandboxPracticeActivity = {
      id: `preview-${labId}`,
      type: 'predictSandbox',
      prompt: title || `Eksperimen bebas: ${labId}`,
      mode: labId as PredictSandboxMode,
      mission: 'Eksperimen bebas untuk memahami mekanisme visual.',
      config,
      why: '',
    };
    return (
      <PredictSandboxEngine
        activity={syntheticSandbox}
        accentColor="#3ac5eb"
        reduceMotion={effectiveReduce}
        isFreeExplore
        onAttemptResult={() => undefined}
      />
    );
  }

  const syntheticSlider: SliderChallengePracticeActivity = {
    id: `preview-${labId}`,
    type: 'sliderChallenge',
    prompt: title || `Mini-Lab Interaktif: ${labId}`,
    labId,
    params: config,
    targetLabel: 'Eksperimen Bebas',
    why: '',
  };
  return (
    <SliderChallengeEngine
      activity={syntheticSlider}
      accentColor="#3ac5eb"
      reduceMotion={effectiveReduce}
      isFreeExplore
      onAttemptResult={() => undefined}
    />
  );
};

// ============================================================================
// EXPORTED MAIN WIDGET (Exact Contract Shared with BossModal.tsx!)
// ============================================================================

export interface InteractivePracticeWidgetProps {
  activity: LessonPracticeActivity;
  onResult: (passed: boolean) => void;
  accentColor?: string;
  onReveal?: () => void;
}

export const InteractivePracticeWidget: React.FC<InteractivePracticeWidgetProps> = ({
  activity,
  onResult,
  accentColor = '#3ac5eb',
  onReveal,
}) => {
  const reduceMotion = useReducedMotion();

  switch (activity.type) {
    case 'sliderChallenge':
      return (
        <SliderChallengeEngine
          activity={activity}
          accentColor={accentColor}
          reduceMotion={reduceMotion}
          onAttemptResult={onResult}
          onReveal={onReveal}
        />
      );
    case 'spotTheBug':
      return (
        <SpotTheBugEngine
          activity={activity}
          accentColor={accentColor}
          onAttemptResult={onResult}
          onReveal={onReveal}
        />
      );
    case 'pipelineBuilder':
      return (
        <PipelineBuilderEngine
          activity={activity}
          accentColor={accentColor}
          onAttemptResult={onResult}
          onReveal={onReveal}
        />
      );
    case 'scenarioBranch':
      return (
        <ScenarioBranchEngine
          activity={activity}
          accentColor={accentColor}
          reduceMotion={reduceMotion}
          onAttemptResult={onResult}
          onReveal={onReveal}
        />
      );
    case 'predictSandbox':
      return (
        <PredictSandboxEngine
          activity={activity}
          accentColor={accentColor}
          reduceMotion={reduceMotion}
          onAttemptResult={onResult}
          onReveal={onReveal}
        />
      );
    default:
      return null;
  }
};
