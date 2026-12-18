import { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function getInitialOsReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    return false;
  }
}

/**
 * Combines the OS-level `prefers-reduced-motion: reduce` media query with the
 * in-game `reduceMotion` accessibility setting from `useGameStore`.
 */
export function useReducedMotion(): boolean {
  const storeReduceMotion = useGameStore((s) => s.reduceMotion);
  const [osReduceMotion, setOsReduceMotion] = useState<boolean>(getInitialOsReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setOsReduceMotion(mediaQuery.matches);
    update();

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', update);
      return () => mediaQuery.removeEventListener('change', update);
    }

    // Legacy Safari fallback
    if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(update);
      return () => mediaQuery.removeListener(update);
    }
  }, []);

  return storeReduceMotion || osReduceMotion;
}
