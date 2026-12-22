import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { closeTrackerDb } from '../db/database';
import { usePythonTricksStore } from './usePythonTricksStore';

let dbCounter = 0;
const openDbs: string[] = [];

function createTestDbName(): string {
  dbCounter += 1;
  const name = `python-tricks-store-test-${dbCounter}-${Date.now()}`;
  openDbs.push(name);
  return name;
}

afterEach(async () => {
  await Promise.all(openDbs.splice(0).map((name) => closeTrackerDb(name)));
});

describe('usePythonTricksStore', () => {
  it('starts cleanly empty with no auto-seeding', async () => {
    const dbName = createTestDbName();
    const { result } = renderHook(() =>
      usePythonTricksStore(dbName, '2026-12-22'),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.tricks).toEqual([]);
  });

  it('prevents duplicates, sets ladderStep from initial interval, rates & undoes, and imports cleanly', async () => {
    const dbName = createTestDbName();
    const { result } = renderHook(() =>
      usePythonTricksStore(dbName, '2026-12-22'),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // Add with 2w (14d) initial interval -> should initialize ladderStep at 3
    let trickId = '';
    await act(async () => {
      const created = await result.current.addTrick({
        method: 'defaultdict(list)',
        purpose: 'Automatically creates an empty list for missing keys.',
        category: 'Dict / Counter',
        dateAdded: '2026-12-22',
        nextRevisionDate: '2027-01-05',
      });
      expect(created.status).toBe('created');
      if (created.status === 'created') {
        trickId = created.trick.id;
        expect(created.trick.ladderStep).toBe(3);
      }
    });

    // Duplicate detection (case/whitespace insensitive)
    const dup = await result.current.addTrick({
      method: '  DEFAULTDICT( list ) ',
      purpose: 'Duplicate entry',
      category: 'Dict / Counter',
    });
    expect(dup.status).toBe('duplicate');

    // Rating "Solved" from ladderStep 3 (14d) should advance to step 4 (30d)
    let previous = result.current.tricks[0];
    await act(async () => {
      const rated = await result.current.rateTrick(trickId, {
        rating: 'independent',
        date: '2027-01-05',
      });
      previous = rated.previous;
      expect(rated.updated.ladderStep).toBe(4);
      expect(rated.updated.nextRevisionDate).toBe('2027-02-04');
      expect(rated.updated.revisionCount).toBe(1);
    });

    // Undo restore
    await act(async () => {
      await result.current.restoreTrick(previous);
    });
    const restored = result.current.tricks.find((t) => t.id === trickId)!;
    expect(restored.revisionCount).toBe(0);
    expect(restored.ladderStep).toBe(3);

    // Import merge + replace
    await act(async () => {
      const summary = await result.current.importTricks(
        [
          {
            ...restored,
            id: 'imp-py-2',
            method: 'Counter(s)',
            purpose: 'Counts element occurrences in an iterable.',
          },
        ],
        'merge',
      );
      expect(summary.addedCount).toBe(1);
      expect(summary.totalCount).toBe(2);
    });
  });
});
