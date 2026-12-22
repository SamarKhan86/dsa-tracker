import { describe, expect, it } from 'vitest';
import {
  exportToCsv,
  exportToJson,
  mergeImportedProblems,
  parseCsvImport,
  parseJsonImport,
} from './importExport';
import { DEFAULT_APP_SETTINGS, type ProblemRecord } from '../types/models';

function makeProblem(overrides: Partial<ProblemRecord> = {}): ProblemRecord {
  return {
    id: overrides.id ?? 'prob-560',
    leetcodeNumber: 560,
    slug: 'subarray-sum-equals-k',
    title: 'Subarray Sum Equals K',
    url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
    difficulty: 'Medium',
    topics: ['Arrays', 'Hashing'],
    patterns: ['Prefix Sum + HashMap'],
    striverStep: 'Step 3: Solve Problems on Arrays',
    customTags: ['prefix', 'must-revise'],
    dateSolved: '2026-12-10',
    timeTakenMinutes: 20,
    solveMode: 'independent',
    confidence: 4,
    patternTrigger: 'Prefix sum count map, check (sum - k)',
    notes: 'Line 1: Initialize map with (0, 1).\nLine 2: Handles "negative" values, too!',
    javaSolution:
      'class Solution {\n    public int subarraySum(int[] nums, int k) {\n        Map<Integer, Integer> map = new HashMap<>();\n        map.put(0, 1);\n        return 0; // "quoted", comma\n    }\n}',
    timeComplexity: 'O(n)',
    spaceComplexity: 'O(n)',
    relatedProblemIds: ['prob-525'],
    nextRevisionDate: '2026-12-23',
    ladderStep: 2,
    revisionCount: 1,
    attempts: [
      {
        id: 'att-init',
        date: '2026-12-10',
        timestamp: '2026-12-10T10:00:00.000Z',
        kind: 'initial',
        solveMode: 'independent',
        timeTakenMinutes: 20,
        confidence: 3,
        intervalDaysChosen: 3,
        scheduledNextDate: '2026-12-13',
      },
      {
        id: 'att-rev-1',
        date: '2026-12-13',
        timestamp: '2026-12-13T10:00:00.000Z',
        kind: 'revision',
        rating: 'independent',
        solveMode: 'independent',
        confidence: 4,
        intervalDaysChosen: 7,
        scheduledNextDate: '2026-12-20',
      },
    ],
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-13T10:00:00.000Z',
    ...overrides,
  };
}

describe('importExport (JSON, RFC 4180 CSV, and deduplicated merge)', () => {
  it('round-trips ExportBundle cleanly through exportToJson and parseJsonImport', () => {
    const p1 = makeProblem();
    const settings = {
      ...DEFAULT_APP_SETTINGS,
      dailyRevisionCap: 8,
      dismissedCalendarEventIds: ['evt-99'],
    };

    const json = exportToJson([p1], settings, '2026-12-20T15:00:00.000Z');
    const result = parseJsonImport(json);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warnings).toEqual([]);
      expect(result.bundle.version).toBe(1);
      expect(result.bundle.exportedAt).toBe('2026-12-20T15:00:00.000Z');
      expect(result.bundle.problems).toEqual([p1]);
      expect(result.bundle.settings).toEqual(settings);
    }
  });

  it('rejects malformed or invalid JSON bundles with clear errors', () => {
    expect(parseJsonImport('')).toEqual({
      ok: false,
      errors: ['JSON input is empty.'],
    });

    const badSyntax = parseJsonImport('{ bad json');
    expect(badSyntax.ok).toBe(false);

    const wrongVersion = parseJsonImport(JSON.stringify({ version: 2, problems: [] }));
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.errors[0]).toContain('Unsupported export bundle version');
    }

    const badProblem = parseJsonImport(
      JSON.stringify({
        version: 1,
        problems: [
          {
            title: 'Broken',
            difficulty: 'Extreme',
            dateSolved: '2026-02-30',
            nextRevisionDate: 'not-a-date',
            solveMode: 'guess',
            confidence: 9,
          },
        ],
      }),
    );
    expect(badProblem.ok).toBe(false);
  });

  it('round-trips multiline Java code, embedded quotes, and commas via RFC 4180 CSV', () => {
    const p1 = makeProblem();
    const p2 = makeProblem({
      id: 'prob-50',
      leetcodeNumber: 50,
      slug: 'powx-n',
      title: 'Pow(x, n)',
      url: 'https://leetcode.com/problems/powx-n/',
      topics: ['Math & Number Theory'],
      patterns: ['Divide & Conquer', 'Recursion / Math'],
      notes: 'Watch out for Integer.MIN_VALUE, "-2147483648"\nCast n to long!',
      javaSolution: 'double myPow(double x, int n) {\n    long N = n;\n    return N;\n}',
      attempts: [
        {
          id: 'att-50-init',
          date: '2026-12-18',
          timestamp: '2026-12-18T11:00:00.000Z',
          kind: 'initial',
          solveMode: 'independent',
          confidence: 4,
        },
      ],
      revisionCount: 0,
    });

    const csv = exportToCsv([p1, p2]);
    // RFC 4180 uses CRLF record separators
    expect(csv).toContain('\r\n');

    const parsed = parseCsvImport(csv);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.problems).toHaveLength(2);
      expect(parsed.problems[0]).toEqual(p1);
      expect(parsed.problems[1]).toEqual(p2);
    }
  });

  it('parses minimal external CSV with UTF-8 BOM and reports exact row errors on bad data', () => {
    const minimalCsv =
      '\uFEFFtitle,difficulty,leetcodeNumber,topics,dateSolved\n' +
      '"Two Sum",Easy,1,"Arrays; Hashing",2026-12-20\n';

    const okRes = parseCsvImport(minimalCsv, '2026-12-20');
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.problems).toHaveLength(1);
      expect(okRes.problems[0].title).toBe('Two Sum');
      expect(okRes.problems[0].leetcodeNumber).toBe(1);
      expect(okRes.problems[0].topics).toEqual(['Arrays', 'Hashing']);
      expect(okRes.problems[0].attempts).toHaveLength(1);
    }

    const badCsv = 'title,difficulty\n"Valid",Easy\n"",Medium\n"BadDiff",Impossible\n';
    const errRes = parseCsvImport(badCsv, '2026-12-20');
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.errors).toEqual([
        'Row 3: missing required "title".',
        'Row 4 ("BadDiff"): invalid difficulty "Impossible".',
      ]);
    }
  });

  it('merges imported problems without duplicates and combines attempt history cleanly', () => {
    const existing = [
      makeProblem({
        id: 'existing-560',
        leetcodeNumber: 560,
        slug: 'subarray-sum-equals-k',
        title: 'Subarray Sum Equals K',
        dateSolved: '2026-12-10',
        topics: ['Arrays'],
        patterns: ['Prefix Sum + HashMap'],
        nextRevisionDate: '2026-12-20',
        ladderStep: 1,
        revisionCount: 1,
        updatedAt: '2026-12-13T10:00:00.000Z',
        attempts: [
          {
            id: 'att-init',
            date: '2026-12-10',
            timestamp: '2026-12-10T10:00:00.000Z',
            kind: 'initial',
            solveMode: 'independent',
            confidence: 3,
          },
          {
            id: 'att-rev-1',
            date: '2026-12-13',
            timestamp: '2026-12-13T10:00:00.000Z',
            kind: 'revision',
            rating: 'remembered',
            solveMode: 'independent',
            confidence: 4,
          },
        ],
      }),
    ];

    const incoming = [
      // Duplicate by URL/LC number with newer revision attempt and extra topic
      makeProblem({
        id: 'imported-560-new-id',
        leetcodeNumber: 560,
        slug: 'subarray-sum-equals-k',
        url: 'https://www.leetcode.com/problems/subarray-sum-equals-k/description/',
        dateSolved: '2026-12-12', // later than existing -> earliest must win
        topics: ['Hashing'],
        nextRevisionDate: '2027-01-03',
        ladderStep: 3,
        confidence: 5,
        revisionCount: 2,
        updatedAt: '2026-12-20T12:00:00.000Z',
        attempts: [
          {
            id: 'att-rev-1', // duplicate attempt id -> must dedupe
            date: '2026-12-13',
            timestamp: '2026-12-13T10:00:00.000Z',
            kind: 'revision',
            rating: 'remembered',
            solveMode: 'independent',
            confidence: 4,
          },
          {
            id: 'att-rev-2',
            date: '2026-12-20',
            timestamp: '2026-12-20T12:00:00.000Z',
            kind: 'revision',
            rating: 'independent',
            solveMode: 'independent',
            confidence: 5,
          },
        ],
      }),
      // Brand new problem
      makeProblem({
        id: 'prob-724',
        leetcodeNumber: 724,
        slug: 'find-pivot-index',
        title: 'Find Pivot Index',
        url: 'https://leetcode.com/problems/find-pivot-index/',
      }),
    ];

    const merged = mergeImportedProblems(existing, incoming, 'merge');
    expect(merged.addedCount).toBe(1);
    expect(merged.mergedCount).toBe(1);
    expect(merged.totalCount).toBe(2);

    const p560 = merged.problems.find((p) => p.leetcodeNumber === 560)!;
    expect(p560.id).toBe('existing-560');
    expect(p560.dateSolved).toBe('2026-12-10'); // preserves earliest solve date
    expect(p560.topics).toEqual(['Arrays', 'Hashing']);
    expect(p560.nextRevisionDate).toBe('2027-01-03');
    expect(p560.ladderStep).toBe(3);
    expect(p560.revisionCount).toBe(2);
    expect(p560.attempts.map((a) => a.id)).toEqual([
      'att-init',
      'att-rev-1',
      'att-rev-2',
    ]);

    // Replace mode discards existing items not in incoming
    const replaced = mergeImportedProblems(existing, [incoming[1]], 'replace');
    expect(replaced.problems).toHaveLength(1);
    expect(replaced.problems[0].leetcodeNumber).toBe(724);
  });

  it('drops unsafe javascript:/data: URLs during JSON and CSV import with warnings', () => {
    const jsonPayload = JSON.stringify({
      version: 1,
      exportedAt: '2026-06-15T10:00:00.000Z',
      problems: [
        makeProblem({
          id: 'xss-json-1',
          url: 'javascript:alert(1)',
        }),
        makeProblem({
          id: 'xss-json-2',
          leetcodeNumber: 1,
          slug: 'two-sum',
          title: 'Two Sum',
          url: 'data:text/html,<script>alert(1)</script>',
        }),
      ],
      settings: DEFAULT_APP_SETTINGS,
    });

    const jsonRes = parseJsonImport(jsonPayload);
    expect(jsonRes.ok).toBe(true);
    if (jsonRes.ok) {
      expect(jsonRes.bundle.problems[0].url).toBe('');
      expect(jsonRes.bundle.problems[1].url).toBe('');
      expect(jsonRes.warnings).toHaveLength(2);
      expect(jsonRes.warnings[0]).toContain('dropped unsafe or invalid URL');
    }

    const csvPayload =
      'title,difficulty,url,dateSolved\n' +
      '"Two Sum",Easy,"javascript:alert(1)",2026-06-15\n' +
      '"Valid Problem",Medium,"https://leetcode.com/problems/valid-parentheses/",2026-06-15\n';
    const csvRes = parseCsvImport(csvPayload, '2026-06-15');
    expect(csvRes.ok).toBe(true);
    if (csvRes.ok) {
      expect(csvRes.problems[0].url).toBe('');
      expect(csvRes.problems[1].url).toBe(
        'https://leetcode.com/problems/valid-parentheses/',
      );
      expect(csvRes.warnings).toHaveLength(1);
    }
  });

  it('regenerates colliding non-duplicate IDs, remaps relatedProblemIds, strips self/dangling refs, and enforces symmetry', () => {
    const existing = [
      makeProblem({
        id: 'local-560',
        leetcodeNumber: 560,
        slug: 'subarray-sum-equals-k',
        title: 'Subarray Sum Equals K',
        url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
        relatedProblemIds: [],
      }),
      makeProblem({
        id: 'shared-id',
        leetcodeNumber: 1,
        slug: 'two-sum',
        title: 'Two Sum',
        url: 'https://leetcode.com/problems/two-sum/',
        relatedProblemIds: [],
      }),
    ];

    const incoming = [
      // Merges into existing local-560; references colliding incoming 'shared-id' + dangling 'ghost'
      makeProblem({
        id: 'imp-560',
        leetcodeNumber: 560,
        slug: 'subarray-sum-equals-k',
        title: 'Subarray Sum Equals K',
        url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
        relatedProblemIds: ['shared-id', 'imp-560', 'ghost-id'],
      }),
      // Distinct problem whose ID collides with existing 'shared-id' (Two Sum)!
      makeProblem({
        id: 'shared-id',
        leetcodeNumber: 200,
        slug: 'number-of-islands',
        title: 'Number of Islands',
        url: 'https://leetcode.com/problems/number-of-islands/',
        relatedProblemIds: ['imp-560', 'shared-id', 'dangling-999'],
      }),
    ];

    const merged = mergeImportedProblems(existing, incoming, 'merge');
    expect(merged.totalCount).toBe(3);
    expect(merged.addedCount).toBe(1);
    expect(merged.mergedCount).toBe(1);

    // All IDs must be strictly unique
    const ids = merged.problems.map((p) => p.id);
    expect(new Set(ids).size).toBe(3);

    const p560 = merged.problems.find((p) => p.leetcodeNumber === 560)!;
    const pTwoSum = merged.problems.find((p) => p.leetcodeNumber === 1)!;
    const pIslands = merged.problems.find((p) => p.leetcodeNumber === 200)!;

    expect(p560.id).toBe('local-560');
    expect(pTwoSum.id).toBe('shared-id');
    expect(pIslands.id).not.toBe('shared-id');

    // Remapped bidirectional link between local-560 and regenerated pIslands.id;
    // Two Sum stays untouched, and self/dangling refs are stripped!
    expect(p560.relatedProblemIds).toEqual([pIslands.id]);
    expect(pIslands.relatedProblemIds).toEqual(['local-560']);
    expect(pTwoSum.relatedProblemIds).toEqual([]);
  });

  it('round-trips optional javaTricks in JSON export/import and keeps v1 backups compatible', () => {
    const tricks = [
      {
        id: 'trick-seed-1',
        method: 'map.values()',
        purpose: 'Returns a collection of all values in a HashMap.',
        category: 'HashMap / Map' as const,
        example: 'return new ArrayList<>(map.values());',
        dateAdded: '2026-12-21',
        nextRevisionDate: '2026-12-22',
        ladderStep: 0,
        revisionCount: 0,
        attempts: [],
        createdAt: '2026-12-21T00:00:00.000Z',
        updatedAt: '2026-12-21T00:00:00.000Z',
      },
    ];

    const jsonWithTricks = exportToJson([], undefined, '2026-12-21T00:00:00.000Z', tricks);
    const parsedWithTricks = parseJsonImport(jsonWithTricks);
    expect(parsedWithTricks.ok).toBe(true);
    if (parsedWithTricks.ok) {
      expect(parsedWithTricks.bundle.javaTricks).toHaveLength(1);
      expect(parsedWithTricks.bundle.javaTricks?.[0].method).toBe('map.values()');
    }

    const legacyJson = exportToJson([], undefined, '2026-12-21T00:00:00.000Z');
    const parsedLegacy = parseJsonImport(legacyJson);
    expect(parsedLegacy.ok).toBe(true);
    if (parsedLegacy.ok) {
      expect(parsedLegacy.bundle.javaTricks).toBeUndefined();
      expect(parsedLegacy.bundle.pythonTricks).toBeUndefined();
    }

    const pythonTricks = [
      {
        id: 'py-1',
        method: 'Counter(nums)',
        purpose: 'Counts element frequencies.',
        category: 'Dict / Counter' as const,
        example: 'freq = Counter(nums)',
        dateAdded: '2026-12-22',
        nextRevisionDate: '2026-12-23',
        ladderStep: 0,
        revisionCount: 0,
        attempts: [],
        createdAt: '2026-12-22T00:00:00.000Z',
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
    ];
    const jsonWithBoth = exportToJson(
      [],
      undefined,
      '2026-12-22T00:00:00.000Z',
      tricks,
      pythonTricks,
    );
    const parsedBoth = parseJsonImport(jsonWithBoth);
    expect(parsedBoth.ok).toBe(true);
    if (parsedBoth.ok) {
      expect(parsedBoth.bundle.javaTricks).toHaveLength(1);
      expect(parsedBoth.bundle.pythonTricks).toHaveLength(1);
      expect(parsedBoth.bundle.pythonTricks?.[0].method).toBe('Counter(nums)');
    }
  });
});
