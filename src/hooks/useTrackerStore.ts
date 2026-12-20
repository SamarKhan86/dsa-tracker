import { useCallback, useEffect, useRef, useState } from 'react';
import {
  bulkPutProblems,
  clearAllProblems,
  DEFAULT_APP_SETTINGS,
  DEFAULT_DB_NAME,
  deleteProblem as deleteProblemFromDb,
  getAllProblems,
  getSettings,
  matchDuplicateProblem,
  saveProblem,
  saveSettings,
  type DuplicateMatchReason,
} from '../db/database';
import { addDays, diffDays, getTodayDate } from '../lib/dateUtils';
import {
  mergeImportedProblems,
  type ImportMergeMode,
  type MergeImportResult,
} from '../lib/importExport';
import {
  appendRevisitAttempt,
  applyRevisionAttempt,
  inferLadderStepForDays,
  planSpreadOverdue,
  suggestInitialInterval,
  type RevisionAttemptInput,
  type RevisitAttemptInput,
  type SpreadOverdueChange,
  type SpreadOverduePlan,
} from '../lib/revisionEngine';
import { getSafeExternalUrl } from '../lib/urlSafety';
import type {
  AppSettings,
  AttemptRecord,
  ConfidenceLevel,
  Difficulty,
  ProblemRecord,
  SolveMode,
} from '../types/models';

export interface LogProblemInput {
  id?: string;
  leetcodeNumber?: number;
  slug?: string;
  title: string;
  url?: string;
  difficulty: Difficulty;
  topics?: string[];
  patterns?: string[];
  striverStep?: string;
  customTags?: string[];
  dateSolved?: string; // YYYY-MM-DD (defaults to local today)
  timeTakenMinutes?: number;
  solveMode: SolveMode;
  confidence: ConfidenceLevel;
  patternTrigger?: string;
  notes?: string;
  javaSolution?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  relatedProblemIds?: string[];
  overrideDays?: number;
  overrideNextDate?: string; // YYYY-MM-DD
  timestamp?: string;
}

export interface LogProblemOptions {
  onDuplicate?: 'reject' | 'merge-revisit';
}

export type LogProblemResult =
  | { status: 'created'; problem: ProblemRecord }
  | { status: 'revisited'; problem: ProblemRecord }
  | { status: 'duplicate'; existing: ProblemRecord; matchedBy: DuplicateMatchReason };

export interface RateRevisionResult {
  previous: ProblemRecord;
  updated: ProblemRecord;
}

export interface ApplySpreadOverdueResult {
  changes: SpreadOverdueChange[];
  previousSnapshots: ProblemRecord[];
  updatedProblems: ProblemRecord[];
}

export interface ImportBundleResult extends MergeImportResult {
  settings: AppSettings;
}

export interface UseTrackerStoreReturn {
  problems: ProblemRecord[];
  settings: AppSettings;
  loading: boolean;
  error: string | null;
  logProblem: (
    input: LogProblemInput,
    options?: LogProblemOptions,
  ) => Promise<LogProblemResult>;
  updateProblem: (updated: ProblemRecord) => Promise<ProblemRecord>;
  deleteProblem: (id: string) => Promise<void>;
  rateRevision: (
    problemId: string,
    input: RevisionAttemptInput,
  ) => Promise<RateRevisionResult>;
  logRevisitById: (
    problemId: string,
    input: RevisitAttemptInput,
  ) => Promise<ProblemRecord>;
  restoreProblems: (snapshots: readonly ProblemRecord[]) => Promise<void>;
  previewSpreadOverdue: (today?: string) => SpreadOverduePlan;
  applySpreadOverdue: (today?: string) => Promise<ApplySpreadOverdueResult>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  importBundle: (
    incoming: readonly ProblemRecord[],
    mode: ImportMergeMode,
    importedSettings?: Partial<AppSettings>,
  ) => Promise<ImportBundleResult>;
  resetAllProblems: () => Promise<void>;
  reload: () => Promise<void>;
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function uniqueStrings(items?: readonly string[]): string[] {
  if (!items) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function sanitizeRelatedIds(
  selfId: string,
  ids?: readonly string[],
): string[] {
  if (!ids) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const id = raw.trim();
    if (!id || id === selfId || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function reconcileBidirectionalSiblings(
  allProblems: readonly ProblemRecord[],
  targetId: string,
  previousRelatedIds: readonly string[],
  nextRelatedIds: readonly string[],
): ProblemRecord[] {
  const prevSet = new Set(previousRelatedIds);
  const nextSet = new Set(nextRelatedIds);
  const modifiedSiblings: ProblemRecord[] = [];

  for (const sibling of allProblems) {
    if (sibling.id === targetId) continue;

    const shouldLink = nextSet.has(sibling.id);
    const wasLinked = prevSet.has(sibling.id);
    const currentlyHasTarget = sibling.relatedProblemIds.includes(targetId);

    if (shouldLink && !currentlyHasTarget) {
      modifiedSiblings.push({
        ...sibling,
        relatedProblemIds: [...sibling.relatedProblemIds, targetId],
      });
    } else if (!shouldLink && (wasLinked || currentlyHasTarget)) {
      if (currentlyHasTarget) {
        modifiedSiblings.push({
          ...sibling,
          relatedProblemIds: sibling.relatedProblemIds.filter(
            (id) => id !== targetId,
          ),
        });
      }
    }
  }

  return modifiedSiblings;
}

function applyModifiedMap(
  current: readonly ProblemRecord[],
  modified: readonly ProblemRecord[],
): ProblemRecord[] {
  if (modified.length === 0) return [...current];
  const byId = new Map(modified.map((p) => [p.id, p]));
  const result = current.map((p) => byId.get(p.id) ?? p);
  const existingIds = new Set(current.map((p) => p.id));
  for (const item of modified) {
    if (!existingIds.has(item.id)) {
      result.push(item);
    }
  }
  return result;
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export function useTrackerStore(
  dbName: string = DEFAULT_DB_NAME,
): UseTrackerStoreReturn {
  const [problems, setProblems] = useState<ProblemRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_APP_SETTINGS,
    dismissedCalendarEventIds: [],
    importedCalendarEventIds: [],
  }));
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const problemsRef = useRef<ProblemRecord[]>(problems);
  const settingsRef = useRef<AppSettings>(settings);

  const commitProblems = useCallback((next: ProblemRecord[]) => {
    problemsRef.current = next;
    setProblems(next);
  }, []);

  const commitSettings = useCallback((next: AppSettings) => {
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [loadedProblems, loadedSettings] = await Promise.all([
        getAllProblems(dbName),
        getSettings(dbName),
      ]);
      commitProblems(loadedProblems);
      commitSettings(loadedSettings);
    } catch (err) {
      setError(`Failed to load local tracker data: ${toErrorMessage(err)}`);
    } finally {
      setLoading(false);
    }
  }, [dbName, commitProblems, commitSettings]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setLoading(true);
      setError(null);
      try {
        const [loadedProblems, loadedSettings] = await Promise.all([
          getAllProblems(dbName),
          getSettings(dbName),
        ]);
        if (!cancelled) {
          commitProblems(loadedProblems);
          commitSettings(loadedSettings);
        }
      } catch (err) {
        if (!cancelled) {
          setError(`Failed to load local tracker data: ${toErrorMessage(err)}`);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [dbName, commitProblems, commitSettings]);

  const logProblem = useCallback(
    async (
      input: LogProblemInput,
      options?: LogProblemOptions,
    ): Promise<LogProblemResult> => {
      const current = problemsRef.current;
      const duplicate = matchDuplicateProblem(current, {
        leetcodeNumber: input.leetcodeNumber,
        slug: input.slug,
        url: input.url,
        title: input.title,
      });

      const onDuplicate = options?.onDuplicate ?? 'reject';

      if (duplicate) {
        if (onDuplicate === 'reject') {
          return {
            status: 'duplicate',
            existing: duplicate.problem,
            matchedBy: duplicate.matchedBy,
          };
        }

        const existing = duplicate.problem;
        const revisitedBase = appendRevisitAttempt(existing, {
          solveMode: input.solveMode,
          confidence: input.confidence,
          date: input.dateSolved,
          timestamp: input.timestamp,
          timeTakenMinutes: input.timeTakenMinutes,
          notes: input.notes !== undefined && input.notes.trim() !== '' ? input.notes : undefined,
          patternTrigger:
            input.patternTrigger !== undefined && input.patternTrigger.trim() !== ''
              ? input.patternTrigger
              : undefined,
          javaSolution:
            input.javaSolution !== undefined && input.javaSolution.trim() !== ''
              ? input.javaSolution
              : undefined,
          timeComplexity:
            input.timeComplexity !== undefined && input.timeComplexity.trim() !== ''
              ? input.timeComplexity
              : undefined,
          spaceComplexity:
            input.spaceComplexity !== undefined && input.spaceComplexity.trim() !== ''
              ? input.spaceComplexity
              : undefined,
          overrideDays: input.overrideDays,
          overrideNextDate: input.overrideNextDate,
        });

        const mergedRelated = sanitizeRelatedIds(existing.id, [
          ...existing.relatedProblemIds,
          ...(input.relatedProblemIds ?? []),
        ]);

        const revisited: ProblemRecord = {
          ...revisitedBase,
          topics: uniqueStrings([...existing.topics, ...(input.topics ?? [])]),
          patterns: uniqueStrings([
            ...existing.patterns,
            ...(input.patterns ?? []),
          ]),
          customTags: uniqueStrings([
            ...existing.customTags,
            ...(input.customTags ?? []),
          ]),
          ...(input.striverStep?.trim()
            ? { striverStep: input.striverStep.trim() }
            : {}),
          relatedProblemIds: mergedRelated,
        };

        const modifiedSiblings = reconcileBidirectionalSiblings(
          current,
          revisited.id,
          existing.relatedProblemIds,
          revisited.relatedProblemIds,
        );

        const recordsToSave = [revisited, ...modifiedSiblings];
        await bulkPutProblems(recordsToSave, dbName);
        commitProblems(applyModifiedMap(current, recordsToSave));
        setError(null);
        return { status: 'revisited', problem: revisited };
      }

      const id = input.id?.trim() || generateId('prob');
      const dateSolved = input.dateSolved ?? getTodayDate();
      const timestamp = input.timestamp ?? new Date().toISOString();

      const initialSuggestion = suggestInitialInterval(
        input.solveMode,
        input.confidence,
      );
      let ladderStep = initialSuggestion.ladderStep;
      let intervalDaysChosen = initialSuggestion.days;
      let nextRevisionDate = addDays(dateSolved, intervalDaysChosen);

      if (input.overrideNextDate) {
        nextRevisionDate = input.overrideNextDate;
        intervalDaysChosen = Math.max(
          0,
          diffDays(dateSolved, input.overrideNextDate),
        );
        ladderStep = inferLadderStepForDays(intervalDaysChosen);
      } else if (
        typeof input.overrideDays === 'number' &&
        Number.isFinite(input.overrideDays) &&
        input.overrideDays >= 1
      ) {
        intervalDaysChosen = Math.floor(input.overrideDays);
        nextRevisionDate = addDays(dateSolved, intervalDaysChosen);
        ladderStep = inferLadderStepForDays(intervalDaysChosen);
      }

      const initialAttempt: AttemptRecord = {
        id: generateId('init'),
        date: dateSolved,
        timestamp,
        kind: 'initial',
        solveMode: input.solveMode,
        confidence: input.confidence,
        ...(input.timeTakenMinutes !== undefined
          ? { timeTakenMinutes: input.timeTakenMinutes }
          : {}),
        ...(input.notes?.trim() ? { notes: input.notes } : {}),
        ...(input.patternTrigger?.trim()
          ? { patternTrigger: input.patternTrigger }
          : {}),
        intervalDaysChosen,
        scheduledNextDate: nextRevisionDate,
      };

      const relatedIds = sanitizeRelatedIds(id, input.relatedProblemIds);

      const created: ProblemRecord = {
        id,
        ...(input.leetcodeNumber !== undefined
          ? { leetcodeNumber: input.leetcodeNumber }
          : {}),
        ...(input.slug?.trim() ? { slug: input.slug.trim() } : {}),
        title: input.title.trim(),
        url: getSafeExternalUrl(input.url) ?? '',
        difficulty: input.difficulty,
        topics: uniqueStrings(input.topics),
        patterns: uniqueStrings(input.patterns),
        ...(input.striverStep?.trim()
          ? { striverStep: input.striverStep.trim() }
          : {}),
        customTags: uniqueStrings(input.customTags),
        dateSolved,
        ...(input.timeTakenMinutes !== undefined
          ? { timeTakenMinutes: input.timeTakenMinutes }
          : {}),
        solveMode: input.solveMode,
        confidence: input.confidence,
        patternTrigger: input.patternTrigger?.trim() ?? '',
        notes: input.notes ?? '',
        ...(input.javaSolution !== undefined && input.javaSolution !== ''
          ? { javaSolution: input.javaSolution }
          : {}),
        ...(input.timeComplexity?.trim()
          ? { timeComplexity: input.timeComplexity.trim() }
          : {}),
        ...(input.spaceComplexity?.trim()
          ? { spaceComplexity: input.spaceComplexity.trim() }
          : {}),
        relatedProblemIds: relatedIds,
        nextRevisionDate,
        ladderStep,
        revisionCount: 0,
        attempts: [initialAttempt],
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      const modifiedSiblings = reconcileBidirectionalSiblings(
        current,
        created.id,
        [],
        created.relatedProblemIds,
      );

      const recordsToSave = [created, ...modifiedSiblings];
      await bulkPutProblems(recordsToSave, dbName);
      commitProblems(applyModifiedMap(current, recordsToSave));
      setError(null);
      return { status: 'created', problem: created };
    },
    [dbName, commitProblems],
  );

  const updateProblem = useCallback(
    async (updated: ProblemRecord): Promise<ProblemRecord> => {
      const current = problemsRef.current;
      const existing = current.find((p) => p.id === updated.id);
      const previousRelated = existing?.relatedProblemIds ?? [];

      const sanitized: ProblemRecord = {
        ...updated,
        url: getSafeExternalUrl(updated.url) ?? '',
        relatedProblemIds: sanitizeRelatedIds(
          updated.id,
          updated.relatedProblemIds,
        ),
        updatedAt:
          updated.updatedAt && updated.updatedAt !== existing?.updatedAt
            ? updated.updatedAt
            : new Date().toISOString(),
      };

      const modifiedSiblings = reconcileBidirectionalSiblings(
        current,
        sanitized.id,
        previousRelated,
        sanitized.relatedProblemIds,
      );

      const recordsToSave = [sanitized, ...modifiedSiblings];
      await bulkPutProblems(recordsToSave, dbName);
      commitProblems(applyModifiedMap(current, recordsToSave));
      setError(null);
      return sanitized;
    },
    [dbName, commitProblems],
  );

  const deleteProblem = useCallback(
    async (id: string): Promise<void> => {
      const current = problemsRef.current;
      const remaining = current.filter((p) => p.id !== id);
      const modifiedSiblings = remaining
        .filter((p) => p.relatedProblemIds.includes(id))
        .map((p) => ({
          ...p,
          relatedProblemIds: p.relatedProblemIds.filter((rel) => rel !== id),
        }));

      await deleteProblemFromDb(id, dbName);
      if (modifiedSiblings.length > 0) {
        await bulkPutProblems(modifiedSiblings, dbName);
      }

      commitProblems(applyModifiedMap(remaining, modifiedSiblings));
      setError(null);
    },
    [dbName, commitProblems],
  );

  const rateRevision = useCallback(
    async (
      problemId: string,
      input: RevisionAttemptInput,
    ): Promise<RateRevisionResult> => {
      const current = problemsRef.current;
      const previous = current.find((p) => p.id === problemId);
      if (!previous) {
        throw new Error(`Problem "${problemId}" not found.`);
      }

      const updated = applyRevisionAttempt(previous, input);
      await saveProblem(updated, dbName);
      commitProblems(applyModifiedMap(current, [updated]));
      setError(null);

      return { previous, updated };
    },
    [dbName, commitProblems],
  );

  const logRevisitById = useCallback(
    async (
      problemId: string,
      input: RevisitAttemptInput,
    ): Promise<ProblemRecord> => {
      const current = problemsRef.current;
      const existing = current.find((p) => p.id === problemId);
      if (!existing) {
        throw new Error(`Problem "${problemId}" not found.`);
      }

      const updated = appendRevisitAttempt(existing, input);
      await saveProblem(updated, dbName);
      commitProblems(applyModifiedMap(current, [updated]));
      setError(null);

      return updated;
    },
    [dbName, commitProblems],
  );

  const restoreProblems = useCallback(
    async (snapshots: readonly ProblemRecord[]): Promise<void> => {
      if (snapshots.length === 0) {
        return;
      }
      await bulkPutProblems(snapshots, dbName);
      commitProblems(applyModifiedMap(problemsRef.current, snapshots));
      setError(null);
    },
    [dbName, commitProblems],
  );

  const previewSpreadOverdue = useCallback(
    (today?: string): SpreadOverduePlan => {
      return planSpreadOverdue(
        problemsRef.current,
        today ?? getTodayDate(),
        settingsRef.current.dailyRevisionCap,
      );
    },
    [],
  );

  const applySpreadOverdue = useCallback(
    async (today?: string): Promise<ApplySpreadOverdueResult> => {
      const current = problemsRef.current;
      const plan = planSpreadOverdue(
        current,
        today ?? getTodayDate(),
        settingsRef.current.dailyRevisionCap,
      );

      if (plan.changes.length === 0) {
        return {
          changes: [],
          previousSnapshots: [],
          updatedProblems: current,
        };
      }

      const changedIds = new Set(plan.changes.map((c) => c.problemId));
      const previousSnapshots = current.filter((p) => changedIds.has(p.id));
      const changedUpdated = plan.updatedProblems.filter((p) =>
        changedIds.has(p.id),
      );

      await bulkPutProblems(changedUpdated, dbName);
      commitProblems(plan.updatedProblems);
      setError(null);

      return {
        changes: plan.changes,
        previousSnapshots,
        updatedProblems: plan.updatedProblems,
      };
    },
    [dbName, commitProblems],
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<AppSettings> => {
      const saved = await saveSettings(patch, dbName);
      commitSettings(saved);
      setError(null);
      return saved;
    },
    [dbName, commitSettings],
  );

  const importBundle = useCallback(
    async (
      incoming: readonly ProblemRecord[],
      mode: ImportMergeMode,
      importedSettings?: Partial<AppSettings>,
    ): Promise<ImportBundleResult> => {
      const merged = mergeImportedProblems(problemsRef.current, incoming, mode);

      if (mode === 'replace') {
        await clearAllProblems(dbName);
      }
      if (merged.problems.length > 0) {
        await bulkPutProblems(merged.problems, dbName);
      }
      commitProblems(merged.problems);

      let nextSettings = settingsRef.current;
      if (importedSettings) {
        nextSettings = await saveSettings(importedSettings, dbName);
        commitSettings(nextSettings);
      }

      setError(null);
      return {
        ...merged,
        settings: nextSettings,
      };
    },
    [dbName, commitProblems, commitSettings],
  );

  const resetAllProblems = useCallback(async (): Promise<void> => {
    await clearAllProblems(dbName);
    commitProblems([]);
    setError(null);
  }, [dbName, commitProblems]);

  return {
    problems,
    settings,
    loading,
    error,
    logProblem,
    updateProblem,
    deleteProblem,
    rateRevision,
    logRevisitById,
    restoreProblems,
    previewSpreadOverdue,
    applySpreadOverdue,
    updateSettings,
    importBundle,
    resetAllProblems,
    reload,
  };
}
