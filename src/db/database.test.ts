import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  bulkPutProblems,
  clearAllProblems,
  clearCalendarEvents,
  closeTrackerDb,
  createDatabase,
  DEFAULT_APP_SETTINGS,
  deleteProblem,
  findDuplicateProblem,
  getAllProblems,
  getCalendarEvents,
  getProblemById,
  getSettings,
  matchDuplicateProblem,
  saveCalendarEvents,
  saveProblem,
  saveSettings,
} from './database';
import type { CalendarEventItem, ProblemRecord } from '../types/models';

let dbCounter = 0;
const createdDbNames: string[] = [];

function nextTestDbName(): string {
  dbCounter += 1;
  const name = `dsa-tracker-test-${Date.now()}-${dbCounter}`;
  createdDbNames.push(name);
  return name;
}

function makeProblem(overrides: Partial<ProblemRecord> = {}): ProblemRecord {
  const id = overrides.id ?? 'prob-560';
  return {
    id,
    leetcodeNumber: 560,
    slug: 'subarray-sum-equals-k',
    title: 'Subarray Sum Equals K',
    url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
    difficulty: 'Medium',
    topics: ['Arrays', 'Hashing'],
    patterns: ['Prefix Sum + HashMap'],
    striverStep: 'Step 3: Solve Problems on Arrays',
    customTags: ['interview-top'],
    dateSolved: '2026-12-20',
    timeTakenMinutes: 22,
    solveMode: 'independent',
    confidence: 4,
    patternTrigger: 'Prefix sum frequency map with sum - k lookup',
    notes: 'Initialize map with (0 -> 1) before loop.',
    javaSolution: 'class Solution { public int subarraySum(int[] nums, int k) { return 0; } }',
    timeComplexity: 'O(n)',
    spaceComplexity: 'O(n)',
    relatedProblemIds: [],
    nextRevisionDate: '2026-12-23',
    ladderStep: 1,
    revisionCount: 0,
    attempts: [
      {
        id: 'att-1',
        date: '2026-12-20',
        timestamp: '2026-12-20T14:00:00.000Z',
        kind: 'initial',
        solveMode: 'independent',
        timeTakenMinutes: 22,
        confidence: 4,
        intervalDaysChosen: 3,
        scheduledNextDate: '2026-12-23',
      },
    ],
    createdAt: '2026-12-20T14:00:00.000Z',
    updatedAt: '2026-12-20T14:00:00.000Z',
    ...overrides,
  };
}

function makeCalendarEvent(
  overrides: Partial<CalendarEventItem> = {},
): CalendarEventItem {
  return {
    id: 'gcal-evt-1',
    title: 'LC 121 Best Time to Buy and Sell Stock',
    start: '2026-06-11',
    end: '2026-06-12',
    allDay: true,
    description: 'Revise greedy min-so-far invariant',
    source: 'google-local',
    category: 'dsa-reminder',
    parsedLeetCodeNumbers: [121],
    ...overrides,
  };
}

afterEach(async () => {
  while (createdDbNames.length > 0) {
    const dbName = createdDbNames.pop()!;
    await closeTrackerDb(dbName);
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  }
});

describe('IndexedDB persistence (src/db/database.ts)', () => {
  it('supports full Problem CRUD, bulkPutProblems, and clearAllProblems', async () => {
    const dbName = nextTestDbName();
    const p1 = makeProblem();
    const p2 = makeProblem({
      id: 'prob-custom',
      leetcodeNumber: undefined,
      slug: undefined,
      title: 'Aggressive Cows',
      url: 'https://takeuforward.org/data-structure/aggressive-cows-detailed-solution/',
      difficulty: 'Medium',
      topics: ['Binary Search'],
      patterns: ['Binary Search on Answer'],
    });

    await saveProblem(p1, dbName);
    expect(await getProblemById(p1.id, dbName)).toEqual(p1);

    const updatedP1: ProblemRecord = {
      ...p1,
      confidence: 5,
      revisionCount: 1,
      nextRevisionDate: '2026-12-27',
      updatedAt: '2026-12-23T10:00:00.000Z',
    };
    await saveProblem(updatedP1, dbName);
    expect((await getProblemById(p1.id, dbName))?.confidence).toBe(5);

    await bulkPutProblems([updatedP1, p2], dbName);
    const all = await getAllProblems(dbName);
    expect(all).toHaveLength(2);
    expect(all.map((item) => item.id).sort()).toEqual(['prob-560', 'prob-custom']);

    await deleteProblem(p1.id, dbName);
    expect(await getProblemById(p1.id, dbName)).toBeUndefined();
    expect(await getAllProblems(dbName)).toHaveLength(1);

    await clearAllProblems(dbName);
    expect(await getAllProblems(dbName)).toEqual([]);
  });

  it('persists problems, calendar events, and settings across database close and reopen', async () => {
    const dbName = nextTestDbName();
    const problem = makeProblem({ id: 'prob-reopen-1' });
    const event = makeCalendarEvent({ id: 'evt-reopen-1' });

    await saveProblem(problem, dbName);
    await saveCalendarEvents([event], dbName);
    await saveSettings(
      {
        dailyRevisionCap: 8,
        showAllCalendarEvents: true,
        dismissedCalendarEventIds: ['evt-ignore'],
        importedCalendarEventIds: ['evt-reopen-1'],
      },
      dbName,
    );

    // Close and drop cached connection, forcing a fresh IndexedDB reopen.
    await closeTrackerDb(dbName);

    expect(await getProblemById('prob-reopen-1', dbName)).toEqual(problem);
    expect(await getCalendarEvents(dbName)).toEqual([event]);
    expect(await getSettings(dbName)).toEqual({
      dailyRevisionCap: 8,
      showAllCalendarEvents: true,
      dismissedCalendarEventIds: ['evt-ignore'],
      importedCalendarEventIds: ['evt-reopen-1'],
      javaTricksSeeded: false,
    });
  });

  it('detects duplicates by leetcodeNumber, normalized slug, normalized URL, and normalized title', async () => {
    const dbName = nextTestDbName();
    const lcProblem = makeProblem({
      id: 'prob-560',
      leetcodeNumber: 560,
      slug: 'subarray-sum-equals-k',
      title: 'Subarray Sum Equals K',
      url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
    });
    const customProblem = makeProblem({
      id: 'prob-gfg',
      leetcodeNumber: undefined,
      slug: undefined,
      title: 'Painter Partition Problem',
      url: 'https://www.geeksforgeeks.org/painters-partition-problem/',
    });

    await bulkPutProblems([lcProblem, customProblem], dbName);

    // Match by leetcodeNumber
    expect((await findDuplicateProblem({ leetcodeNumber: 560 }, dbName))?.id).toBe(
      'prob-560',
    );

    // Match by normalized slug (case/slashes)
    expect(
      (await findDuplicateProblem({ slug: ' /Subarray-Sum-Equals-K/ ' }, dbName))?.id,
    ).toBe('prob-560');

    // Match by normalized LeetCode URL with /description/ and query string
    expect(
      (
        await findDuplicateProblem(
          {
            url: 'https://www.leetcode.com/problems/subarray-sum-equals-k/description/?envType=study-plan',
          },
          dbName,
        )
      )?.id,
    ).toBe('prob-560');

    // Match non-LeetCode URL ignoring www/trailing slash/hash
    expect(
      (
        await findDuplicateProblem(
          { url: 'http://geeksforgeeks.org/painters-partition-problem#java' },
          dbName,
        )
      )?.id,
    ).toBe('prob-gfg');

    // GFG /problems/<slug>/1 vs practice.geeksforgeeks.org/problems/<slug>/0 deduplicate,
    // and GFG problem sharing title with a LeetCode problem does NOT collide
    const gfgPracticeProblem = makeProblem({
      id: 'prob-gfg-subarray',
      leetcodeNumber: undefined,
      slug: 'subarray-with-given-sum-1587115621',
      title: 'Subarray Sum Equals K',
      url: 'https://www.geeksforgeeks.org/problems/subarray-with-given-sum-1587115621/1',
    });
    await bulkPutProblems([gfgPracticeProblem], dbName);
    expect(
      (
        await findDuplicateProblem(
          {
            url: 'https://practice.geeksforgeeks.org/problems/subarray-with-given-sum-1587115621/0',
          },
          dbName,
        )
      )?.id,
    ).toBe('prob-gfg-subarray');
    expect(
      (
        await findDuplicateProblem(
          {
            title: 'Subarray Sum Equals K',
            url: 'https://www.geeksforgeeks.org/problems/some-other-slug-999999/1',
          },
          dbName,
        )
      )?.id,
    ).toBe('prob-gfg-subarray');
    expect(
      await findDuplicateProblem(
        {
          slug: 'two-sum-gfg-111',
          title: 'Two Sum',
          url: 'https://www.geeksforgeeks.org/problems/two-sum-gfg-111/1',
        },
        dbName,
      ),
    ).toBeUndefined();
    const lcTwoSum = makeProblem({
      id: 'prob-lc-1',
      leetcodeNumber: 1,
      slug: 'two-sum',
      title: 'Two Sum',
      url: 'https://leetcode.com/problems/two-sum/',
    });
    expect(
      matchDuplicateProblem([lcTwoSum], {
        slug: 'two-sum',
        title: 'Two Sum',
        url: 'https://www.geeksforgeeks.org/problems/two-sum/1',
      }),
    ).toBeUndefined();

    // Match by normalized title including leading LC number prefix (delimited & space-only #560)
    expect(
      (
        await findDuplicateProblem(
          { title: '  LC 560 · subarray   sum equals k ' },
          dbName,
        )
      )?.id,
    ).toBe('prob-560');
    expect(
      (
        await findDuplicateProblem(
          { title: '#560 Subarray Sum Equals K' },
          dbName,
        )
      )?.id,
    ).toBe('prob-560');

    // Respects excludeId when updating an existing problem
    expect(
      await findDuplicateProblem(
        {
          excludeId: 'prob-560',
          leetcodeNumber: 560,
          slug: 'subarray-sum-equals-k',
          url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
          title: 'Subarray Sum Equals K',
        },
        dbName,
      ),
    ).toBeUndefined();

    // Non-duplicate problem does not false-positive
    expect(
      await findDuplicateProblem(
        {
          leetcodeNumber: 1,
          slug: 'two-sum',
          url: 'https://leetcode.com/problems/two-sum/',
          title: 'Two Sum',
        },
        dbName,
      ),
    ).toBeUndefined();

    // Verify matchDuplicateProblem reports match reason
    const reasonResult = matchDuplicateProblem([lcProblem, customProblem], {
      title: 'painter partition problem',
    });
    expect(reasonResult).toEqual({ problem: customProblem, matchedBy: 'title' });
  });

  it('returns default settings and persists partial/full settings updates safely', async () => {
    const dbName = nextTestDbName();
    const initial = await getSettings(dbName);
    expect(initial).toEqual(DEFAULT_APP_SETTINGS);
    expect(initial).toEqual({
      dailyRevisionCap: 6,
      showAllCalendarEvents: false,
      dismissedCalendarEventIds: [],
      importedCalendarEventIds: [],
      javaTricksSeeded: false,
    });

    // Mutating returned arrays must not corrupt defaults.
    initial.dismissedCalendarEventIds.push('mutated');
    expect((await getSettings(dbName)).dismissedCalendarEventIds).toEqual([]);

    // Partial update preserves untouched fields.
    await saveSettings({ dailyRevisionCap: 10 }, dbName);
    expect(await getSettings(dbName)).toEqual({
      dailyRevisionCap: 10,
      showAllCalendarEvents: false,
      dismissedCalendarEventIds: [],
      importedCalendarEventIds: [],
      javaTricksSeeded: false,
    });

    // Invalid dailyRevisionCap falls back cleanly to default 6.
    await saveSettings({ dailyRevisionCap: 0, showAllCalendarEvents: true }, dbName);
    expect(await getSettings(dbName)).toEqual({
      dailyRevisionCap: 6,
      showAllCalendarEvents: true,
      dismissedCalendarEventIds: [],
      importedCalendarEventIds: [],
      javaTricksSeeded: false,
    });
  });

  it('stores, sorts, replaces by source, and clears calendar events via repository factory', async () => {
    const dbName = nextTestDbName();
    const repo = createDatabase(dbName);

    const gcalLate = makeCalendarEvent({
      id: 'gcal-2',
      title: 'LC 200 Number of Islands',
      start: '2026-06-15',
      end: '2026-06-16',
      source: 'google-local',
      parsedLeetCodeNumbers: [200],
    });
    const gcalEarly = makeCalendarEvent({
      id: 'gcal-1',
      title: 'LC 121 Best Time to Buy and Sell Stock',
      start: '2026-06-10',
      end: '2026-06-11',
      source: 'google-local',
      parsedLeetCodeNumbers: [121],
    });
    const icsEvent = makeCalendarEvent({
      id: 'ics-1',
      title: 'Database Study Session',
      start: '2026-06-12',
      end: '2026-06-13',
      source: 'ics-import',
      category: 'study',
      parsedLeetCodeNumbers: [],
    });

    await repo.saveCalendarEvents([gcalLate, icsEvent, gcalEarly]);
    const sorted = await repo.getCalendarEvents();
    expect(sorted.map((e) => e.id)).toEqual(['gcal-1', 'ics-1', 'gcal-2']);

    // Replace only google-local events while preserving ics-import events
    const gcalUpdated = makeCalendarEvent({
      id: 'gcal-3',
      title: 'LC 146 LRU Cache',
      start: '2026-06-18',
      end: '2026-06-19',
      source: 'google-local',
      parsedLeetCodeNumbers: [146],
    });
    await repo.saveCalendarEvents([gcalUpdated], { replaceSource: 'google-local' });
    const afterSourceReplace = await repo.getCalendarEvents();
    expect(afterSourceReplace.map((e) => e.id)).toEqual(['ics-1', 'gcal-3']);

    await clearCalendarEvents(dbName);
    expect(await repo.getCalendarEvents()).toEqual([]);
  });

  it('persists javaTricks CRUD, detects duplicate methods, and saves javaTricksSeeded', async () => {
    const {
      saveJavaTrick,
      getAllJavaTricks,
      deleteJavaTrick,
      matchDuplicateJavaTrick,
    } = await import('./database');
    const dbName = nextTestDbName();

    const trick = {
      id: 'trick-1',
      method: 'map.values()',
      purpose: 'Returns a collection of all values in a HashMap.',
      category: 'HashMap / Map' as const,
      dateAdded: '2026-12-21',
      nextRevisionDate: '2026-12-22',
      ladderStep: 0,
      revisionCount: 0,
      attempts: [],
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    };

    await saveJavaTrick(trick, dbName);
    const list = await getAllJavaTricks(dbName);
    expect(list).toHaveLength(1);
    expect(list[0].method).toBe('map.values()');
    expect(matchDuplicateJavaTrick(list, ' MAP.VALUES() ;')?.id).toBe('trick-1');
    expect(matchDuplicateJavaTrick(list, 'map.values()', 'trick-1')).toBeUndefined();

    const updatedSettings = await saveSettings({ javaTricksSeeded: true }, dbName);
    expect(updatedSettings.javaTricksSeeded).toBe(true);
    expect((await getSettings(dbName)).javaTricksSeeded).toBe(true);

    await deleteJavaTrick('trick-1', dbName);
    expect(await getAllJavaTricks(dbName)).toEqual([]);
  });

  it('persists pythonTricks CRUD and detects duplicate idioms', async () => {
    const {
      savePythonTrick,
      getAllPythonTricks,
      deletePythonTrick,
      matchDuplicateTrick,
    } = await import('./database');
    const dbName = nextTestDbName();

    const pyTrick = {
      id: 'py-1',
      method: 'defaultdict(list)',
      purpose: 'Initializes missing dict keys with an empty list.',
      category: 'Dict / Counter' as const,
      dateAdded: '2026-12-22',
      nextRevisionDate: '2026-12-23',
      ladderStep: 0,
      revisionCount: 0,
      attempts: [],
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };

    await savePythonTrick(pyTrick, dbName);
    const list = await getAllPythonTricks(dbName);
    expect(list).toHaveLength(1);
    expect(matchDuplicateTrick(list, ' DEFAULTDICT( list ) ;')?.id).toBe('py-1');
    expect(matchDuplicateTrick(list, 'defaultdict(list)', 'py-1')).toBeUndefined();

    await deletePythonTrick('py-1', dbName);
    expect(await getAllPythonTricks(dbName)).toEqual([]);
  });
});
