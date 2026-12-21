import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_DB_NAME,
  bulkPutJavaTricks,
  clearAllJavaTricks,
  deleteJavaTrick,
  getAllJavaTricks,
  getSettings,
  matchDuplicateJavaTrick,
  saveJavaTrick,
  saveSettings,
} from '../db/database';
import { addDays, getTodayDate } from '../lib/dateUtils';
import {
  applyJavaTrickRevision,
  createStarterJavaTricks,
  mergeImportedJavaTricks,
  type JavaTrickRevisionInput,
} from '../lib/javaTricksEngine';
import type { JavaTrickCategory, JavaTrickRecord } from '../types/models';

export interface AddJavaTrickInput {
  method: string;
  purpose: string;
  category: JavaTrickCategory;
  example?: string;
  notes?: string;
  dateAdded?: string; // YYYY-MM-DD
  nextRevisionDate?: string; // YYYY-MM-DD
}

export type AddJavaTrickResult =
  | { status: 'created'; trick: JavaTrickRecord }
  | { status: 'duplicate'; existing: JavaTrickRecord };

export interface RateJavaTrickResult {
  previous: JavaTrickRecord;
  updated: JavaTrickRecord;
}

export interface ImportJavaTricksResult {
  addedCount: number;
  mergedCount: number;
  totalCount: number;
}

export interface UseJavaTricksStoreReturn {
  tricks: JavaTrickRecord[];
  loading: boolean;
  error: string | null;
  addTrick: (input: AddJavaTrickInput) => Promise<AddJavaTrickResult>;
  updateTrick: (updated: JavaTrickRecord) => Promise<JavaTrickRecord>;
  deleteTrick: (id: string) => Promise<void>;
  rateTrick: (
    trickId: string,
    input: JavaTrickRevisionInput,
  ) => Promise<RateJavaTrickResult>;
  restoreTrick: (snapshot: JavaTrickRecord) => Promise<void>;
  importTricks: (
    incoming: readonly JavaTrickRecord[],
    mode: 'merge' | 'replace',
  ) => Promise<ImportJavaTricksResult>;
  resetAllTricks: () => Promise<void>;
  reload: () => Promise<void>;
}

function generateTrickId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `trick-${crypto.randomUUID()}`;
  }
  return `trick-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function sortTricks(tricks: readonly JavaTrickRecord[]): JavaTrickRecord[] {
  return [...tricks].sort((a, b) => {
    if (a.nextRevisionDate !== b.nextRevisionDate) {
      return a.nextRevisionDate.localeCompare(b.nextRevisionDate);
    }
    return a.method.localeCompare(b.method);
  });
}

export function useJavaTricksStore(
  dbName: string = DEFAULT_DB_NAME,
  today: string = getTodayDate(),
): UseJavaTricksStoreReturn {
  const [tricks, setTricks] = useState<JavaTrickRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const tricksRef = useRef<JavaTrickRecord[]>(tricks);
  const todayRef = useRef<string>(today);
  tricksRef.current = tricks;
  todayRef.current = today;

  const commitTricks = useCallback((next: JavaTrickRecord[]) => {
    const sorted = sortTricks(next);
    tricksRef.current = sorted;
    setTricks(sorted);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [storedTricks, settings] = await Promise.all([
        getAllJavaTricks(dbName),
        getSettings(dbName),
      ]);

      if (!settings.javaTricksSeeded && storedTricks.length === 0) {
        const starters = createStarterJavaTricks(todayRef.current);
        await bulkPutJavaTricks(starters, dbName);
        await saveSettings({ javaTricksSeeded: true }, dbName);
        commitTricks(starters);
      } else {
        if (!settings.javaTricksSeeded && storedTricks.length > 0) {
          await saveSettings({ javaTricksSeeded: true }, dbName);
        }
        commitTricks(storedTricks);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load Java tricks from IndexedDB.',
      );
    } finally {
      setLoading(false);
    }
  }, [dbName, commitTricks]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const addTrick = useCallback(
    async (input: AddJavaTrickInput): Promise<AddJavaTrickResult> => {
      const method = input.method.trim();
      const purpose = input.purpose.trim();
      if (!method) {
        throw new Error('Java method is required.');
      }
      if (!purpose) {
        throw new Error('Purpose is required.');
      }

      const duplicate = matchDuplicateJavaTrick(tricksRef.current, method);
      if (duplicate) {
        return { status: 'duplicate', existing: duplicate };
      }

      const nowIso = new Date().toISOString();
      const dateAdded = input.dateAdded ?? todayRef.current;
      const nextRevisionDate = input.nextRevisionDate ?? addDays(dateAdded, 1);

      const newTrick: JavaTrickRecord = {
        id: generateTrickId(),
        method,
        purpose,
        category: input.category,
        ...(input.example?.trim() ? { example: input.example.trim() } : {}),
        ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
        dateAdded,
        nextRevisionDate,
        ladderStep: 0,
        revisionCount: 0,
        attempts: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await saveJavaTrick(newTrick, dbName);
      commitTricks([...tricksRef.current, newTrick]);
      return { status: 'created', trick: newTrick };
    },
    [dbName, commitTricks],
  );

  const updateTrick = useCallback(
    async (updated: JavaTrickRecord): Promise<JavaTrickRecord> => {
      const method = updated.method.trim();
      const purpose = updated.purpose.trim();
      if (!method) {
        throw new Error('Java method is required.');
      }
      if (!purpose) {
        throw new Error('Purpose is required.');
      }
      const duplicate = matchDuplicateJavaTrick(
        tricksRef.current,
        method,
        updated.id,
      );
      if (duplicate) {
        throw new Error(`"${duplicate.method}" is already in your Java Tricks list.`);
      }

      const next: JavaTrickRecord = {
        ...updated,
        method,
        purpose,
        ...(updated.example?.trim()
          ? { example: updated.example.trim() }
          : { example: undefined }),
        ...(updated.notes?.trim()
          ? { notes: updated.notes.trim() }
          : { notes: undefined }),
        updatedAt: new Date().toISOString(),
      };
      if (next.example === undefined) {
        delete next.example;
      }
      if (next.notes === undefined) {
        delete next.notes;
      }

      await saveJavaTrick(next, dbName);
      const exists = tricksRef.current.some((t) => t.id === next.id);
      commitTricks(
        exists
          ? tricksRef.current.map((t) => (t.id === next.id ? next : t))
          : [...tricksRef.current, next],
      );
      return next;
    },
    [dbName, commitTricks],
  );

  const deleteTrick = useCallback(
    async (id: string): Promise<void> => {
      await deleteJavaTrick(id, dbName);
      commitTricks(tricksRef.current.filter((t) => t.id !== id));
    },
    [dbName, commitTricks],
  );

  const rateTrick = useCallback(
    async (
      trickId: string,
      input: JavaTrickRevisionInput,
    ): Promise<RateJavaTrickResult> => {
      const previous = tricksRef.current.find((t) => t.id === trickId);
      if (!previous) {
        throw new Error(`Java trick "${trickId}" not found.`);
      }
      const updated = applyJavaTrickRevision(previous, {
        ...input,
        date: input.date ?? todayRef.current,
      });
      await saveJavaTrick(updated, dbName);
      commitTricks(
        tricksRef.current.map((t) => (t.id === updated.id ? updated : t)),
      );
      return { previous, updated };
    },
    [dbName, commitTricks],
  );

  const restoreTrick = useCallback(
    async (snapshot: JavaTrickRecord): Promise<void> => {
      await saveJavaTrick(snapshot, dbName);
      const exists = tricksRef.current.some((t) => t.id === snapshot.id);
      commitTricks(
        exists
          ? tricksRef.current.map((t) => (t.id === snapshot.id ? snapshot : t))
          : [...tricksRef.current, snapshot],
      );
    },
    [dbName, commitTricks],
  );

  const importTricks = useCallback(
    async (
      incoming: readonly JavaTrickRecord[],
      mode: 'merge' | 'replace',
    ): Promise<ImportJavaTricksResult> => {
      const result = mergeImportedJavaTricks(tricksRef.current, incoming, mode);
      if (mode === 'replace') {
        await clearAllJavaTricks(dbName);
      }
      await bulkPutJavaTricks(result.tricks, dbName);
      await saveSettings({ javaTricksSeeded: true }, dbName);
      commitTricks(result.tricks);
      return {
        addedCount: result.addedCount,
        mergedCount: result.mergedCount,
        totalCount: result.totalCount,
      };
    },
    [dbName, commitTricks],
  );

  const resetAllTricks = useCallback(async (): Promise<void> => {
    await clearAllJavaTricks(dbName);
    await saveSettings({ javaTricksSeeded: true }, dbName);
    commitTricks([]);
  }, [dbName, commitTricks]);

  return {
    tricks,
    loading,
    error,
    addTrick,
    updateTrick,
    deleteTrick,
    rateTrick,
    restoreTrick,
    importTricks,
    resetAllTricks,
    reload,
  };
}
