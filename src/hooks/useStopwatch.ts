import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseStopwatchResult {
  elapsedSeconds: number;
  isRunning: boolean;
  /** Formatted as mm:ss (e.g. "00:00", "05:09", "62:15"). */
  formatted: string;
  start: () => void;
  pause: () => void;
  toggle: () => void;
  reset: () => void;
  /**
   * Returns 0 when unused (`elapsedSeconds === 0`), otherwise rounds to nearest minute
   * with a minimum of 1 minute (`Math.max(1, Math.round(seconds / 60))`).
   */
  toMinutes: () => number;
}

export function formatStopwatchDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Lightweight, background-tab-accurate stopwatch hook for the Quick-Log bar.
 * Uses `Date.now()` deltas rather than tick counting so elapsed time remains exact
 * while the user solves on LeetCode in another browser tab.
 */
export function useStopwatch(): UseStopwatchResult {
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);

  const accumulatedMsRef = useRef<number>(0);
  const startedAtRef = useRef<number | null>(null);

  const computeLiveElapsedMs = useCallback((): number => {
    const runningDelta =
      startedAtRef.current !== null
        ? Math.max(0, Date.now() - startedAtRef.current)
        : 0;
    return accumulatedMsRef.current + runningDelta;
  }, []);

  const syncDisplay = useCallback(() => {
    const nextSeconds = Math.floor(computeLiveElapsedMs() / 1000);
    setElapsedSeconds((prev) => (prev === nextSeconds ? prev : nextSeconds));
  }, [computeLiveElapsedMs]);

  useEffect(() => {
    if (!isRunning) return;

    syncDisplay();
    const timerId = window.setInterval(syncDisplay, 250);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncDisplay();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isRunning, syncDisplay]);

  const start = useCallback(() => {
    if (startedAtRef.current !== null) return;
    startedAtRef.current = Date.now();
    setIsRunning(true);
  }, []);

  const pause = useCallback(() => {
    if (startedAtRef.current === null) return;
    accumulatedMsRef.current += Math.max(0, Date.now() - startedAtRef.current);
    startedAtRef.current = null;
    setIsRunning(false);
    const nextSeconds = Math.floor(accumulatedMsRef.current / 1000);
    setElapsedSeconds(nextSeconds);
  }, []);

  const toggle = useCallback(() => {
    if (startedAtRef.current !== null) {
      pause();
    } else {
      start();
    }
  }, [pause, start]);

  const reset = useCallback(() => {
    accumulatedMsRef.current = 0;
    startedAtRef.current = null;
    setIsRunning(false);
    setElapsedSeconds(0);
  }, []);

  const toMinutes = useCallback((): number => {
    const liveSeconds = Math.floor(computeLiveElapsedMs() / 1000);
    if (liveSeconds <= 0) return 0;
    return Math.max(1, Math.round(liveSeconds / 60));
  }, [computeLiveElapsedMs]);

  return {
    elapsedSeconds,
    isRunning,
    formatted: formatStopwatchDuration(elapsedSeconds),
    start,
    pause,
    toggle,
    reset,
    toMinutes,
  };
}
