import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_DB_NAME,
  bulkPutPythonTricks,
  clearAllPythonTricks,
  deletePythonTrick,
  getAllPythonTricks,
  matchDuplicateTrick,
  savePythonTrick,
} from '../db/database';
import { addDays, diffDays, getTodayDate } from '../lib/dateUtils';
import {
  applyTrickRevision,
  mergeImportedTricks,
  type JavaTrickRevisionInput,
} from '../lib/javaTricksEngine';
import { inferLadderStepForDays } from '../lib/revisionEngine';
import type { PythonTrickCategory, PythonTrickRecord } from '../types/models';

export interface AddPythonTrickInput {
  method: string;
  purpose: string;
  category: PythonTrickCategory;
  example?: string;
  notes?: string;
  dateAdded?: string; // YYYY-MM-DD
  nextRevisionDate?: string; // YYYY-MM-DD
}

export type AddPythonTrickResult =
  | { status: 'created'; trick: PythonTrickRecord }
  | { status: 'duplicate'; existing: PythonTrickRecord };

export interface RatePythonTrickResult {
  previous: PythonTrickRecord;
  updated: PythonTrickRecord;
}

export interface ImportPythonTricksResult {
  addedCount: number;
  mergedCount: number;
  totalCount: number;
}

export interface UsePythonTricksStoreReturn {
  tricks: PythonTrickRecord[];
  loading: boolean;
  error: string | null;
  addTrick: (input: AddPythonTrickInput) => Promise<AddPythonTrickResult>;
  updateTrick: (updated: PythonTrickRecord) => Promise<PythonTrickRecord>;
  deleteTrick: (id: string) => Promise<void>;
  rateTrick: (
    trickId: string,
    input: JavaTrickRevisionInput,
  ) => Promise<RatePythonTrickResult>;
  restoreTrick: (snapshot: PythonTrickRecord) => Promise<void>;
  importTricks: (
    incoming: readonly PythonTrickRecord[],
    mode: 'merge' | 'replace',
  ) => Promise<ImportPythonTricksResult>;
  resetAllTricks: () => Promise<void>;
  reload: () => Promise<void>;
}

function generatePythonTrickId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pytrick-${crypto.randomUUID()}`;
  }
  return `pytrick-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function sortTricks(tricks: readonly PythonTrickRecord[]): PythonTrickRecord[] {
  return [...tricks].sort((a, b) => {
    if (a.nextRevisionDate !== b.nextRevisionDate) {
      return a.nextRevisionDate.localeCompare(b.nextRevisionDate);
    }
    return a.method.localeCompare(b.method);
  });
}

export function usePythonTricksStore(
  dbName: string = DEFAULT_DB_NAME,
  today: string = getTodayDate(),
): UsePythonTricksStoreReturn {
  const [tricks, setTricks] = useState<PythonTrickRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const tricksRef = useRef<PythonTrickRecord[]>(tricks);
  const todayRef = useRef<string>(today);
  tricksRef.current = tricks;
  todayRef.current = today;

  const commitTricks = useCallback((next: PythonTrickRecord[]) => {
    const sorted = sortTricks(next);
    tricksRef.current = sorted;
    setTricks(sorted);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const storedTricks = await getAllPythonTricks(dbName);
      commitTricks(storedTricks);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load Python tricks from IndexedDB.',
      );
    } finally {
      setLoading(false);
    }
  }, [dbName, commitTricks]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const addTrick = useCallback(
    async (input: AddPythonTrickInput): Promise<AddPythonTrickResult> => {
      const method = input.method.trim();
      const purpose = input.purpose.trim();
      if (!method) {
        throw new Error('Python method or idiom is required.');
      }
      if (!purpose) {
        throw new Error('Purpose is required.');
      }

      const duplicate = matchDuplicateTrick(tricksRef.current, method);
      if (duplicate) {
        return { status: 'duplicate', existing: duplicate };
      }

      const nowIso = new Date().toISOString();
      const dateAdded = input.dateAdded ?? todayRef.current;
      const nextRevisionDate = input.nextRevisionDate ?? addDays(dateAdded, 1);
      const initialDays = Math.max(0, diffDays(dateAdded, nextRevisionDate));

      const newTrick: PythonTrickRecord = {
        id: generatePythonTrickId(),
        method,
        purpose,
        category: input.category,
        ...(input.example?.trim() ? { example: input.example.trim() } : {}),
        ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
        dateAdded,
        nextRevisionDate,
        ladderStep: inferLadderStepForDays(initialDays),
        revisionCount: 0,
        attempts: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await savePythonTrick(newTrick, dbName);
      commitTricks([...tricksRef.current, newTrick]);
      return { status: 'created', trick: newTrick };
    },
    [dbName, commitTricks],
  );

  const updateTrick = useCallback(
    async (updated: PythonTrickRecord): Promise<PythonTrickRecord> => {
      const method = updated.method.trim();
      const purpose = updated.purpose.trim();
      if (!method) {
        throw new Error('Python method or idiom is required.');
      }
      if (!purpose) {
        throw new Error('Purpose is required.');
      }
      const duplicate = matchDuplicateTrick(
        tricksRef.current,
        method,
        updated.id,
      );
      if (duplicate) {
        throw new Error(`"${duplicate.method}" is already in your Python Tricks list.`);
      }

      const next: PythonTrickRecord = {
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

      await savePythonTrick(next, dbName);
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
      await deletePythonTrick(id, dbName);
      commitTricks(tricksRef.current.filter((t) => t.id !== id));
    },
    [dbName, commitTricks],
  );

  const rateTrick = useCallback(
    async (
      trickId: string,
      input: JavaTrickRevisionInput,
    ): Promise<RatePythonTrickResult> => {
      const previous = tricksRef.current.find((t) => t.id === trickId);
      if (!previous) {
        throw new Error(`Python trick "${trickId}" not found.`);
      }
      const updated = applyTrickRevision(previous, {
        ...input,
        date: input.date ?? todayRef.current,
      });
      await savePythonTrick(updated, dbName);
      commitTricks(
        tricksRef.current.map((t) => (t.id === updated.id ? updated : t)),
      );
      return { previous, updated };
    },
    [dbName, commitTricks],
  );

  const restoreTrick = useCallback(
    async (snapshot: PythonTrickRecord): Promise<void> => {
      await savePythonTrick(snapshot, dbName);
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
      incoming: readonly PythonTrickRecord[],
      mode: 'merge' | 'replace',
    ): Promise<ImportPythonTricksResult> => {
      const result = mergeImportedTricks(tricksRef.current, incoming, mode);
      if (mode === 'replace') {
        await clearAllPythonTricks(dbName);
      }
      await bulkPutPythonTricks(result.tricks, dbName);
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
    await clearAllPythonTricks(dbName);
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
