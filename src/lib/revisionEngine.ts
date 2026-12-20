import type {
  AttemptRecord,
  ConfidenceLevel,
  ProblemRecord,
  RevisionRating,
  SolveMode,
} from '../types/models';
import { addDays, diffDays, getTodayDate } from './dateUtils';

export const LADDER_DAYS = [1, 3, 7, 14, 30] as const;

export const QUICK_INTERVAL_PRESETS = [
  { label: '1d', days: 1, ladderStep: 0 },
  { label: '3d', days: 3, ladderStep: 1 },
  { label: '7d', days: 7, ladderStep: 2 },
  { label: '14d', days: 14, ladderStep: 3 },
  { label: '30d', days: 30, ladderStep: 4 },
] as const;

export interface InitialIntervalSuggestion {
  ladderStep: number;
  days: number;
}

export interface NextRevisionSuggestion {
  nextLadderStep: number;
  suggestedDays: number;
  suggestedDate: string;
}

export interface RevisionAttemptInput {
  rating: RevisionRating;
  date?: string; // YYYY-MM-DD (defaults to local today)
  timestamp?: string; // ISO-8601
  confidence?: ConfidenceLevel;
  solveMode?: SolveMode;
  timeTakenMinutes?: number;
  notes?: string;
  patternTrigger?: string;
  javaSolution?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  overrideDays?: number;
  overrideNextDate?: string; // YYYY-MM-DD
  attemptId?: string;
}

export interface RevisitAttemptInput {
  solveMode: SolveMode;
  confidence: ConfidenceLevel;
  date?: string; // YYYY-MM-DD (defaults to local today)
  timestamp?: string; // ISO-8601
  timeTakenMinutes?: number;
  notes?: string;
  patternTrigger?: string;
  javaSolution?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  overrideDays?: number;
  overrideNextDate?: string; // YYYY-MM-DD
  attemptId?: string;
}

export interface PartitionedRevisionQueue {
  overdue: ProblemRecord[];
  dueToday: ProblemRecord[];
  upcoming: ProblemRecord[];
}

export interface SpreadOverdueChange {
  problemId: string;
  title: string;
  leetcodeNumber?: number;
  fromDate: string;
  toDate: string;
}

export interface SpreadOverduePlan {
  changes: SpreadOverdueChange[];
  updatedProblems: ProblemRecord[];
  dailyCap: number;
}

const MAX_LADDER_STEP = LADDER_DAYS.length - 1;

function clampLadderStep(step: number): number {
  if (!Number.isFinite(step)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_LADDER_STEP, Math.floor(step)));
}

function generateAttemptId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultConfidenceForRating(rating: RevisionRating): ConfidenceLevel {
  switch (rating) {
    case 'forgot':
      return 1;
    case 'hint':
      return 2;
    case 'remembered':
      return 4;
    case 'independent':
      return 5;
  }
}

function defaultSolveModeForRating(rating: RevisionRating): SolveMode {
  return rating === 'forgot' || rating === 'hint' ? 'hint' : 'independent';
}

/**
 * Maps an explicit interval length (days) to the closest ladder step (0..4).
 */
export function inferLadderStepForDays(days: number): number {
  if (!Number.isFinite(days) || days <= 1) {
    return 0;
  }
  let bestStep = 0;
  let bestDistance = Math.abs(days - LADDER_DAYS[0]);
  for (let i = 1; i < LADDER_DAYS.length; i += 1) {
    const dist = Math.abs(days - LADDER_DAYS[i]);
    if (dist <= bestDistance) {
      bestDistance = dist;
      bestStep = i;
    }
  }
  return bestStep;
}

/**
 * Suggests initial spaced-repetition ladder step and interval after first solve.
 * - hint or confidence <= 2 -> step 0 (1d)
 * - confidence === 3        -> step 1 (3d)
 * - independent & conf >= 4 -> step 2 (7d)
 */
export function suggestInitialInterval(
  solveMode: SolveMode,
  confidence: ConfidenceLevel,
): InitialIntervalSuggestion {
  if (solveMode === 'hint' || confidence <= 2) {
    return { ladderStep: 0, days: LADDER_DAYS[0] };
  }
  if (confidence === 3) {
    return { ladderStep: 1, days: LADDER_DAYS[1] };
  }
  return { ladderStep: 2, days: LADDER_DAYS[2] };
}

/**
 * Suggests the next spaced-repetition interval based on the current ladder step
 * and the user's 1-click recall rating.
 */
export function suggestNextRevision(
  currentLadderStep: number,
  rating: RevisionRating,
  baseDate: string = getTodayDate(),
): NextRevisionSuggestion {
  const step = clampLadderStep(currentLadderStep);

  let nextLadderStep: number;
  switch (rating) {
    case 'forgot':
      nextLadderStep = 0;
      break;
    case 'hint':
      nextLadderStep = Math.max(0, step - 1);
      break;
    case 'remembered':
      nextLadderStep = step === 0 ? 1 : step;
      break;
    case 'independent':
      nextLadderStep = Math.min(MAX_LADDER_STEP, step + 1);
      break;
  }

  const suggestedDays = LADDER_DAYS[nextLadderStep];
  const suggestedDate = addDays(baseDate, suggestedDays);

  return {
    nextLadderStep,
    suggestedDays,
    suggestedDate,
  };
}

/**
 * Records a completed revision attempt on a problem, updating its schedule and
 * incrementing `revisionCount`. NEVER mutates `dateSolved` or the input object.
 */
export function applyRevisionAttempt(
  problem: ProblemRecord,
  input: RevisionAttemptInput,
): ProblemRecord {
  const attemptDate = input.date ?? getTodayDate();
  const timestamp = input.timestamp ?? new Date().toISOString();
  const confidence = input.confidence ?? defaultConfidenceForRating(input.rating);
  const solveMode = input.solveMode ?? defaultSolveModeForRating(input.rating);

  const suggestion = suggestNextRevision(
    problem.ladderStep,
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

  const attempt: AttemptRecord = {
    id: input.attemptId ?? generateAttemptId('rev'),
    date: attemptDate,
    timestamp,
    kind: 'revision',
    rating: input.rating,
    solveMode,
    confidence,
    ...(input.timeTakenMinutes !== undefined
      ? { timeTakenMinutes: input.timeTakenMinutes }
      : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.patternTrigger !== undefined
      ? { patternTrigger: input.patternTrigger }
      : {}),
    intervalDaysChosen,
    scheduledNextDate: nextRevisionDate,
  };

  return {
    ...problem,
    // Explicitly preserve original initial-solve identity & master personal notes:
    dateSolved: problem.dateSolved,
    createdAt: problem.createdAt,
    notes: problem.notes,
    solveMode,
    confidence,
    ...(input.timeTakenMinutes !== undefined
      ? { timeTakenMinutes: input.timeTakenMinutes }
      : {}),
    ...(input.patternTrigger !== undefined && input.patternTrigger.trim() !== ''
      ? { patternTrigger: input.patternTrigger }
      : {}),
    ...(input.javaSolution !== undefined
      ? { javaSolution: input.javaSolution }
      : {}),
    ...(input.timeComplexity !== undefined
      ? { timeComplexity: input.timeComplexity }
      : {}),
    ...(input.spaceComplexity !== undefined
      ? { spaceComplexity: input.spaceComplexity }
      : {}),
    nextRevisionDate,
    ladderStep: nextLadderStep,
    revisionCount: problem.revisionCount + 1,
    attempts: [...problem.attempts, attempt],
    updatedAt: timestamp,
  };
}

/**
 * Appends a voluntary revisit (`kind: 'revisit'`) onto an existing problem's single
 * main record without duplicating the record or overwriting `dateSolved`.
 */
export function appendRevisitAttempt(
  problem: ProblemRecord,
  input: RevisitAttemptInput,
): ProblemRecord {
  const attemptDate = input.date ?? getTodayDate();
  const timestamp = input.timestamp ?? new Date().toISOString();

  const initialSuggestion = suggestInitialInterval(
    input.solveMode,
    input.confidence,
  );

  // Preserve higher mastery when an independent high-confidence revisit occurs,
  // while pulling back cleanly if the user needed hints or felt shaky.
  let nextLadderStep =
    input.solveMode === 'independent' && input.confidence >= 4
      ? Math.max(clampLadderStep(problem.ladderStep), initialSuggestion.ladderStep)
      : initialSuggestion.ladderStep;
  let intervalDaysChosen: number = LADDER_DAYS[nextLadderStep];
  let nextRevisionDate = addDays(attemptDate, intervalDaysChosen);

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

  const attempt: AttemptRecord = {
    id: input.attemptId ?? generateAttemptId('revisit'),
    date: attemptDate,
    timestamp,
    kind: 'revisit',
    solveMode: input.solveMode,
    confidence: input.confidence,
    ...(input.timeTakenMinutes !== undefined
      ? { timeTakenMinutes: input.timeTakenMinutes }
      : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.patternTrigger !== undefined
      ? { patternTrigger: input.patternTrigger }
      : {}),
    intervalDaysChosen,
    scheduledNextDate: nextRevisionDate,
  };

  return {
    ...problem,
    // Explicitly preserve original initial-solve date and master personal notes:
    dateSolved: problem.dateSolved,
    createdAt: problem.createdAt,
    notes: problem.notes,
    solveMode: input.solveMode,
    confidence: input.confidence,
    ...(input.timeTakenMinutes !== undefined
      ? { timeTakenMinutes: input.timeTakenMinutes }
      : {}),
    ...(input.patternTrigger !== undefined && input.patternTrigger.trim() !== ''
      ? { patternTrigger: input.patternTrigger }
      : {}),
    ...(input.javaSolution !== undefined
      ? { javaSolution: input.javaSolution }
      : {}),
    ...(input.timeComplexity !== undefined
      ? { timeComplexity: input.timeComplexity }
      : {}),
    ...(input.spaceComplexity !== undefined
      ? { spaceComplexity: input.spaceComplexity }
      : {}),
    nextRevisionDate,
    ladderStep: nextLadderStep,
    attempts: [...problem.attempts, attempt],
    updatedAt: timestamp,
  };
}

function compareByConfidenceThenIdentity(
  a: ProblemRecord,
  b: ProblemRecord,
): number {
  if (a.confidence !== b.confidence) {
    return a.confidence - b.confidence;
  }
  if (a.ladderStep !== b.ladderStep) {
    return a.ladderStep - b.ladderStep;
  }
  const numA = a.leetcodeNumber ?? Number.MAX_SAFE_INTEGER;
  const numB = b.leetcodeNumber ?? Number.MAX_SAFE_INTEGER;
  if (numA !== numB) {
    return numA - numB;
  }
  return a.title.localeCompare(b.title);
}

/**
 * Splits problems into sorted `{ overdue, dueToday, upcoming }` buckets relative to `today`.
 */
export function partitionRevisionQueue(
  problems: readonly ProblemRecord[],
  today: string = getTodayDate(),
): PartitionedRevisionQueue {
  const overdue: ProblemRecord[] = [];
  const dueToday: ProblemRecord[] = [];
  const upcoming: ProblemRecord[] = [];

  for (const problem of problems) {
    const delta = diffDays(today, problem.nextRevisionDate);
    if (delta < 0) {
      overdue.push(problem);
    } else if (delta === 0) {
      dueToday.push(problem);
    } else {
      upcoming.push(problem);
    }
  }

  // Overdue: oldest due date first, then weakest confidence.
  overdue.sort((a, b) => {
    const dateDiff = diffDays(b.nextRevisionDate, a.nextRevisionDate);
    if (dateDiff !== 0) {
      return dateDiff;
    }
    return compareByConfidenceThenIdentity(a, b);
  });

  // Due today: weakest confidence first while mental energy is highest.
  dueToday.sort(compareByConfidenceThenIdentity);

  // Upcoming: soonest due date first, then weakest confidence.
  upcoming.sort((a, b) => {
    const dateDiff = diffDays(b.nextRevisionDate, a.nextRevisionDate);
    if (dateDiff !== 0) {
      return dateDiff;
    }
    return compareByConfidenceThenIdentity(a, b);
  });

  return { overdue, dueToday, upcoming };
}

/**
 * Returns a map of `YYYY-MM-DD -> scheduled revision count`.
 */
export function getDailyRevisionCounts(
  problems: readonly ProblemRecord[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const problem of problems) {
    const date = problem.nextRevisionDate;
    if (date) {
      counts[date] = (counts[date] ?? 0) + 1;
    }
  }
  return counts;
}

/**
 * Purely plans redistribution of overdue problems across `today` and upcoming days
 * respecting `dailyCap`. Never mutates `attempts`, `dateSolved`, `ladderStep`, or input objects.
 */
export function planSpreadOverdue(
  problems: readonly ProblemRecord[],
  today: string = getTodayDate(),
  dailyCap: number = 6,
): SpreadOverduePlan {
  const cap = Number.isFinite(dailyCap)
    ? Math.max(1, Math.floor(dailyCap) || 1)
    : 1;

  const { overdue } = partitionRevisionQueue(problems, today);
  if (overdue.length === 0) {
    return {
      changes: [],
      updatedProblems: problems.map((p) => ({ ...p })),
      dailyCap: cap,
    };
  }

  // Track existing load for today and future days (excluding overdue items being moved).
  const dayLoads: Record<string, number> = {};
  for (const problem of problems) {
    if (diffDays(today, problem.nextRevisionDate) >= 0) {
      dayLoads[problem.nextRevisionDate] =
        (dayLoads[problem.nextRevisionDate] ?? 0) + 1;
    }
  }

  const assignedDates = new Map<string, string>();
  const changes: SpreadOverdueChange[] = [];
  let dayOffset = 0;

  for (const problem of overdue) {
    let targetDate = addDays(today, dayOffset);
    while ((dayLoads[targetDate] ?? 0) >= cap) {
      dayOffset += 1;
      targetDate = addDays(today, dayOffset);
    }

    dayLoads[targetDate] = (dayLoads[targetDate] ?? 0) + 1;
    assignedDates.set(problem.id, targetDate);
    changes.push({
      problemId: problem.id,
      title: problem.title,
      ...(problem.leetcodeNumber !== undefined
        ? { leetcodeNumber: problem.leetcodeNumber }
        : {}),
      fromDate: problem.nextRevisionDate,
      toDate: targetDate,
    });
  }

  const updatedProblems = problems.map((problem) => {
    const newDate = assignedDates.get(problem.id);
    if (!newDate) {
      return problem;
    }
    return {
      ...problem,
      nextRevisionDate: newDate,
    };
  });

  return {
    changes,
    updatedProblems,
    dailyCap: cap,
  };
}
