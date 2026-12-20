import { useCallback, useEffect, useState } from 'react';
import {
  findProblemByNumber,
  findProblemBySlug,
  hydrateLeetCodeIndex,
  parseLeetCodeUrl,
  searchLeetCodeProblems,
  type LeetCodeProblemMeta,
} from '../lib/leetcodeSearch';

export interface UseLeetCodeIndexOptions {
  /** Override index URL (defaults to `${BASE_URL}data/leetcode-index.json`). */
  indexUrl?: string;
}

export interface UseLeetCodeIndexResult {
  index: LeetCodeProblemMeta[];
  loading: boolean;
  error: string | null;
  search: (query: string, limit?: number) => LeetCodeProblemMeta[];
  findByNumber: (num: number) => LeetCodeProblemMeta | undefined;
  findBySlug: (slug: string) => LeetCodeProblemMeta | undefined;
  parseUrl: (url: string) => { slug: string } | null;
  reload: () => Promise<void>;
}

let cachedIndex: LeetCodeProblemMeta[] | null = null;
let cachedUrl: string | null = null;
let inflightLoad: Promise<LeetCodeProblemMeta[]> | null = null;

function getDefaultIndexUrl(): string {
  const base = import.meta.env?.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}data/leetcode-index.json`;
}

async function fetchAndHydrateIndex(url: string): Promise<LeetCodeProblemMeta[]> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Failed to load LeetCode index (HTTP ${response.status})`);
  }

  const raw: unknown = await response.json();
  const hydrated = hydrateLeetCodeIndex(raw);
  if (hydrated.length === 0) {
    throw new Error('LeetCode index payload contained no valid problems');
  }

  cachedIndex = hydrated;
  cachedUrl = url;
  return hydrated;
}

function loadIndexOnce(url: string): Promise<LeetCodeProblemMeta[]> {
  if (cachedIndex && cachedUrl === url) {
    return Promise.resolve(cachedIndex);
  }
  if (inflightLoad && cachedUrl === url) {
    return inflightLoad;
  }

  cachedUrl = url;
  const promise = fetchAndHydrateIndex(url).finally(() => {
    if (inflightLoad === promise) {
      inflightLoad = null;
    }
  });
  inflightLoad = promise;
  return promise;
}

/**
 * Resets module-level cache (intended for unit tests and manual cache resets).
 */
export function resetLeetCodeIndexCache(): void {
  cachedIndex = null;
  cachedUrl = null;
  inflightLoad = null;
}

/**
 * Lazily fetches and hydrates the local offline LeetCode index once per session,
 * with graceful offline/error fallback so manual and URL entry always continue working.
 */
export function useLeetCodeIndex(
  options: UseLeetCodeIndexOptions = {},
): UseLeetCodeIndexResult {
  const targetUrl = options.indexUrl ?? getDefaultIndexUrl();
  const hasWarmCache = cachedIndex !== null && cachedUrl === targetUrl;

  const [index, setIndex] = useState<LeetCodeProblemMeta[]>(() =>
    hasWarmCache && cachedIndex ? cachedIndex : [],
  );
  const [loading, setLoading] = useState<boolean>(() => !hasWarmCache);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cachedIndex && cachedUrl === targetUrl) {
      setIndex(cachedIndex);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    loadIndexOnce(targetUrl)
      .then((loaded) => {
        if (!cancelled) {
          setIndex(loaded);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : 'Unable to load offline LeetCode index';
          setIndex([]);
          setLoading(false);
          setError(message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  const reload = useCallback(async (): Promise<void> => {
    resetLeetCodeIndexCache();
    setLoading(true);
    setError(null);
    try {
      const loaded = await loadIndexOnce(targetUrl);
      setIndex(loaded);
      setError(null);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to load offline LeetCode index';
      setIndex([]);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [targetUrl]);

  const search = useCallback(
    (query: string, limit = 10): LeetCodeProblemMeta[] =>
      searchLeetCodeProblems(index, query, limit),
    [index],
  );

  const findByNumber = useCallback(
    (num: number): LeetCodeProblemMeta | undefined =>
      findProblemByNumber(index, num),
    [index],
  );

  const findBySlug = useCallback(
    (slug: string): LeetCodeProblemMeta | undefined =>
      findProblemBySlug(index, slug),
    [index],
  );

  const parseUrl = useCallback(
    (url: string): { slug: string } | null => parseLeetCodeUrl(url),
    [],
  );

  return {
    index,
    loading,
    error,
    search,
    findByNumber,
    findBySlug,
    parseUrl,
    reload,
  };
}
