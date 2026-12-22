import type {
  JavaTrickAttempt,
  JavaTrickCategory,
  JavaTrickRecord,
  PythonTrickCategory,
  RevisionRating,
  TrickRecord,
} from '../types/models';
import { normalizeTrickMethod } from '../db/database';
import { addDays, diffDays, getTodayDate } from './dateUtils';
import { inferLadderStepForDays, suggestNextRevision } from './revisionEngine';

export const JAVA_TRICK_CATEGORIES = [
  'HashMap / Map',
  'Arrays',
  'Collections / List',
  'Strings / StringBuilder',
  'Sorting / Comparator',
  'Queue / Heap / Stack',
  'Bit / Math',
  'Streams / Misc',
] as const satisfies readonly JavaTrickCategory[];

export const PYTHON_TRICK_CATEGORIES = [
  'Dict / Counter',
  'Lists / Slicing',
  'Sets / Tuples',
  'Strings',
  'Heap / Deque',
  'Sorting / Bisect',
  'Itertools / Math',
  'Misc',
] as const satisfies readonly PythonTrickCategory[];

export interface StarterJavaTrickDef {
  id: string;
  method: string;
  purpose: string;
  category: JavaTrickCategory;
  example?: string;
  notes?: string;
}

export const STARTER_JAVA_TRICKS: readonly StarterJavaTrickDef[] = [
  {
    id: 'trick-seed-1',
    method: 'map.values()',
    purpose: 'Returns a collection of all values in a HashMap.',
    category: 'HashMap / Map',
    example: 'return new ArrayList<>(map.values());',
  },
  {
    id: 'trick-seed-2',
    method: 'Arrays.toString(arr)',
    purpose: 'Converts an array into its string representation.',
    category: 'Arrays',
    example: 'String key = Arrays.toString(freq);',
    notes: 'Useful as a HashMap key for fixed-size frequency arrays.',
  },
  {
    id: 'trick-seed-3',
    method: 'map.putIfAbsent(key, value)',
    purpose: 'Inserts a value only if the key is absent or mapped to null.',
    category: 'HashMap / Map',
    example: 'map.putIfAbsent(key, new ArrayList<>());',
  },
  {
    id: 'trick-seed-4',
    method: 'new ArrayList<>(collection)',
    purpose: 'Creates an ArrayList from an existing collection.',
    category: 'Collections / List',
    example: 'List<List<String>> result = new ArrayList<>(map.values());',
  },
  {
    id: 'trick-seed-5',
    method: 'map.get(key).add(s)',
    purpose: 'Adds an element to a list stored inside a HashMap.',
    category: 'HashMap / Map',
    example: 'map.putIfAbsent(key, new ArrayList<>());\nmap.get(key).add(s);',
  },
];

export function createStarterJavaTricks(
  today: string = getTodayDate(),
): JavaTrickRecord[] {
  const nowIso = new Date().toISOString();
  const nextRevisionDate = addDays(today, 1);

  return STARTER_JAVA_TRICKS.map((item) => ({
    id: item.id,
    method: item.method,
    purpose: item.purpose,
    category: item.category,
    ...(item.example !== undefined ? { example: item.example } : {}),
    ...(item.notes !== undefined ? { notes: item.notes } : {}),
    dateAdded: today,
    nextRevisionDate,
    ladderStep: 0,
    revisionCount: 0,
    attempts: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}

export interface JavaTrickRevisionInput {
  rating: RevisionRating;
  date?: string; // YYYY-MM-DD (defaults to local today)
  timestamp?: string; // ISO-8601
  overrideDays?: number;
  overrideNextDate?: string; // YYYY-MM-DD
  attemptId?: string;
}

function generateAttemptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `trev-${crypto.randomUUID()}`;
  }
  return `trev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Applies a revision rating to a trick immutably.
 * Updates nextRevisionDate, ladderStep, revisionCount, and appends an attempt.
 * Never mutates `dateAdded` or `createdAt`.
 */
export function applyTrickRevision<T extends TrickRecord<string>>(
  trick: T,
  input: JavaTrickRevisionInput,
): T {
  const attemptDate = input.date ?? getTodayDate();
  const timestamp = input.timestamp ?? new Date().toISOString();

  const suggestion = suggestNextRevision(
    trick.ladderStep,
    input.rating,
    attemptDate,
  );

  let nextRevisionDate = suggestion.suggestedDate;
  let intervalDaysChosen: number = suggestion.suggestedDays;
  let nextLadderStep = suggestion.nextLadderStep;

  if (input.overrideNextDate) {
    nextRevisionDate = input.overrideNextDate;
    intervalDaysChosen = Math.max(0, diffDays(attemptDate, input.overrideNextDate));
    nextLadderStep = inferLadderStepForDays(intervalDaysChosen);
  } else if (
    typeof input.overrideDays === 'number' &&
    Number.isFinite(input.overrideDays) &&
    input.overrideDays >= 1
  ) {
    intervalDaysChosen = Math.floor(input.overrideDays);
    nextRevisionDate = addDays(attemptDate, intervalDaysChosen);
    nextLadderStep = inferLadderStepForDays(intervalDaysChosen);
  }

  const attempt: JavaTrickAttempt = {
    id: input.attemptId ?? generateAttemptId(),
    date: attemptDate,
    timestamp,
    rating: input.rating,
    intervalDaysChosen,
    scheduledNextDate: nextRevisionDate,
  };

  return {
    ...trick,
    dateAdded: trick.dateAdded,
    createdAt: trick.createdAt,
    nextRevisionDate,
    ladderStep: nextLadderStep,
    revisionCount: trick.revisionCount + 1,
    attempts: [...trick.attempts, attempt],
    updatedAt: timestamp,
  };
}

export const applyJavaTrickRevision: <T extends TrickRecord<string>>(
  trick: T,
  input: JavaTrickRevisionInput,
) => T = applyTrickRevision;

export interface PartitionedTricks<T extends TrickRecord<string> = JavaTrickRecord> {
  overdue: T[];
  dueToday: T[];
  upcoming: T[];
}

export type PartitionedJavaTricks = PartitionedTricks<JavaTrickRecord>;

function compareTricksByDateThenMethod(
  a: Pick<TrickRecord<string>, 'nextRevisionDate' | 'method'>,
  b: Pick<TrickRecord<string>, 'nextRevisionDate' | 'method'>,
): number {
  if (a.nextRevisionDate !== b.nextRevisionDate) {
    return a.nextRevisionDate.localeCompare(b.nextRevisionDate);
  }
  return a.method.localeCompare(b.method);
}

export function partitionTricks<T extends TrickRecord<string>>(
  tricks: readonly T[],
  today: string = getTodayDate(),
): PartitionedTricks<T> {
  const overdue: T[] = [];
  const dueToday: T[] = [];
  const upcoming: T[] = [];

  for (const trick of tricks) {
    if (trick.nextRevisionDate < today) {
      overdue.push(trick);
    } else if (trick.nextRevisionDate === today) {
      dueToday.push(trick);
    } else {
      upcoming.push(trick);
    }
  }

  overdue.sort(compareTricksByDateThenMethod);
  dueToday.sort((a, b) => a.method.localeCompare(b.method));
  upcoming.sort(compareTricksByDateThenMethod);

  return { overdue, dueToday, upcoming };
}

export const partitionJavaTricks: <T extends TrickRecord<string>>(
  tricks: readonly T[],
  today?: string,
) => PartitionedTricks<T> = partitionTricks;

export interface MergeTricksResult<T extends TrickRecord<string> = JavaTrickRecord> {
  tricks: T[];
  addedCount: number;
  mergedCount: number;
  totalCount: number;
}

export type MergeJavaTricksResult = MergeTricksResult<JavaTrickRecord>;

function mergeAttemptLists(
  first: readonly JavaTrickAttempt[],
  second: readonly JavaTrickAttempt[],
): JavaTrickAttempt[] {
  const byId = new Map<string, JavaTrickAttempt>();
  for (const attempt of first) {
    byId.set(attempt.id, attempt);
  }
  for (const attempt of second) {
    if (!byId.has(attempt.id)) {
      byId.set(attempt.id, attempt);
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    if (a.timestamp !== b.timestamp) {
      return a.timestamp.localeCompare(b.timestamp);
    }
    return a.id.localeCompare(b.id);
  });
}

function mergeTwoTricks<T extends TrickRecord<string>>(
  existing: T,
  incoming: T,
): T {
  const incomingIsNewer = incoming.updatedAt.localeCompare(existing.updatedAt) >= 0;
  const primary = incomingIsNewer ? incoming : existing;
  const secondary = incomingIsNewer ? existing : incoming;
  const mergedAttempts = mergeAttemptLists(existing.attempts, incoming.attempts);
  const earliestDateAdded =
    existing.dateAdded <= incoming.dateAdded ? existing.dateAdded : incoming.dateAdded;
  const earliestCreatedAt =
    existing.createdAt <= incoming.createdAt ? existing.createdAt : incoming.createdAt;
  const latestUpdatedAt =
    existing.updatedAt >= incoming.updatedAt ? existing.updatedAt : incoming.updatedAt;

  return {
    ...primary,
    id: existing.id,
    method: primary.method.trim(),
    dateAdded: earliestDateAdded,
    createdAt: earliestCreatedAt,
    updatedAt: latestUpdatedAt,
    example: primary.example?.trim() ? primary.example : secondary.example,
    notes: primary.notes?.trim() ? primary.notes : secondary.notes,
    attempts: mergedAttempts,
    revisionCount: Math.max(
      existing.revisionCount,
      incoming.revisionCount,
      mergedAttempts.length,
    ),
  };
}

function generateFallbackTrickId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `trick-${crypto.randomUUID()}`;
  }
  return `trick-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function mergeImportedTricks<T extends TrickRecord<string>>(
  existing: readonly T[],
  incoming: readonly T[],
  mode: 'merge' | 'replace',
): MergeTricksResult<T> {
  const base: T[] =
    mode === 'replace'
      ? []
      : existing.map((t) => ({ ...t, attempts: [...t.attempts] }));
  const byMethod = new Map<string, number>();
  const usedIds = new Set<string>();

  for (let i = 0; i < base.length; i += 1) {
    byMethod.set(normalizeTrickMethod(base[i].method), i);
    usedIds.add(base[i].id);
  }

  let addedCount = 0;
  let mergedCount = 0;

  for (const item of incoming) {
    const key = normalizeTrickMethod(item.method);
    if (!key) continue;

    const existingIdx = byMethod.get(key);
    if (existingIdx !== undefined) {
      base[existingIdx] = mergeTwoTricks(base[existingIdx], item);
      mergedCount += 1;
    } else {
      let nextId = item.id;
      if (!nextId || usedIds.has(nextId)) {
        nextId = generateFallbackTrickId();
      }
      usedIds.add(nextId);
      const copy: T = {
        ...item,
        id: nextId,
        attempts: [...item.attempts],
      };
      byMethod.set(key, base.length);
      base.push(copy);
      addedCount += 1;
    }
  }

  return {
    tricks: base,
    addedCount,
    mergedCount,
    totalCount: base.length,
  };
}

export const mergeImportedJavaTricks: <T extends TrickRecord<string>>(
  existing: readonly T[],
  incoming: readonly T[],
  mode: 'merge' | 'replace',
) => MergeTricksResult<T> = mergeImportedTricks;
