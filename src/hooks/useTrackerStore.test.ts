import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { closeTrackerDb, getAllProblems, getSettings } from '../db/database';
import { useTrackerStore } from './useTrackerStore';
import type { ProblemRecord } from '../types/models';

let dbCounter = 0;
const createdDbNames: string[] = [];

function nextTestDbName(): string {
  dbCounter += 1;
  const name = `dsa-store-test-${Date.now()}-${dbCounter}`;
  createdDbNames.push(name);
  return name;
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

describe('useTrackerStore (IndexedDB-backed React state hook)', () => {
  it('loads initial state, logs new problems, detects duplicates, and merges revisits', async () => {
    const dbName = nextTestDbName();
    const { result } = renderHook(() => useTrackerStore(dbName));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.problems).toEqual([]);
    expect(result.current.settings.dailyRevisionCap).toBe(6);

    // 1. Create problem
    let createRes: Awaited<ReturnType<typeof result.current.logProblem>> | undefined;
    await act(async () => {
      createRes = await result.current.logProblem({
        id: 'prob-560',
        leetcodeNumber: 560,
        slug: 'subarray-sum-equals-k',
        title: 'Subarray Sum Equals K',
        url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
        difficulty: 'Medium',
        topics: ['Arrays'],
        patterns: ['Prefix Sum + HashMap'],
        dateSolved: '2026-12-15',
        solveMode: 'independent',
        confidence: 3,
        patternTrigger: 'Prefix sum map',
      });
    });

    expect(createRes?.status).toBe('created');
    expect(result.current.problems).toHaveLength(1);
    expect(result.current.problems[0].nextRevisionDate).toBe('2026-12-18');
    expect(result.current.problems[0].attempts).toHaveLength(1);

    // 2. Duplicate rejected by default
    let dupRes: Awaited<ReturnType<typeof result.current.logProblem>> | undefined;
    await act(async () => {
      dupRes = await result.current.logProblem({
        leetcodeNumber: 560,
        title: 'Subarray Sum Equals K',
        difficulty: 'Medium',
        solveMode: 'hint',
        confidence: 2,
      });
    });

    expect(dupRes?.status).toBe('duplicate');
    if (dupRes?.status === 'duplicate') {
      expect(dupRes.existing.id).toBe('prob-560');
    }
    expect(result.current.problems).toHaveLength(1);

    // 3. Duplicate merged as revisit when onDuplicate='merge-revisit'
    let revisitRes: Awaited<ReturnType<typeof result.current.logProblem>> | undefined;
    await act(async () => {
      revisitRes = await result.current.logProblem(
        {
          leetcodeNumber: 560,
          title: 'Subarray Sum Equals K',
          difficulty: 'Medium',
          topics: ['Hashing'],
          dateSolved: '2026-12-20',
          solveMode: 'hint',
          confidence: 2,
          notes: 'Forgot map.put(0, 1)',
        },
        { onDuplicate: 'merge-revisit' },
      );
    });

    expect(revisitRes?.status).toBe('revisited');
    expect(result.current.problems).toHaveLength(1);
    const merged = result.current.problems[0];
    expect(merged.dateSolved).toBe('2026-12-15'); // original solve date untouched
    expect(merged.topics).toEqual(['Arrays', 'Hashing']);
    expect(merged.attempts).toHaveLength(2);
    expect(merged.attempts[1].kind).toBe('revisit');
    expect(merged.nextRevisionDate).toBe('2026-12-21');

    // Verify persisted in IndexedDB
    const stored = await getAllProblems(dbName);
    expect(stored).toHaveLength(1);
    expect(stored[0].attempts).toHaveLength(2);
  });

  it('maintains bidirectional relatedProblemIds across create, update, and delete', async () => {
    const dbName = nextTestDbName();
    const { result } = renderHook(() => useTrackerStore(dbName));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.logProblem({
        id: 'p-303',
        leetcodeNumber: 303,
        title: 'Range Sum Query - Immutable',
        difficulty: 'Easy',
        solveMode: 'independent',
        confidence: 5,
      });
      await result.current.logProblem({
        id: 'p-560',
        leetcodeNumber: 560,
        title: 'Subarray Sum Equals K',
        difficulty: 'Medium',
        solveMode: 'independent',
        confidence: 4,
        relatedProblemIds: ['p-303'],
      });
    });

    const p303AfterCreate = result.current.problems.find((p) => p.id === 'p-303')!;
    const p560AfterCreate = result.current.problems.find((p) => p.id === 'p-560')!;
    expect(p303AfterCreate.relatedProblemIds).toEqual(['p-560']);
    expect(p560AfterCreate.relatedProblemIds).toEqual(['p-303']);

    // Add a third problem linked via updateProblem, while unlinking p-303 from p-560
    await act(async () => {
      await result.current.logProblem({
        id: 'p-525',
        leetcodeNumber: 525,
        title: 'Contiguous Array',
        difficulty: 'Medium',
        solveMode: 'independent',
        confidence: 3,
      });
    });

    await act(async () => {
      const latest560 = result.current.problems.find((p) => p.id === 'p-560')!;
      await result.current.updateProblem({
        ...latest560,
        relatedProblemIds: ['p-525'],
      });
    });

    expect(
      result.current.problems.find((p) => p.id === 'p-303')?.relatedProblemIds,
    ).toEqual([]);
    expect(
      result.current.problems.find((p) => p.id === 'p-525')?.relatedProblemIds,
    ).toEqual(['p-560']);

    // Delete p-560 -> must strip from p-525 in both state and IndexedDB
    await act(async () => {
      await result.current.deleteProblem('p-560');
    });

    expect(result.current.problems.map((p) => p.id).sort()).toEqual([
      'p-303',
      'p-525',
    ]);
    expect(
      result.current.problems.find((p) => p.id === 'p-525')?.relatedProblemIds,
    ).toEqual([]);
    const storedAfterDelete = await getAllProblems(dbName);
    expect(
      storedAfterDelete.find((p) => p.id === 'p-525')?.relatedProblemIds,
    ).toEqual([]);
  });

  it('supports rateRevision, 1-click Undo via restoreProblems, and Spread Overdue + Undo', async () => {
    const dbName = nextTestDbName();
    const { result } = renderHook(() => useTrackerStore(dbName));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.updateSettings({ dailyRevisionCap: 1 });
      await result.current.logProblem({
        id: 'ov-1',
        leetcodeNumber: 1,
        title: 'Two Sum',
        difficulty: 'Easy',
        dateSolved: '2026-12-01',
        solveMode: 'independent',
        confidence: 3,
        overrideNextDate: '2026-12-16',
      });
      await result.current.logProblem({
        id: 'ov-2',
        leetcodeNumber: 50,
        title: 'Pow(x, n)',
        difficulty: 'Medium',
        dateSolved: '2026-12-02',
        solveMode: 'independent',
        confidence: 3,
        overrideNextDate: '2026-12-18',
      });
    });

    // Rate ov-1 and then undo using returned previous snapshot
    let rateRes: Awaited<ReturnType<typeof result.current.rateRevision>> | undefined;
    await act(async () => {
      rateRes = await result.current.rateRevision('ov-1', {
        rating: 'independent',
        date: '2026-12-20',
      });
    });

    expect(rateRes?.previous.revisionCount).toBe(0);
    expect(rateRes?.updated.revisionCount).toBe(1);
    expect(
      result.current.problems.find((p) => p.id === 'ov-1')?.revisionCount,
    ).toBe(1);

    await act(async () => {
      await result.current.restoreProblems([rateRes!.previous]);
    });
    expect(
      result.current.problems.find((p) => p.id === 'ov-1')?.revisionCount,
    ).toBe(0);
    expect(
      result.current.problems.find((p) => p.id === 'ov-1')?.nextRevisionDate,
    ).toBe('2026-12-16');

    // Preview & apply Spread Overdue (cap = 1 => Dec 20 and Dec 21)
    const preview = result.current.previewSpreadOverdue('2026-12-20');
    expect(preview.changes).toHaveLength(2);
    expect(preview.changes.map((c) => c.toDate)).toEqual([
      '2026-12-20',
      '2026-12-21',
    ]);

    let spreadRes:
      | Awaited<ReturnType<typeof result.current.applySpreadOverdue>>
      | undefined;
    await act(async () => {
      spreadRes = await result.current.applySpreadOverdue('2026-12-20');
    });

    expect(spreadRes?.changes).toHaveLength(2);
    expect(spreadRes?.previousSnapshots).toHaveLength(2);
    expect(
      result.current.problems.find((p) => p.id === 'ov-1')?.nextRevisionDate,
    ).toBe('2026-12-20');
    expect(
      result.current.problems.find((p) => p.id === 'ov-2')?.nextRevisionDate,
    ).toBe('2026-12-21');

    // Undo Spread Overdue cleanly restores prior due dates in IndexedDB
    await act(async () => {
      await result.current.restoreProblems(spreadRes!.previousSnapshots);
    });
    const storedAfterUndo = await getAllProblems(dbName);
    expect(
      storedAfterUndo.find((p) => p.id === 'ov-1')?.nextRevisionDate,
    ).toBe('2026-12-16');
    expect(
      storedAfterUndo.find((p) => p.id === 'ov-2')?.nextRevisionDate,
    ).toBe('2026-12-18');
  });

  it('supports importBundle (merge & replace), settings update, reload, and resetAllProblems', async () => {
    const dbName = nextTestDbName();
    const { result } = renderHook(() => useTrackerStore(dbName));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const importedRecord: ProblemRecord = {
      id: 'imp-724',
      leetcodeNumber: 724,
      slug: 'find-pivot-index',
      title: 'Find Pivot Index',
      url: 'https://leetcode.com/problems/find-pivot-index/',
      difficulty: 'Easy',
      topics: ['Arrays'],
      patterns: ['Prefix Sum + HashMap'],
      customTags: [],
      dateSolved: '2026-12-19',
      solveMode: 'independent',
      confidence: 4,
      patternTrigger: 'leftSum == total - leftSum - nums[i]',
      notes: '',
      relatedProblemIds: [],
      nextRevisionDate: '2026-12-26',
      ladderStep: 2,
      revisionCount: 0,
      attempts: [
        {
          id: 'imp-att-1',
          date: '2026-12-19',
          timestamp: '2026-12-19T10:00:00.000Z',
          kind: 'initial',
          solveMode: 'independent',
          confidence: 4,
        },
      ],
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T10:00:00.000Z',
    };

    await act(async () => {
      const res = await result.current.importBundle(
        [importedRecord],
        'merge',
        { dailyRevisionCap: 9, showAllCalendarEvents: true },
      );
      expect(res.addedCount).toBe(1);
    });

    expect(result.current.problems).toHaveLength(1);
    expect(result.current.settings.dailyRevisionCap).toBe(9);
    expect((await getSettings(dbName)).showAllCalendarEvents).toBe(true);

    // Reload from IndexedDB cleanly preserves everything
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.problems).toHaveLength(1);
    expect(result.current.problems[0].leetcodeNumber).toBe(724);

    // Reset clears problems store while leaving settings intact
    await act(async () => {
      await result.current.resetAllProblems();
    });
    expect(result.current.problems).toEqual([]);
    expect(await getAllProblems(dbName)).toEqual([]);
    expect(result.current.settings.dailyRevisionCap).toBe(9);
  });

  it('sanitizes unsafe URLs on logProblem/updateProblem and preserves master notes in logRevisitById', async () => {
    const dbName = nextTestDbName();
    const { result } = renderHook(() => useTrackerStore(dbName));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.logProblem({
        id: 'p-safe',
        leetcodeNumber: 121,
        title: 'Best Time to Buy and Sell Stock',
        url: 'javascript:alert(1)',
        difficulty: 'Easy',
        dateSolved: '2026-06-10',
        solveMode: 'independent',
        confidence: 4,
        notes: 'Track minPrice so far in a single pass.',
      });
    });

    expect(result.current.problems[0].url).toBe('');

    // Attempting unsafe URL on updateProblem is stripped
    await act(async () => {
      await result.current.updateProblem({
        ...result.current.problems[0],
        url: 'data:text/html,<script>alert(1)</script>',
      });
    });
    expect(result.current.problems[0].url).toBe('');

    // Valid https URL is preserved
    await act(async () => {
      await result.current.updateProblem({
        ...result.current.problems[0],
        url: 'https://leetcode.com/problems/best-time-to-buy-and-sell-stock/',
      });
    });
    expect(result.current.problems[0].url).toBe(
      'https://leetcode.com/problems/best-time-to-buy-and-sell-stock/',
    );

    // logRevisitById targets problemId directly and NEVER overwrites master notes or dateSolved
    await act(async () => {
      await result.current.logRevisitById('p-safe', {
        date: '2026-06-15',
        solveMode: 'hint',
        confidence: 2,
        notes: 'Revisited during mock; remembered Kadane connection.',
      });
    });

    const updated = result.current.problems[0];
    expect(updated.dateSolved).toBe('2026-06-10');
    expect(updated.notes).toBe('Track minPrice so far in a single pass.');
    expect(updated.attempts).toHaveLength(2);
    expect(updated.attempts[1].kind).toBe('revisit');
    expect(updated.attempts[1].notes).toBe(
      'Revisited during mock; remembered Kadane connection.',
    );
  });
});
