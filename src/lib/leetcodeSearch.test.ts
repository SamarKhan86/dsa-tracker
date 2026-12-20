import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildLeetCodeUrl,
  findProblemByNumber,
  findProblemBySlug,
  hydrateLeetCodeIndex,
  parseLeetCodeUrl,
  searchLeetCodeProblems,
  type LeetCodeProblemMeta,
} from './leetcodeSearch';

const INDEX_PATH = resolve(process.cwd(), 'public', 'data', 'leetcode-index.json');
const rawIndexJson: unknown = JSON.parse(readFileSync(INDEX_PATH, 'utf8'));
const fullIndex: LeetCodeProblemMeta[] = hydrateLeetCodeIndex(rawIndexJson);

describe('leetcodeSearch', () => {
  it('hydrates 2,500+ real problems including all benchmark IDs', () => {
    expect(fullIndex.length).toBeGreaterThanOrEqual(2500);

    const expected: Array<[number, string, string]> = [
      [1, 'Two Sum', 'two-sum'],
      [50, 'Pow(x, n)', 'powx-n'],
      [238, 'Product of Array Except Self', 'product-of-array-except-self'],
      [303, 'Range Sum Query - Immutable', 'range-sum-query-immutable'],
      [304, 'Range Sum Query 2D - Immutable', 'range-sum-query-2d-immutable'],
      [525, 'Contiguous Array', 'contiguous-array'],
      [560, 'Subarray Sum Equals K', 'subarray-sum-equals-k'],
      [724, 'Find Pivot Index', 'find-pivot-index'],
      [829, 'Consecutive Numbers Sum', 'consecutive-numbers-sum'],
    ];

    for (const [id, title, slug] of expected) {
      const found = findProblemByNumber(fullIndex, id);
      expect(found).toBeDefined();
      expect(found?.title).toBe(title);
      expect(found?.slug).toBe(slug);
      expect(['Easy', 'Medium', 'Hard']).toContain(found?.difficulty);
    }
  });

  it('hydrates plain object arrays and raw tuple arrays cleanly', () => {
    const fromObjects = hydrateLeetCodeIndex([
      { id: 1, title: 'Two Sum', slug: 'two-sum', difficulty: 'Easy', topics: ['Array'] },
    ]);
    expect(fromObjects).toEqual([
      { id: 1, title: 'Two Sum', slug: 'two-sum', difficulty: 'Easy', topics: ['Array'] },
    ]);

    const fromTuples = hydrateLeetCodeIndex([[50, 'Pow(x, n)', 'powx-n', 2, 0]]);
    expect(fromTuples).toEqual([
      { id: 50, title: 'Pow(x, n)', slug: 'powx-n', difficulty: 'Medium' },
    ]);
  });

  it('parses LeetCode problem URLs and builds canonical URLs', () => {
    expect(parseLeetCodeUrl('https://leetcode.com/problems/subarray-sum-equals-k/')).toEqual({
      slug: 'subarray-sum-equals-k',
    });
    expect(
      parseLeetCodeUrl(
        'https://leetcode.com/problems/subarray-sum-equals-k/description/?envType=daily-question'
      )
    ).toEqual({ slug: 'subarray-sum-equals-k' });
    expect(parseLeetCodeUrl('leetcode.com/problems/powx-n/submissions/123456/')).toEqual({
      slug: 'powx-n',
    });
    expect(parseLeetCodeUrl('http://www.leetcode.com/problems/two-sum#discuss')).toEqual({
      slug: 'two-sum',
    });
    expect(parseLeetCodeUrl('https://github.com/SamarKhan86')).toBeNull();
    expect(parseLeetCodeUrl('two sum')).toBeNull();

    expect(buildLeetCodeUrl('subarray-sum-equals-k')).toBe(
      'https://leetcode.com/problems/subarray-sum-equals-k/'
    );
    expect(buildLeetCodeUrl('/PowX-N/')).toBe('https://leetcode.com/problems/powx-n/');
  });

  it('finds problems by number and slug', () => {
    expect(findProblemBySlug(fullIndex, 'range-sum-query-2d-immutable')?.id).toBe(304);
    expect(findProblemBySlug(fullIndex, 'POWX-N')?.id).toBe(50);
    expect(findProblemByNumber(fullIndex, 999999)).toBeUndefined();
  });

  it('recognizes URLs directly in searchLeetCodeProblems', () => {
    const hits = searchLeetCodeProblems(
      fullIndex,
      'https://leetcode.com/problems/consecutive-numbers-sum/description/'
    );
    expect(hits[0]?.id).toBe(829);
    expect(hits).toHaveLength(1);
  });

  it('ranks exact numbers and prefixed LC numbers #1', () => {
    for (const q of ['560', '#560', 'LC 560', 'lc: 560', 'leetcode 560']) {
      const hits = searchLeetCodeProblems(fullIndex, q);
      expect(hits[0]?.id).toBe(560);
    }

    expect(searchLeetCodeProblems(fullIndex, 'lc: 829')[0]?.id).toBe(829);

    const prefixHits = searchLeetCodeProblems(fullIndex, '30', 10);
    expect(prefixHits[0]?.id).toBe(30);
    const ids = prefixHits.map((p) => p.id);
    expect(ids).toContain(300);
    expect(ids).toContain(303);
    expect(ids).toContain(304);
  });

  it('ranks title exact, prefix, substring, and multi-token queries accurately', () => {
    expect(searchLeetCodeProblems(fullIndex, 'subarray sum')[0]?.id).toBe(560);
    expect(searchLeetCodeProblems(fullIndex, 'range sum 2d')[0]?.id).toBe(304);
    expect(searchLeetCodeProblems(fullIndex, 'pivot')[0]?.id).toBe(724);

    const powerHits = searchLeetCodeProblems(fullIndex, 'power', 10);
    expect(powerHits.length).toBeGreaterThan(0);
    expect(powerHits[0]?.title.toLowerCase()).toContain('power');

    expect(searchLeetCodeProblems(fullIndex, 'pow(x, n)')[0]?.id).toBe(50);
    expect(searchLeetCodeProblems(fullIndex, 'contiguous array')[0]?.id).toBe(525);
  });

  it('completes searches over the full 4,000+ index in <5ms on average', () => {
    // Warm up index cache
    searchLeetCodeProblems(fullIndex, 'two sum');

    const queries = [
      '560',
      'LC 304',
      '30',
      'subarray sum',
      'range sum 2d',
      'power',
      'pivot',
      'https://leetcode.com/problems/contiguous-array/description/',
      'longest common subsequence',
      'binary tree level order',
    ];

    const start = performance.now();
    for (const q of queries) {
      const res = searchLeetCodeProblems(fullIndex, q, 10);
      expect(res.length).toBeGreaterThan(0);
    }
    const elapsedMs = performance.now() - start;
    const avgMs = elapsedMs / queries.length;
    expect(avgMs).toBeLessThan(5);
  });
});
