import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetGfgIndexCache, useGfgIndex } from './useGfgIndex';

const MOCK_GFG_INDEX = {
  version: 1,
  source: 'test-fixture',
  topics: ['Arrays'],
  companies: ['Amazon'],
  problems: [[701236, 'Indexes of Subarray Sum', 'subarray-with-given-sum-1587115621', 2, [0], [0]]],
};

describe('useGfgIndex', () => {
  beforeEach(() => {
    resetGfgIndexCache();
  });

  afterEach(() => {
    resetGfgIndexCache();
    vi.unstubAllGlobals();
  });

  it('fetches, hydrates, and caches the GFG index across hook mounts', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(MOCK_GFG_INDEX), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = renderHook(() => useGfgIndex({ indexUrl: '/data/gfg-index.json' }));
    await waitFor(() => expect(first.result.current.loading).toBe(false));

    expect(first.result.current.error).toBeNull();
    expect(first.result.current.index).toHaveLength(1);
    expect(first.result.current.search('amazon')[0]?.title).toBe('Indexes of Subarray Sum');
    expect(first.result.current.search('amazon', { includeCompanies: false })).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = renderHook(() => useGfgIndex({ indexUrl: '/data/gfg-index.json' }));
    expect(second.result.current.loading).toBe(false);
    expect(second.result.current.index).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('surfaces a clean error state when fetch fails so manual entry stays usable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Server error', { status: 500 })),
    );

    const { result } = renderHook(() => useGfgIndex({ indexUrl: '/data/gfg-index.json' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.index).toHaveLength(0);
    expect(result.current.error).toMatch(/HTTP 500/i);
  });
});
