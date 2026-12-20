import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatStopwatchDuration, useStopwatch } from './useStopwatch';

describe('useStopwatch', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('formats durations as mm:ss cleanly', () => {
    expect(formatStopwatchDuration(0)).toBe('00:00');
    expect(formatStopwatchDuration(5)).toBe('00:05');
    expect(formatStopwatchDuration(65)).toBe('01:05');
    expect(formatStopwatchDuration(3729)).toBe('62:09');
  });

  it('starts, pauses, resumes, toggles, and resets accurately', () => {
    vi.useFakeTimers();
    let now = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    const { result } = renderHook(() => useStopwatch());
    expect(result.current.elapsedSeconds).toBe(0);
    expect(result.current.isRunning).toBe(false);
    expect(result.current.formatted).toBe('00:00');
    expect(result.current.toMinutes()).toBe(0);

    act(() => {
      result.current.start();
    });
    expect(result.current.isRunning).toBe(true);

    // Advance 25 seconds -> minimum 1 minute
    act(() => {
      now += 25_000;
      vi.advanceTimersByTime(250);
    });
    expect(result.current.elapsedSeconds).toBe(25);
    expect(result.current.formatted).toBe('00:25');
    expect(result.current.toMinutes()).toBe(1);

    // Pause and ensure time stops accumulating
    act(() => {
      result.current.pause();
    });
    expect(result.current.isRunning).toBe(false);

    act(() => {
      now += 60_000;
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.elapsedSeconds).toBe(25);

    // Resume via toggle for another 70 seconds -> total 95 seconds -> 2 minutes
    act(() => {
      result.current.toggle();
    });
    expect(result.current.isRunning).toBe(true);

    act(() => {
      now += 70_000;
      vi.advanceTimersByTime(250);
    });
    expect(result.current.elapsedSeconds).toBe(95);
    expect(result.current.formatted).toBe('01:35');
    expect(result.current.toMinutes()).toBe(2);

    // Reset clears everything
    act(() => {
      result.current.reset();
    });
    expect(result.current.elapsedSeconds).toBe(0);
    expect(result.current.isRunning).toBe(false);
    expect(result.current.formatted).toBe('00:00');
    expect(result.current.toMinutes()).toBe(0);
  });

  it('stays accurate via Date.now() delta even when backgrounded without interval ticks', () => {
    vi.useFakeTimers();
    let now = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    const { result } = renderHook(() => useStopwatch());

    act(() => {
      result.current.start();
    });

    // Simulate browser tab backgrounded for 14m 35s (875s) with zero interval ticks firing
    act(() => {
      now += 875_000;
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(result.current.elapsedSeconds).toBe(875);
    expect(result.current.formatted).toBe('14:35');
    expect(result.current.toMinutes()).toBe(15);
  });
});
