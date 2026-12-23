/**
 * Instant offline GeeksforGeeks Practice problem index hydration, URL parsing, and ranked search.
 * Pure TypeScript module with zero external dependencies.
 */

import type { Difficulty } from '../types/models';

export type GfgRawDifficulty = 'Basic' | 'Easy' | 'Medium' | 'Hard';

export interface GfgProblemMeta {
  id: number;
  title: string;
  slug: string;
  difficulty: Difficulty; // 'Basic' maps to 'Easy' for canonical tracker storage
  gfgDifficulty: GfgRawDifficulty;
  topics?: string[];
  companies?: string[];
}

export type CompactGfgTuple = [
  id: number,
  title: string,
  slug: string,
  difficultyCode: 0 | 1 | 2 | 3 | GfgRawDifficulty,
  topicIndices?: number[],
  companyIndices?: number[],
];

export interface CompactGfgIndexV1 {
  version: 1;
  source?: string;
  generatedAt?: string;
  count?: number;
  topics?: string[];
  companies?: string[];
  problems: CompactGfgTuple[];
}

export interface GfgSearchOptions {
  limit?: number;
  includeCompanies?: boolean;
}

interface PreparedEntry {
  meta: GfgProblemMeta;
  originalIdx: number;
  titleNorm: string;
  titleWords: string[];
  acronym: string;
  slugLower: string;
  topicsLower: string[];
  companiesLower: string[];
}

interface IndexCache {
  length: number;
  bySlug: Map<string, GfgProblemMeta>;
  entries: PreparedEntry[];
}

const indexCache = new WeakMap<readonly GfgProblemMeta[], IndexCache>();

function decodeGfgDifficulty(
  raw: unknown,
): { raw: GfgRawDifficulty; canonical: Difficulty } | null {
  if (raw === 0 || raw === 'Basic' || raw === 'basic' || raw === 'School' || raw === 'school') {
    return { raw: 'Basic', canonical: 'Easy' };
  }
  if (raw === 1 || raw === 'Easy' || raw === 'easy') {
    return { raw: 'Easy', canonical: 'Easy' };
  }
  if (raw === 2 || raw === 'Medium' || raw === 'medium') {
    return { raw: 'Medium', canonical: 'Medium' };
  }
  if (raw === 3 || raw === 'Hard' || raw === 'hard') {
    return { raw: 'Hard', canonical: 'Hard' };
  }
  return null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slugifyText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function resolveDictList(
  rawList: unknown,
  dict: readonly string[],
): string[] | undefined {
  if (!Array.isArray(rawList) || rawList.length === 0) return undefined;
  const resolved: string[] = [];
  for (const item of rawList) {
    if (typeof item === 'number') {
      const name = dict[item];
      if (name) resolved.push(name);
    } else if (typeof item === 'string' && item.trim()) {
      resolved.push(item.trim());
    }
  }
  return resolved.length > 0 ? resolved : undefined;
}

function hydrateTuple(
  tuple: unknown,
  topicDict: readonly string[],
  companyDict: readonly string[],
): GfgProblemMeta | null {
  if (!Array.isArray(tuple) || tuple.length < 4) return null;
  const id = typeof tuple[0] === 'number' ? tuple[0] : Number.parseInt(String(tuple[0]), 10);
  const title = typeof tuple[1] === 'string' ? tuple[1].trim() : '';
  const slug = typeof tuple[2] === 'string' ? tuple[2].trim().toLowerCase() : '';
  const diff = decodeGfgDifficulty(tuple[3]);

  if (!Number.isSafeInteger(id) || id <= 0 || !title || !slug || !diff) {
    return null;
  }

  const topics = resolveDictList(tuple[4], topicDict);
  const companies = resolveDictList(tuple[5], companyDict);

  const meta: GfgProblemMeta = {
    id,
    title,
    slug,
    difficulty: diff.canonical,
    gfgDifficulty: diff.raw,
  };
  if (topics) meta.topics = topics;
  if (companies) meta.companies = companies;
  return meta;
}

function hydrateObject(obj: unknown): GfgProblemMeta | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const rec = obj as Record<string, unknown>;
  const id = typeof rec.id === 'number' ? rec.id : Number.parseInt(String(rec.id ?? ''), 10);
  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  const slug = typeof rec.slug === 'string' ? rec.slug.trim().toLowerCase() : '';
  const diff = decodeGfgDifficulty(rec.gfgDifficulty ?? rec.difficulty);

  if (!Number.isSafeInteger(id) || id <= 0 || !title || !slug || !diff) {
    return null;
  }

  const meta: GfgProblemMeta = {
    id,
    title,
    slug,
    difficulty: diff.canonical,
    gfgDifficulty: diff.raw,
  };

  if (Array.isArray(rec.topics)) {
    const clean = rec.topics
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim());
    if (clean.length > 0) meta.topics = clean;
  }

  if (Array.isArray(rec.companies)) {
    const clean = rec.companies
      .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      .map((c) => c.trim());
    if (clean.length > 0) meta.companies = clean;
  }

  return meta;
}

/**
 * Hydrates the compact JSON format emitted by `scripts/build-gfg-index.mjs`
 * (or pre-hydrated object arrays) into `GfgProblemMeta[]`.
 */
export function hydrateGfgIndex(rawJson: unknown): GfgProblemMeta[] {
  if (!rawJson) return [];

  let topicDict: string[] = [];
  let companyDict: string[] = [];
  let rawRows: unknown[] = [];

  if (Array.isArray(rawJson)) {
    rawRows = rawJson;
  } else if (typeof rawJson === 'object') {
    const obj = rawJson as Record<string, unknown>;
    if (Array.isArray(obj.topics)) {
      topicDict = obj.topics.filter((t): t is string => typeof t === 'string');
    }
    if (Array.isArray(obj.companies)) {
      companyDict = obj.companies.filter((c): c is string => typeof c === 'string');
    }
    if (Array.isArray(obj.problems)) {
      rawRows = obj.problems;
    }
  }

  const result: GfgProblemMeta[] = [];
  for (const row of rawRows) {
    const item = Array.isArray(row)
      ? hydrateTuple(row, topicDict, companyDict)
      : hydrateObject(row);
    if (item) {
      result.push(item);
    }
  }
  return result;
}

function getCache(index: readonly GfgProblemMeta[]): IndexCache {
  const existing = indexCache.get(index);
  if (existing && existing.length === index.length) {
    return existing;
  }

  const bySlug = new Map<string, GfgProblemMeta>();
  const entries: PreparedEntry[] = new Array(index.length);

  for (let i = 0; i < index.length; i++) {
    const meta = index[i];
    const slugLower = meta.slug.toLowerCase();
    bySlug.set(slugLower, meta);

    const titleNorm = normalizeText(meta.title);
    const titleWords = titleNorm ? titleNorm.split(' ') : [];
    let acronym = '';
    for (let w = 0; w < titleWords.length; w++) {
      const ch = titleWords[w][0];
      if (ch) acronym += ch;
    }

    entries[i] = {
      meta,
      originalIdx: i,
      titleNorm,
      titleWords,
      acronym,
      slugLower,
      topicsLower: meta.topics ? meta.topics.map((t) => normalizeText(t)) : [],
      companiesLower: meta.companies ? meta.companies.map((c) => normalizeText(c)) : [],
    };
  }

  const built: IndexCache = {
    length: index.length,
    bySlug,
    entries,
  };
  indexCache.set(index, built);
  return built;
}

const GFG_PROBLEM_URL_REGEX =
  /(?:https?:\/\/)?(?:www\.|practice\.)?geeksforgeeks\.org\/problems\/([a-z0-9][a-z0-9-]*)(?:\/[^\s?#]*)?(?:[?#][^\s]*)?/i;

const GFG_HOST_REGEX =
  /(?:https?:\/\/)?(?:www\.|practice\.)?geeksforgeeks\.org(?:\/|$)/i;

/**
 * Extracts the problem slug from a GeeksforGeeks Practice problem URL.
 */
export function parseGfgUrl(input: string): { slug: string } | null {
  if (!input || typeof input !== 'string') return null;
  const match = input.trim().match(GFG_PROBLEM_URL_REGEX);
  if (!match || !match[1]) return null;
  const slug = match[1].toLowerCase().replace(/^-+|-+$/g, '');
  if (!slug) return null;
  return { slug };
}

/**
 * Returns true if the URL belongs to GeeksforGeeks.
 */
export function isGfgProblemUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return GFG_HOST_REGEX.test(url.trim());
}

/**
 * Builds the canonical GeeksforGeeks Practice problem URL from a slug.
 */
export function buildGfgUrl(slug: string): string {
  const cleanSlug = slug
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
  return `https://www.geeksforgeeks.org/problems/${cleanSlug}/1`;
}

/**
 * O(1) cached lookup by GFG problem slug (case-insensitive).
 */
export function findGfgProblemBySlug(
  index: readonly GfgProblemMeta[],
  slug: string,
): GfgProblemMeta | undefined {
  if (!slug || index.length === 0) return undefined;
  const clean = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!clean) return undefined;
  return getCache(index).bySlug.get(clean);
}

function matchCompanyScore(companiesLower: readonly string[], tok: string): number {
  let best = 0;
  for (let i = 0; i < companiesLower.length; i++) {
    const c = companiesLower[i];
    if (c === tok) return 3;
    if (best < 2 && c.startsWith(tok)) best = 2;
    else if (best < 1 && c.includes(tok)) best = 1;
  }
  return best;
}

function scoreEntry(
  entry: PreparedEntry,
  qNorm: string,
  qSlug: string,
  tokens: readonly string[],
  compactAlpha: string,
  includeCompanies: boolean,
): number {
  const { titleNorm, titleWords, slugLower, acronym, topicsLower, companiesLower } = entry;

  // 1. Exact title or slug match
  if (titleNorm === qNorm || slugLower === qSlug) {
    return 9500;
  }

  // 2. Title prefix match
  if (titleNorm.startsWith(qNorm)) {
    return 8000 - Math.min(400, titleNorm.length - qNorm.length);
  }

  // 3. Slug prefix match
  if (qSlug.length >= 2 && slugLower.startsWith(qSlug)) {
    return 7600 - Math.min(400, slugLower.length - qSlug.length);
  }

  // 4. Contiguous substring in normalized title
  const subIdx = titleNorm.indexOf(qNorm);
  if (subIdx !== -1) {
    const atWordStart = subIdx === 0 || titleNorm[subIdx - 1] === ' ';
    const base = atWordStart ? 6800 : 5600;
    return base - Math.min(500, subIdx * 8) - Math.min(200, titleNorm.length - qNorm.length);
  }

  // 5. Direct company tag query (when enabled)
  if (includeCompanies && qNorm.length >= 2 && companiesLower.length > 0) {
    for (let i = 0; i < companiesLower.length; i++) {
      const c = companiesLower[i];
      if (c === qNorm) return 5200;
      if (c.startsWith(qNorm)) return 4900;
    }
  }

  // 6. Multi-token match (title/slug, plus company tags when enabled)
  if (tokens.length > 1) {
    let allMatched = true;
    let exactTitle = 0;
    let prefixTitle = 0;
    let subTitle = 0;
    let companyHits = 0;
    let lastWordPos = -1;
    let inOrder = true;

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      let matchedWordIdx = -1;
      let matchQuality = 0;

      for (let w = 0; w < titleWords.length; w++) {
        const word = titleWords[w];
        if (word === tok) {
          matchedWordIdx = w;
          matchQuality = 3;
          break;
        }
        if (matchQuality < 2 && word.startsWith(tok)) {
          matchedWordIdx = w;
          matchQuality = 2;
        } else if (matchQuality < 1 && word.includes(tok)) {
          matchedWordIdx = w;
          matchQuality = 1;
        }
      }

      if (matchQuality === 0 && slugLower.includes(tok)) {
        matchQuality = 1;
      }

      if (matchQuality > 0) {
        if (matchQuality === 3) exactTitle++;
        else if (matchQuality === 2) prefixTitle++;
        else subTitle++;
        if (matchedWordIdx !== -1) {
          if (matchedWordIdx < lastWordPos) inOrder = false;
          lastWordPos = matchedWordIdx;
        }
      } else if (includeCompanies && companiesLower.length > 0) {
        const cScore = matchCompanyScore(companiesLower, tok);
        if (cScore > 0) {
          companyHits += cScore;
        } else {
          allMatched = false;
          break;
        }
      } else {
        allMatched = false;
        break;
      }
    }

    if (allMatched) {
      return (
        4400 +
        exactTitle * 260 +
        prefixTitle * 160 +
        subTitle * 80 +
        companyHits * 180 +
        (inOrder && exactTitle + prefixTitle + subTitle > 0 ? 250 : 0) -
        Math.min(250, titleNorm.length)
      );
    }
  }

  // 7. Acronym match
  if (compactAlpha.length >= 2 && compactAlpha.length <= 6 && acronym.startsWith(compactAlpha)) {
    return 3200 - (acronym.length - compactAlpha.length) * 100;
  }

  // 8. Topic tag fallback
  if (qNorm.length >= 3 && topicsLower.length > 0) {
    for (let i = 0; i < topicsLower.length; i++) {
      if (topicsLower[i] === qNorm) return 2200;
      if (topicsLower[i].startsWith(qNorm)) return 1800;
      if (topicsLower[i].includes(qNorm)) return 1400;
    }
  }

  // 9. Company substring fallback (when enabled and query >= 3 chars)
  if (includeCompanies && qNorm.length >= 3 && companiesLower.length > 0) {
    for (let i = 0; i < companiesLower.length; i++) {
      if (companiesLower[i].includes(qNorm)) return 1600;
    }
  }

  return 0;
}

/**
 * Instant ranked search over the local GeeksforGeeks Practice problem index.
 * Preserves submission-popularity order (`originalIdx`) on score ties.
 */
export function searchGfgProblems(
  index: readonly GfgProblemMeta[],
  query: string,
  options: GfgSearchOptions = {},
): GfgProblemMeta[] {
  const limit = options.limit ?? 10;
  const includeCompanies = options.includeCompanies ?? true;
  if (!query || limit <= 0 || index.length === 0) return [];
  const trimmed = query.trim();
  if (!trimmed) return [];

  const cache = getCache(index);

  // 1. Direct GFG problem URL match
  const parsedUrl = parseGfgUrl(trimmed);
  if (parsedUrl) {
    const exact = cache.bySlug.get(parsedUrl.slug);
    if (exact) return [exact];
    const slugTokens = parsedUrl.slug
      .replace(/-\d{6,}$/, '')
      .split('-')
      .filter(Boolean);
    if (slugTokens.length > 0) {
      return searchGfgProblems(index, slugTokens.join(' '), options);
    }
    return [];
  }

  const qNorm = normalizeText(trimmed);
  if (!qNorm) return [];
  const qSlug = slugifyText(trimmed);
  const tokens = qNorm.split(' ');
  const compactAlpha = qNorm.replace(/[^a-z]/g, '');

  const scored: Array<{ meta: GfgProblemMeta; score: number; originalIdx: number }> = [];

  for (let i = 0; i < cache.entries.length; i++) {
    const entry = cache.entries[i];
    const score = scoreEntry(entry, qNorm, qSlug, tokens, compactAlpha, includeCompanies);
    if (score > 0) {
      scored.push({ meta: entry.meta, score, originalIdx: entry.originalIdx });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.originalIdx - b.originalIdx);
  return scored.slice(0, limit).map((s) => s.meta);
}
