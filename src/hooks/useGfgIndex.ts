import { useCallback, useEffect, useState } from 'react';
import {
  findGfgProblemBySlug,
  hydrateGfgIndex,
  parseGfgUrl,
  searchGfgProblems,
  type GfgProblemMeta,
  type GfgSearchOptions,
} from '../lib/gfgSearch';

export interface UseGfgIndexOptions {
  /** Override index URL (defaults to `${BASE_URL}data/gfg-index.json`). */
  indexUrl?: string;
}

export interface UseGfgIndexResult {
  index: GfgProblemMeta[];
  loading: boolean;
  error: string | null;
  search: (query: string, options?: GfgSearchOptions) => GfgProblemMeta[];
  findBySlug: (slug: string) => GfgProblemMeta | undefined;
  parseUrl: (url: string) => { slug: string } | null;
  reload: () => Promise<void>;
}

let cachedIndex: GfgProblemMeta[] | null = null;
let cachedUrl: string | null = null;
let inflightLoad: Promise<GfgProblemMeta[]> | null = null;

function getDefaultIndexUrl(): string {
  const base = import.meta.env?.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}data/gfg-index.json`;
}

async function fetchAndHydrateIndex(url: string): Promise<GfgProblemMeta[]> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Failed to load GFG index (HTTP ${response.status})`);
  }

  const raw: unknown = await response.json();
  const hydrated = hydrateGfgIndex(raw);
  if (hydrated.length === 0) {
    throw new Error('GFG index payload contained no valid problems');
  }

  cachedIndex = hydrated;
  cachedUrl = url;
  return hydrated;
}

function loadIndexOnce(url: string): Promise<GfgProblemMeta[]> {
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
export function resetGfgIndexCache(): void {
  cachedIndex = null;
  cachedUrl = null;
  inflightLoad = null;
}

/**
 * Lazily fetches and hydrates the local offline GeeksforGeeks Practice index
 * once per session, with graceful offline/error fallback so manual entry always works.
 */
export function useGfgIndex(
  options: UseGfgIndexOptions = {},
): UseGfgIndexResult {
  const targetUrl = options.indexUrl ?? getDefaultIndexUrl();
  const hasWarmCache = cachedIndex !== null && cachedUrl === targetUrl;

  const [index, setIndex] = useState<GfgProblemMeta[]>(() =>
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
              : 'Unable to load offline GFG index';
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
    resetGfgIndexCache();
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
          : 'Unable to load offline GFG index';
      setIndex([]);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [targetUrl]);

  const search = useCallback(
    (query: string, searchOptions?: GfgSearchOptions): GfgProblemMeta[] =>
      searchGfgProblems(index, query, searchOptions),
    [index],
  );

  const findBySlug = useCallback(
    (slug: string): GfgProblemMeta | undefined =>
      findGfgProblemBySlug(index, slug),
    [index],
  );

  const parseUrl = useCallback(
    (url: string): { slug: string } | null => parseGfgUrl(url),
    [],
  );

  return {
    index,
    loading,
    error,
    search,
    findBySlug,
    parseUrl,
    reload,
  };
}
