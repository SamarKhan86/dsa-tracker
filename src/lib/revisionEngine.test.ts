import { describe, expect, it } from 'vitest';
import {
  appendRevisitAttempt,
  applyRevisionAttempt,
  getDailyRevisionCounts,
  LADDER_DAYS,
  partitionRevisionQueue,
  planSpreadOverdue,
  QUICK_INTERVAL_PRESETS,
  suggestInitialInterval,
  suggestNextRevision,
} from './revisionEngine';
import type { ProblemRecord } from '../types/models';

function makeProblem(overrides: Partial<ProblemRecord> = {}): ProblemRecord {
  return {
    id: overrides.id ?? 'prob-560',
    leetcodeNumber: 560,
    slug: 'subarray-sum-equals-k',
    title: 'Subarray Sum Equals K',
    url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
    difficulty: 'Medium',
    topics: ['Arrays', 'Hashing'],
    patterns: ['Prefix Sum + HashMap'],
    customTags: [],
    dateSolved: '2026-12-10',
    solveMode: 'independent',
    confidence: 3,
    patternTrigger: 'Prefix sum frequency map',
    notes: 'Seed map with 0 -> 1.',
    relatedProblemIds: [],
    nextRevisionDate: '2026-12-20',
    ladderStep: 1,
    revisionCount: 0,
    attempts: [
      {
        id: 'init-1',
        date: '2026-12-10',
        timestamp: '2026-12-10T12:00:00.000Z',
        kind: 'initial',
        solveMode: 'independent',
        confidence: 3,
        intervalDaysChosen: 3,
        scheduledNextDate: '2026-12-13',
      },
    ],
    createdAt: '2026-12-10T12:00:00.000Z',
    updatedAt: '2026-12-10T12:00:00.000Z',
    ...overrides,
  };
}

describe('revisionEngine', () => {
  it('exposes the 5-step spaced repetition ladder and matching quick presets', () => {
    expect(LADDER_DAYS).toEqual([1, 3, 7, 14, 30]);
    expect(QUICK_INTERVAL_PRESETS.map((p) => p.days)).toEqual([1, 3, 7, 14, 30]);
    expect(QUICK_INTERVAL_PRESETS.map((p) => p.label)).toEqual([
      '1d',
      '3d',
      '7d',
      '14d',
      '30d',
    ]);
  });

  it('suggests initial intervals based on solveMode and confidence', () => {
    expect(suggestInitialInterval('hint', 5)).toEqual({ ladderStep: 0, days: 1 });
    expect(suggestInitialInterval('independent', 1)).toEqual({ ladderStep: 0, days: 1 });
    expect(suggestInitialInterval('independent', 2)).toEqual({ ladderStep: 0, days: 1 });
    expect(suggestInitialInterval('independent', 3)).toEqual({ ladderStep: 1, days: 3 });
    expect(suggestInitialInterval('independent', 4)).toEqual({ ladderStep: 2, days: 7 });
    expect(suggestInitialInterval('independent', 5)).toEqual({ ladderStep: 2, days: 7 });
  });

  it('advances, consolidates, drops, and resets ladder steps cleanly on revision ratings', () => {
    const base = '2026-12-20';

    // forgot -> always step 0 (1d)
    expect(suggestNextRevision(4, 'forgot', base)).toEqual({
      nextLadderStep: 0,
      suggestedDays: 1,
      suggestedDate: '2026-12-21',
    });

    // hint -> drop 1 step clamped at 0
    expect(suggestNextRevision(3, 'hint', base)).toEqual({
      nextLadderStep: 2,
      suggestedDays: 7,
      suggestedDate: '2026-12-27',
    });
    expect(suggestNextRevision(0, 'hint', base)).toEqual({
      nextLadderStep: 0,
      suggestedDays: 1,
      suggestedDate: '2026-12-21',
    });

    // remembered -> step 0 advances to 1 (3d), otherwise consolidates current step
    expect(suggestNextRevision(0, 'remembered', base)).toEqual({
      nextLadderStep: 1,
      suggestedDays: 3,
      suggestedDate: '2026-12-23',
    });
    expect(suggestNextRevision(2, 'remembered', base)).toEqual({
      nextLadderStep: 2,
      suggestedDays: 7,
      suggestedDate: '2026-12-27',
    });

    // independent -> advance 1 step clamped at 4 (30d)
    expect(suggestNextRevision(1, 'independent', base)).toEqual({
      nextLadderStep: 2,
      suggestedDays: 7,
      suggestedDate: '2026-12-27',
    });
    expect(suggestNextRevision(4, 'independent', base)).toEqual({
      nextLadderStep: 4,
      suggestedDays: 30,
      suggestedDate: '2027-01-19',
    });
  });

  it('applyRevisionAttempt appends revision attempt, increments revisionCount, and NEVER mutates dateSolved', () => {
    const original = makeProblem({
      dateSolved: '2026-12-10',
      ladderStep: 1,
      revisionCount: 1,
      nextRevisionDate: '2026-12-20',
    });

    const updated = applyRevisionAttempt(original, {
      rating: 'independent',
      date: '2026-12-20',
      timestamp: '2026-12-20T15:00:00.000Z',
      timeTakenMinutes: 9,
      notes: 'Clean O(n) pass in Java without looking.',
      attemptId: 'rev-test-1',
    });

    // Immutability & dateSolved + master personal notes preservation
    expect(original.revisionCount).toBe(1);
    expect(original.attempts).toHaveLength(1);
    expect(updated.dateSolved).toBe('2026-12-10');
    expect(updated.createdAt).toBe(original.createdAt);
    expect(updated.notes).toBe('Seed map with 0 -> 1.');

    expect(updated.revisionCount).toBe(2);
    expect(updated.ladderStep).toBe(2);
    expect(updated.nextRevisionDate).toBe('2026-12-27');
    expect(updated.confidence).toBe(5);
    expect(updated.solveMode).toBe('independent');
    expect(updated.attempts).toHaveLength(2);
    expect(updated.attempts[1]).toEqual({
      id: 'rev-test-1',
      date: '2026-12-20',
      timestamp: '2026-12-20T15:00:00.000Z',
      kind: 'revision',
      rating: 'independent',
      solveMode: 'independent',
      confidence: 5,
      timeTakenMinutes: 9,
      notes: 'Clean O(n) pass in Java without looking.',
      intervalDaysChosen: 7,
      scheduledNextDate: '2026-12-27',
    });
  });

  it('preserves problem.notes on revisit, handles past overrideNextDate, repeated ratings, and Spread Overdue cap edge cases', () => {
    const baseProblem = makeProblem({
      notes: 'Master personal note that must never be overwritten.',
      ladderStep: 1,
      revisionCount: 0,
      dateSolved: '2026-12-10',
      nextRevisionDate: '2026-12-20',
    });

    // Revisit with per-attempt note preserves master problem.notes
    const revisited = appendRevisitAttempt(baseProblem, {
      solveMode: 'hint',
      confidence: 2,
      date: '2026-12-20',
      notes: 'Short revisit note',
    });
    expect(revisited.notes).toBe(
      'Master personal note that must never be overwritten.',
    );
    expect(revisited.attempts[revisited.attempts.length - 1].notes).toBe(
      'Short revisit note',
    );

    // Past overrideNextDate clamps intervalDaysChosen to 0 without throwing
    const pastOverride = applyRevisionAttempt(baseProblem, {
      rating: 'forgot',
      date: '2026-12-20',
      overrideNextDate: '2026-12-18',
      notes: 'Attempt note 1',
    });
    expect(pastOverride.nextRevisionDate).toBe('2026-12-18');
    expect(pastOverride.attempts[1].intervalDaysChosen).toBe(0);
    expect(pastOverride.notes).toBe(baseProblem.notes);

    // Repeated ratings accumulate revisionCount and attempts monotonically
    const secondRating = applyRevisionAttempt(pastOverride, {
      rating: 'independent',
      date: '2026-12-20',
      notes: 'Attempt note 2',
    });
    expect(secondRating.revisionCount).toBe(2);
    expect(secondRating.attempts).toHaveLength(3);
    expect(secondRating.dateSolved).toBe('2026-12-10');
    expect(secondRating.notes).toBe(baseProblem.notes);

    // planSpreadOverdue guards dailyCap <= 0 / NaN (clamped to 1) and 0 overdue items
    const overdueProblems = [
      makeProblem({ id: 'ov-a', nextRevisionDate: '2026-12-15' }),
      makeProblem({ id: 'ov-b', nextRevisionDate: '2026-12-16' }),
    ];
    const zeroCapPlan = planSpreadOverdue(overdueProblems, '2026-12-20', 0);
    expect(zeroCapPlan.dailyCap).toBe(1);
    expect(zeroCapPlan.changes.map((c) => c.toDate)).toEqual([
      '2026-12-20',
      '2026-12-21',
    ]);

    const nanCapPlan = planSpreadOverdue(overdueProblems, '2026-12-20', Number.NaN);
    expect(nanCapPlan.dailyCap).toBe(1);
    expect(nanCapPlan.changes).toHaveLength(2);

    const noOverduePlan = planSpreadOverdue(
      [makeProblem({ id: 'ok-1', nextRevisionDate: '2026-12-25' })],
      '2026-12-20',
      6,
    );
    expect(noOverduePlan.changes).toEqual([]);
  });

  it('applyRevisionAttempt supports inline interval override and explicit custom next date', () => {
    const problem = makeProblem({ ladderStep: 1 });

    const withOverrideDays = applyRevisionAttempt(problem, {
      rating: 'remembered',
      date: '2026-12-20',
      overrideDays: 14,
    });
    expect(withOverrideDays.nextRevisionDate).toBe('2027-01-03');
    expect(withOverrideDays.ladderStep).toBe(3);
    expect(withOverrideDays.attempts[1].intervalDaysChosen).toBe(14);

    const withCustomDate = applyRevisionAttempt(problem, {
      rating: 'forgot',
      date: '2026-12-20',
      overrideNextDate: '2026-12-25',
    });
    expect(withCustomDate.nextRevisionDate).toBe('2026-12-25');
    expect(withCustomDate.attempts[1].intervalDaysChosen).toBe(5);
  });

  it('appendRevisitAttempt adds a revisit entry into the single record without altering dateSolved', () => {
    const original = makeProblem({
      dateSolved: '2026-12-01',
      ladderStep: 3,
      revisionCount: 2,
    });

    const revisited = appendRevisitAttempt(original, {
      solveMode: 'hint',
      confidence: 2,
      date: '2026-12-20',
      timestamp: '2026-12-20T18:00:00.000Z',
      notes: 'Re-solved during mock interview; forgot negative number edge case.',
      attemptId: 'revisit-1',
    });

    expect(revisited.id).toBe(original.id);
    expect(revisited.dateSolved).toBe('2026-12-01');
    expect(revisited.revisionCount).toBe(2); // revisit != scheduled revision
    expect(revisited.ladderStep).toBe(0);
    expect(revisited.nextRevisionDate).toBe('2026-12-21');
    expect(revisited.attempts).toHaveLength(2);
    expect(revisited.attempts[1].kind).toBe('revisit');
    expect(revisited.attempts[1].rating).toBeUndefined();
  });

  it('partitions queue into overdue, dueToday, and upcoming with deterministic sorting', () => {
    const today = '2026-12-20';
    const problems = [
      makeProblem({ id: 'up-late', title: 'Late', nextRevisionDate: '2026-12-28', confidence: 4 }),
      makeProblem({ id: 'today-hi', title: 'High Conf', nextRevisionDate: '2026-12-20', confidence: 5 }),
      makeProblem({ id: 'over-new', title: 'Over 1d', nextRevisionDate: '2026-12-19', confidence: 3 }),
      makeProblem({ id: 'over-old', title: 'Over 5d', nextRevisionDate: '2026-12-15', confidence: 4 }),
      makeProblem({ id: 'today-lo', title: 'Low Conf', nextRevisionDate: '2026-12-20', confidence: 1 }),
      makeProblem({ id: 'up-soon', title: 'Soon', nextRevisionDate: '2026-12-21', confidence: 3 }),
    ];

    const { overdue, dueToday, upcoming } = partitionRevisionQueue(problems, today);
    expect(overdue.map((p) => p.id)).toEqual(['over-old', 'over-new']);
    expect(dueToday.map((p) => p.id)).toEqual(['today-lo', 'today-hi']);
    expect(upcoming.map((p) => p.id)).toEqual(['up-soon', 'up-late']);
  });

  it('planSpreadOverdue redistributes overdue items respecting dailyCap without mutating history', () => {
    const today = '2026-12-20';
    const problems = [
      // 3 overdue problems
      makeProblem({ id: 'ov-1', title: 'Oldest', nextRevisionDate: '2026-12-15', revisionCount: 2 }),
      makeProblem({ id: 'ov-2', title: 'Mid', nextRevisionDate: '2026-12-17', revisionCount: 1 }),
      makeProblem({ id: 'ov-3', title: 'Newest', nextRevisionDate: '2026-12-19', revisionCount: 0 }),
      // Today already has 1 due problem (cap = 2 => room for 1 more today)
      makeProblem({ id: 'td-1', title: 'Today 1', nextRevisionDate: '2026-12-20' }),
      // Tomorrow already full with 2 problems (cap = 2 => must skip Dec 21!)
      makeProblem({ id: 'tm-1', title: 'Tomorrow 1', nextRevisionDate: '2026-12-21' }),
      makeProblem({ id: 'tm-2', title: 'Tomorrow 2', nextRevisionDate: '2026-12-21' }),
    ];

    const plan = planSpreadOverdue(problems, today, 2);

    expect(plan.changes).toEqual([
      {
        problemId: 'ov-1',
        title: 'Oldest',
        leetcodeNumber: 560,
        fromDate: '2026-12-15',
        toDate: '2026-12-20',
      },
      {
        problemId: 'ov-2',
        title: 'Mid',
        leetcodeNumber: 560,
        fromDate: '2026-12-17',
        toDate: '2026-12-22',
      },
      {
        problemId: 'ov-3',
        title: 'Newest',
        leetcodeNumber: 560,
        fromDate: '2026-12-19',
        toDate: '2026-12-22',
      },
    ]);

    // Check daily counts respect cap = 2 and zero overdue remain
    const counts = getDailyRevisionCounts(plan.updatedProblems);
    expect(counts).toEqual({
      '2026-12-20': 2,
      '2026-12-21': 2,
      '2026-12-22': 2,
    });
    expect(partitionRevisionQueue(plan.updatedProblems, today).overdue).toEqual([]);

    // History untouched & inputs unmutated
    expect(problems[0].nextRevisionDate).toBe('2026-12-15');
    expect(plan.updatedProblems[0].attempts).toEqual(problems[0].attempts);
    expect(plan.updatedProblems[0].dateSolved).toBe(problems[0].dateSolved);
    expect(plan.updatedProblems[0].revisionCount).toBe(2);
  });
});
