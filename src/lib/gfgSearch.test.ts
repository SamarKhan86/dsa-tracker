import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildGfgUrl,
  findGfgProblemBySlug,
  hydrateGfgIndex,
  isGfgProblemUrl,
  parseGfgUrl,
  searchGfgProblems,
  type GfgProblemMeta,
} from './gfgSearch';

const SAMPLE_COMPACT = {
  version: 1,
  source: 'test',
  topics: ['Arrays', 'Prefix Sum', 'Searching', 'Strings'],
  companies: ['Amazon', 'Google', 'Microsoft', 'Flipkart', 'Visa'],
  problems: [
    [701236, 'Indexes of Subarray Sum', 'subarray-with-given-sum-1587115621', 2, [0, 1, 2], [0, 1, 4]],
    [700101, 'Second Largest', 'second-largest3735', 1, [0], [2]],
    [700202, 'Print Elements of Array', 'print-elements-of-array4910', 0, [0], [0]],
    [700303, 'Reverse a String', 'reverse-a-string', 0, [3], [3]],
  ],
};

describe('gfgSearch', () => {
  it('hydrates compact tuples and maps Basic difficulty to canonical Easy', () => {
    const items = hydrateGfgIndex(SAMPLE_COMPACT);
    expect(items).toHaveLength(4);
    expect(items[0]).toEqual({
      id: 701236,
      title: 'Indexes of Subarray Sum',
      slug: 'subarray-with-given-sum-1587115621',
      difficulty: 'Medium',
      gfgDifficulty: 'Medium',
      topics: ['Arrays', 'Prefix Sum', 'Searching'],
      companies: ['Amazon', 'Google', 'Visa'],
    });
    expect(items[2]).toMatchObject({
      difficulty: 'Easy',
      gfgDifficulty: 'Basic',
    });
  });

  it('parses and builds GeeksforGeeks URLs across www and practice subdomains', () => {
    expect(
      parseGfgUrl('https://www.geeksforgeeks.org/problems/subarray-with-given-sum-1587115621/1'),
    ).toEqual({ slug: 'subarray-with-given-sum-1587115621' });
    expect(
      parseGfgUrl('practice.geeksforgeeks.org/problems/second-largest3735/0?track=abc'),
    ).toEqual({ slug: 'second-largest3735' });
    expect(parseGfgUrl('https://leetcode.com/problems/two-sum/')).toBeNull();
    expect(isGfgProblemUrl('https://www.geeksforgeeks.org/problems/two-sum/1')).toBe(true);
    expect(isGfgProblemUrl('https://practice.geeksforgeeks.org/problems/foo/0')).toBe(true);
    expect(isGfgProblemUrl('https://leetcode.com/problems/two-sum/')).toBe(false);
    expect(buildGfgUrl('second-largest3735')).toBe(
      'https://www.geeksforgeeks.org/problems/second-largest3735/1',
    );
  });

  it('supports lookup by slug and respects includeCompanies in ranked search', () => {
    const items: GfgProblemMeta[] = hydrateGfgIndex(SAMPLE_COMPACT);
    expect(findGfgProblemBySlug(items, 'SECOND-LARGEST3735')?.title).toBe('Second Largest');

    // Company search enabled (default)
    const withCompanies = searchGfgProblems(items, 'flipkart', {
      includeCompanies: true,
    });
    expect(withCompanies.map((i) => i.title)).toContain('Reverse a String');

    // Multi-token company + title match
    const combo = searchGfgProblems(items, 'google subarray', {
      includeCompanies: true,
    });
    expect(combo[0]?.title).toBe('Indexes of Subarray Sum');

    // Company search disabled
    const withoutCompanies = searchGfgProblems(items, 'flipkart', {
      includeCompanies: false,
    });
    expect(withoutCompanies).toHaveLength(0);

    // URL search
    const byUrl = searchGfgProblems(
      items,
      'https://www.geeksforgeeks.org/problems/subarray-with-given-sum-1587115621/1',
    );
    expect(byUrl).toHaveLength(1);
    expect(byUrl[0].id).toBe(701236);
  });

  it('loads and validates the real generated public/data/gfg-index.json file', () => {
    const filePath = resolve(process.cwd(), 'public', 'data', 'gfg-index.json');
    const raw = JSON.parse(readFileSync(filePath, 'utf8'));
    const hydrated = hydrateGfgIndex(raw);

    expect(hydrated.length).toBeGreaterThan(2500);
    expect(findGfgProblemBySlug(hydrated, 'subarray-with-given-sum-1587115621')).toBeDefined();
    for (const item of hydrated.slice(0, 50)) {
      expect(['Easy', 'Medium', 'Hard']).toContain(item.difficulty);
      expect(['Basic', 'Easy', 'Medium', 'Hard']).toContain(item.gfgDifficulty);
      expect(item.slug.length).toBeGreaterThan(0);
    }
  });
});
