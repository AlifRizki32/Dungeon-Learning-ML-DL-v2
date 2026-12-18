import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MUSIC_THEME_LIST,
  MUSIC_TRACKS,
  normalizeMusicThemeId,
  noteToFreq,
  resolveMusicThemeForState,
} from './musicTracks';
import {
  ChiptuneTrackSequencer,
  LOOKAHEAD_INTERVAL_MS,
  SCHEDULE_AHEAD_TIME_SEC,
  countTiedSteps,
} from './musicSequencer';
import {
  BackgroundMusicManager,
  MUSIC_THEME_META,
  MUSIC_THEME_META_LIST,
  clampVolume,
  isMusicEngineLoaded,
  previewMusicTrack,
  resetMusicEngineCacheForTest,
  stopMusicPreview,
} from './musicManager';
import {
  DUNGEON_3D_FLOOR_BEACONS,
  DUNGEON_3D_ZONES,
  computeDungeonProgressSnapshot,
  detectSoftwareWebGL,
  getDefaultZoneForFloor,
  getWebGLCapability,
  isWebGLAvailable,
  resetWebGLCapabilityCache,
  resolveDungeon3DTier,
} from '../components/Dungeon3D/sceneConfig';
import { migrateStateToV3, useGameStore } from '../store/useGameStore';

class MockAudioParam {
  value = 1;
  setValueAtTime(v: number) {
    this.value = v;
  }
  linearRampToValueAtTime(v: number) {
    this.value = v;
  }
  exponentialRampToValueAtTime(v: number) {
    this.value = v;
  }
  cancelScheduledValues() {}
}

class MockNode {
  gain = new MockAudioParam();
  frequency = new MockAudioParam();
  Q = new MockAudioParam();
  type = 'sine';
  buffer: unknown = null;
  onended: (() => void) | null = null;
  connectedTo: MockNode[] = [];
  disconnectCalls = 0;

  connect(dest: MockNode) {
    this.connectedTo.push(dest);
  }
  disconnect() {
    this.disconnectCalls++;
  }
  start() {}
  stop() {}
}

function createMockAudioContextClass() {
  const stats = {
    audioCtxCreations: 0,
    filterCreations: 0,
    oscCreations: 0,
    bufferSourceCreations: 0,
    suspendCalls: 0,
    resumeCalls: 0,
    createdFilters: [] as MockNode[],
    createdSources: [] as MockNode[],
  };

  class MockAudioContext {
    state: 'running' | 'suspended' = 'running';
    currentTime = 0;
    sampleRate = 44100;
    destination = new MockNode();

    constructor() {
      stats.audioCtxCreations++;
    }
    createGain() {
      return new MockNode();
    }
    createOscillator() {
      stats.oscCreations++;
      const node = new MockNode();
      stats.createdSources.push(node);
      return node;
    }
    createBiquadFilter() {
      stats.filterCreations++;
      const node = new MockNode();
      stats.createdFilters.push(node);
      return node;
    }
    createBufferSource() {
      stats.bufferSourceCreations++;
      const node = new MockNode();
      stats.createdSources.push(node);
      return node;
    }
    createBuffer(_ch: number, len: number) {
      return {
        sampleRate: this.sampleRate,
        getChannelData: () => new Float32Array(len),
      };
    }
    async suspend() {
      stats.suspendCalls++;
      this.state = 'suspended';
    }
    async resume() {
      stats.resumeCalls++;
      this.state = 'running';
    }
  }

  return { MockAudioContext, stats };
}

test('noteToFreq converts scientific pitch notation accurately and handles rests/ties', () => {
  assert.equal(noteToFreq('A4'), 440);
  assert.equal(noteToFreq('A3'), 220);
  assert.equal(noteToFreq('A5'), 880);
  assert.ok(Math.abs((noteToFreq('C4') ?? 0) - 261.626) < 0.01);
  assert.ok(Math.abs((noteToFreq('F#4') ?? 0) - 369.994) < 0.01);
  assert.ok(Math.abs((noteToFreq('Bb3') ?? 0) - 233.082) < 0.01);

  assert.equal(noteToFreq(null), null);
  assert.equal(noteToFreq('-'), null);
  assert.equal(noteToFreq('~'), null);
  assert.equal(noteToFreq('invalid'), null);
});

test('countTiedSteps counts consecutive ~ tie tokens accurately', () => {
  const pattern = ['D5', '~', '~', 'A4', 'F4', '~', null, '-'];
  assert.equal(countTiedSteps(pattern, 0), 3);
  assert.equal(countTiedSteps(pattern, 3), 1);
  assert.equal(countTiedSteps(pattern, 4), 2);
});

test("All 7 RPG chiptune tracks have valid 16-bar (256-step) A-B-A'-C multi-channel arrangements and matching lightweight metadata", () => {
  assert.equal(MUSIC_THEME_LIST.length, 7);
  assert.equal(MUSIC_THEME_META_LIST.length, 7);

  const expectedIds = [
    'title',
    'dungeon_explore',
    'campfire_focus',
    'guild_hall',
    'boss_battle',
    'boss_victory',
    'master_tower',
  ] as const;

  const validPercussion = new Set(['kick', 'snare', 'hat', 'tom']);

  for (const id of expectedIds) {
    const track = MUSIC_TRACKS[id];
    const meta = MUSIC_THEME_META[id];
    assert.ok(track, `Track ${id} must exist`);
    assert.ok(meta, `Metadata for ${id} must exist`);

    // Verify lightweight MUSIC_THEME_META stays 100% synced with full track definition
    assert.equal(meta.id, track.id);
    assert.equal(meta.titleId, track.titleId);
    assert.equal(meta.subtitleId, track.subtitleId);
    assert.equal(meta.bpm, track.bpm);
    assert.equal(meta.stepsPerBeat, track.stepsPerBeat);

    assert.equal(track.lead.length, 256, `${id} lead should have 256 steps (16 bars)`);
    assert.equal(track.harmony.length, 256, `${id} harmony should have 256 steps (16 bars)`);
    assert.equal(track.bass.length, 256, `${id} bass should have 256 steps (16 bars)`);
    assert.equal(
      track.percussion.length,
      256,
      `${id} percussion should have 256 steps (16 bars)`
    );
    assert.ok(track.bpm >= 70 && track.bpm <= 180, `${id} BPM should be in RPG range`);

    // Verify valid MIDI/frequency range & zero orphaned '~' tie tokens on every pitched channel
    for (const [channelName, channel] of [
      ['lead', track.lead],
      ['harmony', track.harmony],
      ['bass', track.bass],
    ] as const) {
      let noteCount = 0;
      let hasActiveNote = false;
      for (let i = 0; i < channel.length; i++) {
        const token = channel[i];
        if (token === '~') {
          assert.ok(
            hasActiveNote,
            `Orphaned tie token "~" at step ${i} in ${id}.${channelName}`
          );
        } else if (token && token !== '-') {
          const freq = noteToFreq(token);
          assert.ok(
            freq !== null && freq > 20 && freq < 4000,
            `Invalid note token "${token}" at step ${i} in ${id}.${channelName}`
          );
          noteCount++;
          hasActiveNote = true;
        } else {
          hasActiveNote = false;
        }
      }
      assert.ok(
        noteCount >= 24,
        `Track ${id}.${channelName} must contain rich multi-bar musical notes`
      );
    }

    // Verify percussion tokens are valid
    for (let i = 0; i < track.percussion.length; i++) {
      const p = track.percussion[i];
      if (p !== null) {
        assert.ok(validPercussion.has(p), `Invalid percussion "${p}" at step ${i} in ${id}`);
      }
    }

    // Verify genuine A-B-A'-C melodic variation across the four 4-bar sections
    const sections = [0, 64, 128, 192].map((start) =>
      JSON.stringify(track.lead.slice(start, start + 64))
    );
    const uniqueSections = new Set(sections);
    assert.ok(
      uniqueSections.size >= 3,
      `Track ${id} should have varied A-B-A'-C 4-bar sections (found ${uniqueSections.size} unique)`
    );
  }

  // Verify campfire_focus gentle lo-fi tempo and boss_victory triumphant tempo
  assert.ok(
    MUSIC_TRACKS.campfire_focus.bpm >= 70 && MUSIC_TRACKS.campfire_focus.bpm <= 84,
    'campfire_focus should be calm ~76 BPM'
  );
  assert.ok(
    MUSIC_TRACKS.boss_victory.bpm >= 105 && MUSIC_TRACKS.boss_victory.bpm <= 130,
    'boss_victory should be an uplifting fanfare tempo'
  );

  // Alias normalization
  assert.equal(normalizeMusicThemeId('campfire_focus'), 'campfire_focus');
  assert.equal(normalizeMusicThemeId('boss_victory'), 'boss_victory');
  assert.equal(normalizeMusicThemeId('dungeon_map'), 'dungeon_explore');
  assert.equal(normalizeMusicThemeId('tower_summit'), 'master_tower');
  assert.equal(normalizeMusicThemeId('nonexistent'), null);
});

test('ChiptuneTrackSequencer allocates 4 persistent channel BiquadFilterNode buses (0 per-note filters), uses 75ms/0.22s mobile lookahead, and cleans up via onended', () => {
  assert.equal(LOOKAHEAD_INTERVAL_MS, 75);
  assert.equal(SCHEDULE_AHEAD_TIME_SEC, 0.22);

  const { MockAudioContext, stats } = createMockAudioContextClass();
  const ctx = new MockAudioContext();
  const master = ctx.createGain();

  const seq = new ChiptuneTrackSequencer(
    ctx as unknown as AudioContext,
    master as unknown as AudioNode,
    MUSIC_TRACKS.boss_battle,
    0
  );

  try {
    // Exactly 4 persistent channel filter buses (lead, harmony, bass, perc) created once
    assert.equal(
      stats.filterCreations,
      4,
      'Sequencer constructor should create exactly 4 persistent per-channel BiquadFilterNodes'
    );

    // Start sequencer and advance time across 2+ seconds (>20 dense 16th-note steps with lead/harmony/bass/snare/hat)
    seq.start(0.1);
    for (let stepTick = 0; stepTick < 25; stepTick++) {
      ctx.currentTime += 0.12;
      (seq as unknown as { scheduleAhead: () => void }).scheduleAhead();
    }

    assert.ok(
      stats.oscCreations >= 20,
      `Expected >= 20 scheduled oscillator notes, got ${stats.oscCreations}`
    );
    assert.ok(
      stats.bufferSourceCreations >= 4,
      `Expected >= 4 scheduled noise percussion hits (snare/hat), got ${stats.bufferSourceCreations}`
    );
    assert.equal(
      stats.filterCreations,
      4,
      'Zero additional BiquadFilterNodes may be allocated during note playback'
    );

    // Verify onended disconnect cleanup is attached to finished voices & does NOT disconnect shared filters
    let sourcesWithOnEnded = 0;
    for (const src of stats.createdSources) {
      if (typeof src.onended === 'function') {
        sourcesWithOnEnded++;
        src.onended();
        assert.ok(src.disconnectCalls >= 1, 'onended handler must disconnect finished source node');
      }
    }
    assert.ok(
      sourcesWithOnEnded >= 20,
      'Voices must attach onended cleanup handlers to prevent Web Audio node leaks'
    );
    for (const busFilter of stats.createdFilters) {
      assert.equal(
        busFilter.disconnectCalls,
        0,
        'Per-note onended cleanup must NEVER disconnect persistent channel filter buses'
      );
    }
  } finally {
    seq.disposeImmediate();
  }

  // Disposing the sequencer cleanly disconnects all 4 persistent channel filter buses
  for (const busFilter of stats.createdFilters) {
    assert.equal(
      busFilter.disconnectCalls,
      1,
      'disposeImmediate must disconnect every persistent channel filter bus'
    );
  }
});

test('resolveMusicThemeForState maps Camp/Review/Grimoire/Lesson, Boss Victory, Boss, Floors, and Tower accurately', () => {
  // 1. Title screen
  assert.equal(
    resolveMusicThemeForState({
      currentView: 'title',
      activeFloorId: 1,
      selectedBossFloorId: null,
    }),
    'title'
  );

  // 2. Camp, Daily Review, Grimoire -> campfire_focus (regardless of active floor)
  for (const floorId of [1, 2, 3, 4, 5, 6, 7]) {
    for (const calmView of ['camp', 'review', 'grimoire']) {
      assert.equal(
        resolveMusicThemeForState({
          currentView: calmView,
          activeFloorId: floorId,
          selectedBossFloorId: null,
        }),
        'campfire_focus',
        `${calmView} on floor ${floorId} should play campfire_focus`
      );
    }
  }

  // 3. Standalone lesson reading -> campfire_focus
  assert.equal(
    resolveMusicThemeForState({
      currentView: 'dungeon',
      activeFloorId: 2,
      selectedBossFloorId: null,
      scrollOnlyTopicId: 'topic-8',
    }),
    'campfire_focus'
  );

  // 4. Dungeon Map (Floors 1-4 & optional DLC Floor 7) -> dungeon_explore
  for (const floorId of [1, 2, 3, 4, 7]) {
    for (const view of ['dungeon', 'dashboard', 'inventory', 'settings']) {
      assert.equal(
        resolveMusicThemeForState({
          currentView: view,
          activeFloorId: floorId,
          selectedBossFloorId: null,
        }),
        'dungeon_explore'
      );
    }
  }

  // 5. Floor 5 Guild Hall -> guild_hall
  assert.equal(
    resolveMusicThemeForState({
      currentView: 'dungeon',
      activeFloorId: 5,
      selectedBossFloorId: null,
    }),
    'guild_hall'
  );

  // 6. Boss Battle active -> boss_battle; Boss defeated -> boss_victory
  for (const bossFloor of [1, 2, 3, 4, 5, 7]) {
    assert.equal(
      resolveMusicThemeForState({
        currentView: 'dungeon',
        activeFloorId: bossFloor,
        selectedBossFloorId: bossFloor,
        defeatedBosses: [],
      }),
      'boss_battle'
    );

    assert.equal(
      resolveMusicThemeForState({
        currentView: 'dungeon',
        activeFloorId: bossFloor,
        selectedBossFloorId: bossFloor,
        defeatedBosses: [`boss-${bossFloor}`],
      }),
      'boss_victory'
    );
  }

  assert.equal(
    resolveMusicThemeForState({
      currentView: 'dungeon',
      activeFloorId: 1,
      selectedBossFloorId: 1,
      isBossVictory: true,
    }),
    'boss_victory'
  );

  // 7. Menara Master (Floor 6 / tower view)
  assert.equal(
    resolveMusicThemeForState({
      currentView: 'tower',
      activeFloorId: 1,
      selectedBossFloorId: null,
    }),
    'master_tower'
  );
  assert.equal(
    resolveMusicThemeForState({
      currentView: 'dungeon',
      activeFloorId: 6,
      selectedBossFloorId: null,
    }),
    'master_tower'
  );
});

test('BackgroundMusicManager lazy-loads tracks only when enabled/previewed, avoids eager AudioContext, pauses/resumes on visibilitychange, and supports previewMusicTrack', async () => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;

  const winListeners = new Map<string, Set<EventListener>>();
  const docListeners = new Map<string, Set<EventListener>>();
  let hiddenFlag = false;
  const { MockAudioContext, stats } = createMockAudioContextClass();

  const mockWindow = {
    AudioContext: MockAudioContext,
    addEventListener(type: string, fn: EventListener) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: EventListener) {
      winListeners.get(type)?.delete(fn);
    },
  };

  const mockDocument = {
    get hidden() {
      return hiddenFlag;
    },
    addEventListener(type: string, fn: EventListener) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: EventListener) {
      docListeners.get(type)?.delete(fn);
    },
  };

  (globalThis as Record<string, unknown>).window = mockWindow;
  (globalThis as Record<string, unknown>).document = mockDocument;
  resetMusicEngineCacheForTest();

  const manager = new BackgroundMusicManager();
  try {
    // 1. Both pointerdown and keydown listeners attached initially; heavy engine NOT loaded
    assert.equal(manager.hasInteractionListenersAttached(), true);
    assert.equal(winListeners.get('pointerdown')?.size, 1);
    assert.equal(winListeners.get('keydown')?.size, 1);
    assert.equal(isMusicEngineLoaded(), false, 'Heavy track engine must NOT be loaded before music is enabled');

    // 2. Simulate first pointerdown while BOTH music and SFX are OFF
    manager.syncState({
      themeId: 'title',
      musicEnabled: false,
      sfxEnabled: false,
      musicVolume: 0.35,
    });
    for (const fn of Array.from(winListeners.get('pointerdown') || [])) {
      fn({} as Event);
    }

    // Listeners removed immediately, zero AudioContext, AND heavy tracks STILL unloaded!
    assert.equal(manager.hasInteractionListenersAttached(), false);
    assert.equal(winListeners.get('pointerdown')?.size ?? 0, 0);
    assert.equal(winListeners.get('keydown')?.size ?? 0, 0);
    assert.equal(
      stats.audioCtxCreations,
      0,
      'AudioContext must NOT be created when music & SFX are OFF'
    );
    assert.equal(
      isMusicEngineLoaded(),
      false,
      'musicTracks.ts must stay unloaded while musicEnabled is false'
    );
    // Lightweight snapshot metadata still resolves cleanly without loading musicTracks.ts
    assert.equal(manager.getSnapshot().currentTrack.titleId, 'Gerbang Katakomba Kuno');

    // 3. Enable music -> now AudioContext is lazily created and track engine dynamically loads
    manager.syncState({
      themeId: 'campfire_focus',
      musicEnabled: true,
      sfxEnabled: false,
      musicVolume: 0.4,
    });
    await manager.whenReady();

    assert.equal(
      isMusicEngineLoaded(),
      true,
      'musicTracks & musicSequencer should load dynamically once music turns ON'
    );
    assert.equal(
      stats.audioCtxCreations,
      1,
      'AudioContext should be created lazily when music turns ON'
    );
    assert.equal(manager.getSnapshot().isPlaying, true);
    assert.equal(manager.getSnapshot().currentThemeId, 'campfire_focus');
    assert.equal(stats.filterCreations, 4, 'Active sequencer should create 4 persistent channel filter buses');

    // 4. Browser tab becomes hidden -> pauses BGM & suspends AudioContext
    hiddenFlag = true;
    for (const fn of Array.from(docListeners.get('visibilitychange') || [])) {
      fn({} as Event);
    }
    assert.equal(stats.suspendCalls, 1, 'AudioContext should suspend when tab is hidden');
    assert.equal(manager.getSnapshot().isPlaying, false);
    assert.equal(manager.getSnapshot().isPausedByVisibility, true);

    // 5. Browser tab becomes visible again -> smoothly resumes BGM
    hiddenFlag = false;
    for (const fn of Array.from(docListeners.get('visibilitychange') || [])) {
      fn({} as Event);
    }
    assert.equal(stats.resumeCalls, 1, 'AudioContext should resume when tab becomes visible');
    assert.equal(manager.getSnapshot().isPlaying, true);
    assert.equal(manager.getSnapshot().isPausedByVisibility, false);

    // 6. Track preview helper (start, toggle off, invalid rejection) — synchronous once cached!
    assert.equal(manager.previewTrack('boss_victory', 0), true);
    assert.equal(manager.getSnapshot().previewThemeId, 'boss_victory');
    assert.equal(manager.getSnapshot().currentThemeId, 'boss_victory');
    // Calling again on the same track toggles preview OFF and returns to context track
    assert.equal(manager.previewTrack('boss_victory', 0), false);
    assert.equal(manager.getSnapshot().previewThemeId, null);
    assert.equal(manager.getSnapshot().currentThemeId, 'campfire_focus');
    assert.equal(manager.previewTrack('not_a_track', 0), false);

    // Verify top-level exported helpers work cleanly
    assert.equal(previewMusicTrack('campfire_focus', 0), true);
    stopMusicPreview();
    assert.equal(previewMusicTrack('invalid-id', 0), false);
  } finally {
    manager.dispose();
    stopMusicPreview();
    (globalThis as Record<string, unknown>).window = prevWindow;
    (globalThis as Record<string, unknown>).document = prevDocument;
  }
});

test('3D sceneConfig maps all 6 floors + DLC Floor 7, caches single WebGL probe, and resolves hardware tiers accurately', () => {
  assert.equal(DUNGEON_3D_FLOOR_BEACONS.length, 7);

  // Every floor 1..7 maps to a specific non-overview zone
  for (let floorId = 1; floorId <= 7; floorId++) {
    const zoneId = getDefaultZoneForFloor(floorId);
    assert.ok(DUNGEON_3D_ZONES[zoneId], `Floor ${floorId} should map to a valid 3D zone`);
    assert.notEqual(
      zoneId,
      'overview',
      `Floor ${floorId} should have a dedicated zone mapping`
    );
  }

  // Progress snapshot across core + Tower (canonical & legacy IDs) + DLC + relics
  const snap = computeDungeonProgressSnapshot({
    activeFloorId: 3,
    completedRooms: ['topic-1', 'topic-2', 'topic-29', 'topic-30'],
    defeatedBosses: ['boss-1'],
    relics: ['relic-boss-1', 'relic-boss-1', 'relic-tower-1'],
    completedTowerQuests: ['m1', 'master-2'],
    towerCompleted: ['tower-3'],
  });

  assert.equal(snap.floors.length, 7);
  assert.equal(snap.relicIds.length, 2); // deduplicated
  const f1 = snap.floors.find((f) => f.floorId === 1)!;
  const f3 = snap.floors.find((f) => f.floorId === 3)!;
  const f6 = snap.floors.find((f) => f.floorId === 6)!;
  const f7 = snap.floors.find((f) => f.floorId === 7)!;

  assert.equal(f1.completedCount, 2);
  assert.equal(f1.bossDefeated, true);
  assert.equal(f1.isCleared, true);
  assert.equal(f3.isActive, true);
  assert.equal(f6.completedCount, 3);
  assert.equal(f7.isOptional, true);
  assert.equal(f7.completedCount, 2);

  // Verify unified getWebGLCapability() creates AT MOST ONE probe canvas, releases via WEBGL_lose_context,
  // and caches the result across isWebGLAvailable() + detectSoftwareWebGL()
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;

  let canvasCreations = 0;
  let loseContextCalled = 0;
  let mockRendererName = 'ANGLE (Apple, Apple M2, OpenGL 4.1)';

  (globalThis as Record<string, unknown>).window = {
    WebGLRenderingContext: function MockWebGL() {},
    innerWidth: 1440,
  };
  (globalThis as Record<string, unknown>).document = {
    createElement: () => {
      canvasCreations++;
      return {
        getContext: (kind: string) =>
          kind === 'webgl2'
            ? {
                RENDERER: 0x1f01,
                getParameter: () => mockRendererName,
                getExtension: (name: string) => {
                  if (name === 'WEBGL_lose_context') {
                    return {
                      loseContext: () => {
                        loseContextCalled++;
                      },
                    };
                  }
                  if (name === 'WEBGL_debug_renderer_info') {
                    return { UNMASKED_RENDERER_WEBGL: 0x9246 };
                  }
                  return null;
                },
              }
            : null,
      };
    },
  };

  try {
    resetWebGLCapabilityCache();

    // Call all three entrypoints repeatedly — must probe strictly ONCE!
    const cap1 = getWebGLCapability();
    const cap2 = getWebGLCapability();
    assert.equal(cap1.supported, true);
    assert.equal(cap1.isSoftware, false);
    assert.equal(cap1.webgl2, true);
    assert.equal(cap1, cap2, 'Subsequent getWebGLCapability() calls must return cached object');
    assert.equal(isWebGLAvailable(), true);
    assert.equal(detectSoftwareWebGL(), false);
    assert.equal(
      canvasCreations,
      1,
      'Unified probe must allocate at most ONE canvas across repeated capability checks'
    );
    assert.equal(
      loseContextCalled,
      1,
      'Unified probe must call WEBGL_lose_context.loseContext() exactly once'
    );

    // Software WebGL probe detection (SwiftShader)
    resetWebGLCapabilityCache();
    mockRendererName = 'Google SwiftShader';
    assert.equal(detectSoftwareWebGL(), true);
    assert.equal(isWebGLAvailable(), true);
    assert.equal(canvasCreations, 2);
    assert.equal(loseContextCalled, 2);

    // resolveDungeon3DTier() matrix
    const highSpecHints = {
      isSoftwareWebGL: false,
      hardwareConcurrency: 8,
      deviceMemory: 8,
      saveData: false,
      viewportWidth: 1440,
    };

    // Software WebGL ALWAYS forces 'software' even when user requests 'high'
    assert.equal(resolveDungeon3DTier('auto', { ...highSpecHints, isSoftwareWebGL: true }), 'software');
    assert.equal(resolveDungeon3DTier('low', { ...highSpecHints, isSoftwareWebGL: true }), 'software');
    assert.equal(resolveDungeon3DTier('high', { ...highSpecHints, isSoftwareWebGL: true }), 'software');

    // User overrides on hardware WebGL
    assert.equal(resolveDungeon3DTier('high', highSpecHints), 'high');
    assert.equal(resolveDungeon3DTier('low', highSpecHints), 'low');
    assert.equal(
      resolveDungeon3DTier('high', {
        isSoftwareWebGL: false,
        hardwareConcurrency: 2,
        deviceMemory: 2,
        saveData: true,
        viewportWidth: 360,
      }),
      'high',
      "'high' user override must be allowed on non-software WebGL"
    );

    // Auto mode detects low-spec hardware hints cleanly
    assert.equal(resolveDungeon3DTier('auto', highSpecHints), 'high');
    assert.equal(
      resolveDungeon3DTier('auto', { ...highSpecHints, hardwareConcurrency: 4 }),
      'low'
    );
    assert.equal(
      resolveDungeon3DTier('auto', { ...highSpecHints, deviceMemory: 4 }),
      'low'
    );
    assert.equal(
      resolveDungeon3DTier('auto', { ...highSpecHints, saveData: true }),
      'low'
    );
    assert.equal(
      resolveDungeon3DTier('auto', { ...highSpecHints, viewportWidth: 412 }),
      'low'
    );
  } finally {
    resetWebGLCapabilityCache();
    (globalThis as Record<string, unknown>).window = prevWindow;
    (globalThis as Record<string, unknown>).document = prevDocument;
  }
});

test('useGameStore and migrateStateToV3 preserve save data and normalize music/sfx settings', () => {
  const migratedLegacy = migrateStateToV3({
    playerName: 'Arsitek Lama',
    xp: 500,
    completedRooms: ['topic-1', 'topic-2'],
  });

  assert.equal(migratedLegacy.playerName, 'Arsitek Lama');
  assert.equal(migratedLegacy.xp, 500);
  assert.equal(migratedLegacy.musicEnabled, false);
  assert.equal(migratedLegacy.musicVolume, 0.35);
  assert.equal(migratedLegacy.sfxVolume, 0.75);

  const migratedCustom = migrateStateToV3({
    musicEnabled: true,
    musicVolume: 0.6,
    sfxVolume: 0.4,
  });
  assert.equal(migratedCustom.musicEnabled, true);
  assert.equal(migratedCustom.musicVolume, 0.6);
  assert.equal(migratedCustom.sfxVolume, 0.4);

  // Test live store actions
  const store = useGameStore.getState();
  store.setMusicEnabled(false);
  assert.equal(useGameStore.getState().musicEnabled, false);
  store.toggleMusic();
  assert.equal(useGameStore.getState().musicEnabled, true);

  store.setMusicVolume(0.8);
  assert.equal(useGameStore.getState().musicVolume, 0.8);
  store.setSfxVolume(0.5);
  assert.equal(useGameStore.getState().sfxVolume, 0.5);

  assert.equal(clampVolume(1.5), 1);
  assert.equal(clampVolume(-0.5), 0);
});

test('Bundle hygiene: musicManager dynamically imports tracks/sequencer, Dungeon3D drops chatService, and SceneManager has no setTimeout(0) spin', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = process.cwd();

  const managerSrc = fs.readFileSync(path.join(root, 'src/audio/musicManager.ts'), 'utf8');
  assert.doesNotMatch(
    managerSrc,
    /^\s*import\s+(?!type\b)[^;]*?from\s+['"]\.\/musicTracks['"]/m,
    'musicManager.ts must NOT statically import runtime values from ./musicTracks'
  );
  assert.doesNotMatch(
    managerSrc,
    /^\s*import\s+(?!type\b)[^;]*?from\s+['"]\.\/musicSequencer['"]/m,
    'musicManager.ts must NOT statically import runtime values from ./musicSequencer'
  );
  assert.match(managerSrc, /import\(['"]\.\/musicTracks['"]\)/);
  assert.match(managerSrc, /import\(['"]\.\/musicSequencer['"]\)/);

  const dungeon3dSrc = fs.readFileSync(
    path.join(root, 'src/components/Dungeon3D/Dungeon3D.tsx'),
    'utf8'
  );
  assert.doesNotMatch(
    dungeon3dSrc,
    /(?:from|import\s*\()\s*['"][^'"]*chatService/,
    'Dungeon3D.tsx must not import AIChatbot/chatService'
  );

  const sceneManagerSrc = fs.readFileSync(
    path.join(root, 'src/components/Dungeon3D/SceneManager.ts'),
    'utf8'
  );
  assert.doesNotMatch(
    sceneManagerSrc,
    /setTimeout\([^,]+,\s*0\s*\)/,
    'SceneManager.ts must NEVER use a setTimeout(..., 0) busy-spin loop'
  );
  assert.match(
    sceneManagerSrc,
    /controls\.addEventListener\(['"]change['"]/,
    'SceneManager.ts must drive on-demand reduceMotion rendering via OrbitControls change events'
  );
});

test('BackgroundMusicManager cancels ghost playback if music is turned OFF while lazy engine load is in flight', async () => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const { MockAudioContext } = createMockAudioContextClass();

  (globalThis as Record<string, unknown>).window = {
    AudioContext: MockAudioContext,
    addEventListener() {},
    removeEventListener() {},
  };
  (globalThis as Record<string, unknown>).document = {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
  };

  resetMusicEngineCacheForTest();
  const manager = new BackgroundMusicManager();
  try {
    manager.setMusicEnabled(true);
    // Immediately turn OFF before the dynamic import promise settles
    manager.setMusicEnabled(false);
    await manager.whenReady();

    assert.equal(
      manager.getSnapshot().isPlaying,
      false,
      'Turning music OFF while lazy-loading must prevent ghost playback once import resolves'
    );
  } finally {
    manager.dispose();
    (globalThis as Record<string, unknown>).window = prevWindow;
    (globalThis as Record<string, unknown>).document = prevDocument;
  }
});
