/**
 * Instant offline LeetCode problem index hydration, URL parsing, and ranked search.
 * Pure TypeScript module with zero external dependencies.
 */

export type LeetCodeDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface LeetCodeProblemMeta {
  id: number;
  title: string;
  slug: string;
  difficulty: LeetCodeDifficulty;
  topics?: string[];
  paidOnly?: boolean;
}

export type CompactProblemTuple = [
  id: number,
  title: string,
  slugOrEmpty: string,
  difficultyCode: 1 | 2 | 3 | 'E' | 'M' | 'H' | LeetCodeDifficulty,
  paidFlag?: 0 | 1 | boolean,
  topicIndices?: number[],
];

export interface CompactLeetCodeIndexV1 {
  version: 1;
  source?: string;
  generatedAt?: string;
  count?: number;
  topics?: string[];
  problems: CompactProblemTuple[];
}

interface PreparedEntry {
  meta: LeetCodeProblemMeta;
  idStr: string;
  titleNorm: string;
  titleWords: string[];
  acronym: string;
  slugLower: string;
  topicsLower: string[];
}

interface IndexCache {
  length: number;
  byId: Map<number, LeetCodeProblemMeta>;
  bySlug: Map<string, LeetCodeProblemMeta>;
  entries: PreparedEntry[];
}

const indexCache = new WeakMap<readonly LeetCodeProblemMeta[], IndexCache>();

/**
 * Deterministic title-to-slug helper matching build-leetcode-index.mjs.
 */
export function slugifyLeetCodeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function decodeDifficulty(raw: unknown): LeetCodeDifficulty | null {
  if (raw === 1 || raw === 'E' || raw === 'Easy' || raw === 'easy') return 'Easy';
  if (raw === 2 || raw === 'M' || raw === 'Medium' || raw === 'medium') return 'Medium';
  if (raw === 3 || raw === 'H' || raw === 'Hard' || raw === 'hard') return 'Hard';
  return null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function hydrateTuple(tuple: unknown, topicDict: readonly string[]): LeetCodeProblemMeta | null {
  if (!Array.isArray(tuple) || tuple.length < 4) return null;
  const id = typeof tuple[0] === 'number' ? tuple[0] : Number.parseInt(String(tuple[0]), 10);
  const title = typeof tuple[1] === 'string' ? tuple[1].trim() : '';
  const rawSlug = typeof tuple[2] === 'string' ? tuple[2].trim().toLowerCase() : '';
  const difficulty = decodeDifficulty(tuple[3]);

  if (!Number.isSafeInteger(id) || id <= 0 || !title || !difficulty) {
    return null;
  }

  const slug = rawSlug || slugifyLeetCodeTitle(title);
  const paidOnly = tuple[4] === 1 || tuple[4] === true;
  const rawTopics = tuple[5];

  let topics: string[] | undefined;
  if (Array.isArray(rawTopics) && rawTopics.length > 0) {
    const resolved: string[] = [];
    for (const item of rawTopics) {
      if (typeof item === 'number') {
        const name = topicDict[item];
        if (name) resolved.push(name);
      } else if (typeof item === 'string' && item.trim()) {
        resolved.push(item.trim());
      }
    }
    if (resolved.length > 0) {
      topics = resolved;
    }
  }

  const meta: LeetCodeProblemMeta = { id, title, slug, difficulty };
  if (topics) meta.topics = topics;
  if (paidOnly) meta.paidOnly = true;
  return meta;
}

function hydrateObject(obj: unknown): LeetCodeProblemMeta | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const rec = obj as Record<string, unknown>;
  const id = typeof rec.id === 'number' ? rec.id : Number.parseInt(String(rec.id ?? ''), 10);
  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  const rawSlug = typeof rec.slug === 'string' ? rec.slug.trim().toLowerCase() : '';
  const difficulty = decodeDifficulty(rec.difficulty);

  if (!Number.isSafeInteger(id) || id <= 0 || !title || !difficulty) {
    return null;
  }

  const slug = rawSlug || slugifyLeetCodeTitle(title);
  const meta: LeetCodeProblemMeta = { id, title, slug, difficulty };

  if (Array.isArray(rec.topics)) {
    const cleanTopics = rec.topics
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim());
    if (cleanTopics.length > 0) {
      meta.topics = cleanTopics;
    }
  }

  if (rec.paidOnly === true) {
    meta.paidOnly = true;
  }

  return meta;
}

/**
 * Hydrates the compact JSON format emitted by `scripts/build-leetcode-index.mjs`
 * (as well as raw tuple arrays or pre-hydrated object arrays) into `LeetCodeProblemMeta[]`.
 */
export function hydrateLeetCodeIndex(rawJson: unknown): LeetCodeProblemMeta[] {
  if (!rawJson) return [];

  let topicDict: string[] = [];
  let rawRows: unknown[] = [];

  if (Array.isArray(rawJson)) {
    rawRows = rawJson;
  } else if (typeof rawJson === 'object') {
    const obj = rawJson as Record<string, unknown>;
    if (Array.isArray(obj.topics)) {
      topicDict = obj.topics.filter((t): t is string => typeof t === 'string');
    }
    if (Array.isArray(obj.problems)) {
      rawRows = obj.problems;
    }
  }

  const result: LeetCodeProblemMeta[] = [];
  for (const row of rawRows) {
    const item = Array.isArray(row) ? hydrateTuple(row, topicDict) : hydrateObject(row);
    if (item) {
      result.push(item);
    }
  }

  return result;
}

function getCache(index: readonly LeetCodeProblemMeta[]): IndexCache {
  const existing = indexCache.get(index);
  if (existing && existing.length === index.length) {
    return existing;
  }

  const byId = new Map<number, LeetCodeProblemMeta>();
  const bySlug = new Map<string, LeetCodeProblemMeta>();
  const entries: PreparedEntry[] = new Array(index.length);

  for (let i = 0; i < index.length; i++) {
    const meta = index[i];
    byId.set(meta.id, meta);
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
      idStr: String(meta.id),
      titleNorm,
      titleWords,
      acronym,
      slugLower,
      topicsLower: meta.topics ? meta.topics.map((t) => t.toLowerCase()) : [],
    };
  }

  const built: IndexCache = {
    length: index.length,
    byId,
    bySlug,
    entries,
  };
  indexCache.set(index, built);
  return built;
}

const LEETCODE_URL_REGEX =
  /(?:https?:\/\/)?(?:www\.)?leetcode\.(?:com|cn)\/problems\/([a-z0-9][a-z0-9-]*)(?:\/[^\s?#]*)?(?:[?#][^\s]*)?/i;

/**
 * Extracts the problem slug from a LeetCode problem URL (handles protocol-less URLs,
 * `/description/`, `/submissions/`, `/solutions/`, query params, and fragments).
 */
export function parseLeetCodeUrl(input: string): { slug: string } | null {
  if (!input || typeof input !== 'string') return null;
  const match = input.trim().match(LEETCODE_URL_REGEX);
  if (!match || !match[1]) return null;
  const slug = match[1].toLowerCase().replace(/^-+|-+$/g, '');
  if (!slug) return null;
  return { slug };
}

/**
 * Builds the canonical LeetCode problem URL from a slug.
 */
export function buildLeetCodeUrl(slug: string): string {
  const cleanSlug = slug
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
  return `https://leetcode.com/problems/${cleanSlug}/`;
}

/**
 * O(1) cached lookup by LeetCode problem number.
 */
export function findProblemByNumber(
  index: readonly LeetCodeProblemMeta[],
  num: number
): LeetCodeProblemMeta | undefined {
  if (!Number.isSafeInteger(num) || num <= 0 || index.length === 0) return undefined;
  return getCache(index).byId.get(num);
}

/**
 * O(1) cached lookup by problem slug (case-insensitive).
 */
export function findProblemBySlug(
  index: readonly LeetCodeProblemMeta[],
  slug: string
): LeetCodeProblemMeta | undefined {
  if (!slug || index.length === 0) return undefined;
  const clean = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!clean) return undefined;
  return getCache(index).bySlug.get(clean);
}

const PURE_NUMBER_QUERY_RE = /^(?:(?:lc|leetcode)\s*[:#-]?\s*|#\s*)?(\d+)$/i;
const LEADING_NUMBER_AND_TEXT_RE = /^(?:(?:lc|leetcode)\s*[:#-]?\s*|#\s*)?(\d+)\s+(.+)$/i;

function scoreTextEntry(
  entry: PreparedEntry,
  qNorm: string,
  qSlug: string,
  tokens: readonly string[],
  compactAlpha: string
): number {
  const { titleNorm, titleWords, slugLower, acronym, topicsLower } = entry;

  // 1. Exact title or slug match
  if (titleNorm === qNorm || slugLower === qSlug) {
    return 9500;
  }

  // 2. Title prefix match
  if (titleNorm.startsWith(qNorm)) {
    const lengthPenalty = Math.min(400, titleNorm.length - qNorm.length);
    return 8000 + (entry.meta.paidOnly ? 0 : 25) - lengthPenalty;
  }

  // 3. Slug prefix match
  if (qSlug.length >= 2 && slugLower.startsWith(qSlug)) {
    return 7600 + (entry.meta.paidOnly ? 0 : 25) - Math.min(400, slugLower.length - qSlug.length);
  }

  // 4. Contiguous substring in normalized title
  const subIdx = titleNorm.indexOf(qNorm);
  if (subIdx !== -1) {
    const atWordStart = subIdx === 0 || titleNorm[subIdx - 1] === ' ';
    const base = atWordStart ? 6800 : 5600;
    return (
      base +
      (entry.meta.paidOnly ? 0 : 25) -
      Math.min(500, subIdx * 8) -
      Math.min(200, titleNorm.length - qNorm.length)
    );
  }

  // 5. Multi-token match (all tokens must match title or slug)
  if (tokens.length > 1) {
    let allMatched = true;
    let exactWords = 0;
    let prefixWords = 0;
    let subMatches = 0;
    let lastWordPos = -1;
    let inOrder = true;

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      let matchedWordIdx = -1;
      let matchQuality = 0; // 3 exact, 2 prefix, 1 substring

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

      // Light stem fallback for queries like "power x n" matching "pow x n"
      if (matchQuality === 0 && tok.length >= 4 && tok.startsWith('power') && titleWords.includes('pow')) {
        matchedWordIdx = titleWords.indexOf('pow');
        matchQuality = 1;
      }

      if (matchQuality === 0) {
        allMatched = false;
        break;
      }

      if (matchQuality === 3) exactWords++;
      else if (matchQuality === 2) prefixWords++;
      else subMatches++;

      if (matchedWordIdx < lastWordPos) {
        inOrder = false;
      }
      lastWordPos = matchedWordIdx;
    }

    if (allMatched) {
      return (
        4600 +
        exactWords * 260 +
        prefixWords * 160 +
        subMatches * 80 +
        (inOrder ? 350 : 0) +
        (entry.meta.paidOnly ? 0 : 30) -
        Math.min(250, titleNorm.length)
      );
    }
  } else if (tokens.length === 1) {
    const tok = tokens[0];
    // Single-token light stem fallback (e.g. "power" also surfaces "Pow(x, n)" below direct "Power of *" matches)
    if (tok === 'power' && titleWords.includes('pow')) {
      return 3800;
    }
  }

  // 6. Acronym match (e.g. "lcs", "lis", "lca")
  if (compactAlpha.length >= 2 && compactAlpha.length <= 6 && acronym.startsWith(compactAlpha)) {
    return 3200 - (acronym.length - compactAlpha.length) * 100;
  }

  // 7. Topic tag fallback (only when query has at least 3 chars)
  if (qNorm.length >= 3 && topicsLower.length > 0) {
    for (let i = 0; i < topicsLower.length; i++) {
      if (topicsLower[i] === qNorm) return 2200;
      if (topicsLower[i].startsWith(qNorm)) return 1800;
      if (topicsLower[i].includes(qNorm)) return 1400;
    }
  }

  return 0;
}

/**
 * Instant ranked search over the local LeetCode problem index.
 * Recognizes URLs, exact/prefixed LC numbers, number+title queries, and multi-token titles.
 */
export function searchLeetCodeProblems(
  index: readonly LeetCodeProblemMeta[],
  query: string,
  limit = 10
): LeetCodeProblemMeta[] {
  if (!query || limit <= 0 || index.length === 0) return [];
  const trimmed = query.trim();
  if (!trimmed) return [];

  const cache = getCache(index);

  // 1. Direct LeetCode URL match
  const parsedUrl = parseLeetCodeUrl(trimmed);
  if (parsedUrl) {
    const exact = cache.bySlug.get(parsedUrl.slug);
    if (exact) {
      return [exact];
    }
    // Partial slug pasted — fall through using slug text as query
    const slugTokens = parsedUrl.slug.split('-').filter(Boolean);
    if (slugTokens.length > 0) {
      return searchLeetCodeProblems(index, slugTokens.join(' '), limit);
    }
    return [];
  }

  const scored: Array<{ meta: LeetCodeProblemMeta; score: number }> = [];

  // 2. Pure or prefixed numeric query ("560", "#560", "LC 560", "lc: 829", "30")
  const pureNumMatch = trimmed.match(PURE_NUMBER_QUERY_RE);
  if (pureNumMatch) {
    const digits = pureNumMatch[1];
    const num = Number.parseInt(digits, 10);

    for (let i = 0; i < cache.entries.length; i++) {
      const entry = cache.entries[i];
      let score = 0;
      if (entry.meta.id === num) {
        score = 10000;
      } else if (entry.idStr.startsWith(digits)) {
        const lenDiff = entry.idStr.length - digits.length;
        score = 8500 - lenDiff * 200;
      } else {
        const subIdx = entry.idStr.indexOf(digits);
        if (subIdx !== -1) {
          score = 4500 - subIdx * 200 - (entry.idStr.length - digits.length) * 50;
        }
      }

      if (score > 0) {
        scored.push({ meta: entry.meta, score });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.meta.id - b.meta.id);
    return scored.slice(0, limit).map((s) => s.meta);
  }

  // 3. Leading number + text query ("560 subarray", "LC 304 range sum")
  const leadingNumMatch = trimmed.match(LEADING_NUMBER_AND_TEXT_RE);
  const leadingNum = leadingNumMatch ? Number.parseInt(leadingNumMatch[1], 10) : null;
  const textPart = leadingNumMatch ? leadingNumMatch[2] : trimmed;

  const qNorm = normalizeText(textPart);
  const qSlug = slugifyLeetCodeTitle(textPart);
  const tokens = qNorm ? qNorm.split(' ') : [];
  const compactAlpha = qNorm.replace(/[^a-z]/g, '');

  // Also allow full normalized query (e.g., "2d" or "3sum" or "4sum" where leading digit is part of title)
  const fullNorm = normalizeText(trimmed);
  const fullSlug = slugifyLeetCodeTitle(trimmed);
  const fullTokens = fullNorm ? fullNorm.split(' ') : [];

  for (let i = 0; i < cache.entries.length; i++) {
    const entry = cache.entries[i];
    let score = 0;

    if (leadingNum !== null && entry.meta.id === leadingNum) {
      score = 9800;
    }

    if (fullNorm) {
      const fullScore = scoreTextEntry(entry, fullNorm, fullSlug, fullTokens, compactAlpha);
      if (fullScore > score) {
        score = fullScore;
      }
    }

    if (leadingNum !== null && qNorm && qNorm !== fullNorm) {
      const partScore = scoreTextEntry(entry, qNorm, qSlug, tokens, compactAlpha);
      if (entry.meta.id === leadingNum && partScore > 0) {
        score = 10000;
      } else if (partScore > score) {
        score = partScore;
      }
    }

    if (score > 0) {
      scored.push({ meta: entry.meta, score });
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.meta.title.length - b.meta.title.length ||
      a.meta.id - b.meta.id
  );

  return scored.slice(0, limit).map((s) => s.meta);
}
