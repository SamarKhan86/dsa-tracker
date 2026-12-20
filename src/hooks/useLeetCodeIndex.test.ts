import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetLeetCodeIndexCache,
  useLeetCodeIndex,
} from './useLeetCodeIndex';

const SAMPLE_COMPACT_INDEX = {
  version: 1,
  source: 'leetcode-graphql',
  generatedAt: '2026-12-20T00:00:00.000Z',
  count: 3,
  topics: ['Array', 'Hash Table', 'Prefix Sum'],
  problems: [
    [1, 'Two Sum', '', 1, 0, [0, 1]],
    [50, 'Pow(x, n)', 'powx-n', 2, 0, []],
    [560, 'Subarray Sum Equals K', '', 2, 0, [0, 1, 2]],
  ],
};

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('useLeetCodeIndex', () => {
  beforeEach(() => {
    resetLeetCodeIndexCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetLeetCodeIndexCache();
  });

  it('fetches, hydrates, and caches the index across remounts without refetching', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(makeJsonResponse(SAMPLE_COMPACT_INDEX));

    const first = renderHook(() => useLeetCodeIndex());
    expect(first.result.current.loading).toBe(true);

    await waitFor(() => {
      expect(first.result.current.loading).toBe(false);
    });

    expect(first.result.current.error).toBeNull();
    expect(first.result.current.index).toHaveLength(3);
    expect(first.result.current.findByNumber(560)?.title).toBe(
      'Subarray Sum Equals K',
    );
    expect(first.result.current.findBySlug('powx-n')?.id).toBe(50);
    expect(first.result.current.search('subarray sum')[0]?.id).toBe(560);
    expect(
      first.result.current.parseUrl(
        'https://leetcode.com/problems/subarray-sum-equals-k/description/',
      ),
    ).toEqual({ slug: 'subarray-sum-equals-k' });

    first.unmount();

    // Second mount should hit warm module cache immediately with zero extra network requests
    const second = renderHook(() => useLeetCodeIndex());
    expect(second.result.current.loading).toBe(false);
    expect(second.result.current.index).toHaveLength(3);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('/data/leetcode-index.json', {
      headers: { Accept: 'application/json' },
    });
  });

  it('deduplicates concurrent mounts into a single fetch', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(makeJsonResponse(SAMPLE_COMPACT_INDEX));

    const a = renderHook(() => useLeetCodeIndex());
    const b = renderHook(() => useLeetCodeIndex());

    await waitFor(() => {
      expect(a.result.current.loading).toBe(false);
      expect(b.result.current.loading).toBe(false);
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(a.result.current.index).toHaveLength(3);
    expect(b.result.current.index).toHaveLength(3);
  });

  it('falls back gracefully on offline/network failure and recovers via reload()', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce(makeJsonResponse(SAMPLE_COMPACT_INDEX));

    const { result } = renderHook(() => useLeetCodeIndex());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toContain('Network offline');
    expect(result.current.index).toEqual([]);
    expect(result.current.search('560')).toEqual([]);
    // URL parsing remains fully operational offline
    expect(
      result.current.parseUrl('https://leetcode.com/problems/two-sum/'),
    ).toEqual({ slug: 'two-sum' });

    await act(async () => {
      await result.current.reload();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
    expect(result.current.index).toHaveLength(3);
    expect(result.current.findByNumber(1)?.title).toBe('Two Sum');
  });
});
