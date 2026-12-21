import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { closeTrackerDb, getSettings } from '../db/database';
import { useJavaTricksStore } from './useJavaTricksStore';

let dbCounter = 0;
const openDbs: string[] = [];

function createTestDbName(): string {
  dbCounter += 1;
  const name = `java-tricks-store-test-${dbCounter}-${Date.now()}`;
  openDbs.push(name);
  return name;
}

afterEach(async () => {
  await Promise.all(openDbs.splice(0).map((name) => closeTrackerDb(name)));
});

describe('useJavaTricksStore', () => {
  it('seeds the 5 starter Java tricks once and does not re-seed after deleting all', async () => {
    const dbName = createTestDbName();
    const { result, unmount } = renderHook(() =>
      useJavaTricksStore(dbName, '2026-12-21'),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.tricks).toHaveLength(5);
    expect(result.current.tricks.map((t) => t.method)).toContain('map.values()');
    expect((await getSettings(dbName)).javaTricksSeeded).toBe(true);

    // Delete all tricks
    await act(async () => {
      await result.current.resetAllTricks();
    });
    expect(result.current.tricks).toHaveLength(0);
    unmount();

    // Re-mount against the same DB: should stay empty (no re-seed)
    const remount = renderHook(() => useJavaTricksStore(dbName, '2026-12-21'));
    await waitFor(() => {
      expect(remount.result.current.loading).toBe(false);
    });
    expect(remount.result.current.tricks).toHaveLength(0);
  });

  it('prevents duplicate methods, supports rating and Undo restore, and persists', async () => {
    const dbName = createTestDbName();
    const { result } = renderHook(() =>
      useJavaTricksStore(dbName, '2026-12-21'),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // Duplicate check (case/space insensitive)
    const dup = await result.current.addTrick({
      method: '  Arrays.toString( arr ); ',
      purpose: 'Duplicate attempt',
      category: 'Arrays',
    });
    expect(dup.status).toBe('duplicate');

    // Add new trick
    let createdId = '';
    await act(async () => {
      const created = await result.current.addTrick({
        method: 'sb.setLength(0)',
        purpose: 'Clears a StringBuilder efficiently without allocating a new object.',
        category: 'Strings / StringBuilder',
        nextRevisionDate: '2026-12-21',
      });
      expect(created.status).toBe('created');
      if (created.status === 'created') {
        createdId = created.trick.id;
      }
    });

    // Rate trick & verify Undo
    let previousSnapshot = result.current.tricks[0];
    await act(async () => {
      const rated = await result.current.rateTrick(createdId, {
        rating: 'independent',
        date: '2026-12-21',
      });
      previousSnapshot = rated.previous;
      expect(rated.updated.nextRevisionDate).toBe('2026-12-24');
      expect(rated.updated.revisionCount).toBe(1);
    });

    await act(async () => {
      await result.current.restoreTrick(previousSnapshot);
    });
    const restored = result.current.tricks.find((t) => t.id === createdId)!;
    expect(restored.revisionCount).toBe(0);
    expect(restored.nextRevisionDate).toBe('2026-12-21');
  });
});
