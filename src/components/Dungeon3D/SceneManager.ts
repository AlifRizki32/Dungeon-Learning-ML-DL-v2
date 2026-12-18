import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  DUNGEON_3D_PALETTE,
  DUNGEON_3D_ZONES,
  FLOOR_BEACON_BY_ID,
  resolveDungeon3DTier,
} from './sceneConfig';
import type {
  Dungeon3DRenderTier,
  Dungeon3DZoneId,
  DungeonProgressSnapshot,
} from './sceneConfig';
import {
  applyProgressToScene,
  buildDungeonSceneObjects,
} from './SceneObjects';
import { createDungeonParticleSystem } from './ParticleSystem';

export interface DungeonSceneManagerOptions {
  container: HTMLElement;
  initialZone?: Dungeon3DZoneId;
  initialProgress?: DungeonProgressSnapshot;
  reduceMotion?: boolean;
  tier?: Dungeon3DRenderTier;
  onSelectZone?: (zoneId: Dungeon3DZoneId) => void;
  onHoverZone?: (zoneId: Dungeon3DZoneId | null) => void;
  onSelectFloor?: (floorId: number, fromBeacon: boolean) => void;
  onHoverFloor?: (floorId: number | null) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export interface DungeonSceneController {
  focusZone: (zoneId: Dungeon3DZoneId) => void;
  focusFloor: (floorId: number) => void;
  resetCamera: () => void;
  setAutoRotate: (enabled: boolean) => void;
  setReduceMotion: (reduce: boolean) => void;
  updateProgress: (progress: DungeonProgressSnapshot) => void;
  requestRender: () => void;
  dispose: () => void;
}

const _pointer = new THREE.Vector2();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

export function createDungeonSceneManager(
  options: DungeonSceneManagerOptions
): DungeonSceneController {
  const {
    container,
    onSelectZone,
    onHoverZone,
    onSelectFloor,
    onHoverFloor,
    onContextLost,
    onContextRestored,
  } = options;

  const tier: Dungeon3DRenderTier = options.tier ?? resolveDungeon3DTier('auto');
  const isHighTier = tier === 'high';
  const isSoftware = tier === 'software';

  let reduceMotion = Boolean(options.reduceMotion);
  let autoRotate = !reduceMotion && !isSoftware;

  // Clean FPS caps: 60fps native on 'high', 30fps on 'low', 18fps on 'software'
  const targetFps = isSoftware ? 18 : tier === 'low' ? 30 : 60;
  const minFrameMs = isHighTier ? 0 : 1000 / targetFps;

  const width = Math.max(container.clientWidth || window.innerWidth, 320);
  const height = Math.max(container.clientHeight || window.innerHeight, 320);

  // 1. Scene & Atmospheric Fog
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(DUNGEON_3D_PALETTE.bgAbyss);
  scene.fog = new THREE.FogExp2(DUNGEON_3D_PALETTE.bgAbyss, 0.025);

  // 2. Camera
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 120);
  const initialZoneInfo = DUNGEON_3D_ZONES[options.initialZone || 'overview'];
  camera.position.set(...initialZoneInfo.cameraPosition);

  // 3. Tier-Budgeted WebGLRenderer
  const renderer = new THREE.WebGLRenderer({
    antialias: isHighTier,
    powerPreference: isHighTier ? 'high-performance' : 'default',
  });
  const maxDpr = isHighTier ? 1.5 : 1.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = isHighTier ? 1.15 : 1.24;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isSoftware;
  renderer.shadowMap.type = isHighTier ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

  container.innerHTML = '';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  // 4. Environment IBL — skipped on 'low' & 'software' to avoid synchronous cube-map compile stalls
  let envRT: THREE.WebGLRenderTarget | null = null;
  if (isHighTier) {
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();
  }

  // 5. Three-Point Warm/Cool Dungeon Lighting Rig (boosted hemisphere/rim when IBL skipped)
  const hemiLight = new THREE.HemisphereLight(
    DUNGEON_3D_PALETTE.cyan,
    DUNGEON_3D_PALETTE.bgDungeon,
    isHighTier ? 0.75 : 1.2
  );
  hemiLight.position.set(0, 18, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffdfa0, isHighTier ? 2.2 : 2.35);
  keyLight.position.set(9, 15, 10);
  keyLight.castShadow = !isSoftware;
  if (!isSoftware) {
    const shadowSize = isHighTier ? 1024 : 512;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;
    const d = 10;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(
    DUNGEON_3D_PALETTE.purple,
    isHighTier ? 1.1 : 1.35
  );
  rimLight.position.set(-10, 8, -10);
  scene.add(rimLight);

  const portalPointLight = new THREE.PointLight(
    DUNGEON_3D_PALETTE.phosphorGreen,
    2.6,
    12,
    1.6
  );
  portalPointLight.position.set(0, 2.4, 0.6);
  scene.add(portalPointLight);

  // Secondary point lights are reserved for high-tier hardware GPUs
  if (isHighTier) {
    const neuralPointLight = new THREE.PointLight(
      DUNGEON_3D_PALETTE.cyan,
      1.6,
      8,
      1.8
    );
    neuralPointLight.position.set(-4.5, 2.4, 1.2);
    scene.add(neuralPointLight);

    const dlPointLight = new THREE.PointLight(
      DUNGEON_3D_PALETTE.bossRed,
      1.7,
      8,
      1.8
    );
    dlPointLight.position.set(0, 3.8, -4.0);
    scene.add(dlPointLight);
  }

  // 6. Build Composite 3D Dungeon Objects & Tier-Budgeted Instanced Particle System
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const handles = buildDungeonSceneObjects(scene, maxAniso, tier);

  const getDesiredParticleCount = (): number => {
    if (isSoftware) return 0;
    return tier === 'low' ? 20 : 40;
  };

  let lastProgress: DungeonProgressSnapshot | undefined = options.initialProgress;
  let particles = createDungeonParticleSystem(
    scene,
    reduceMotion ? 0 : getDesiredParticleCount()
  );

  const applyProgress = (progress: DungeonProgressSnapshot) => {
    lastProgress = progress;
    applyProgressToScene(handles, progress);
    particles.setIntensity(progress.overallRatio);
    portalPointLight.intensity = 2.4 + progress.overallRatio * 1.4;
    portalPointLight.color.setHex(
      progress.overallRatio >= 0.8
        ? DUNGEON_3D_PALETTE.gold
        : DUNGEON_3D_PALETTE.phosphorGreen
    );
  };

  if (options.initialProgress) {
    applyProgress(options.initialProgress);
  }

  // 7. OrbitControls
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...initialZoneInfo.cameraTarget);
  controls.enableDamping = !reduceMotion && !isSoftware;
  controls.dampingFactor = 0.06;
  controls.minDistance = 4.5;
  controls.maxDistance = 26;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.minPolarAngle = 0.15;
  controls.autoRotate = autoRotate && !reduceMotion;
  controls.autoRotateSpeed = 0.55;
  controls.update();

  // Camera transition state
  let isTransitioningCamera = false;
  _targetCamPos.set(...initialZoneInfo.cameraPosition);
  _targetLookAt.set(...initialZoneInfo.cameraTarget);

  // 8. On-Demand Rendering (reduceMotion === true) + Clean FPS-Capped Animation Loop
  const gl = renderer.getContext() as WebGL2RenderingContext | WebGLRenderingContext;
  let disposed = false;
  let contextLost = false;
  let rafId = 0;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let onDemandPending = false;
  let animLoopRunning = false;
  let lastRenderMs = -1;
  let prevAnimSec = performance.now() * 0.001;
  let elapsed = 0;

  const stopScheduledWork = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    onDemandPending = false;
    animLoopRunning = false;
  };

  /**
   * Renders exactly ONE frame on the next animation frame and stops completely.
   * Used in reduceMotion mode so idle CPU & GPU usage is strictly 0%.
   */
  const requestRender = () => {
    if (disposed || contextLost) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!reduceMotion && animLoopRunning) return;
    if (onDemandPending) return;

    onDemandPending = true;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      onDemandPending = false;
      if (disposed || contextLost) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      renderer.render(scene, camera);
    });
  };

  const onUserControlStart = () => {
    isTransitioningCamera = false;
  };

  const onControlsChange = () => {
    if (reduceMotion) {
      requestRender();
    }
  };

  controls.addEventListener('start', onUserControlStart);
  controls.addEventListener('change', onControlsChange);

  const scheduleNextAnimFrame = (renderCostMs: number) => {
    if (disposed || contextLost || reduceMotion) {
      animLoopRunning = false;
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) {
      animLoopRunning = false;
      return;
    }

    if (isSoftware) {
      // Non-spinning adaptive sleep for software WebGL (~18fps) leaving >= 16ms UI headroom
      const delayMs = Math.max(16, Math.round(minFrameMs - renderCostMs));
      timerId = setTimeout(() => {
        timerId = null;
        if (disposed || contextLost || reduceMotion) {
          animLoopRunning = false;
          return;
        }
        if (typeof document !== 'undefined' && document.hidden) {
          animLoopRunning = false;
          return;
        }
        rafId = requestAnimationFrame(animTick);
      }, delayMs);
    } else {
      rafId = requestAnimationFrame(animTick);
    }
  };

  const animTick = (nowMs: number) => {
    rafId = 0;
    if (disposed || contextLost || reduceMotion) {
      animLoopRunning = false;
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) {
      animLoopRunning = false;
      return;
    }

    // Timestamp delta accumulator for clean 30fps ('low') / 18fps ('software') pacing
    if (minFrameMs > 0 && lastRenderMs >= 0) {
      const deltaMs = nowMs - lastRenderMs;
      if (deltaMs < minFrameMs - 0.75) {
        rafId = requestAnimationFrame(animTick);
        return;
      }
      lastRenderMs = nowMs - Math.min(deltaMs % minFrameMs, minFrameMs);
    } else {
      lastRenderMs = nowMs;
    }

    const frameStartMs = performance.now();
    const nowSec = nowMs * 0.001;
    const dt = Math.min(Math.max(nowSec - prevAnimSec, 0), 0.1);
    prevAnimSec = nowSec;
    elapsed += dt;

    // Smooth exponential camera damping when focusing a zone or floor beacon
    if (isTransitioningCamera) {
      const lambda = isSoftware ? 18 : 6.0;
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        _targetCamPos.x,
        lambda,
        dt
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        _targetCamPos.y,
        lambda,
        dt
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        _targetCamPos.z,
        lambda,
        dt
      );

      controls.target.x = THREE.MathUtils.damp(
        controls.target.x,
        _targetLookAt.x,
        lambda,
        dt
      );
      controls.target.y = THREE.MathUtils.damp(
        controls.target.y,
        _targetLookAt.y,
        lambda,
        dt
      );
      controls.target.z = THREE.MathUtils.damp(
        controls.target.z,
        _targetLookAt.z,
        lambda,
        dt
      );

      if (
        camera.position.distanceToSquared(_targetCamPos) < 0.008 &&
        controls.target.distanceToSquared(_targetLookAt) < 0.008
      ) {
        camera.position.copy(_targetCamPos);
        controls.target.copy(_targetLookAt);
        isTransitioningCamera = false;
      }
    }

    // Animate 3D monuments, floor beacons, and orbiting relics
    handles.portalRingOuter.rotation.z = elapsed * 0.45;
    handles.portalRingInner.rotation.z = -elapsed * 0.8;
    const vortexScale = 0.96 + Math.sin(elapsed * 2.4) * 0.05;
    handles.portalVortex.scale.set(vortexScale, vortexScale, 1);

    // Orbiting earned Relic crystals around Central Portal Altar
    handles.relicOrbitGroup.rotation.y = elapsed * 0.28;
    for (const relic of handles.relicCrystals) {
      if (!relic.group.visible) continue;
      relic.group.position.y =
        relic.baseY + Math.sin(elapsed * 1.8 + relic.phase) * 0.16;
      relic.crystalMesh.rotation.y = elapsed * 1.4 + relic.phase;
    }

    // 7 Floor Beacons gentle animation
    for (const beacon of handles.floorBeacons) {
      const phase = beacon.floorId * 0.9;
      const speed = beacon.isCleared ? 2.2 : 1.25;
      beacon.crystalMesh.position.y =
        beacon.baseCrystalY + Math.sin(elapsed * speed + phase) * 0.12;
      beacon.crystalMesh.rotation.y =
        elapsed * (beacon.isCleared ? 1.2 : 0.6) + phase;
      beacon.haloMesh.position.y = beacon.crystalMesh.position.y;
      beacon.haloMesh.rotation.z =
        elapsed * (beacon.isCleared ? 1.5 : 0.7) + phase;
      if (beacon.crownMesh.visible) {
        beacon.crownMesh.rotation.y = -elapsed * 1.6;
        beacon.crownMesh.position.y =
          beacon.baseCrystalY + 0.78 + Math.sin(elapsed * 2.6 + phase) * 0.08;
      }
      if (beacon.activeRingMesh.visible) {
        const pulse = 1.0 + Math.sin(elapsed * 3.2) * 0.08;
        beacon.activeRingMesh.scale.set(pulse, pulse, 1);
      }
    }

    // Neural network signal pulses along synapse lines
    for (const p of handles.neuralPulseSpheres) {
      const t = (elapsed * p.speed + p.phase) % 1;
      p.mesh.position.lerpVectors(p.start, p.end, t);
    }

    // ML data cluster gentle rotation & decision plane shimmer
    handles.clusterPointsGroup.rotation.y = Math.sin(elapsed * 0.5) * 0.28;
    handles.decisionPlane.position.y = Math.sin(elapsed * 1.6) * 0.06;

    // DL crown prism rotation & slab hover wave
    handles.dlCrownPrism.rotation.y = elapsed * 0.9;
    handles.dlCrownPrism.position.y = 3.55 + Math.sin(elapsed * 2.1) * 0.1;
    handles.dlLayerSlabs.forEach((slab, idx) => {
      slab.rotation.y = Math.sin(elapsed * 0.7 + idx * 0.6) * 0.08;
    });

    // Floating perimeter rune crystals
    for (const fc of handles.floatingCrystals) {
      fc.group.position.y =
        fc.baseY + Math.sin(elapsed * fc.speed + fc.phase) * 0.25;
      fc.group.rotation.y = elapsed * 0.55 + fc.phase;
    }

    particles.update(elapsed, false);

    controls.autoRotate = autoRotate && !isTransitioningCamera;
    controls.update();
    renderer.render(scene, camera);

    const renderCostMs = performance.now() - frameStartMs;
    scheduleNextAnimFrame(renderCostMs);
  };

  const startActiveMode = () => {
    if (disposed || contextLost) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    if (reduceMotion) {
      stopScheduledWork();
      requestRender();
      return;
    }

    if (animLoopRunning) return;
    stopScheduledWork();
    animLoopRunning = true;
    lastRenderMs = -1;
    prevAnimSec = performance.now() * 0.001;
    rafId = requestAnimationFrame(animTick);
  };

  // 9. Raycasting for Interactive Learning Monuments & 7 Floor Beacons (Layer 1)
  const raycaster = new THREE.Raycaster();
  raycaster.layers.set(1);

  let pointerDownX = 0;
  let pointerDownY = 0;
  let lastHoverCheck = 0;
  let currentHoveredZone: Dungeon3DZoneId | null = null;
  let currentHoveredFloor: number | null = null;

  const updatePointerCoords = (clientX: number, clientY: number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return true;
  };

  const handlePointerDown = (e: PointerEvent) => {
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
  };

  const handlePointerUp = (e: PointerEvent) => {
    const dx = e.clientX - pointerDownX;
    const dy = e.clientY - pointerDownY;
    // Ignore drag gestures
    if (dx * dx + dy * dy > 36) return;

    if (!updatePointerCoords(e.clientX, e.clientY)) return;
    raycaster.setFromCamera(_pointer, camera);
    const hits = raycaster.intersectObjects(handles.interactables, false);
    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const zoneId = hitObj.userData?.zoneId as Dungeon3DZoneId | undefined;
      const floorId = hitObj.userData?.floorId as number | undefined;

      // Distinguish Floor Beacon clicks (dedicated beacon pillars) from Monument clicks
      const isBeacon = Boolean(
        typeof floorId === 'number' &&
          handles.floorBeacons.some((b) => b.group === hitObj.parent)
      );

      if (isBeacon && typeof floorId === 'number') {
        focusFloor(floorId);
        if (zoneId && DUNGEON_3D_ZONES[zoneId]) {
          onSelectZone?.(zoneId);
        }
        onSelectFloor?.(floorId, true);
      } else if (zoneId && DUNGEON_3D_ZONES[zoneId]) {
        focusZone(zoneId);
        onSelectZone?.(zoneId);
        if (typeof floorId === 'number') {
          onSelectFloor?.(floorId, false);
        }
      }
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    const now = performance.now();
    if (now - lastHoverCheck < (isHighTier ? 50 : 85)) return;
    lastHoverCheck = now;

    if (!updatePointerCoords(e.clientX, e.clientY)) return;
    raycaster.setFromCamera(_pointer, camera);
    const hits = raycaster.intersectObjects(handles.interactables, false);
    const hitObj = hits.length > 0 ? hits[0].object : null;
    const hitZone = hitObj
      ? ((hitObj.userData?.zoneId as Dungeon3DZoneId | undefined) ?? null)
      : null;
    const hitFloor =
      hitObj && typeof hitObj.userData?.floorId === 'number'
        ? (hitObj.userData.floorId as number)
        : null;

    if (hitZone !== currentHoveredZone || hitFloor !== currentHoveredFloor) {
      currentHoveredZone = hitZone;
      currentHoveredFloor = hitFloor;
      renderer.domElement.style.cursor = hitZone || hitFloor ? 'pointer' : 'grab';
      onHoverZone?.(hitZone);
      onHoverFloor?.(hitFloor);
    }
  };

  renderer.domElement.addEventListener('pointerdown', handlePointerDown);
  renderer.domElement.addEventListener('pointerup', handlePointerUp);
  renderer.domElement.addEventListener('pointermove', handlePointerMove);

  // 10. Resize, Visibility & Context Loss Handling
  const handleResize = () => {
    if (disposed || contextLost) return;
    const newW = Math.max(container.clientWidth || window.innerWidth, 320);
    const newH = Math.max(container.clientHeight || window.innerHeight, 320);
    camera.aspect = newW / newH;
    camera.updateProjectionMatrix();
    renderer.setSize(newW, newH);
    if (reduceMotion) {
      requestRender();
    }
  };
  window.addEventListener('resize', handleResize);

  const handleVisibilityChange = () => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) {
      stopScheduledWork();
    } else if (!contextLost) {
      startActiveMode();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    stopScheduledWork();
    onContextLost?.();
  };

  const handleContextRestored = () => {
    contextLost = false;
    onContextRestored?.();
    if (!disposed && !(typeof document !== 'undefined' && document.hidden)) {
      startActiveMode();
    }
  };

  renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

  // Kick off initial render (on-demand single frame if reduceMotion, or FPS-capped loop)
  startActiveMode();

  // Controller API
  const moveCameraTo = (
    camPos: [number, number, number],
    targetPos: [number, number, number]
  ) => {
    _targetCamPos.set(...camPos);
    _targetLookAt.set(...targetPos);
    if (reduceMotion || isSoftware) {
      camera.position.copy(_targetCamPos);
      controls.target.copy(_targetLookAt);
      controls.update();
      isTransitioningCamera = false;
      requestRender();
    } else {
      isTransitioningCamera = true;
    }
  };

  const focusZone = (zoneId: Dungeon3DZoneId) => {
    const zone = DUNGEON_3D_ZONES[zoneId] || DUNGEON_3D_ZONES.overview;
    moveCameraTo(zone.cameraPosition, zone.cameraTarget);
  };

  const focusFloor = (floorId: number) => {
    const beacon = FLOOR_BEACON_BY_ID[floorId];
    if (beacon) {
      moveCameraTo(beacon.cameraPosition, beacon.cameraTarget);
    } else {
      focusZone('overview');
    }
  };

  const resetCamera = () => {
    focusZone('overview');
  };

  const setAutoRotate = (enabled: boolean) => {
    autoRotate = enabled;
    controls.autoRotate = autoRotate && !reduceMotion;
  };

  const setReduceMotion = (reduce: boolean) => {
    if (reduceMotion === reduce) return;
    reduceMotion = reduce;
    controls.enableDamping = !reduceMotion && !isSoftware;
    controls.autoRotate = autoRotate && !reduceMotion;

    if (reduceMotion) {
      // Immediately halt continuous animation loop & snap pending camera transition
      stopScheduledWork();
      if (isTransitioningCamera) {
        camera.position.copy(_targetCamPos);
        controls.target.copy(_targetLookAt);
        controls.update();
        isTransitioningCamera = false;
      }
      particles.setVisible(false);
      requestRender();
    } else {
      // Lazily allocate particles if they were skipped at mount while reduceMotion was true
      const targetCount = getDesiredParticleCount();
      if (particles.count === 0 && targetCount > 0) {
        particles = createDungeonParticleSystem(scene, targetCount);
        if (lastProgress) {
          particles.setIntensity(lastProgress.overallRatio);
        }
      } else {
        particles.setVisible(true);
      }
      startActiveMode();
    }
  };

  const updateProgress = (progress: DungeonProgressSnapshot) => {
    if (disposed) return;
    applyProgress(progress);
    if (reduceMotion) {
      requestRender();
    }
  };

  const dispose = () => {
    disposed = true;
    stopScheduledWork();

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    window.removeEventListener('resize', handleResize);
    controls.removeEventListener('start', onUserControlStart);
    controls.removeEventListener('change', onControlsChange);
    renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
    renderer.domElement.removeEventListener('pointerup', handlePointerUp);
    renderer.domElement.removeEventListener('pointermove', handlePointerMove);
    renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
    renderer.domElement.removeEventListener(
      'webglcontextrestored',
      handleContextRestored,
      false
    );

    particles.dispose();
    controls.dispose();
    envRT?.dispose();

    // Deduplicated teardown for shared geometries, materials, and textures
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        const materials = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        for (const m of materials) {
          if (disposedMats.has(m)) continue;
          disposedMats.add(m);
          const stdMat = m as THREE.MeshStandardMaterial;
          if (stdMat.map && !disposedTexs.has(stdMat.map)) {
            disposedTexs.add(stdMat.map);
            stdMat.map.dispose();
          }
          if (stdMat.bumpMap && !disposedTexs.has(stdMat.bumpMap)) {
            disposedTexs.add(stdMat.bumpMap);
            stdMat.bumpMap.dispose();
          }
          m.dispose();
        }
      }
    });

    // Also dispose any unused materials in the shared relic palette
    for (const mat of handles.relicMaterialPalette.values()) {
      if (!disposedMats.has(mat)) {
        disposedMats.add(mat);
        mat.dispose();
      }
    }

    renderer.dispose();
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore context loss errors during unmount
    }
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return {
    focusZone,
    focusFloor,
    resetCamera,
    setAutoRotate,
    setReduceMotion,
    updateProgress,
    requestRender,
    dispose,
  };
}
