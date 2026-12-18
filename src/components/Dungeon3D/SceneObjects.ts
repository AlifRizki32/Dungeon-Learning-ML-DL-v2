import * as THREE from 'three';
import {
  DUNGEON_3D_FLOOR_BEACONS,
  DUNGEON_3D_PALETTE,
} from './sceneConfig';
import type {
  Dungeon3DRenderTier,
  Dungeon3DZoneId,
  DungeonProgressSnapshot,
} from './sceneConfig';

export interface FloorBeaconHandle {
  floorId: number;
  accentHex: number;
  group: THREE.Group;
  crystalMesh: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshStandardMaterial;
  beamMesh: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  crownMesh: THREE.Mesh;
  activeRingMesh: THREE.Mesh;
  activeRingMat: THREE.MeshBasicMaterial;
  baseCrystalY: number;
  isCleared: boolean;
  isActive: boolean;
  completionRatio: number;
}

export interface RelicCrystalHandle {
  group: THREE.Group;
  crystalMesh: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  angle: number;
  radius: number;
  baseY: number;
  phase: number;
}

export interface AnimatedDungeonHandles {
  portalRingOuter: THREE.Mesh;
  portalRingInner: THREE.Mesh;
  portalVortex: THREE.Mesh;
  portalVortexMat: THREE.MeshStandardMaterial;
  neuralPulseSpheres: {
    mesh: THREE.Mesh;
    start: THREE.Vector3;
    end: THREE.Vector3;
    speed: number;
    phase: number;
  }[];
  neuralSynapseMat: THREE.LineBasicMaterial;
  clusterPointsGroup: THREE.Group;
  decisionPlane: THREE.Mesh;
  decisionPlaneMat: THREE.MeshStandardMaterial;
  dlCrownPrism: THREE.Mesh;
  dlCrownMat: THREE.MeshStandardMaterial;
  dlLayerSlabs: THREE.Mesh[];
  dlSlabGlowMats: THREE.MeshStandardMaterial[];
  floatingCrystals: {
    group: THREE.Group;
    baseY: number;
    speed: number;
    phase: number;
  }[];
  floorBeacons: FloorBeaconHandle[];
  relicOrbitGroup: THREE.Group;
  relicCrystals: RelicCrystalHandle[];
  relicMaterialPalette: Map<number, THREE.MeshStandardMaterial>;
  interactables: THREE.Object3D[];
}

const MAX_RELIC_CRYSTALS = 24;
const MAX_TEXTURE_ANISOTROPY = 4;

/**
 * Generates a procedural pixel-art cobblestone albedo (+ optional bump) CanvasTexture
 * with zero external file dependencies and anisotropy capped at 4 for mobile GPU efficiency.
 */
export function createPixelCobbleTextures(
  maxAnisotropy: number,
  tier: Dungeon3DRenderTier = 'high'
): {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture | null;
} {
  const size = 128;
  const includeBump = tier !== 'software';
  const cappedAniso =
    tier === 'software'
      ? 1
      : Math.min(Math.max(1, maxAnisotropy || 1), MAX_TEXTURE_ANISOTROPY);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  let bumpCanvas: HTMLCanvasElement | null = null;
  let bCtx: CanvasRenderingContext2D | null = null;
  if (includeBump) {
    bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    bCtx = bumpCanvas.getContext('2d')!;
    bCtx.fillStyle = '#222222';
    bCtx.fillRect(0, 0, size, size);
  }

  // Base dark abyssal mortar
  aCtx.fillStyle = '#120d26';
  aCtx.fillRect(0, 0, size, size);

  const brickColors = ['#1f193d', '#2b2352', '#241b3d', '#32285e'];
  const tileW = 16;
  const tileH = 16;

  for (let row = 0; row < size / tileH; row++) {
    const offset = (row % 2) * (tileW / 2);
    for (let col = -1; col < size / tileW + 1; col++) {
      const x = col * tileW + offset;
      const y = row * tileH;
      const colorIdx = Math.abs((row * 7 + col * 13) % brickColors.length);

      aCtx.fillStyle = brickColors[colorIdx];
      aCtx.fillRect(x + 1, y + 1, tileW - 2, tileH - 2);

      // Pixel highlight top-left edge
      aCtx.fillStyle = '#5c4e99';
      aCtx.fillRect(x + 1, y + 1, tileW - 3, 2);
      aCtx.fillRect(x + 1, y + 1, 2, tileH - 3);

      // Subtle rune gold speck on select tiles
      if ((row + col) % 7 === 0) {
        aCtx.fillStyle = '#f5b935';
        aCtx.fillRect(x + 6, y + 6, 3, 3);
      }

      // Bump height
      if (bCtx) {
        bCtx.fillStyle = '#cccccc';
        bCtx.fillRect(x + 2, y + 2, tileW - 4, tileH - 4);
      }
    }
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(6, 6);
  albedoMap.magFilter = THREE.NearestFilter;
  albedoMap.minFilter = THREE.NearestMipmapLinearFilter;
  albedoMap.anisotropy = cappedAniso;

  let bumpMap: THREE.CanvasTexture | null = null;
  if (bumpCanvas) {
    bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(6, 6);
    bumpMap.anisotropy = cappedAniso;
  }

  return { albedoMap, bumpMap };
}

function getRelicColorHex(relicId: string, index: number): number {
  const lower = relicId.toLowerCase();
  if (lower.includes('boss-7') || lower.includes('dlc') || lower.includes('genai')) {
    return DUNGEON_3D_PALETTE.phosphorGreen;
  }
  if (lower.includes('boss')) {
    return DUNGEON_3D_PALETTE.gold;
  }
  if (lower.includes('tower') || lower.includes('master')) {
    return DUNGEON_3D_PALETTE.purple;
  }
  const palette = [
    DUNGEON_3D_PALETTE.cyan,
    DUNGEON_3D_PALETTE.gold,
    DUNGEON_3D_PALETTE.phosphorGreen,
    DUNGEON_3D_PALETTE.purple,
  ];
  return palette[index % palette.length];
}

/**
 * Updates 3D Floor Beacons, Hero Monuments, and Orbiting Relic Crystals to reflect live player progress.
 */
export function applyProgressToScene(
  handles: AnimatedDungeonHandles,
  progress: DungeonProgressSnapshot
): void {
  const floorMap = new Map(progress.floors.map((f) => [f.floorId, f]));

  // 1. Update all 7 Floor Beacons (brighten & turn golden as rooms/bosses clear)
  for (const beacon of handles.floorBeacons) {
    const info = floorMap.get(beacon.floorId);
    const ratio = info ? info.completionRatio : 0;
    const isCleared = Boolean(info?.isCleared);
    const isActive = Boolean(info?.isActive);

    beacon.completionRatio = ratio;
    beacon.isCleared = isCleared;
    beacon.isActive = isActive;

    if (isCleared) {
      beacon.crystalMat.color.setHex(DUNGEON_3D_PALETTE.gold);
      beacon.crystalMat.emissive.setHex(DUNGEON_3D_PALETTE.gold);
      beacon.crystalMat.emissiveIntensity = 1.25;
      beacon.haloMat.color.setHex(DUNGEON_3D_PALETTE.gold);
      beacon.haloMat.emissive.setHex(DUNGEON_3D_PALETTE.gold);
      beacon.haloMat.emissiveIntensity = 1.05;
      beacon.haloMesh.scale.setScalar(1.18);
      beacon.beamMat.color.setHex(DUNGEON_3D_PALETTE.gold);
      beacon.beamMat.opacity = 0.42;
      beacon.beamMesh.visible = true;
      beacon.beamMesh.scale.set(1.1, 1.0, 1.1);
      beacon.crownMesh.visible = true;
    } else if (ratio > 0) {
      beacon.crystalMat.color.setHex(beacon.accentHex);
      beacon.crystalMat.emissive.setHex(beacon.accentHex);
      beacon.crystalMat.emissiveIntensity = 0.45 + ratio * 0.65;
      beacon.haloMat.color.setHex(beacon.accentHex);
      beacon.haloMat.emissive.setHex(beacon.accentHex);
      beacon.haloMat.emissiveIntensity = 0.4 + ratio * 0.5;
      beacon.haloMesh.scale.setScalar(0.95 + ratio * 0.2);
      beacon.beamMat.color.setHex(beacon.accentHex);
      beacon.beamMat.opacity = 0.16 + ratio * 0.22;
      beacon.beamMesh.visible = true;
      beacon.beamMesh.scale.set(0.85, 0.35 + ratio * 0.65, 0.85);
      beacon.crownMesh.visible = false;
    } else {
      // Unstarted: dormant cool crystal
      beacon.crystalMat.color.setHex(DUNGEON_3D_PALETTE.stoneLight);
      beacon.crystalMat.emissive.setHex(beacon.accentHex);
      beacon.crystalMat.emissiveIntensity = isActive ? 0.35 : 0.14;
      beacon.haloMat.color.setHex(DUNGEON_3D_PALETTE.stoneLight);
      beacon.haloMat.emissive.setHex(DUNGEON_3D_PALETTE.stoneMid);
      beacon.haloMat.emissiveIntensity = 0.1;
      beacon.haloMesh.scale.setScalar(0.82);
      beacon.beamMesh.visible = isActive;
      beacon.beamMat.color.setHex(beacon.accentHex);
      beacon.beamMat.opacity = 0.14;
      beacon.beamMesh.scale.set(0.75, 0.3, 0.75);
      beacon.crownMesh.visible = false;
    }

    beacon.activeRingMesh.visible = isActive;
    beacon.activeRingMat.color.setHex(
      isCleared ? DUNGEON_3D_PALETTE.gold : beacon.accentHex
    );
  }

  // 2. Update Central Portal Vortex based on overall dungeon completion
  const overall = progress.overallRatio;
  handles.portalVortexMat.emissiveIntensity = 0.55 + overall * 0.75;
  handles.portalVortexMat.emissive.setHex(
    overall >= 0.8 ? DUNGEON_3D_PALETTE.gold : DUNGEON_3D_PALETTE.phosphorGreen
  );

  // 3. Update Hero Monuments according to their linked floor progress
  const f2 = floorMap.get(2);
  const f3 = floorMap.get(3);
  const f4 = floorMap.get(4);
  const f6 = floorMap.get(6);
  const f7 = floorMap.get(7);

  // East ML Holotable (Floor 2)
  const mlRatio = f2?.isCleared ? 1 : (f2?.completionRatio ?? 0);
  handles.decisionPlaneMat.emissiveIntensity = 0.35 + mlRatio * 0.75;
  handles.decisionPlaneMat.emissive.setHex(
    f2?.isCleared ? DUNGEON_3D_PALETTE.gold : DUNGEON_3D_PALETTE.cyan
  );

  // West Neural Altar (Floor 3 + DLC Floor 7)
  const nnRatio = Math.max(f3?.completionRatio ?? 0, f7?.completionRatio ?? 0);
  const nnCleared = Boolean(f3?.isCleared || f7?.isCleared);
  handles.neuralSynapseMat.opacity = 0.45 + nnRatio * 0.45;
  handles.neuralSynapseMat.color.setHex(
    nnCleared ? DUNGEON_3D_PALETTE.gold : DUNGEON_3D_PALETTE.cyan
  );

  // North DL Tensor Tower (Floor 4 + Floor 6 Master Tower)
  const dlRatio = Math.max(f4?.completionRatio ?? 0, f6?.completionRatio ?? 0);
  const dlCleared = Boolean(f4?.isCleared || f6?.isCleared);
  handles.dlCrownMat.emissiveIntensity = 0.6 + dlRatio * 0.85;
  handles.dlCrownMat.color.setHex(
    f6?.isCleared ? DUNGEON_3D_PALETTE.gold : DUNGEON_3D_PALETTE.bossRed
  );
  handles.dlCrownMat.emissive.setHex(
    f6?.isCleared ? DUNGEON_3D_PALETTE.gold : DUNGEON_3D_PALETTE.bossRed
  );
  handles.dlSlabGlowMats.forEach((mat, idx) => {
    const threshold = (idx + 1) / Math.max(1, handles.dlSlabGlowMats.length);
    const lit = dlCleared || dlRatio >= threshold * 0.6;
    mat.emissiveIntensity = lit ? 0.95 : 0.35;
  });

  // 4. Materialize Earned Relics as Glowing Floating Crystals Around the Central Altar
  const visibleCount = Math.min(progress.relicIds.length, handles.relicCrystals.length);
  const defaultRelicMat = handles.relicMaterialPalette.get(DUNGEON_3D_PALETTE.gold)!;
  for (let i = 0; i < handles.relicCrystals.length; i++) {
    const slot = handles.relicCrystals[i];
    if (i < visibleCount) {
      const relicId = progress.relicIds[i];
      const colorHex = getRelicColorHex(relicId, i);
      const sharedMat = handles.relicMaterialPalette.get(colorHex) || defaultRelicMat;
      slot.group.visible = true;
      slot.angle = (i / Math.max(1, visibleCount)) * Math.PI * 2;
      slot.radius = visibleCount > 12 ? (i % 2 === 0 ? 3.25 : 3.8) : 3.45;
      slot.baseY = 1.65 + (i % 3) * 0.38;
      if (slot.crystalMesh.material !== sharedMat) {
        slot.crystalMesh.material = sharedMat;
        slot.crystalMat = sharedMat;
      }
      slot.group.position.set(
        Math.cos(slot.angle) * slot.radius,
        slot.baseY,
        Math.sin(slot.angle) * slot.radius
      );
    } else {
      slot.group.visible = false;
    }
  }
}

/**
 * Builds the complete composite 3D Dungeon Environment with shared geometries/materials
 * and tier-aware PBR shading for smooth low-end mobile and software WebGL performance.
 */
export function buildDungeonSceneObjects(
  scene: THREE.Scene,
  maxAnisotropy: number,
  tier: Dungeon3DRenderTier = 'high'
): AnimatedDungeonHandles {
  const isHighTier = tier === 'high';
  const enableShadows = tier !== 'software';
  const interactables: THREE.Object3D[] = [];
  const { albedoMap, bumpMap } = createPixelCobbleTextures(maxAnisotropy, tier);

  // Shared unit Contact Shadow geometry & material (reused across all 15 contact shadows!)
  const sharedContactShadowGeo = new THREE.CircleGeometry(1, isHighTier ? 24 : 16);
  sharedContactShadowGeo.rotateX(-Math.PI / 2);
  const sharedContactShadowMat = new THREE.MeshBasicMaterial({
    color: 0x05030a,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const createContactShadow = (radius: number, yOffset = 0.02): THREE.Mesh => {
    const mesh = new THREE.Mesh(sharedContactShadowGeo, sharedContactShadowMat);
    mesh.scale.set(radius, 1, radius);
    mesh.position.y = yOffset;
    return mesh;
  };

  // Shared Raycast Proxy unit box & invisible material (reused across all 11 interactables!)
  const sharedProxyGeo = new THREE.BoxGeometry(1, 1, 1);
  const sharedProxyMat = new THREE.MeshBasicMaterial({ visible: false });

  const attachRaycastProxy = (
    parent: THREE.Group,
    zoneId: Dungeon3DZoneId,
    size: [number, number, number],
    centerY: number,
    floorId?: number
  ) => {
    const proxy = new THREE.Mesh(sharedProxyGeo, sharedProxyMat);
    proxy.scale.set(size[0], size[1], size[2]);
    proxy.position.set(0, centerY, 0);
    proxy.layers.enable(1);
    proxy.userData.zoneId = zoneId;
    if (typeof floorId === 'number') {
      proxy.userData.floorId = floorId;
    }
    parent.add(proxy);
    interactables.push(proxy);
  };

  // Shared PBR Materials — use lighter MeshStandardMaterial on 'low'/'software' tiers
  const stoneDeckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: albedoMap,
    bumpMap,
    bumpScale: bumpMap ? 0.06 : 0,
    roughness: 0.82,
    metalness: 0.12,
  });

  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: DUNGEON_3D_PALETTE.stoneDark,
    roughness: 0.88,
    metalness: 0.1,
  });

  const carvedStoneMat = new THREE.MeshStandardMaterial({
    color: DUNGEON_3D_PALETTE.stoneMid,
    roughness: 0.6,
    metalness: 0.22,
  });

  const goldTrimMat: THREE.MeshStandardMaterial = isHighTier
    ? new THREE.MeshPhysicalMaterial({
        color: DUNGEON_3D_PALETTE.gold,
        roughness: 0.22,
        metalness: 0.88,
        clearcoat: 0.6,
      })
    : new THREE.MeshStandardMaterial({
        color: DUNGEON_3D_PALETTE.gold,
        roughness: 0.3,
        metalness: 0.72,
      });

  const phosphorGreenMat = new THREE.MeshStandardMaterial({
    color: DUNGEON_3D_PALETTE.phosphorGreen,
    emissive: DUNGEON_3D_PALETTE.phosphorGreen,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.3,
  });

  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: DUNGEON_3D_PALETTE.cyan,
    emissive: DUNGEON_3D_PALETTE.cyan,
    emissiveIntensity: 0.7,
    roughness: 0.2,
    metalness: 0.35,
  });

  const dlCrownMat = new THREE.MeshStandardMaterial({
    color: DUNGEON_3D_PALETTE.bossRed,
    emissive: DUNGEON_3D_PALETTE.bossRed,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.4,
  });

  // ==========================================================================
  // 1. FLOATING DUNGEON ISLAND (Multi-Part Composite Group)
  // ==========================================================================
  const islandGroup = new THREE.Group();
  islandGroup.position.set(0, 0, 0);

  // Primary deck platform (octagonal extruded slab with bevels)
  const deckShape = new THREE.Shape();
  const r = 8.4;
  const cut = 2.4;
  deckShape.moveTo(-r + cut, -r);
  deckShape.lineTo(r - cut, -r);
  deckShape.lineTo(r, -r + cut);
  deckShape.lineTo(r, r - cut);
  deckShape.lineTo(r - cut, r);
  deckShape.lineTo(-r + cut, r);
  deckShape.lineTo(-r, r - cut);
  deckShape.lineTo(-r, -r + cut);
  deckShape.closePath();

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.9,
    bevelEnabled: true,
    bevelThickness: 0.15,
    bevelSize: 0.15,
    bevelSegments: isHighTier ? 2 : 1,
  });
  deckGeo.rotateX(Math.PI / 2);
  const deckMesh = new THREE.Mesh(deckGeo, stoneDeckMat);
  deckMesh.position.y = 0;
  deckMesh.receiveShadow = enableShadows;
  islandGroup.add(deckMesh);

  // Gold runic border rim around the island deck (offset on Y to avoid Z-fighting)
  const rimGeo = new THREE.RingGeometry(7.2, 7.55, 8);
  rimGeo.rotateX(-Math.PI / 2);
  rimGeo.rotateY(Math.PI / 8);
  const rimMesh = new THREE.Mesh(rimGeo, goldTrimMat);
  rimMesh.position.y = 0.03;
  islandGroup.add(rimMesh);

  // Tapered rocky underside spires (shared unit ConeGeometry scaled per spire)
  const sharedSpireGeo = new THREE.ConeGeometry(1, 1, 7);
  sharedSpireGeo.rotateX(Math.PI);
  const spireConfigs: [number, number, number, number, number][] = [
    [0, -3.2, 0, 6.2, 4.8],
    [-3.2, -2.4, -2.6, 2.5, 3.4],
    [3.4, -2.5, -2.2, 2.4, 3.6],
    [-2.8, -2.2, 2.9, 2.2, 3.1],
    [3.0, -2.3, 2.7, 2.3, 3.3],
  ];
  for (const [sx, sy, sz, rad, h] of spireConfigs) {
    const coneMesh = new THREE.Mesh(sharedSpireGeo, darkStoneMat);
    coneMesh.position.set(sx, sy, sz);
    coneMesh.scale.set(rad, h, rad);
    islandGroup.add(coneMesh);
  }

  // 4 Corner Voxel Runic Pillars with Braziers (shared geometries across all 4 pillars)
  const pillarBaseGeo = new THREE.BoxGeometry(1.3, 0.4, 1.3);
  const pillarShaftGeo = new THREE.BoxGeometry(0.9, 2.4, 0.9);
  const pillarCapGeo = new THREE.BoxGeometry(1.2, 0.3, 1.2);
  const pillarFlameGeo = new THREE.OctahedronGeometry(0.38, 0);

  const cornerCoords: [number, number][] = [
    [-5.8, -5.8],
    [5.8, -5.8],
    [-5.8, 5.8],
    [5.8, 5.8],
  ];
  for (const [cx, cz] of cornerCoords) {
    const pillarGroup = new THREE.Group();
    pillarGroup.position.set(cx, 0, cz);

    const baseMesh = new THREE.Mesh(pillarBaseGeo, carvedStoneMat);
    baseMesh.position.y = 0.2;
    pillarGroup.add(baseMesh);

    const shaftMesh = new THREE.Mesh(pillarShaftGeo, darkStoneMat);
    shaftMesh.position.y = 1.6;
    shaftMesh.castShadow = enableShadows;
    pillarGroup.add(shaftMesh);

    const capMesh = new THREE.Mesh(pillarCapGeo, goldTrimMat);
    capMesh.position.y = 2.95;
    pillarGroup.add(capMesh);

    const flameMesh = new THREE.Mesh(pillarFlameGeo, phosphorGreenMat);
    flameMesh.position.y = 3.45;
    pillarGroup.add(flameMesh);

    pillarGroup.add(createContactShadow(0.95, 0.02));
    islandGroup.add(pillarGroup);
  }

  scene.add(islandGroup);

  // ==========================================================================
  // 2. CENTRAL GLOWING PORTAL + EARNED RELIC CRYSTALS RING
  // ==========================================================================
  const portalGroup = new THREE.Group();
  portalGroup.position.set(0, 0, 0);

  const daisStep1 = new THREE.Mesh(
    new THREE.CylinderGeometry(2.8, 3.1, 0.28, 8),
    carvedStoneMat
  );
  daisStep1.position.y = 0.14;
  daisStep1.receiveShadow = enableShadows;
  portalGroup.add(daisStep1);

  const daisStep2 = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.5, 0.26, 8),
    darkStoneMat
  );
  daisStep2.position.y = 0.41;
  portalGroup.add(daisStep2);

  const portalJambGeo = new THREE.BoxGeometry(0.65, 3.4, 0.65);
  const leftJamb = new THREE.Mesh(portalJambGeo, carvedStoneMat);
  leftJamb.position.set(-1.75, 2.1, 0);
  leftJamb.castShadow = enableShadows;
  portalGroup.add(leftJamb);

  const rightJamb = new THREE.Mesh(portalJambGeo, carvedStoneMat);
  rightJamb.position.set(1.75, 2.1, 0);
  rightJamb.castShadow = enableShadows;
  portalGroup.add(rightJamb);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.55, 0.8), darkStoneMat);
  lintel.position.set(0, 3.95, 0);
  portalGroup.add(lintel);

  const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), goldTrimMat);
  keystone.position.set(0, 4.35, 0);
  portalGroup.add(keystone);

  const portalRingOuter = new THREE.Mesh(
    new THREE.TorusGeometry(1.42, 0.11, isHighTier ? 10 : 8, isHighTier ? 24 : 18),
    goldTrimMat
  );
  portalRingOuter.position.set(0, 2.25, 0);
  portalGroup.add(portalRingOuter);

  const portalRingInner = new THREE.Mesh(
    new THREE.TorusGeometry(1.16, 0.06, isHighTier ? 8 : 6, isHighTier ? 20 : 16),
    cyanGlowMat
  );
  portalRingInner.position.set(0, 2.25, 0);
  portalGroup.add(portalRingInner);

  const portalVortexParams = {
    color: DUNGEON_3D_PALETTE.phosphorGreen,
    emissive: DUNGEON_3D_PALETTE.phosphorGreen,
    emissiveIntensity: 0.65,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  };
  const portalVortexMat: THREE.MeshStandardMaterial = isHighTier
    ? new THREE.MeshPhysicalMaterial(portalVortexParams)
    : new THREE.MeshStandardMaterial(portalVortexParams);

  const portalVortex = new THREE.Mesh(
    new THREE.CircleGeometry(1.12, isHighTier ? 24 : 18),
    portalVortexMat
  );
  portalVortex.position.set(0, 2.25, 0);
  portalVortex.renderOrder = 2;
  portalGroup.add(portalVortex);

  portalGroup.add(createContactShadow(3.15, 0.02));
  attachRaycastProxy(portalGroup, 'portal', [4.4, 4.6, 2.2], 2.3, 1);
  scene.add(portalGroup);

  // Earned Relics Floating Crystals Orbiting Central Altar (shared 4-color material palette!)
  const relicOrbitGroup = new THREE.Group();
  relicOrbitGroup.position.set(0, 0, 0);
  const relicCrystals: RelicCrystalHandle[] = [];
  const relicGeo = new THREE.OctahedronGeometry(0.2, 0);
  const relicRingGeo = new THREE.TorusGeometry(0.28, 0.025, 6, 14);

  const relicMaterialPalette = new Map<number, THREE.MeshStandardMaterial>();
  for (const hex of [
    DUNGEON_3D_PALETTE.gold,
    DUNGEON_3D_PALETTE.phosphorGreen,
    DUNGEON_3D_PALETTE.cyan,
    DUNGEON_3D_PALETTE.purple,
  ]) {
    relicMaterialPalette.set(
      hex,
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 1.05,
        roughness: 0.18,
        metalness: 0.45,
      })
    );
  }
  const initialRelicMat = relicMaterialPalette.get(DUNGEON_3D_PALETTE.gold)!;

  for (let i = 0; i < MAX_RELIC_CRYSTALS; i++) {
    const rGroup = new THREE.Group();
    rGroup.visible = false;

    const crystalMesh = new THREE.Mesh(relicGeo, initialRelicMat);
    crystalMesh.scale.set(0.85, 1.45, 0.85);
    rGroup.add(crystalMesh);

    const ringMesh = new THREE.Mesh(relicRingGeo, goldTrimMat);
    ringMesh.rotation.x = Math.PI / 2.6;
    rGroup.add(ringMesh);

    relicOrbitGroup.add(rGroup);
    relicCrystals.push({
      group: rGroup,
      crystalMesh,
      crystalMat: initialRelicMat,
      angle: (i / MAX_RELIC_CRYSTALS) * Math.PI * 2,
      radius: 3.45,
      baseY: 1.75 + (i % 3) * 0.35,
      phase: i * 0.65,
    });
  }
  scene.add(relicOrbitGroup);

  // ==========================================================================
  // 3. WEST MONUMENT: NEURAL NETWORK 3D SCULPTURE (Input -> Hidden -> Output)
  // ==========================================================================
  const neuralGroup = new THREE.Group();
  neuralGroup.position.set(-4.5, 0, 0.8);

  const nnPedestal = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.45, 2.6),
    carvedStoneMat
  );
  nnPedestal.position.y = 0.225;
  neuralGroup.add(nnPedestal);

  const nnTrim = new THREE.Mesh(
    new THREE.BoxGeometry(3.3, 0.08, 2.7),
    goldTrimMat
  );
  nnTrim.position.y = 0.47;
  neuralGroup.add(nnTrim);

  const layerConfigs: { x: number; ys: number[]; mat: THREE.Material }[] = [
    { x: -1.1, ys: [1.1, 1.85, 2.6], mat: cyanGlowMat },
    { x: 0.0, ys: [0.95, 1.55, 2.15, 2.75], mat: goldTrimMat },
    { x: 1.1, ys: [1.35, 2.25], mat: phosphorGreenMat },
  ];

  const layerPositions: THREE.Vector3[][] = [];
  const nodeGeo = new THREE.IcosahedronGeometry(0.2, isHighTier ? 1 : 0);

  for (const layer of layerConfigs) {
    const pts: THREE.Vector3[] = [];
    for (const yVal of layer.ys) {
      const pos = new THREE.Vector3(layer.x, yVal, 0);
      pts.push(pos);
      const nodeMesh = new THREE.Mesh(nodeGeo, layer.mat);
      nodeMesh.position.copy(pos);
      neuralGroup.add(nodeMesh);
    }
    layerPositions.push(pts);
  }

  const linePoints: THREE.Vector3[] = [];
  const neuralPulseSpheres: AnimatedDungeonHandles['neuralPulseSpheres'] = [];
  const pulseGeo = new THREE.SphereGeometry(0.075, isHighTier ? 8 : 6, isHighTier ? 8 : 6);

  for (let l = 0; l < layerPositions.length - 1; l++) {
    const fromLayer = layerPositions[l];
    const toLayer = layerPositions[l + 1];
    fromLayer.forEach((startPos, i) => {
      toLayer.forEach((endPos, j) => {
        linePoints.push(startPos, endPos);
        if ((i + j) % 2 === 0) {
          const pulseMesh = new THREE.Mesh(pulseGeo, phosphorGreenMat);
          pulseMesh.position.copy(startPos);
          neuralGroup.add(pulseMesh);
          neuralPulseSpheres.push({
            mesh: pulseMesh,
            start: startPos.clone(),
            end: endPos.clone(),
            speed: 0.65 + ((i * 3 + j) % 4) * 0.15,
            phase: (i * 0.27 + j * 0.41) % 1,
          });
        }
      });
    });
  }

  const synapseGeo = new THREE.BufferGeometry().setFromPoints(linePoints);
  const neuralSynapseMat = new THREE.LineBasicMaterial({
    color: DUNGEON_3D_PALETTE.cyan,
    transparent: true,
    opacity: 0.55,
  });
  const synapseLines = new THREE.LineSegments(synapseGeo, neuralSynapseMat);
  neuralGroup.add(synapseLines);

  neuralGroup.add(createContactShadow(2.1, 0.02));
  attachRaycastProxy(neuralGroup, 'neural', [3.4, 3.2, 2.6], 1.6, 3);
  scene.add(neuralGroup);

  // ==========================================================================
  // 4. EAST MONUMENT: MACHINE LEARNING DATA CLUSTERS & DECISION BOUNDARY
  // ==========================================================================
  const mlGroup = new THREE.Group();
  mlGroup.position.set(4.5, 0, 0.8);

  const mlTableBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.8, 0.5, 8),
    carvedStoneMat
  );
  mlTableBase.position.y = 0.25;
  mlGroup.add(mlTableBase);

  const mlTableRim = new THREE.Mesh(
    new THREE.TorusGeometry(1.52, 0.07, 8, 16),
    goldTrimMat
  );
  mlTableRim.rotateX(Math.PI / 2);
  mlTableRim.position.y = 0.52;
  mlGroup.add(mlTableRim);

  const clusterPointsGroup = new THREE.Group();
  clusterPointsGroup.position.set(0, 1.75, 0);

  const classAGeo = new THREE.OctahedronGeometry(0.16, 0);
  const classAOffsets: [number, number, number][] = [
    [-0.75, -0.35, 0.3],
    [-0.55, 0.15, -0.35],
    [-0.9, 0.25, 0.15],
    [-0.4, -0.45, -0.2],
    [-0.68, -0.1, 0.55],
    [-0.35, 0.4, 0.25],
  ];
  for (const [ox, oy, oz] of classAOffsets) {
    const m = new THREE.Mesh(classAGeo, phosphorGreenMat);
    m.position.set(ox, oy, oz);
    clusterPointsGroup.add(m);
  }

  const classBGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  const classBOffsets: [number, number, number][] = [
    [0.75, 0.35, -0.25],
    [0.55, -0.15, 0.4],
    [0.9, -0.2, -0.15],
    [0.42, 0.48, 0.2],
    [0.68, 0.1, -0.5],
    [0.38, -0.42, -0.3],
  ];
  for (const [ox, oy, oz] of classBOffsets) {
    const m = new THREE.Mesh(classBGeo, goldTrimMat);
    m.position.set(ox, oy, oz);
    clusterPointsGroup.add(m);
  }

  const decisionPlaneParams = {
    color: DUNGEON_3D_PALETTE.cyan,
    emissive: DUNGEON_3D_PALETTE.cyan,
    emissiveIntensity: 0.4,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  };
  const decisionPlaneMat: THREE.MeshStandardMaterial = isHighTier
    ? new THREE.MeshPhysicalMaterial(decisionPlaneParams)
    : new THREE.MeshStandardMaterial(decisionPlaneParams);

  const decisionPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.6),
    decisionPlaneMat
  );
  decisionPlane.rotation.set(0.2, Math.PI / 3.2, 0.35);
  decisionPlane.renderOrder = 3;
  clusterPointsGroup.add(decisionPlane);

  mlGroup.add(clusterPointsGroup);
  mlGroup.add(createContactShadow(2.0, 0.02));
  attachRaycastProxy(mlGroup, 'clusters', [3.2, 3.2, 3.0], 1.6, 2);
  scene.add(mlGroup);

  // ==========================================================================
  // 5. NORTH MONUMENT: DEEP LEARNING MULTI-LAYER TENSOR & ATTENTION TOWER
  // ==========================================================================
  const dlGroup = new THREE.Group();
  dlGroup.position.set(0, 0, -4.4);

  const dlPedestal = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.45, 2.2),
    carvedStoneMat
  );
  dlPedestal.position.y = 0.225;
  dlGroup.add(dlPedestal);

  const dlLayerSlabs: THREE.Mesh[] = [];
  const dlSlabGlowMats: THREE.MeshStandardMaterial[] = [];
  const slabSizes: [number, number, number][] = [
    [2.2, 0.24, 1.6],
    [1.85, 0.24, 1.35],
    [1.5, 0.24, 1.1],
    [1.15, 0.24, 0.85],
  ];
  const slabColors = [
    DUNGEON_3D_PALETTE.stoneLight,
    DUNGEON_3D_PALETTE.cyan,
    DUNGEON_3D_PALETTE.gold,
    DUNGEON_3D_PALETTE.phosphorGreen,
  ];

  slabSizes.forEach(([w, h, d], idx) => {
    const slabMat = new THREE.MeshStandardMaterial({
      color: slabColors[idx],
      emissive: slabColors[idx],
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.35,
    });
    dlSlabGlowMats.push(slabMat);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), slabMat);
    slab.position.set(0, 0.85 + idx * 0.62, 0);
    slab.castShadow = enableShadows;
    dlGroup.add(slab);
    dlLayerSlabs.push(slab);
  });

  const skipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.1, 0.85, 0),
    new THREE.Vector3(-1.55, 1.78, 0),
    new THREE.Vector3(-0.6, 2.71, 0),
  ]);
  const skipTube = new THREE.Mesh(
    new THREE.TubeGeometry(skipCurve, isHighTier ? 20 : 12, 0.06, isHighTier ? 8 : 6, false),
    goldTrimMat
  );
  dlGroup.add(skipTube);

  const dlCrownPrism = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    dlCrownMat
  );
  dlCrownPrism.position.set(0, 3.55, 0);
  dlGroup.add(dlCrownPrism);

  dlGroup.add(createContactShadow(1.95, 0.02));
  attachRaycastProxy(dlGroup, 'deeplearning', [3.2, 4.0, 2.6], 2.0, 4);
  scene.add(dlGroup);

  // ==========================================================================
  // 6. 7 INTERACTIVE FLOOR PROGRESS BEACONS (FLOORS 1–6 + OPTIONAL DLC FLOOR 7)
  // ==========================================================================
  const floorBeacons: FloorBeaconHandle[] = [];
  const beaconPlinthGeo = new THREE.CylinderGeometry(0.55, 0.72, 0.36, 6);
  const beaconColumnGeo = new THREE.CylinderGeometry(0.28, 0.4, 1.15, 6);
  const beaconCrystalGeo = new THREE.OctahedronGeometry(0.32, 0);
  const beaconHaloGeo = new THREE.TorusGeometry(0.48, 0.045, 6, isHighTier ? 18 : 14);
  const beaconBeamGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.2, 8, 1, true);
  const beaconCrownGeo = new THREE.OctahedronGeometry(0.16, 0);
  const activeRingGeo = new THREE.RingGeometry(0.76, 0.96, isHighTier ? 18 : 14);
  activeRingGeo.rotateX(-Math.PI / 2);

  for (const cfg of DUNGEON_3D_FLOOR_BEACONS) {
    const bGroup = new THREE.Group();
    bGroup.position.set(cfg.position[0], 0, cfg.position[1]);

    const plinth = new THREE.Mesh(beaconPlinthGeo, carvedStoneMat);
    plinth.position.y = 0.18;
    bGroup.add(plinth);

    const column = new THREE.Mesh(beaconColumnGeo, darkStoneMat);
    column.position.y = 0.92;
    column.castShadow = enableShadows;
    bGroup.add(column);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: DUNGEON_3D_PALETTE.stoneLight,
      emissive: cfg.accentHex,
      emissiveIntensity: 0.2,
      roughness: 0.22,
      metalness: 0.4,
    });
    const baseCrystalY = cfg.isOptional ? 2.2 : 1.98;
    const crystalMesh = new THREE.Mesh(beaconCrystalGeo, crystalMat);
    crystalMesh.scale.set(0.95, 1.45, 0.95);
    crystalMesh.position.y = baseCrystalY;
    bGroup.add(crystalMesh);

    const haloMat = new THREE.MeshStandardMaterial({
      color: cfg.accentHex,
      emissive: cfg.accentHex,
      emissiveIntensity: 0.3,
      roughness: 0.25,
      metalness: 0.5,
    });
    const haloMesh = new THREE.Mesh(beaconHaloGeo, haloMat);
    haloMesh.position.y = baseCrystalY;
    haloMesh.rotation.x = Math.PI / 2.4;
    bGroup.add(haloMesh);

    const beamMat = new THREE.MeshBasicMaterial({
      color: cfg.accentHex,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beamMesh = new THREE.Mesh(beaconBeamGeo, beamMat);
    beamMesh.position.y = 1.6;
    beamMesh.visible = false;
    beamMesh.renderOrder = 1;
    bGroup.add(beamMesh);

    const crownMesh = new THREE.Mesh(beaconCrownGeo, goldTrimMat);
    crownMesh.position.y = baseCrystalY + 0.78;
    crownMesh.visible = false;
    bGroup.add(crownMesh);

    const activeRingMat = new THREE.MeshBasicMaterial({
      color: cfg.accentHex,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const activeRingMesh = new THREE.Mesh(activeRingGeo, activeRingMat);
    activeRingMesh.position.y = 0.04;
    activeRingMesh.visible = false;
    bGroup.add(activeRingMesh);

    bGroup.add(createContactShadow(0.85, 0.02));
    attachRaycastProxy(bGroup, cfg.zoneId, [1.5, 3.2, 1.5], 1.6, cfg.floorId);
    scene.add(bGroup);

    floorBeacons.push({
      floorId: cfg.floorId,
      accentHex: cfg.accentHex,
      group: bGroup,
      crystalMesh,
      crystalMat,
      haloMesh,
      haloMat,
      beamMesh,
      beamMat,
      crownMesh,
      activeRingMesh,
      activeRingMat,
      baseCrystalY,
      isCleared: false,
      isActive: false,
      completionRatio: 0,
    });
  }

  // ==========================================================================
  // 7. FLOATING RUNE CRYSTALS & STONES AROUND THE ISLAND PERIMETER (SHARED GEOS)
  // ==========================================================================
  const floatingCrystals: AnimatedDungeonHandles['floatingCrystals'] = [];
  const floatingCrystalGeo = new THREE.OctahedronGeometry(0.36, 0);
  const floatingRingGeo = new THREE.TorusGeometry(0.52, 0.04, 6, isHighTier ? 16 : 12);

  const crystalPositions: [number, number, number, boolean][] = [
    [-7.4, 2.3, -3.6, true],
    [7.4, 2.5, -3.4, false],
    [-6.9, 2.0, 4.4, false],
    [7.0, 2.4, 4.2, true],
  ];

  for (let i = 0; i < crystalPositions.length; i++) {
    const [fx, fy, fz, isGold] = crystalPositions[i];
    const cGroup = new THREE.Group();
    cGroup.position.set(fx, fy, fz);

    const coreCrystal = new THREE.Mesh(
      floatingCrystalGeo,
      isGold ? goldTrimMat : cyanGlowMat
    );
    coreCrystal.scale.set(1, 1.6, 1);
    cGroup.add(coreCrystal);

    const ring = new THREE.Mesh(floatingRingGeo, darkStoneMat);
    ring.rotation.x = Math.PI / 3;
    cGroup.add(ring);

    scene.add(cGroup);
    floatingCrystals.push({
      group: cGroup,
      baseY: fy,
      speed: 1.1 + i * 0.2,
      phase: i * 1.3,
    });
  }

  return {
    portalRingOuter,
    portalRingInner,
    portalVortex,
    portalVortexMat,
    neuralPulseSpheres,
    neuralSynapseMat,
    clusterPointsGroup,
    decisionPlane,
    decisionPlaneMat,
    dlCrownPrism,
    dlCrownMat,
    dlLayerSlabs,
    dlSlabGlowMats,
    floatingCrystals,
    floorBeacons,
    relicOrbitGroup,
    relicCrystals,
    relicMaterialPalette,
    interactables,
  };
}
