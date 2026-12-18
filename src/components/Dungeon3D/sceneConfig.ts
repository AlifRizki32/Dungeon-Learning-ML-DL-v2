export type Dungeon3DZoneId = 'overview' | 'portal' | 'neural' | 'clusters' | 'deeplearning';

export interface Dungeon3DZoneInfo {
  id: Dungeon3DZoneId;
  title: string;
  subtitle: string;
  badge: string;
  description: string;
  educationalNote: string;
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  accentColor: string;
  primaryFloorId?: number;
  relatedFloors: number[];
}

export interface Dungeon3DFloorBeaconConfig {
  floorId: number;
  shortLabel: string;
  title: string;
  subtitle: string;
  zoneId: Dungeon3DZoneId;
  topicIds: string[];
  bossId: string | null;
  isOptional?: boolean;
  position: [number, number]; // [x, z] on the floating island deck
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  accentColor: string;
  accentHex: number;
}

export interface FloorProgressInfo {
  floorId: number;
  shortLabel: string;
  title: string;
  completedCount: number;
  totalCount: number;
  completionRatio: number; // 0..1
  bossDefeated: boolean;
  isCleared: boolean;
  isActive: boolean;
  isOptional: boolean;
}

export interface DungeonProgressSnapshot {
  activeFloorId: number;
  floors: FloorProgressInfo[];
  relicIds: string[];
  totalCompletedRooms: number;
  totalDefeatedBosses: number;
  overallRatio: number; // 0..1 across core floors
}

export const DUNGEON_3D_PALETTE = {
  bgAbyss: 0x0d0a1a,
  bgDungeon: 0x16112b,
  stoneDark: 0x1f193d,
  stoneMid: 0x2b2352,
  stoneLight: 0x5c4e99,
  cream: 0xf4f1ea,
  muted: 0xb3aad1,
  phosphorGreen: 0x38d864,
  greenDark: 0x1d8a3d,
  gold: 0xf5b935,
  goldDark: 0xa87312,
  bossRed: 0xe83b47,
  redDark: 0x941923,
  cyan: 0x3ac5eb,
  purple: 0x9b5de5,
  amber: 0xfb923c,
} as const;

export const DUNGEON_3D_ZONES: Record<Dungeon3DZoneId, Dungeon3DZoneInfo> = {
  overview: {
    id: 'overview',
    title: 'Pulau Terapung Dungeon ML & DL',
    subtitle: 'Diorama Progres 3D: 6 Lantai Inti + Sayap GenAI (DLC)',
    badge: 'PANORAMA 3D',
    description:
      'Benteng batu terapung di ruang abisal yang mencerminkan progres nyatamu: 7 Suar Lantai menyala emas saat ditaklukkan, dan Relik yang terkumpul mengorbit di sekitar Portal Inti.',
    educationalNote:
      'Gunakan drag untuk memutar, scroll untuk zoom, klik Monumen/Suar Lantai untuk melihat progres, atau klik tombol "Masuk Lantai" untuk berpindah langsung.',
    cameraPosition: [0, 9.8, 17.2],
    cameraTarget: [0, 1.4, 0],
    accentColor: '#f5b935',
    relatedFloors: [1, 2, 3, 4, 5, 6, 7],
  },
  portal: {
    id: 'portal',
    title: 'Portal Inti Dimensi Pengetahuan',
    subtitle: 'Gerbang Fondasi (L1) & Aula Guild Dunia Nyata (L5)',
    badge: 'PORTAL UTAMA',
    description:
      'Gerbang batu berukir rune emas dengan pusaran energi hijau fosfor dan cincin Relik mengorbit yang melambangkan fondasi matematika-Python (L1) hingga misi proyek nyata (L5).',
    educationalNote:
      'Setiap Relik yang kamu peroleh dari Bos, Guild, atau Menara Master muncul sebagai kristal bercahaya di sekeliling altar portal ini.',
    cameraPosition: [0, 4.4, 8.2],
    cameraTarget: [0, 2.3, -1.2],
    accentColor: '#38d864',
    primaryFloorId: 1,
    relatedFloors: [1, 5],
  },
  neural: {
    id: 'neural',
    title: 'Altar Jaringan Saraf (Neural Network)',
    subtitle: 'Deep Learning (L3) & Sayap GenAI / Agen (L7 DLC)',
    badge: 'NEURAL & GENAI',
    description:
      'Struktur 3D neuron berlapis dengan pulsa sinapsis bercahaya yang memvisualisasikan aliran Input → Hidden → Output, bersebelahan dengan Suar Lantai 3 dan Sayap GenAI (L7).',
    educationalNote:
      'Saat ruangan Lantai 3 atau Lantai 7 (DLC) kamu taklukkan, sinyal sinapsis berpijar lebih terang dan altar bertransformasi menuju cahaya emas.',
    cameraPosition: [-6.6, 4.3, 4.6],
    cameraTarget: [-4.5, 1.9, 0.8],
    accentColor: '#3ac5eb',
    primaryFloorId: 3,
    relatedFloors: [3, 7],
  },
  clusters: {
    id: 'clusters',
    title: 'Meja Holotable Klaster Data & Decision Boundary',
    subtitle: 'Machine Learning Klasik (Lantai 2)',
    badge: 'MACHINE LEARNING',
    description:
      'Kumpulan titik data terapung dalam ruang 3D (Kristal Hijau vs Kubus Emas) yang dipisahkan oleh bidang batas keputusan (Decision Boundary) semi-transparan.',
    educationalNote:
      'Ilustrasi pelengkap Lantai 2: algoritma seperti SVM, Regresi Logistik, dan Pohon Keputusan mencari batas pemisah optimal di ruang fitur.',
    cameraPosition: [6.6, 4.3, 4.6],
    cameraTarget: [4.5, 1.8, 0.8],
    accentColor: '#38d864',
    primaryFloorId: 2,
    relatedFloors: [2],
  },
  deeplearning: {
    id: 'deeplearning',
    title: 'Menara Lapisan Tensor, MLOps & Puncak Master',
    subtitle: 'MLOps & Edge IoT (L4) serta Menara Master (L6)',
    badge: 'MLOPS & MASTER',
    description:
      'Menara berlapis yang menampilkan hierarki tensor, jalur residual (skip connection), dan prisma Attention di puncak — terhubung langsung dengan Suar Lantai 4 dan Menara Master (L6).',
    educationalNote:
      'Lempeng menara dan prisma puncak makin bersinar seiring progres MLOps (L4) dan quest Menara Master (L6) yang kamu selesaikan.',
    cameraPosition: [-3.9, 5.5, -0.4],
    cameraTarget: [0, 2.2, -4.4],
    accentColor: '#e83b47',
    primaryFloorId: 4,
    relatedFloors: [4, 6],
  },
};

export const DUNGEON_3D_ZONE_LIST: Dungeon3DZoneInfo[] = [
  DUNGEON_3D_ZONES.overview,
  DUNGEON_3D_ZONES.portal,
  DUNGEON_3D_ZONES.neural,
  DUNGEON_3D_ZONES.clusters,
  DUNGEON_3D_ZONES.deeplearning,
];

/**
 * 7 Floor Beacons positioned around the floating dungeon island (Floors 1–6 + Optional DLC Floor 7).
 */
export const DUNGEON_3D_FLOOR_BEACONS: Dungeon3DFloorBeaconConfig[] = [
  {
    floorId: 1,
    shortLabel: 'L1',
    title: 'Lantai 1: Katakomba Fondasi',
    subtitle: 'Matematika, Probabilitas, Statistik & Python',
    zoneId: 'portal',
    topicIds: ['topic-1', 'topic-2', 'topic-3', 'topic-4', 'topic-5', 'topic-6'],
    bossId: 'boss-1',
    position: [-3.2, 5.2],
    cameraPosition: [-5.6, 4.2, 9.6],
    cameraTarget: [-3.2, 1.6, 5.2],
    accentColor: '#38d864',
    accentHex: DUNGEON_3D_PALETTE.phosphorGreen,
  },
  {
    floorId: 2,
    shortLabel: 'L2',
    title: 'Lantai 2: Hutan Golem Klasik',
    subtitle: 'Workflow ML, Regresi, Evaluasi & Ensemble',
    zoneId: 'clusters',
    topicIds: ['topic-7', 'topic-8', 'topic-9', 'topic-10', 'topic-11'],
    bossId: 'boss-2',
    position: [3.2, 5.2],
    cameraPosition: [6.0, 4.2, 9.5],
    cameraTarget: [3.2, 1.6, 5.2],
    accentColor: '#38d864',
    accentHex: DUNGEON_3D_PALETTE.phosphorGreen,
  },
  {
    floorId: 3,
    shortLabel: 'L3',
    title: 'Lantai 3: Kuil Hydra Neural',
    subtitle: 'Neural Network, PyTorch, CNN, RNN & Transformer',
    zoneId: 'neural',
    topicIds: ['topic-12', 'topic-13', 'topic-14', 'topic-15', 'topic-16', 'topic-17'],
    bossId: 'boss-3',
    position: [-5.9, -2.4],
    cameraPosition: [-10.0, 4.4, 0.8],
    cameraTarget: [-5.9, 1.6, -2.4],
    accentColor: '#9b5de5',
    accentHex: DUNGEON_3D_PALETTE.purple,
  },
  {
    floorId: 4,
    shortLabel: 'L4',
    title: 'Lantai 4: Bengkel Mecha-Bot IoT',
    subtitle: 'MLOps, Kuantisasi TinyML & Sensor Edge',
    zoneId: 'deeplearning',
    topicIds: ['topic-18', 'topic-19', 'topic-20'],
    bossId: 'boss-4',
    position: [5.9, -2.4],
    cameraPosition: [10.0, 4.4, 0.8],
    cameraTarget: [5.9, 1.6, -2.4],
    accentColor: '#3ac5eb',
    accentHex: DUNGEON_3D_PALETTE.cyan,
  },
  {
    floorId: 5,
    shortLabel: 'L5',
    title: 'Lantai 5: Aula Guild Dunia Nyata',
    subtitle: '8 Misi Proyek End-to-End, Etika & Presentasi',
    zoneId: 'portal',
    topicIds: [
      'topic-21',
      'topic-22',
      'topic-23',
      'topic-24',
      'topic-25',
      'topic-26',
      'topic-27',
      'topic-28',
    ],
    bossId: 'boss-5',
    position: [0.0, 5.9],
    cameraPosition: [0.0, 4.3, 11.2],
    cameraTarget: [0.0, 1.6, 5.9],
    accentColor: '#fb923c',
    accentHex: DUNGEON_3D_PALETTE.amber,
  },
  {
    floorId: 6,
    shortLabel: 'L6',
    title: 'Lantai 6: Menara Master',
    subtitle: '7 Quest Road to Master & Spesialisasi AI',
    zoneId: 'deeplearning',
    topicIds: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'],
    bossId: null,
    position: [3.2, -5.4],
    cameraPosition: [6.4, 5.0, -9.2],
    cameraTarget: [3.2, 1.8, -5.4],
    accentColor: '#f5b935',
    accentHex: DUNGEON_3D_PALETTE.gold,
  },
  {
    floorId: 7,
    shortLabel: 'L7 DLC',
    title: 'Lantai 7: Sayap GenAI & Agen (DLC)',
    subtitle: 'Ekspansi Opsional: LLM, RAG, LoRA, Agents & RL',
    zoneId: 'neural',
    topicIds: ['topic-29', 'topic-30', 'topic-31', 'topic-32', 'topic-33', 'topic-34'],
    bossId: 'boss-7',
    isOptional: true,
    position: [-3.2, -5.4],
    cameraPosition: [-6.4, 5.0, -9.2],
    cameraTarget: [-3.2, 1.8, -5.4],
    accentColor: '#3ac5eb',
    accentHex: DUNGEON_3D_PALETTE.cyan,
  },
];

export const FLOOR_BEACON_BY_ID: Record<number, Dungeon3DFloorBeaconConfig> = Object.fromEntries(
  DUNGEON_3D_FLOOR_BEACONS.map((b) => [b.floorId, b])
);

/**
 * Maps ALL 6 core floors + optional DLC Floor 7 to their corresponding 3D diorama zone.
 */
export function getDefaultZoneForFloor(floorId: number): Dungeon3DZoneId {
  const beacon = FLOOR_BEACON_BY_ID[floorId];
  return beacon ? beacon.zoneId : 'overview';
}

function countCompletedTowerQuests(
  completedTowerQuests: string[] = [],
  towerCompleted: string[] = []
): number {
  const normalized = new Set<string>();
  for (const rawId of [...completedTowerQuests, ...towerCompleted]) {
    const match = /^(?:m|master-|tower-)([1-7])$/.exec(String(rawId).trim());
    if (match) {
      normalized.add(`m${match[1]}`);
    }
  }
  return normalized.size;
}

/**
 * Computes a deterministic 3D progress snapshot from Zustand player state for all 7 floors & relics.
 */
export function computeDungeonProgressSnapshot(input: {
  activeFloorId: number;
  completedRooms: string[];
  defeatedBosses: string[];
  relics: string[];
  completedTowerQuests?: string[];
  towerCompleted?: string[];
}): DungeonProgressSnapshot {
  const completedRoomSet = new Set(input.completedRooms || []);
  const defeatedBossSet = new Set(input.defeatedBosses || []);
  const towerCount = countCompletedTowerQuests(
    input.completedTowerQuests,
    input.towerCompleted
  );

  let coreCompleted = 0;
  let coreTotal = 0;

  const floors: FloorProgressInfo[] = DUNGEON_3D_FLOOR_BEACONS.map((cfg) => {
    const totalCount = cfg.topicIds.length;
    const completedCount =
      cfg.floorId === 6
        ? Math.min(totalCount, towerCount)
        : cfg.topicIds.filter((id) => completedRoomSet.has(id)).length;
    const bossDefeated = cfg.bossId ? defeatedBossSet.has(cfg.bossId) : completedCount >= totalCount;
    const completionRatio = totalCount > 0 ? Math.min(1, completedCount / totalCount) : 0;
    const isCleared = bossDefeated || completionRatio >= 1;

    if (!cfg.isOptional) {
      coreCompleted += completedCount;
      coreTotal += totalCount;
    }

    return {
      floorId: cfg.floorId,
      shortLabel: cfg.shortLabel,
      title: cfg.title,
      completedCount,
      totalCount,
      completionRatio,
      bossDefeated,
      isCleared,
      isActive: input.activeFloorId === cfg.floorId,
      isOptional: Boolean(cfg.isOptional),
    };
  });

  return {
    activeFloorId: input.activeFloorId,
    floors,
    relicIds: Array.from(new Set(input.relics || [])),
    totalCompletedRooms: completedRoomSet.size,
    totalDefeatedBosses: defeatedBossSet.size,
    overallRatio: coreTotal > 0 ? Math.min(1, coreCompleted / coreTotal) : 0,
  };
}

export type Dungeon3DPerformanceMode = 'auto' | 'low' | 'high';
export type Dungeon3DRenderTier = 'high' | 'low' | 'software';

export interface WebGLCapability {
  supported: boolean;
  isSoftware: boolean;
  renderer: string;
  webgl2: boolean;
}

export interface Dungeon3DHardwareHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData?: boolean;
  viewportWidth?: number;
  isSoftwareWebGL?: boolean;
}

const SOFTWARE_RENDERER_REGEX =
  /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

let cachedWebGLCapability: WebGLCapability | null = null;

/**
 * Clears the cached WebGL capability probe result (primarily for unit tests).
 */
export function resetWebGLCapabilityCache(): void {
  cachedWebGLCapability = null;
}

/**
 * Runs at most ONE WebGL capability & renderer probe per browser session,
 * immediately releasing the probe context via WEBGL_lose_context so repeated
 * 3D modal opens never create redundant probe contexts or exhaust WebGL slots.
 */
export function getWebGLCapability(): WebGLCapability {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, isSoftware: true, renderer: '', webgl2: false };
  }

  if (cachedWebGLCapability !== null) {
    return cachedWebGLCapability;
  }

  try {
    if (!window.WebGLRenderingContext) {
      cachedWebGLCapability = {
        supported: false,
        isSoftware: true,
        renderer: '',
        webgl2: false,
      };
      return cachedWebGLCapability;
    }

    const canvas = document.createElement('canvas');
    let webgl2 = false;
    let gl: WebGL2RenderingContext | WebGLRenderingContext | null =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) || null;
    if (gl) {
      webgl2 = true;
    } else {
      gl =
        (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
        (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null) ||
        null;
    }

    if (!gl) {
      cachedWebGLCapability = {
        supported: false,
        isSoftware: true,
        renderer: '',
        webgl2: false,
      };
      return cachedWebGLCapability;
    }

    let renderer = '';
    try {
      if (typeof gl.getParameter === 'function') {
        const debugExt =
          typeof gl.getExtension === 'function'
            ? (gl.getExtension('WEBGL_debug_renderer_info') as {
                UNMASKED_RENDERER_WEBGL?: number;
              } | null)
            : null;
        const param = debugExt?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER;
        if (param !== undefined) {
          renderer = String(gl.getParameter(param) || '');
        }
      }
    } catch {
      renderer = '';
    }

    const isSoftware = SOFTWARE_RENDERER_REGEX.test(renderer);

    if (typeof gl.getExtension === 'function') {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }

    cachedWebGLCapability = {
      supported: true,
      isSoftware,
      renderer,
      webgl2,
    };
    return cachedWebGLCapability;
  } catch {
    cachedWebGLCapability = {
      supported: false,
      isSoftware: true,
      renderer: '',
      webgl2: false,
    };
    return cachedWebGLCapability;
  }
}

/**
 * Thin cached wrapper checking whether WebGL is available in the current session.
 */
export function isWebGLAvailable(): boolean {
  return getWebGLCapability().supported;
}

/**
 * Thin cached wrapper checking whether WebGL is backed by a CPU software rasterizer.
 */
export function detectSoftwareWebGL(): boolean {
  return getWebGLCapability().isSoftware;
}

/**
 * Resolves the 3D rendering tier ('high' | 'low' | 'software') from user performance mode
 * and device hardware hints:
 * - Software WebGL ALWAYS resolves to 'software' (even if performanceMode === 'high').
 * - 'low' user override forces 'low' tier.
 * - 'high' user override enables 'high' tier on hardware WebGL.
 * - 'auto' selects 'low' on low-core (<=4), low-RAM (<=4 GB), saveData, or mobile viewports (<=768px).
 */
export function resolveDungeon3DTier(
  performanceMode: Dungeon3DPerformanceMode = 'auto',
  hints?: Dungeon3DHardwareHints
): Dungeon3DRenderTier {
  const isSoftware = hints?.isSoftwareWebGL ?? detectSoftwareWebGL();
  if (isSoftware) {
    return 'software';
  }

  if (performanceMode === 'low') {
    return 'low';
  }

  if (performanceMode === 'high') {
    return 'high';
  }

  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          deviceMemory?: number;
          connection?: { saveData?: boolean };
        })
      : null;

  const cores = hints?.hardwareConcurrency ?? nav?.hardwareConcurrency;
  if (typeof cores === 'number' && cores > 0 && cores <= 4) {
    return 'low';
  }

  const deviceMemory = hints?.deviceMemory ?? nav?.deviceMemory;
  if (typeof deviceMemory === 'number' && deviceMemory > 0 && deviceMemory <= 4) {
    return 'low';
  }

  const saveData = hints?.saveData ?? Boolean(nav?.connection?.saveData);
  if (saveData) {
    return 'low';
  }

  const viewportWidth =
    hints?.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : undefined);
  if (typeof viewportWidth === 'number' && viewportWidth > 0 && viewportWidth <= 768) {
    return 'low';
  }

  return 'high';
}
