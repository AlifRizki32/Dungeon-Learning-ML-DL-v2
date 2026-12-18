import { useMemo } from 'react';
import { useGameStore } from '../store/useGameStore';

export type PerformanceMode = 'auto' | 'low' | 'high';

export interface HardwareDetectionResult {
  isLowSpec: boolean;
  reason: string;
}

interface NavigatorWithDeviceHints extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

let cachedHardwareDetection: HardwareDetectionResult | null = null;

/**
 * Resets the cached hardware detection result (intended for unit tests).
 */
export function resetHardwareDetectionCache(): void {
  cachedHardwareDetection = null;
}

/**
 * Detects low-spec / battery-constrained / reduced-motion devices once per browser session.
 * Completely SSR/Node-safe and avoids creating any WebGL probe context at boot.
 */
export function detectLowSpecHardware(): HardwareDetectionResult {
  // SSR / Node fallback: never crash and don't freeze a non-browser default into the cache
  if (typeof window === 'undefined') {
    return {
      isLowSpec: false,
      reason: 'Perangkat standar (non-browser)',
    };
  }

  if (cachedHardwareDetection) {
    return cachedHardwareDetection;
  }

  const reasons: string[] = [];

  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithDeviceHints) : undefined;

  if (nav) {
    const cores = nav.hardwareConcurrency;
    if (typeof cores === 'number' && Number.isFinite(cores) && cores > 0 && cores <= 4) {
      reasons.push(`CPU ${cores} core`);
    }

    const memory = nav.deviceMemory;
    if (typeof memory === 'number' && Number.isFinite(memory) && memory > 0 && memory <= 4) {
      reasons.push(`RAM ≤ ${memory} GB`);
    }

    if (nav.connection?.saveData === true) {
      reasons.push('Mode Hemat Data aktif');
    } else if (
      nav.connection?.effectiveType === 'slow-2g' ||
      nav.connection?.effectiveType === '2g'
    ) {
      reasons.push(`Koneksi lambat (${nav.connection.effectiveType})`);
    }

    const ua = typeof nav.userAgent === 'string' ? nav.userAgent : '';
    if (
      /Android\s+[4-8](?:\.|$|\s|;)|Android\s+Go|KaiOS|Opera Mini|UCBrowser|SwiftShader|llvmpipe/i.test(
        ua
      )
    ) {
      reasons.push('Perangkat mobile ringan / software renderer');
    }
  }

  if (typeof window.matchMedia === 'function') {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        reasons.push('Preferensi kurangi animasi OS');
      }
    } catch {
      // Ignore restricted matchMedia environments
    }
  }

  if (reasons.length > 0) {
    cachedHardwareDetection = {
      isLowSpec: true,
      reason: reasons.join(' · '),
    };
  } else {
    const cores =
      nav && typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
        ? nav.hardwareConcurrency
        : null;
    cachedHardwareDetection = {
      isLowSpec: false,
      reason: cores
        ? `Perangkat standar (${cores} core · performa penuh)`
        : 'Perangkat standar (performa penuh)',
    };
  }

  return cachedHardwareDetection;
}

/**
 * Combines the persisted user `performanceMode` ('auto' | 'low' | 'high') with
 * cached low-spec hardware detection.
 */
export function usePerformanceMode(): {
  mode: PerformanceMode;
  isLowSpec: boolean;
  detectedLowSpec: boolean;
  reason: string;
} {
  const mode = useGameStore((s) => s.performanceMode);
  const detected = detectLowSpecHardware();
  const isLowSpec = mode === 'low' || (mode === 'auto' && detected.isLowSpec);

  return useMemo(
    () => ({
      mode,
      isLowSpec,
      detectedLowSpec: detected.isLowSpec,
      reason: detected.reason,
    }),
    [mode, isLowSpec, detected.isLowSpec, detected.reason]
  );
}
