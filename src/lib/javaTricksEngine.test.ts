import { describe, expect, it } from 'vitest';
import type { PythonTrickRecord } from '../types/models';
import {
  applyJavaTrickRevision,
  applyTrickRevision,
  createStarterJavaTricks,
  mergeImportedJavaTricks,
  mergeImportedTricks,
  partitionJavaTricks,
  STARTER_JAVA_TRICKS,
} from './javaTricksEngine';

describe('javaTricksEngine', () => {
  it('creates all 5 starter Java DSA tricks scheduled for tomorrow', () => {
    const starters = createStarterJavaTricks('2026-12-21');
    expect(starters).toHaveLength(5);
    expect(STARTER_JAVA_TRICKS.map((t) => t.method)).toEqual([
      'map.values()',
      'Arrays.toString(arr)',
      'map.putIfAbsent(key, value)',
      'new ArrayList<>(collection)',
      'map.get(key).add(s)',
    ]);
    for (const trick of starters) {
      expect(trick.dateAdded).toBe('2026-12-21');
      expect(trick.nextRevisionDate).toBe('2026-12-22');
      expect(trick.ladderStep).toBe(0);
      expect(trick.revisionCount).toBe(0);
      expect(trick.attempts).toEqual([]);
    }
  });

  it('advances/resets ladder immutably without mutating dateAdded', () => {
    const [base] = createStarterJavaTricks('2026-12-21');

    const solved1 = applyJavaTrickRevision(base, {
      rating: 'independent',
      date: '2026-12-22',
      timestamp: '2026-12-22T10:00:00.000Z',
    });
    expect(solved1.dateAdded).toBe('2026-12-21');
    expect(solved1.ladderStep).toBe(1);
    expect(solved1.nextRevisionDate).toBe('2026-12-25');
    expect(solved1.revisionCount).toBe(1);
    expect(solved1.attempts).toHaveLength(1);
    expect(base.revisionCount).toBe(0);

    const forgot = applyJavaTrickRevision(solved1, {
      rating: 'forgot',
      date: '2026-12-25',
      timestamp: '2026-12-25T10:00:00.000Z',
    });
    expect(forgot.ladderStep).toBe(0);
    expect(forgot.nextRevisionDate).toBe('2026-12-26');
    expect(forgot.revisionCount).toBe(2);
    expect(forgot.attempts).toHaveLength(2);
    expect(forgot.dateAdded).toBe('2026-12-21');

    const overridden = applyJavaTrickRevision(forgot, {
      rating: 'hint',
      date: '2026-12-26',
      overrideDays: 14,
      timestamp: '2026-12-26T10:00:00.000Z',
    });
    expect(overridden.nextRevisionDate).toBe('2027-01-09');
    expect(overridden.ladderStep).toBe(3);
  });

  it('partitions tricks into overdue, dueToday, and upcoming', () => {
    const starters = createStarterJavaTricks('2026-12-20');
    const overdue = { ...starters[0], nextRevisionDate: '2026-12-19' };
    const dueToday = { ...starters[1], nextRevisionDate: '2026-12-21' };
    const upcoming = { ...starters[2], nextRevisionDate: '2026-12-28' };

    const result = partitionJavaTricks([upcoming, dueToday, overdue], '2026-12-21');
    expect(result.overdue.map((t) => t.id)).toEqual([overdue.id]);
    expect(result.dueToday.map((t) => t.id)).toEqual([dueToday.id]);
    expect(result.upcoming.map((t) => t.id)).toEqual([upcoming.id]);
  });

  it('merges imported Java tricks deduplicating by normalized method signature', () => {
    const [existing] = createStarterJavaTricks('2026-12-20');
    const existingRated = applyJavaTrickRevision(existing, {
      rating: 'remembered',
      date: '2026-12-21',
      timestamp: '2026-12-21T09:00:00.000Z',
      attemptId: 'att-1',
    });

    const duplicateIncoming = {
      ...existing,
      id: 'incoming-dup',
      method: '  MAP.VALUES() ;',
      notes: 'Imported note',
      attempts: [
        {
          id: 'att-2',
          date: '2026-12-22',
          timestamp: '2026-12-22T09:00:00.000Z',
          rating: 'independent' as const,
          intervalDaysChosen: 7,
          scheduledNextDate: '2026-12-29',
        },
      ],
      updatedAt: '2026-12-22T09:00:00.000Z',
    };
    const brandNew = {
      ...createStarterJavaTricks('2026-12-21')[1],
      id: existing.id, // colliding id on a distinct trick should be regenerated
      method: 'Collections.reverse(list)',
      purpose: 'Reverses a List in place.',
    };

    const merged = mergeImportedJavaTricks([existingRated], [duplicateIncoming, brandNew], 'merge');
    expect(merged.addedCount).toBe(1);
    expect(merged.mergedCount).toBe(1);
    expect(merged.totalCount).toBe(2);

    const mapValues = merged.tricks.find((t) => t.method.toLowerCase().startsWith('map.values'))!;
    expect(mapValues.id).toBe(existing.id);
    expect(mapValues.notes).toBe('Imported note');
    expect(mapValues.attempts).toHaveLength(2);
    expect(new Set(merged.tricks.map((t) => t.id)).size).toBe(2);
  });

  it('supports generic applyTrickRevision and mergeImportedTricks for PythonTrickRecord', () => {
    const py: PythonTrickRecord = {
      id: 'py-1',
      method: 'bisect_left(arr, x)',
      purpose: 'Finds leftmost insertion index in a sorted list.',
      category: 'Sorting / Bisect',
      dateAdded: '2026-12-22',
      nextRevisionDate: '2026-12-23',
      ladderStep: 0,
      revisionCount: 0,
      attempts: [],
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };

    const revised = applyTrickRevision(py, {
      rating: 'independent',
      date: '2026-12-23',
      timestamp: '2026-12-23T08:00:00.000Z',
    });
    expect(revised.category).toBe('Sorting / Bisect');
    expect(revised.ladderStep).toBe(1);
    expect(revised.nextRevisionDate).toBe('2026-12-26');
    expect(revised.revisionCount).toBe(1);

    const merged = mergeImportedTricks([revised], [{ ...py, id: 'py-dup', notes: 'O(log n)' }], 'merge');
    expect(merged.mergedCount).toBe(1);
    expect(merged.tricks[0].category).toBe('Sorting / Bisect');
    expect(merged.tricks[0].notes).toBe('O(log n)');
  });
});
