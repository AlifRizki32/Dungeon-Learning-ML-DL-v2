import type { ChiptuneWaveform, PercussionType } from './instruments';
import type { MusicThemeId, MusicTrackMeta } from './musicMeta';
export {
  MUSIC_THEME_META,
  MUSIC_THEME_META_LIST,
  normalizeMusicThemeId,
  resolveMusicThemeForState,
} from './musicMeta';
export type {
  MusicResolveInput,
  MusicThemeId,
  MusicTrackMeta,
} from './musicMeta';

export interface MusicTrackDefinition extends MusicTrackMeta {
  leadWaveform: ChiptuneWaveform;
  harmonyWaveform: ChiptuneWaveform;
  bassWaveform: ChiptuneWaveform;
  leadVolume: number;
  harmonyVolume: number;
  bassVolume: number;
  percussionVolume: number;
  leadCutoff: number;
  harmonyCutoff?: number;
  /**
   * 256-step (16-bar, A–B–A'–C form) pattern arrays:
   * - Note name e.g. 'D4', 'F#4', 'Bb3' triggers a new note
   * - '~' sustains/ties the previous note
   * - null or '-' is a rest
   */
  lead: (string | null)[];
  harmony: (string | null)[];
  bass: (string | null)[];
  percussion: (PercussionType | null)[];
}

const SEMITONE_MAP: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

/**
 * Converts scientific pitch notation (e.g. 'A4' -> 440Hz, 'F#3', 'Bb4') to frequency in Hz.
 * Returns null for rests ('-', null, '~', or invalid strings).
 */
export function noteToFreq(note: string | null | undefined): number | null {
  if (!note || note === '-' || note === '~') return null;
  const match = /^([A-G](?:#|b)?)(-?\d+)$/.exec(note.trim());
  if (!match) return null;
  const [, pitchName, octaveStr] = match;
  const semitone = SEMITONE_MAP[pitchName];
  if (semitone === undefined) return null;
  const octave = parseInt(octaveStr, 10);
  const midi = (octave + 1) * 12 + semitone;
  return Number((440 * Math.pow(2, (midi - 69) / 12)).toFixed(3));
}

/**
 * Parses bar strings (16 space-separated 16th-note tokens per bar) into a flat pattern array.
 * '.' and '-' become null rests; '~' sustains the previous note.
 */
function parseBars(bars: string[]): (string | null)[] {
  const result: (string | null)[] = [];
  for (const bar of bars) {
    const tokens = bar.trim().split(/\s+/);
    for (const token of tokens) {
      if (!token) continue;
      result.push(token === '.' || token === '-' ? null : token);
    }
  }
  return result;
}

const PERCUSSION_TOKEN_MAP: Record<string, PercussionType | null> = {
  K: 'kick',
  S: 'snare',
  H: 'hat',
  T: 'tom',
  '.': null,
  '-': null,
};

function parsePercussionBars(bars: string[]): (PercussionType | null)[] {
  const result: (PercussionType | null)[] = [];
  for (const bar of bars) {
    const tokens = bar.trim().split(/\s+/);
    for (const token of tokens) {
      if (!token) continue;
      result.push(PERCUSSION_TOKEN_MAP[token] ?? null);
    }
  }
  return result;
}

export const MUSIC_TRACKS: Record<MusicThemeId, MusicTrackDefinition> = {
  /**
   * THEME 1 — MAIN MENU / TITLE SCREEN
   * "Gerbang Katakomba Kuno" (D Dorian / D Minor, 86 BPM, 16 bars / 256 steps, A–B–A'–C)
   * Mysterious, welcoming, nostalgic RPG overture with crystalline arpeggios and flute-like lead.
   */
  title: {
    id: 'title',
    titleId: 'Gerbang Katakomba Kuno',
    subtitleId: 'Layar Judul & Menu Utama',
    bpm: 86,
    stepsPerBeat: 4,
    leadWaveform: 'triangle',
    harmonyWaveform: 'sine',
    bassWaveform: 'triangle',
    leadVolume: 0.135,
    harmonyVolume: 0.085,
    bassVolume: 0.14,
    percussionVolume: 0.038,
    leadCutoff: 2500,
    harmonyCutoff: 2200,
    lead: parseBars([
      // Section A (Bars 1-4): Nostalgic Dm9 overture
      'D5 ~  ~  A4  F4 ~  G4 ~  A4 ~  ~  ~  D5 ~  E5 ~',
      'F5 ~  E5 ~  D5 ~  C5 ~  A4 ~  ~  ~  .  .  A4 C5',
      'Bb4 ~ A4 ~  G4 ~  Bb4 ~ D5 ~  C5 ~  G4 ~  A4 ~',
      'F4 ~  E4 ~  D4 ~  E4 ~  D4 ~  ~  ~  .  .  .  .',
      // Section B (Bars 5-8): Hopeful lift to F Major & relative brightness
      'F5 ~  ~  C5  A4 ~  Bb4 ~ C5 ~  ~  ~  F5 ~  G5 ~',
      'A5 ~  G5 ~  F5 ~  E5 ~  D5 ~  ~  ~  .  .  C5 D5',
      'Bb4 ~ D5 ~  F5 ~  E5 ~  D5 ~  C5 ~  Bb4 ~ A4 ~',
      'G4 ~  A4 ~  Bb4 ~ G4 ~  A4 ~  ~  ~  .  .  .  .',
      // Section A' (Bars 9-12): Ornamented return with high crystalline peak
      'D5 ~  E5 F5 A4 ~  G4 A4 D5 ~  ~  E5 F5 ~  G5 ~',
      'A5 ~  G5 F5 E5 ~  D5 C5 A4 ~  ~  ~  .  .  C5 D5',
      'Bb4 ~ C5 D5 G4 ~  Bb4 D5 F5 ~ E5 C5 G4 ~  A4 Bb4',
      'A4 ~  G4 ~  F4 ~  E4 ~  D4 ~  ~  ~  .  .  .  .',
      // Section C (Bars 13-16): Gentle spacious bridge with breathing room & turnaround
      'A4 ~  ~  ~  .  .  G4 F4 E4 ~  ~  ~  .  .  F4 G4',
      'F4 ~  ~  ~  G4 ~  A4 ~  E4 ~  ~  ~  .  .  .  .',
      'G4 ~  ~  A4 Bb4 ~ A4 G4 A4 ~  ~  G4 F4 ~  E4 ~',
      'D4 ~  ~  ~  A4 ~  ~  ~  D4 ~  ~  ~  .  .  .  .',
    ]),
    harmony: parseBars([
      // A
      'D4 F4 A4 D5 A4 F4 D4 F4 A3 D4 F4 A4 F4 D4 A3 D4',
      'Bb3 D4 F4 A4 F4 D4 Bb3 D4 A3 C4 E4 A4 E4 C4 A3 C4',
      'G3 Bb3 D4 G4 D4 Bb3 G3 Bb3 C4 E4 G4 Bb4 G4 E4 C4 E4',
      'F3 A3 C4 F4 A3 C#4 E4 G4 D4 F4 A4 D5 A4 F4 D4 .',
      // B
      'F3 A3 C4 F4 C4 A3 F3 A3 C4 E4 G4 C5 G4 E4 C4 E4',
      'D4 F4 A4 D5 A4 F4 D4 F4 C4 E4 G4 C5 G4 E4 C4 .',
      'Bb3 D4 F4 Bb4 F4 D4 Bb3 D4 F3 A3 C4 F4 C4 A3 F3 A3',
      'G3 Bb3 D4 G4 D4 Bb3 G3 Bb3 A3 C#4 E4 A4 E4 C#4 A3 .',
      // A'
      'D4 F4 A4 D5 F5 D5 A4 F4 D4 F4 A4 D5 A4 F4 D4 F4',
      'Bb3 D4 F4 A4 D5 A4 F4 D4 A3 C4 E4 A4 C5 A4 E4 C4',
      'G3 Bb3 D4 G4 Bb4 G4 D4 Bb3 C4 E4 G4 C5 G4 E4 C4 E4',
      'F3 A3 C4 F4 A3 C#4 E4 G4 D4 F4 A4 D5 A4 F4 D4 .',
      // C (Airy half-density arpeggios for breathing room)
      'D4 ~  F4 ~  A4 ~  F4 ~  C4 ~  E4 ~  G4 ~  E4 ~',
      'Bb3 ~ D4 ~  F4 ~  D4 ~  A3 ~  C#4 ~ E4 ~  C#4 ~',
      'G3 ~  Bb3 ~ D4 ~  G4 ~  A3 ~  C#4 ~ E4 ~  G4 ~',
      'D4 F4 A4 D5 A4 F4 D4 .  D4 ~  ~  ~  .  .  .  .',
    ]),
    bass: parseBars([
      // A
      'D2 ~  ~  ~  A2 ~  D3 ~  D2 ~  ~  ~  A2 ~  F2 ~',
      'Bb1 ~ ~  ~  F2 ~  Bb2 ~ A1 ~  ~  ~  E2 ~  A2 ~',
      'G1 ~  ~  ~  D2 ~  G2 ~  C2 ~  ~  ~  G2 ~  C3 ~',
      'F2 ~  D2 ~  A1 ~  A2 ~  D2 ~  ~  ~  D2 ~  .  .',
      // B
      'F2 ~  ~  ~  C2 ~  F2 ~  E2 ~  ~  ~  C2 ~  E2 ~',
      'D2 ~  ~  ~  A2 ~  D2 ~  C2 ~  ~  ~  G2 ~  C2 ~',
      'Bb1 ~ ~  ~  F2 ~  Bb2 ~ A1 ~  ~  ~  F2 ~  A2 ~',
      'G1 ~  ~  ~  D2 ~  G2 ~  A1 ~  ~  ~  E2 ~  A2 ~',
      // A'
      'D2 ~  ~  A2 D3 ~  A2 ~  D2 ~  ~  F2 A2 ~  F2 ~',
      'Bb1 ~ ~  F2 Bb2 ~ F2 ~  A1 ~  ~  E2 A2 ~  G2 ~',
      'G1 ~  ~  D2 G2 ~  D2 ~  C2 ~  ~  G2 C3 ~  Bb2 ~',
      'F2 ~  D2 ~  A1 ~  C#2 ~ D2 ~  ~  ~  D2 ~  .  .',
      // C
      'D2 ~  ~  ~  ~  ~  ~  ~  C2 ~  ~  ~  ~  ~  ~  ~',
      'Bb1 ~ ~  ~  ~  ~  ~  ~  A1 ~  ~  ~  ~  ~  ~  ~',
      'G1 ~  ~  ~  D2 ~  ~  ~  A1 ~  ~  ~  E2 ~  A2 ~',
      'D2 ~  ~  ~  A1 ~  ~  ~  D2 ~  ~  ~  .  .  .  .',
    ]),
    percussion: parsePercussionBars([
      // A
      'K . . . H . . . K . . . H . . .',
      'K . . . H . . . K . . . H . H .',
      'K . . . H . . . K . . . H . . .',
      'K . . . H . T . K . . . . . . .',
      // B
      'K . . . H . . . K . . . H . . .',
      'K . . . H . . . K . . . H . T .',
      'K . . . H . . . K . . . H . . .',
      'K . . . H . T . K . . . H . . .',
      // A'
      'K . . . H . . . K . . H H . . .',
      'K . . . H . . . K . . . H . H .',
      'K . . . H . . . K . . H H . . .',
      'K . . . H . T . K . . . . . . .',
      // C (Spacious breathing room)
      '. . . . H . . . . . . . H . . .',
      '. . . . H . . . . . . . . . . .',
      'K . . . . . . . H . . . . . T .',
      'K . . . . . . . . . . . . . . .',
    ]),
  },

  /**
   * THEME 2 — DUNGEON EXPLORATION (Floors 1–4 & DLC Floor 7)
   * "Lorong Rune & Algoritma" (A Minor / C Major, 108 BPM, 16 bars / 256 steps, A–B–A'–C)
   * Adventurous, nostalgic 8-bit/16-bit dungeon crawler theme comfortable for long study sessions.
   */
  dungeon_explore: {
    id: 'dungeon_explore',
    titleId: 'Lorong Rune & Algoritma',
    subtitleId: 'Eksplorasi Dungeon (Lantai 1–4 & DLC)',
    bpm: 108,
    stepsPerBeat: 4,
    leadWaveform: 'square',
    harmonyWaveform: 'triangle',
    bassWaveform: 'triangle',
    leadVolume: 0.105,
    harmonyVolume: 0.08,
    bassVolume: 0.145,
    percussionVolume: 0.052,
    leadCutoff: 2400,
    harmonyCutoff: 2100,
    lead: parseBars([
      // Section A (Bars 1-4): Iconic Am adventure motif
      'A4 ~  C5 ~  E5 ~  D5 C5 B4 ~  G4 ~  B4 ~  D5 ~',
      'C5 ~  A4 ~  F4 ~  A4 C5 B4 ~  ~  ~  E4 ~  G#4 B4',
      'D5 ~  F5 ~  E5 D5 C5 B4 C5 ~  A4 ~  E4 ~  A4 ~',
      'F4 ~  A4 ~  G4 ~  B4 ~  A4 ~  ~  ~  .  .  .  .',
      // Section B (Bars 5-8): Bright C Major rune chamber discovery
      'C5 ~  E5 ~  G5 ~  ~  E5 D5 ~  B4 ~  G4 ~  ~  .',
      'A4 ~  C5 ~  E5 ~  D5 C5 D5 ~  ~  ~  .  .  C5 D5',
      'E5 ~  G5 ~  F5 ~  E5 D5 C5 ~  B4 ~  A4 ~  G4 ~',
      'F4 ~  A4 ~  C5 ~  A4 ~  B4 ~  ~  ~  E4 ~  .  .',
      // Section A' (Bars 9-12): Elevated return with rhythmic variation
      'A4 ~  C5 D5 E5 ~  G5 E5 D5 ~  B4 ~  G4 ~  B4 D5',
      'C5 ~  A4 C5 F5 ~  E5 C5 B4 ~  ~  ~  G#4 ~ B4 E5',
      'D5 ~  F5 A5 G5 F5 E5 D5 C5 ~  E5 ~  A4 ~  C5 ~',
      'F4 ~  A4 C5 G4 ~  B4 D5 A4 ~  ~  ~  .  .  .  .',
      // Section C (Bars 13-16): Mysterious Dorian breathing passage & turnaround
      'D5 ~  ~  ~  .  .  C5 B4 A4 ~  ~  ~  .  .  G4 A4',
      'F4 ~  ~  G4 A4 ~  C5 ~  B4 ~  ~  ~  .  .  .  .',
      'D5 ~  C5 ~  B4 ~  A4 ~  G#4 ~ B4 ~  E5 ~  D5 ~',
      'C5 ~  B4 ~  A4 ~  E4 ~  A4 ~  ~  ~  .  .  .  .',
    ]),
    harmony: parseBars([
      // A
      'A3 C4 E4 C4 A3 C4 E4 C4 G3 B3 D4 B3 G3 B3 D4 B3',
      'F3 A3 C4 A3 F3 A3 C4 A3 E3 G#3 B3 E4 B3 G#3 E3 G#3',
      'D4 F4 A4 F4 D4 F4 A4 F4 A3 C4 E4 C4 A3 C4 E4 C4',
      'F3 A3 C4 F4 G3 B3 D4 G4 A3 C4 E4 A4 E4 C4 A3 .',
      // B
      'C4 E4 G4 E4 C4 E4 G4 E4 G3 B3 D4 B3 G3 B3 D4 B3',
      'A3 C4 E4 C4 A3 C4 E4 C4 G3 B3 D4 G4 D4 B3 G3 B3',
      'C4 E4 G4 C5 G4 E4 C4 E4 A3 C4 E4 A4 E4 C4 A3 C4',
      'F3 A3 C4 F4 C4 A3 F3 A3 E3 G#3 B3 E4 B3 G#3 E3 .',
      // A'
      'A3 C4 E4 A4 E4 C4 A3 C4 G3 B3 D4 G4 D4 B3 G3 B3',
      'F3 A3 C4 F4 C4 A3 F3 A3 E3 G#3 B3 E4 G#4 E4 B3 G#3',
      'D4 F4 A4 D5 A4 F4 D4 F4 A3 C4 E4 A4 E4 C4 A3 C4',
      'F3 A3 C4 F4 G3 B3 D4 G4 A3 C4 E4 A4 E4 C4 A3 .',
      // C (Spacious breathing texture)
      'D4 ~  F4 ~  A4 ~  F4 ~  A3 ~  C4 ~  E4 ~  C4 ~',
      'F3 ~  A3 ~  C4 ~  A3 ~  E3 ~  G3 ~  B3 ~  G3 ~',
      'D4 ~  F4 ~  A4 ~  F4 ~  E3 ~  G#3 ~ B3 ~  E4 ~',
      'A3 C4 E4 A4 E4 C4 A3 .  A3 ~  ~  ~  .  .  .  .',
    ]),
    bass: parseBars([
      // A
      'A2 ~  E2 ~  A2 ~  E2 ~  G2 ~  D2 ~  G2 ~  D2 ~',
      'F2 ~  C2 ~  F2 ~  C2 ~  E2 ~  B1 ~  E2 ~  G#2 ~',
      'D2 ~  A2 ~  D2 ~  F2 ~  A2 ~  E2 ~  A2 ~  C2 ~',
      'F2 ~  C2 ~  G2 ~  D2 ~  A2 ~  E2 ~  A2 ~  .  .',
      // B
      'C2 ~  G2 ~  C2 ~  G2 ~  G2 ~  D2 ~  G2 ~  B1 ~',
      'A1 ~  E2 ~  A2 ~  E2 ~  G2 ~  D2 ~  G2 ~  D2 ~',
      'C2 ~  G2 ~  C3 ~  G2 ~  A2 ~  E2 ~  A2 ~  G2 ~',
      'F2 ~  C2 ~  F2 ~  D2 ~  E2 ~  B1 ~  E2 ~  .  .',
      // A'
      'A2 ~  E2 ~  A2 ~  C3 ~  G2 ~  D2 ~  G2 ~  B2 ~',
      'F2 ~  C2 ~  F2 ~  A2 ~  E2 ~  B1 ~  E2 ~  G#2 ~',
      'D2 ~  A2 ~  D3 ~  F2 ~  A2 ~  E2 ~  A2 ~  C2 ~',
      'F2 ~  C2 ~  G2 ~  D2 ~  A2 ~  E2 ~  A2 ~  .  .',
      // C
      'D2 ~  ~  ~  A2 ~  ~  ~  A1 ~  ~  ~  E2 ~  ~  ~',
      'F2 ~  ~  ~  C2 ~  ~  ~  E2 ~  ~  ~  B1 ~  ~  ~',
      'D2 ~  ~  ~  F2 ~  ~  ~  E2 ~  ~  ~  G#2 ~ B2 ~',
      'A2 ~  E2 ~  A1 ~  ~  ~  A2 ~  ~  ~  .  .  .  .',
    ]),
    percussion: parsePercussionBars([
      // A
      'K . H . S . H . K . H K S . H .',
      'K . H . S . H . K . H . S . H H',
      'K . H . S . H . K . H K S . H .',
      'K . H . S . H . K . S . K T . .',
      // B
      'K . H . S . H . K . H . S . H .',
      'K . H . S . H K K . H . S . H .',
      'K . H . S . H . K . H K S . H .',
      'K . H . S . H . K . . . S . T .',
      // A'
      'K . H . S . H . K . H K S . H .',
      'K . H . S . H . K . H . S . H H',
      'K . H . S . H K K . H K S . H .',
      'K . H . S . H . K . S . K T . .',
      // C (Light breathing percussion)
      'K . . . H . . . . . . . H . . .',
      'K . . . H . . . . . . . H . . .',
      'K . H . . . H . K . H . S . H .',
      'K . . . S . . . K . T . . . . .',
    ]),
  },

  /**
   * THEME 3 — GUILD HALL (Floor 5)
   * "Aula Guild Petualang" (G Major / Mixolydian, 122 BPM, 16 bars / 256 steps, A–B–A'–C)
   * Warmer, uplifting, heroic RPG guild theme with buoyant tavern-quest rhythm.
   */
  guild_hall: {
    id: 'guild_hall',
    titleId: 'Aula Guild Petualang',
    subtitleId: 'Aula Guild (Lantai 5) & Misi Proyek',
    bpm: 122,
    stepsPerBeat: 4,
    leadWaveform: 'square',
    harmonyWaveform: 'triangle',
    bassWaveform: 'triangle',
    leadVolume: 0.115,
    harmonyVolume: 0.085,
    bassVolume: 0.145,
    percussionVolume: 0.06,
    leadCutoff: 3000,
    harmonyCutoff: 2300,
    lead: parseBars([
      // Section A (Bars 1-4): Uplifting G Major guild theme
      'G4 ~  B4 C5 D5 ~  G5 ~  F#5 ~ D5 ~  A4 ~  B4 C5',
      'B4 ~  E5 ~  D5 ~  B4 G4 C5 ~  E5 ~  D5 ~  .  .',
      'E5 ~  G5 ~  F#5 E5 D5 B4 C5 ~ A4 ~  E4 ~  F#4 G4',
      'A4 ~  B4 ~  C5 ~  D5 ~  G4 ~  D5 ~  G5 ~  .  .',
      // Section B (Bars 5-8): Warm Mixolydian camaraderie (F -> C -> G -> D)
      'F5 ~  ~  E5 D5 ~  C5 ~  E5 ~  ~  D5 C5 ~  G4 ~',
      'B4 ~  D5 ~  G5 ~  F#5 E5 D5 ~ ~  ~  .  .  B4 C5',
      'E5 ~  ~  D5 C5 ~  B4 ~  D5 ~  ~  C5 B4 ~  G4 ~',
      'A4 ~  C5 ~  E5 ~  F#5 ~ D5 ~  ~  ~  .  .  .  .',
      // Section A' (Bars 9-12): Spirited return with joyous octave peak
      'G4 ~  B4 C5 D5 ~  G5 A5 F#5 ~ D5 ~  A4 ~  B4 C5',
      'B4 ~  E5 G5 F#5 ~ D5 B4 C5 ~  E5 G5 D5 ~  .  .',
      'E5 ~  G5 A5 B5 A5 G5 D5 C5 ~  E5 ~  A4 ~  B4 C5',
      'D5 ~  C5 ~  B4 ~  A4 ~  G4 ~  B4 ~  D5 ~  .  .',
      // Section C (Bars 13-16): Breezy conversational bridge with rests & turnaround
      'B4 ~  ~  ~  .  .  A4 G4 C5 ~  ~  ~  .  .  B4 A4',
      'G4 ~  ~  A4 B4 ~  D5 ~  A4 ~  ~  ~  .  .  .  .',
      'C5 ~  B4 ~  A4 ~  G4 ~  A4 ~  B4 ~  C5 ~  D5 ~',
      'G4 ~  ~  ~  D5 ~  ~  ~  G4 ~  ~  ~  .  .  .  .',
    ]),
    harmony: parseBars([
      // A
      'G3 B3 D4 G4 B3 D4 G4 B4 F#3 A3 D4 F#4 A3 D4 F#4 A4',
      'E3 G3 B3 E4 G3 B3 E4 G4 C4 E4 G4 C5 G4 E4 C4 E4',
      'C4 E4 G4 E4 B3 D4 G4 D4 A3 C4 E4 A4 E4 C4 A3 C4',
      'D3 F#3 A3 C4 D4 F#4 A4 C5 G3 B3 D4 G4 B4 G4 D4 .',
      // B
      'F3 A3 C4 F4 C4 A3 F3 A3 C4 E4 G4 C5 G4 E4 C4 E4',
      'G3 B3 D4 G4 D4 B3 G3 B3 D3 F#3 A3 D4 A3 F#3 D3 .',
      'E3 G3 B3 E4 B3 G3 E3 G3 B3 D4 G4 B4 G4 D4 B3 D4',
      'A3 C4 E4 A4 E4 C4 A3 C4 D3 F#3 A3 D4 A3 F#3 D3 .',
      // A'
      'G3 B3 D4 G4 B4 G4 D4 B3 F#3 A3 D4 F#4 A4 F#4 D4 A3',
      'E3 G3 B3 E4 G4 E4 B3 G3 C4 E4 G4 C5 G4 E4 C4 E4',
      'C4 E4 G4 C5 B3 D4 G4 B4 A3 C4 E4 A4 E4 C4 A3 C4',
      'D3 F#3 A3 C4 D4 F#4 A4 C5 G3 B3 D4 G4 B4 G4 D4 .',
      // C (Lighter breathing chords)
      'E3 ~  G3 ~  B3 ~  G3 ~  C4 ~  E4 ~  G4 ~  E4 ~',
      'G3 ~  B3 ~  D4 ~  B3 ~  D3 ~  F#3 ~ A3 ~  F#3 ~',
      'A3 ~  C4 ~  E4 ~  C4 ~  D3 ~  F#3 ~ A3 ~  C4 ~',
      'G3 B3 D4 G4 D4 B3 G3 .  G3 ~  ~  ~  .  .  .  .',
    ]),
    bass: parseBars([
      // A
      'G2 ~  D2 ~  G2 ~  B2 ~  D2 ~  A2 ~  D2 ~  F#2 ~',
      'E2 ~  B2 ~  E2 ~  G2 ~  C2 ~  G2 ~  C2 ~  D2 ~',
      'C2 ~  G2 ~  B1 ~  G2 ~  A1 ~  E2 ~  A2 ~  G2 ~',
      'D2 ~  E2 ~  F#2 ~ D2 ~  G2 ~  D2 ~  G2 ~  .  .',
      // B
      'F2 ~  C2 ~  F2 ~  A2 ~  C2 ~  G2 ~  C2 ~  E2 ~',
      'G2 ~  D2 ~  G2 ~  B2 ~  D2 ~  A2 ~  D2 ~  .  .',
      'E2 ~  B2 ~  E2 ~  G2 ~  B1 ~  G2 ~  B1 ~  D2 ~',
      'A1 ~  E2 ~  A2 ~  C2 ~  D2 ~  A2 ~  D2 ~  .  .',
      // A'
      'G2 ~  D2 ~  G2 ~  B2 ~  F#2 ~ A2 ~  D2 ~  F#2 ~',
      'E2 ~  B2 ~  E2 ~  G2 ~  C2 ~  G2 ~  D2 ~  A2 ~',
      'C2 ~  G2 ~  B1 ~  G2 ~  A1 ~  E2 ~  A2 ~  C3 ~',
      'D2 ~  A2 ~  D2 ~  F#2 ~ G2 ~  D2 ~  G2 ~  .  .',
      // C
      'E2 ~  ~  ~  B2 ~  ~  ~  C2 ~  ~  ~  G2 ~  ~  ~',
      'G2 ~  ~  ~  B1 ~  ~  ~  D2 ~  ~  ~  A2 ~  ~  ~',
      'A1 ~  E2 ~  C2 ~  G2 ~  D2 ~  F#2 ~ A2 ~  D2 ~',
      'G2 ~  ~  ~  D2 ~  ~  ~  G2 ~  ~  ~  .  .  .  .',
    ]),
    percussion: parsePercussionBars([
      // A
      'K . H . S . H K K . H . S . H .',
      'K . H . S . H K K . H . S H T .',
      'K . H . S . H K K . H . S . H .',
      'K . H K S . H S K . S . K . H .',
      // B
      'K . H . S . H . K . H . S . H .',
      'K . H . S . H K K . H . S . T .',
      'K . H . S . H . K . H . S . H .',
      'K . H . S . H . K . . . S T H .',
      // A'
      'K . H . S . H K K . H . S . H .',
      'K . H . S . H K K . H . S H T .',
      'K . H . S . H K K . H . S . H .',
      'K . H K S . H S K . S . K . . .',
      // C (Relaxed bridge groove)
      'K . . . H . . . K . . . H . . .',
      'K . . . H . . . K . . . . . . .',
      'K . H . S . H . K . H . S . T .',
      'K . . . S . . . K . . . . . . .',
    ]),
  },

  /**
   * THEME 4 — BOSS BATTLE
   * "Amarah Penjaga Segel" (E Minor / Phrygian Dominant, 148 BPM, 16 bars / 256 steps, A–B–A'–C)
   * Intense multi-section RPG boss soundtrack with driving octave bass and ominous breakdown.
   */
  boss_battle: {
    id: 'boss_battle',
    titleId: 'Amarah Penjaga Segel',
    subtitleId: 'Pertarungan Boss Penjaga Lantai',
    bpm: 148,
    stepsPerBeat: 4,
    leadWaveform: 'sawtooth',
    harmonyWaveform: 'square',
    bassWaveform: 'square',
    leadVolume: 0.12,
    harmonyVolume: 0.07,
    bassVolume: 0.135,
    percussionVolume: 0.08,
    leadCutoff: 3300,
    harmonyCutoff: 2400,
    lead: parseBars([
      // Section A (Bars 1-4): Urgent Em / Phrygian boss motif
      'E5 ~  B4 E5 G5 ~  F#5 E5 F5 ~ C5 F5 A5 ~  G5 F5',
      'E5 ~  D#5 E5 F#5 ~ G5 A5 B5 ~ ~  A5 G5 F#5 D#5 B4',
      'C5 ~  E5 ~  A5 ~  G5 F#5 G5 ~ B4 ~  E5 ~  F#5 G5',
      'A5 G5 F#5 E5 D#5 E5 F#5 B4 E5 ~ ~ ~ E5 ~  .  .',
      // Section B (Bars 5-8): Heroic counter-attack chorus
      'C5 ~  ~  G5 F#5 ~ E5 D5 E5 ~  ~  B4 G5 ~  ~  .',
      'A5 ~  G5 F#5 E5 ~ D5 C5 B4 ~  ~  ~  .  .  B4 D#5',
      'E5 ~  G5 ~  A5 ~  G5 F#5 G5 ~ B5 ~  A5 ~  G5 F#5',
      'F#5 ~ ~  E5 D#5 ~ F#5 ~ B5 ~  ~  ~  .  .  .  .',
      // Section A' (Bars 9-12): High-stakes soaring variation
      'E5 ~  G5 B5 G5 ~  F#5 E5 F5 ~ A5 C6 A5 ~  G5 F5',
      'E5 ~  F#5 G5 A5 ~ G5 F#5 B5 ~ ~  A5 G5 F#5 D#5 B4',
      'C5 ~  E5 A5 C6 ~  B5 A5 G5 ~  B4 E5 G5 ~  A5 B5',
      'A5 G5 F#5 E5 D#5 F#5 B5 A5 E5 ~ ~ ~ .  .  .  .',
      // Section C (Bars 13-16): Half-time ominous breakdown -> snare build turnaround
      'E5 ~  ~  ~  .  .  G5 F#5 C5 ~  ~  ~  .  .  E5 D5',
      'A4 ~  ~  ~  C5 ~  E5 ~  B4 ~  ~  ~  .  .  .  .',
      'C5 ~  E5 ~  G5 ~  F#5 E5 D#5 ~ F#5 ~ B5 ~  A5 G5',
      'F#5 ~ G5 ~  A5 ~  B5 ~  E5 ~  ~  ~  .  .  .  .',
    ]),
    harmony: parseBars([
      // A
      'E4 B3 E4 G4 E4 B3 E4 G4 F4 C4 F4 A4 F4 C4 F4 A4',
      'E4 B3 E4 G4 F#4 D#4 F#4 A4 B3 D#4 F#4 B4 A4 F#4 D#4 B3',
      'A3 C4 E4 A4 E4 C4 A3 E4 G3 B3 E4 G4 E4 B3 G3 B3',
      'C4 E4 A4 C5 B3 D#4 F#4 B4 E4 G4 B4 E5 B4 G4 E4 .',
      // B
      'C4 E4 G4 C5 D4 F#4 A4 D5 E4 G4 B4 E5 G4 B4 E4 G4',
      'A3 C4 E4 A4 E4 C4 A3 C4 B3 D#4 F#4 B4 F#4 D#4 B3 .',
      'C4 E4 G4 C5 D4 F#4 A4 D5 E4 G4 B4 E5 B4 G4 E4 G4',
      'C4 E4 A4 C5 B3 D#4 F#4 B4 F#4 D#4 B3 D#4 F#4 B4 D#5 .',
      // A'
      'E4 B3 E4 G4 B4 G4 E4 B3 F4 C4 F4 A4 C5 A4 F4 C4',
      'E4 B3 E4 G4 F#4 D#4 F#4 A4 B3 D#4 F#4 B4 A4 F#4 D#4 B3',
      'A3 C4 E4 A4 C5 A4 E4 C4 G3 B3 E4 G4 B4 G4 E4 B3',
      'C4 E4 A4 C5 B3 D#4 F#4 B4 E4 G4 B4 E5 B4 G4 E4 .',
      // C (Ominous sparse pulse -> build)
      'E4 ~  ~  ~  B3 ~  ~  ~  C4 ~  ~  ~  G3 ~  ~  ~',
      'A3 ~  ~  ~  E4 ~  ~  ~  B3 ~  ~  ~  D#4 ~ F#4 ~',
      'C4 E4 G4 C5 C4 E4 G4 C5 B3 D#4 F#4 B4 B3 D#4 F#4 B4',
      'B3 D#4 F#4 B4 D#4 F#4 B4 D#5 E4 ~ ~ ~ .  .  .  .',
    ]),
    bass: parseBars([
      // A
      'E2 E3 E2 E3 E2 E3 E2 E3 F2 F3 F2 F3 F2 F3 F2 F3',
      'E2 E3 E2 E3 D#2 D#3 D#2 D#3 B1 B2 B1 B2 B1 B2 C2 D#2',
      'A1 A2 A1 A2 A1 A2 A1 A2 G1 G2 G1 G2 E2 E3 F#2 G2',
      'C2 C3 C2 C3 B1 B2 B1 B2 E2 E3 B2 G2 E2 ~  .  .',
      // B
      'C2 C3 C2 C3 D2 D3 D2 D3 E2 E3 E2 E3 G2 G3 F#2 E2',
      'A1 A2 A1 A2 C2 C3 A1 A2 B1 B2 B1 B2 B1 ~  .  .',
      'C2 C3 C2 C3 D2 D3 D2 D3 E2 E3 E2 E3 G2 G3 F#2 E2',
      'A1 A2 A1 A2 B1 B2 B1 B2 B1 B2 B1 B2 B1 ~  C2 D#2',
      // A'
      'E2 E3 E2 E3 E2 E3 G2 E2 F2 F3 F2 F3 F2 F3 A2 F2',
      'E2 E3 E2 E3 D#2 D#3 D#2 D#3 B1 B2 B1 B2 B1 B2 C2 D#2',
      'A1 A2 A1 A2 A1 A2 C3 A2 G1 G2 G1 G2 E2 E3 F#2 G2',
      'C2 C3 C2 C3 B1 B2 B1 B2 E2 E3 B2 G2 E2 ~  .  .',
      // C (Half-time heavy bass -> crescendo)
      'E2 ~  ~  ~  E2 ~  G2 ~  C2 ~  ~  ~  C2 ~  G2 ~',
      'A1 ~  ~  ~  A1 ~  C2 ~  B1 ~  ~  ~  B1 ~  D#2 ~',
      'C2 C3 C2 C3 C2 C3 C2 C3 B1 B2 B1 B2 B1 B2 B1 B2',
      'B1 B2 B1 B2 B1 B2 D#2 F#2 E2 ~ ~  ~  .  .  .  .',
    ]),
    percussion: parsePercussionBars([
      // A
      'K H K H S H K H K H K H S H K S',
      'K H K H S H K H K H S H K S T T',
      'K H K H S H K H K H K H S H K S',
      'K H S H K H S H K S K S K T S .',
      // B
      'K H K H S H K H K H K H S H K H',
      'K H K H S H K H K H S H K . T T',
      'K H K H S H K H K H K H S H K S',
      'K H K H S H K H K S K S T T S .',
      // A'
      'K H K H S H K H K H K H S H K S',
      'K H K H S H K H K H S H K S T T',
      'K H K H S H K H K H K H S H K S',
      'K H S H K H S H K S K S K T . .',
      // C (Half-time breather -> dramatic fill)
      'K . . . H . . . S . . . H . . .',
      'K . . . H . . . S . . . . . T .',
      'K H K H S H K H K H S H K H S H',
      'K S K S T T S S K . . . . . . .',
    ]),
  },

  /**
   * THEME 5 — MENARA MASTER (Floor 6)
   * "Puncak Menara Master" (F# Minor -> D -> E -> C#7, 98 BPM, 16 bars / 256 steps, A–B–A'–C)
   * Epic, emotional, majestic final-adventure soundtrack evoking mastery and culmination.
   */
  master_tower: {
    id: 'master_tower',
    titleId: 'Puncak Menara Master',
    subtitleId: 'Menara Master (Lantai 6)',
    bpm: 98,
    stepsPerBeat: 4,
    leadWaveform: 'square',
    harmonyWaveform: 'triangle',
    bassWaveform: 'triangle',
    leadVolume: 0.125,
    harmonyVolume: 0.09,
    bassVolume: 0.145,
    percussionVolume: 0.055,
    leadCutoff: 2800,
    harmonyCutoff: 2300,
    lead: parseBars([
      // Section A (Bars 1-4): Soaring F#m majestic theme
      'F#4 ~ A4 B4 C#5 ~ ~  F#5 E5 ~ C#5 ~ A4 ~  ~  ~',
      'D5 ~  E5 F#5 A5 ~ G#5 F#5 G#5 ~ E5 ~ B4 ~ C#5 D5',
      'F#5 ~ E5 D5 C#5 ~ D5 E5 F#5 ~ C#5 ~ A4 ~  F#4 ~',
      'B4 ~  D5 ~  C#5 ~ F5 ~  F#5 ~ ~  ~  .  .  .  .',
      // Section B (Bars 5-8): Panoramic radiant A Major vista
      'A5 ~  ~  G#5 F#5 ~ E5 ~ E5 ~  ~  ~  .  .  C#5 E5',
      'F#5 ~ ~  E5 D5 ~  C#5 ~ B4 ~  ~  ~  .  .  C#5 D5',
      'E5 ~  F#5 G#5 A5 ~ E5 ~ D5 ~  C#5 B4 A4 ~ C#5 ~',
      'B4 ~  D5 ~  F#5 ~ D5 ~  C#5 ~ ~  ~  .  .  .  .',
      // Section A' (Bars 9-12): Grand culmination reaching B5
      'F#4 ~ A4 B4 C#5 ~ F#5 G#5 A5 ~ E5 ~ C#5 ~ A4 ~',
      'D5 ~  E5 F#5 A5 ~ B5 A5 G#5 ~ E5 ~  B4 ~  C#5 D5',
      'F#5 ~ G#5 A5 G#5 F#5 E5 D5 C#5 ~ E5 ~ A4 ~ F#4 ~',
      'B4 ~  D5 F#5 F5 ~ C#5 G#5 F#5 ~ ~ ~ .  .  .  .',
      // Section C (Bars 13-16): Contemplative astral ascent & turnaround
      'D5 ~  ~  ~  .  .  C#5 B4 E5 ~ ~  ~  .  .  D5 C#5',
      'F#5 ~ ~  ~  E5 ~  C#5 ~ A4 ~  ~  ~  .  .  .  .',
      'B4 ~  ~  C#5 D5 ~ C#5 B4 C#5 ~ ~  D5 F5 ~ G#5 ~',
      'F#5 ~ ~  ~  C#5 ~ ~  ~  F#5 ~ ~  ~  .  .  .  .',
    ]),
    harmony: parseBars([
      // A
      'F#3 A3 C#4 F#4 C#4 A3 F#3 A3 E3 A3 C#4 E4 C#4 A3 E3 A3',
      'D3 F#3 A3 D4 F#4 D4 A3 F#3 E3 G#3 B3 E4 G#4 E4 B3 G#3',
      'B3 D4 F#4 B4 F#4 D4 B3 D4 F#3 A3 C#4 F#4 C#4 A3 F#3 A3',
      'D3 F#3 A3 D4 C#3 F3 G#3 C#4 F#3 A3 C#4 F#4 A4 F#4 C#4 .',
      // B
      'A3 C#4 E4 A4 E4 C#4 A3 C#4 E3 G#3 B3 E4 B3 G#3 E3 G#3',
      'D3 F#3 A3 D4 A3 F#3 D3 F#3 E3 G#3 B3 E4 B3 G#3 E3 .',
      'C#4 E4 G#4 C#5 G#4 E4 C#4 E4 F#3 A3 C#4 F#4 C#4 A3 F#3 A3',
      'B3 D4 F#4 B4 F#4 D4 B3 D4 C#3 F3 G#3 C#4 G#3 F3 C#3 .',
      // A'
      'F#3 A3 C#4 F#4 A4 F#4 C#4 A3 E3 A3 C#4 E4 A4 E4 C#4 A3',
      'D3 F#3 A3 D4 F#4 D4 A3 F#3 E3 G#3 B3 E4 G#4 E4 B3 G#3',
      'B3 D4 F#4 B4 F#4 D4 B3 D4 F#3 A3 C#4 F#4 C#4 A3 F#3 A3',
      'D3 F#3 A3 D4 C#3 F3 G#3 C#4 F#3 A3 C#4 F#4 A4 F#4 C#4 .',
      // C (Spacious shimmering pads)
      'D3 ~  F#3 ~ A3 ~  F#3 ~ E3 ~  G#3 ~ B3 ~  G#3 ~',
      'F#3 ~ A3 ~  C#4 ~ A3 ~  C#3 ~ E3 ~  G#3 ~ E3 ~',
      'B3 ~  D4 ~  F#4 ~ D4 ~  C#3 ~ F3 ~  G#3 ~ C#4 ~',
      'F#3 A3 C#4 F#4 C#4 A3 F#3 . F#3 ~ ~ ~ .  .  .  .',
    ]),
    bass: parseBars([
      // A
      'F#2 ~ ~  C#2 F#2 ~ E2 ~ A1 ~  ~  E2 A2 ~  E2 ~',
      'D2 ~  ~  A2 D2 ~  A2 ~  E2 ~  ~  B2 E2 ~  G#2 ~',
      'B1 ~  ~  F#2 B2 ~ D2 ~  F#2 ~ ~  C#2 F#2 ~ A2 ~',
      'D2 ~  B1 ~  C#2 ~ C#2 ~ F#2 ~ C#2 ~ F#2 ~ .  .',
      // B
      'A1 ~  ~  E2 A2 ~  E2 ~  E2 ~  ~  B2 E2 ~  G#2 ~',
      'D2 ~  ~  A2 D2 ~  A2 ~  E2 ~  ~  B2 E2 ~  .  .',
      'C#2 ~ ~  G#2 C#2 ~ E2 ~ F#2 ~ ~  C#2 F#2 ~ A2 ~',
      'B1 ~  ~  F#2 B2 ~ D2 ~  C#2 ~ ~  G#2 C#2 ~ .  .',
      // A'
      'F#2 ~ ~  C#2 F#2 ~ E2 ~ A1 ~  ~  E2 A2 ~  G#2 ~',
      'D2 ~  ~  A2 D3 ~  A2 ~  E2 ~  ~  B2 E3 ~  G#2 ~',
      'B1 ~  ~  F#2 B2 ~ D2 ~  F#2 ~ ~  C#2 F#2 ~ A2 ~',
      'D2 ~  B1 ~  C#2 ~ F2 ~  F#2 ~ C#2 ~ F#2 ~ .  .',
      // C
      'D2 ~  ~  ~  A2 ~  ~  ~  E2 ~  ~  ~  B2 ~  ~  ~',
      'F#2 ~ ~  ~  C#2 ~ ~  ~  C#2 ~ ~  ~  G#2 ~ ~  ~',
      'B1 ~  ~  ~  D2 ~  ~  ~  C#2 ~ ~  ~  F2 ~  G#2 ~',
      'F#2 ~ ~  ~  C#2 ~ ~  ~  F#2 ~ ~  ~  .  .  .  .',
    ]),
    percussion: parsePercussionBars([
      // A
      'K . H . S . H . K . H K S . H .',
      'K . H . S . H . K . H . S . T H',
      'K . H . S . H . K . H K S . H .',
      'K . S . K . S . K . H . K . . .',
      // B
      'K . H . S . H . K . H . S . H .',
      'K . H . S . H . K . . . S . T .',
      'K . H . S . H K K . H . S . H .',
      'K . H . S . H . K . . . T . S .',
      // A'
      'K . H . S . H . K . H K S . H .',
      'K . H . S . H . K . H . S . T H',
      'K . H . S . H K K . H K S . H .',
      'K . S . K . S . K . H . K . . .',
      // C (Quiet astral breather -> swell)
      'K . . . H . . . . . . . H . . .',
      'K . . . H . . . . . . . . . . .',
      'K . H . . . H . K . H . S . T .',
      'K . . . . . . . K . . . . . . .',
    ]),
  },

  /**
   * THEME 6 — CAMPFIRE FOCUS (NEW!)
   * "Api Unggun Fokus" (C Major 9 / A Minor 9, 76 BPM, 16 bars / 256 steps, A–B–A'–C)
   * Gentle, warm lo-fi chiptune/arpeggio crafted for Camp, Daily Review, Grimoire, and Lesson reading.
   */
  campfire_focus: {
    id: 'campfire_focus',
    titleId: 'Api Unggun Fokus',
    subtitleId: 'Camp, Ulasan Harian, Grimoire & Baca Materi',
    bpm: 76,
    stepsPerBeat: 4,
    leadWaveform: 'triangle',
    harmonyWaveform: 'sine',
    bassWaveform: 'sine',
    leadVolume: 0.1,
    harmonyVolume: 0.08,
    bassVolume: 0.115,
    percussionVolume: 0.024,
    leadCutoff: 1750,
    harmonyCutoff: 1500,
    lead: parseBars([
      // Section A (Bars 1-4): Cozy Cmaj9 -> Am9 -> Fmaj7 -> G6 with generous space
      'E5 ~  ~  ~  D5 ~  C5 ~  B4 ~  ~  ~  .  .  G4 A4',
      'C5 ~  ~  ~  B4 ~  A4 ~  E4 ~  ~  ~  .  .  .  .',
      'A4 ~  ~  ~  C5 ~  E5 ~  D5 ~  ~  ~  .  .  C5 B4',
      'D5 ~  ~  ~  B4 ~  G4 ~  G4 ~  ~  ~  .  .  .  .',
      // Section B (Bars 5-8): Warm contemplative Em7 -> Am7 -> Dm9 -> G13sus4
      'G5 ~  ~  ~  E5 ~  D5 ~  B4 ~  ~  ~  .  .  A4 B4',
      'C5 ~  ~  ~  E5 ~  D5 ~  A4 ~  ~  ~  .  .  .  .',
      'F4 ~  ~  G4 A4 ~  C5 ~  E5 ~  D5 ~  C5 ~  A4 ~',
      'B4 ~  ~  ~  A4 ~  G4 ~  G4 ~  ~  ~  .  .  .  .',
      // Section A' (Bars 9-12): Tender variation with gentle upper shimmer
      'E5 ~  ~  G5 D5 ~  C5 ~  B4 ~  ~  A4 G4 ~  .  .',
      'C5 ~  ~  D5 E5 ~  C5 ~  A4 ~  ~  ~  .  .  G4 A4',
      'C5 ~  ~  E5 G5 ~  F5 E5 D5 ~  ~  ~  .  .  C5 B4',
      'A4 ~  ~  B4 C5 ~  D5 ~  B4 ~  ~  ~  .  .  .  .',
      // Section C (Bars 13-16): Soft glowing embers bridge -> peaceful resolution
      'A4 ~  ~  ~  .  .  C5 B4 G4 ~  ~  ~  .  .  .  .',
      'F4 ~  ~  ~  G4 ~  A4 ~  E4 ~  ~  ~  .  .  .  .',
      'A4 ~  ~  G4 F4 ~  A4 ~  B4 ~  ~  A4 G4 ~  D5 ~',
      'C5 ~  ~  ~  ~  ~  ~  ~  .  .  .  .  .  .  .  .',
    ]),
    harmony: parseBars([
      // A (Gentle plucked lo-fi arpeggio)
      'C4 ~  E4 ~  G4 ~  B4 ~  G4 ~  E4 ~  C4 ~  E4 ~',
      'A3 ~  C4 ~  E4 ~  B4 ~  E4 ~  C4 ~  A3 ~  C4 ~',
      'F3 ~  A3 ~  C4 ~  E4 ~  C4 ~  A3 ~  F3 ~  A3 ~',
      'G3 ~  B3 ~  D4 ~  E4 ~  D4 ~  B3 ~  G3 ~  .  .',
      // B
      'E3 ~  G3 ~  B3 ~  D4 ~  B3 ~  G3 ~  E3 ~  G3 ~',
      'A3 ~  C4 ~  E4 ~  G4 ~  E4 ~  C4 ~  A3 ~  C4 ~',
      'D3 ~  F3 ~  A3 ~  E4 ~  C4 ~  A3 ~  F3 ~  A3 ~',
      'G3 ~  B3 ~  D4 ~  F4 ~  D4 ~  B3 ~  G3 ~  .  .',
      // A'
      'C4 ~  E4 G4 B4 ~  G4 ~  E4 ~  D4 ~  C4 ~  E4 ~',
      'A3 ~  C4 E4 G4 ~  E4 ~  C4 ~  B3 ~  A3 ~  C4 ~',
      'F3 ~  A3 C4 E4 ~  C4 ~  A3 ~  G3 ~  F3 ~  A3 ~',
      'G3 ~  B3 D4 E4 ~  D4 ~  B3 ~  G3 ~  D4 ~  .  .',
      // C (Ultra-warm floating chords)
      'F3 ~  A3 ~  C4 ~  E4 ~  E3 ~  G3 ~  B3 ~  D4 ~',
      'D3 ~  F3 ~  A3 ~  C4 ~  C4 ~  E4 ~  G4 ~  E4 ~',
      'F3 ~  A3 ~  C4 ~  E4 ~  G3 ~  B3 ~  D4 ~  E4 ~',
      'C4 ~  E4 ~  G4 ~  B4 ~  C4 ~  ~  ~  .  .  .  .',
    ]),
    bass: parseBars([
      // A
      'C2 ~  ~  ~  ~  ~  G2 ~  C2 ~  ~  ~  ~  ~  .  .',
      'A1 ~  ~  ~  ~  ~  E2 ~  A1 ~  ~  ~  ~  ~  .  .',
      'F2 ~  ~  ~  ~  ~  C2 ~  F2 ~  ~  ~  ~  ~  .  .',
      'G1 ~  ~  ~  ~  ~  D2 ~  G1 ~  ~  ~  ~  ~  .  .',
      // B
      'E2 ~  ~  ~  ~  ~  B1 ~  E2 ~  ~  ~  ~  ~  .  .',
      'A1 ~  ~  ~  ~  ~  E2 ~  A1 ~  ~  ~  ~  ~  .  .',
      'D2 ~  ~  ~  ~  ~  A2 ~  D2 ~  ~  ~  ~  ~  .  .',
      'G1 ~  ~  ~  ~  ~  D2 ~  G1 ~  ~  ~  ~  ~  .  .',
      // A'
      'C2 ~  ~  ~  G2 ~  ~  ~  C2 ~  ~  ~  G2 ~  .  .',
      'A1 ~  ~  ~  E2 ~  ~  ~  A1 ~  ~  ~  E2 ~  .  .',
      'F2 ~  ~  ~  C2 ~  ~  ~  F2 ~  ~  ~  C2 ~  .  .',
      'G1 ~  ~  ~  D2 ~  ~  ~  G1 ~  ~  ~  D2 ~  .  .',
      // C
      'F2 ~  ~  ~  ~  ~  ~  ~  E2 ~  ~  ~  ~  ~  ~  ~',
      'D2 ~  ~  ~  ~  ~  ~  ~  C2 ~  ~  ~  ~  ~  ~  ~',
      'F2 ~  ~  ~  C2 ~  ~  ~  G1 ~  ~  ~  D2 ~  ~  ~',
      'C2 ~  ~  ~  ~  ~  ~  ~  .  .  .  .  .  .  .  .',
    ]),
    percussion: parsePercussionBars([
      // A (Feather-light lo-fi pulse — kick & soft hi-hat only)
      'K . . . . . H . . . . . H . . .',
      'K . . . . . H . . . . . H . . .',
      'K . . . . . H . . . . . H . . .',
      'K . . . . . H . . . . . . . . .',
      // B
      'K . . . . . H . . . . . H . . .',
      'K . . . . . H . . . . . H . . .',
      'K . . . . . H . . . . . H . . .',
      'K . . . . . H . . . . . . . . .',
      // A'
      'K . . . H . . . K . . . H . . .',
      'K . . . H . . . . . . . H . . .',
      'K . . . H . . . K . . . H . . .',
      'K . . . H . . . . . . . . . . .',
      // C (Almost silent campfire crackle)
      '. . . . H . . . . . . . . . . .',
      '. . . . H . . . . . . . . . . .',
      'K . . . . . . . . . . . H . . .',
      '. . . . . . . . . . . . . . . .',
    ]),
  },

  /**
   * THEME 7 — BOSS VICTORY FANFARE (NEW!)
   * "Fanfare Kemenangan Penjaga" (D Major / Lydian, 116 BPM, 16 bars / 256 steps, A–B–A'–C)
   * Triumphant heroic RPG victory fanfare loop for Boss defeat & Relic celebration.
   */
  boss_victory: {
    id: 'boss_victory',
    titleId: 'Fanfare Kemenangan Penjaga',
    subtitleId: 'Selebrasi Kemenangan Boss & Relik',
    bpm: 116,
    stepsPerBeat: 4,
    leadWaveform: 'square',
    harmonyWaveform: 'triangle',
    bassWaveform: 'triangle',
    leadVolume: 0.125,
    harmonyVolume: 0.09,
    bassVolume: 0.145,
    percussionVolume: 0.062,
    leadCutoff: 3200,
    harmonyCutoff: 2500,
    lead: parseBars([
      // Section A (Bars 1-4): Iconic JRPG heroic victory fanfare opening!
      'D5 ~  D5 D5 F#5 ~ A5 ~  G5 ~  F#5 E5 F#5 ~ ~  .',
      'B4 ~  D5 F#5 A5 ~ G5 F#5 E5 ~ ~  ~  .  .  A4 B4',
      'D5 ~  E5 F#5 G5 ~ B5 ~  A5 ~  F#5 ~  D5 ~  E5 F#5',
      'E5 ~  F#5 G5 A5 ~ E5 ~  D5 ~  ~  ~  .  .  .  .',
      // Section B (Bars 5-8): Noble coronation melody (Gmaj7 -> A -> F#m -> Bm -> Em -> A -> D)
      'B5 ~  ~  A5 G5 ~  F#5 ~ A5 ~  ~  G5 F#5 ~ E5 ~',
      'F#5 ~ ~  E5 D5 ~  B4 ~  D5 ~  ~  ~  .  .  E5 F#5',
      'G5 ~  B5 ~  A5 ~  G5 F#5 E5 ~ A5 ~  G5 ~  F#5 E5',
      'F#5 ~ ~  ~  A5 ~  ~  ~  D5 ~  ~  ~  .  .  .  .',
      // Section A' (Bars 9-12): Radiant reprise with soaring upper flourish
      'D5 ~  D5 E5 F#5 ~ A5 B5 G5 ~  F#5 E5 F#5 ~ A5 ~',
      'B5 ~  A5 G5 F#5 ~ E5 D5 E5 ~  ~  ~  .  .  A4 C#5',
      'D5 ~  F#5 A5 B5 ~ A5 G5 F#5 ~ A5 ~  D5 ~  E5 F#5',
      'G5 ~  F#5 E5 A5 ~ C#5 E5 D5 ~ ~  ~  .  .  .  .',
      // Section C (Bars 13-16): Warm proud epilogue so lingering on reward screen feels great
      'F#5 ~ ~  ~  .  .  E5 D5 G5 ~  ~  ~  .  .  F#5 E5',
      'D5 ~  ~  E5 F#5 ~ A5 ~  E5 ~  ~  ~  .  .  .  .',
      'G5 ~  F#5 ~ E5 ~  D5 ~  E5 ~  F#5 ~ G5 ~  A5 ~',
      'D5 ~  ~  ~  A5 ~  ~  ~  D5 ~  ~  ~  .  .  .  .',
    ]),
    harmony: parseBars([
      // A
      'D4 F#4 A4 D5 A4 F#4 D4 F#4 G3 B3 D4 G4 D4 B3 G3 B3',
      'B3 D4 F#4 B4 F#4 D4 B3 D4 A3 C#4 E4 A4 E4 C#4 A3 C#4',
      'D4 F#4 A4 D5 G3 B3 D4 G4 D4 F#4 A4 D5 A4 F#4 D4 F#4',
      'E3 G3 B3 E4 A3 C#4 E4 A4 D4 F#4 A4 D5 A4 F#4 D4 .',
      // B
      'G3 B3 D4 G4 D4 B3 G3 B3 A3 C#4 E4 A4 E4 C#4 A3 C#4',
      'F#3 A3 C#4 F#4 B3 D4 F#4 B4 F#4 D4 B3 D4 F#4 B4 D4 .',
      'E3 G3 B3 E4 G4 E4 B3 G3 A3 C#4 E4 A4 E4 C#4 A3 C#4',
      'D4 F#4 A4 D5 A4 F#4 D4 F#4 D4 F#4 A4 D5 A4 F#4 D4 .',
      // A'
      'D4 F#4 A4 D5 F#5 D5 A4 F#4 G3 B3 D4 G4 B4 G4 D4 B3',
      'B3 D4 F#4 B4 F#4 D4 B3 D4 A3 C#4 E4 A4 C#5 A4 E4 C#4',
      'D4 F#4 A4 D5 G3 B3 D4 G4 D4 F#4 A4 D5 A4 F#4 D4 F#4',
      'E3 G3 B3 E4 A3 C#4 E4 A4 D4 F#4 A4 D5 A4 F#4 D4 .',
      // C (Spacious celebratory glow)
      'B3 ~  D4 ~  F#4 ~ D4 ~  G3 ~  B3 ~  D4 ~  B3 ~',
      'D4 ~  F#4 ~ A4 ~  F#4 ~ A3 ~  C#4 ~ E4 ~  C#4 ~',
      'G3 ~  B3 ~  D4 ~  G4 ~  A3 ~  C#4 ~ E4 ~  G4 ~',
      'D4 F#4 A4 D5 A4 F#4 D4 . D4 ~ ~  ~  .  .  .  .',
    ]),
    bass: parseBars([
      // A
      'D2 ~  D2 D2 A2 ~  D2 ~  G2 ~  D2 ~  D2 ~  A2 ~',
      'B1 ~  F#2 ~ B2 ~  F#2 ~ A1 ~  E2 ~  A2 ~  E2 ~',
      'D2 ~  A2 ~  G2 ~  D2 ~  D2 ~  A2 ~  F#2 ~ D2 ~',
      'E2 ~  B2 ~  A2 ~  E2 ~  D2 ~  A2 ~  D2 ~  .  .',
      // B
      'G2 ~  D2 ~  G2 ~  B2 ~  A2 ~  E2 ~  A2 ~  C#2 ~',
      'F#2 ~ C#2 ~ B1 ~  F#2 ~ B1 ~  F#2 ~ B1 ~  .  .',
      'E2 ~  B2 ~  E2 ~  G2 ~  A1 ~  E2 ~  A2 ~  C#2 ~',
      'D2 ~  A2 ~  F#2 ~ A2 ~  D2 ~  A2 ~  D2 ~  .  .',
      // A'
      'D2 ~  D2 E2 F#2 ~ A2 ~  G2 ~  D2 ~  D2 ~  A2 ~',
      'B1 ~  F#2 ~ B2 ~  F#2 ~ A1 ~  E2 ~  A2 ~  C#2 ~',
      'D2 ~  A2 ~  G2 ~  B2 ~  D2 ~  A2 ~  F#2 ~ D2 ~',
      'E2 ~  B2 ~  A1 ~  E2 ~  D2 ~  A2 ~  D2 ~  .  .',
      // C
      'B1 ~  ~  ~  F#2 ~ ~  ~  G2 ~  ~  ~  D2 ~  ~  ~',
      'D2 ~  ~  ~  A2 ~  ~  ~  A1 ~  ~  ~  E2 ~  ~  ~',
      'G2 ~  D2 ~  E2 ~  B1 ~  A1 ~  C#2 ~ E2 ~  A2 ~',
      'D2 ~  ~  ~  A2 ~  ~  ~  D2 ~  ~  ~  .  .  .  .',
    ]),
    percussion: parsePercussionBars([
      // A (Fanfare triumph rhythm)
      'K . K K S . H . K . H . S . H .',
      'K . H . S . H K K . H . S . T .',
      'K . H . S . H . K . H K S . H .',
      'K . H K S . H S K . S . K . . .',
      // B
      'K . H . S . H . K . H . S . H .',
      'K . H . S . H . K . . . S . T .',
      'K . H . S . H K K . H . S . H .',
      'K . H . S . H . K . S . K . . .',
      // A'
      'K . K K S . H . K . H K S . H .',
      'K . H . S . H K K . H . S H T .',
      'K . H . S . H . K . H K S . H .',
      'K . H K S . H S K . S . K . . .',
      // C (Warm epilogue breather)
      'K . . . H . . . K . . . H . . .',
      'K . . . H . . . K . . . . . . .',
      'K . H . S . H . K . H . S . T .',
      'K . . . S . . . K . . . . . . .',
    ]),
  },
};

export const MUSIC_THEME_LIST: MusicTrackDefinition[] = [
  MUSIC_TRACKS.title,
  MUSIC_TRACKS.dungeon_explore,
  MUSIC_TRACKS.campfire_focus,
  MUSIC_TRACKS.guild_hall,
  MUSIC_TRACKS.boss_battle,
  MUSIC_TRACKS.boss_victory,
  MUSIC_TRACKS.master_tower,
];
