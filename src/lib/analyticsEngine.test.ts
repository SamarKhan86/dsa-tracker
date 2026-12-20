import { describe, expect, it } from 'vitest';
import { computeDashboardMetrics } from './analyticsEngine';
import type { ProblemRecord } from '../types/models';

function makeProblem(overrides: Partial<ProblemRecord> = {}): ProblemRecord {
  return {
    id: overrides.id ?? 'p-1',
    leetcodeNumber: overrides.leetcodeNumber ?? 560,
    title: overrides.title ?? 'Subarray Sum Equals K',
    url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
    difficulty: overrides.difficulty ?? 'Medium',
    topics: overrides.topics ?? ['Arrays', 'Hashing'],
    patterns: overrides.patterns ?? ['Prefix Sum + HashMap'],
    customTags: [],
    dateSolved: overrides.dateSolved ?? '2026-12-20',
    solveMode: overrides.solveMode ?? 'independent',
    confidence: overrides.confidence ?? 4,
    patternTrigger: 'Prefix sum map',
    notes: '',
    relatedProblemIds: [],
    nextRevisionDate: overrides.nextRevisionDate ?? '2026-12-27',
    ladderStep: overrides.ladderStep ?? 2,
    revisionCount: overrides.revisionCount ?? 0,
    attempts: overrides.attempts ?? [
      {
        id: `${overrides.id ?? 'p-1'}-init`,
        date: overrides.dateSolved ?? '2026-12-20',
        timestamp: `${overrides.dateSolved ?? '2026-12-20'}T10:00:00.000Z`,
        kind: 'initial',
        solveMode: overrides.solveMode ?? 'independent',
        confidence: overrides.confidence ?? 4,
      },
    ],
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

describe('analyticsEngine (computeDashboardMetrics)', () => {
  it('handles empty problem list with zeroed KPIs, 14-day schedule, and 112-day heatmap', () => {
    const metrics = computeDashboardMetrics([], '2026-12-20');

    expect(metrics.solvedToday).toBe(0);
    expect(metrics.solvedThisWeek).toBe(0);
    expect(metrics.revisionsToday).toBe(0);
    expect(metrics.revisionsThisWeek).toBe(0);
    expect(metrics.overdueCount).toBe(0);
    expect(metrics.dueTodayCount).toBe(0);
    expect(metrics.upcoming7DaysCount).toBe(0);
    expect(metrics.totalProblems).toBe(0);
    expect(metrics.totalRevisions).toBe(0);
    expect(metrics.recentActivity).toEqual([]);
    expect(metrics.topicProgress).toEqual([]);
    expect(metrics.weakPatterns).toEqual([]);
    expect(metrics.upcomingSchedule).toHaveLength(14);
    expect(metrics.upcomingSchedule[0].date).toBe('2026-12-20');
    expect(metrics.upcomingSchedule[0].isToday).toBe(true);
    expect(metrics.upcomingSchedule[13].date).toBe('2027-01-02');
    expect(metrics.activityHeatmap).toHaveLength(112);
    expect(metrics.activityHeatmap[0].date).toBe('2026-08-31');
    expect(metrics.activityHeatmap[111].date).toBe('2026-12-20');
  });

  it('strictly separates newly solved problems from revisions completed today', () => {
    const today = '2026-12-20';
    const solvedTodayProblem = makeProblem({
      id: 'p-new',
      leetcodeNumber: 724,
      title: 'Find Pivot Index',
      dateSolved: '2026-12-20',
      nextRevisionDate: '2026-12-23',
      confidence: 4,
      ladderStep: 2,
    });

    // Solved 10 days ago, revised TODAY -> must NOT count toward solvedToday or solvedThisWeek!
    const revisedTodayProblem = makeProblem({
      id: 'p-old-rev',
      leetcodeNumber: 560,
      title: 'Subarray Sum Equals K',
      dateSolved: '2026-12-10',
      nextRevisionDate: '2026-12-27',
      confidence: 5,
      ladderStep: 3,
      revisionCount: 2,
      attempts: [
        {
          id: 'a-1',
          date: '2026-12-10',
          timestamp: '2026-12-10T09:00:00.000Z',
          kind: 'initial',
          solveMode: 'independent',
          confidence: 3,
        },
        {
          id: 'a-2',
          date: '2026-12-15',
          timestamp: '2026-12-15T09:00:00.000Z',
          kind: 'revision',
          rating: 'remembered',
          solveMode: 'independent',
          confidence: 4,
        },
        {
          id: 'a-3',
          date: '2026-12-20',
          timestamp: '2026-12-20T14:00:00.000Z',
          kind: 'revision',
          rating: 'independent',
          solveMode: 'independent',
          confidence: 5,
        },
      ],
    });

    // Solved 6 days ago (exact inclusive boundary of last 7 days: Dec 14..Dec 20)
    const solved6DaysAgo = makeProblem({
      id: 'p-week-edge',
      leetcodeNumber: 525,
      title: 'Contiguous Array',
      dateSolved: '2026-12-14',
      nextRevisionDate: '2026-12-20',
      confidence: 3,
    });

    // Solved 7 days ago (outside 7-day window: Dec 13)
    const solved7DaysAgo = makeProblem({
      id: 'p-outside-week',
      leetcodeNumber: 303,
      title: 'Range Sum Query - Immutable',
      dateSolved: '2026-12-13',
      nextRevisionDate: '2026-12-18', // overdue
      confidence: 4,
    });

    const metrics = computeDashboardMetrics(
      [solvedTodayProblem, revisedTodayProblem, solved6DaysAgo, solved7DaysAgo],
      today,
    );

    expect(metrics.solvedToday).toBe(1);
    expect(metrics.solvedThisWeek).toBe(2); // Dec 20 + Dec 14
    expect(metrics.revisionsToday).toBe(1); // a-3
    expect(metrics.revisionsThisWeek).toBe(2); // Dec 15 + Dec 20
    expect(metrics.totalRevisions).toBe(2);
    expect(metrics.overdueCount).toBe(1);
    expect(metrics.dueTodayCount).toBe(1);
    expect(metrics.upcoming7DaysCount).toBe(2); // Dec 23 and Dec 27 (today+7 inclusive)
    expect(metrics.recentActivity[0].id).toBe('a-3');

    // Heatmap reflects real attempts on Dec 20 (1 initial solve + 1 revision = 2)
    const todayCell = metrics.activityHeatmap[metrics.activityHeatmap.length - 1];
    expect(todayCell).toEqual({
      date: '2026-12-20',
      solvedCount: 1,
      revisionCount: 1,
      revisitCount: 0,
      totalCount: 2,
      intensity: 2,
    });
  });

  it('scores weakPatterns strictly from real forgot/hint/confidence/overdue history with factual reasons', () => {
    const today = '2026-12-20';

    const strugglingDp1 = makeProblem({
      id: 'dp-1',
      title: 'Partition Equal Subset Sum',
      difficulty: 'Medium',
      topics: ['Dynamic Programming'],
      patterns: ['Knapsack / Subset Sum'],
      dateSolved: '2026-12-01',
      nextRevisionDate: '2026-12-19', // overdue
      solveMode: 'hint',
      confidence: 2,
      ladderStep: 0,
      revisionCount: 3,
      attempts: [
        {
          id: 'dp1-init',
          date: '2026-12-01',
          timestamp: '2026-12-01T10:00:00.000Z',
          kind: 'initial',
          solveMode: 'hint',
          confidence: 2,
        },
        {
          id: 'dp1-r1',
          date: '2026-12-05',
          timestamp: '2026-12-05T10:00:00.000Z',
          kind: 'revision',
          rating: 'forgot',
          solveMode: 'hint',
          confidence: 1,
        },
        {
          id: 'dp1-r2',
          date: '2026-12-08',
          timestamp: '2026-12-08T10:00:00.000Z',
          kind: 'revision',
          rating: 'hint',
          solveMode: 'hint',
          confidence: 2,
        },
        {
          id: 'dp1-r3',
          date: '2026-12-12',
          timestamp: '2026-12-12T10:00:00.000Z',
          kind: 'revision',
          rating: 'forgot',
          solveMode: 'hint',
          confidence: 2,
        },
      ],
    });

    const strugglingDp2 = makeProblem({
      id: 'dp-2',
      title: 'Target Sum',
      difficulty: 'Medium',
      topics: ['Dynamic Programming'],
      patterns: ['Knapsack / Subset Sum'],
      dateSolved: '2026-12-02',
      nextRevisionDate: '2026-12-25',
      solveMode: 'hint',
      confidence: 3,
      ladderStep: 1,
      revisionCount: 0,
      attempts: [
        {
          id: 'dp2-init',
          date: '2026-12-02',
          timestamp: '2026-12-02T10:00:00.000Z',
          kind: 'initial',
          solveMode: 'hint',
          confidence: 3,
        },
      ],
    });

    // Strong mastered pattern -> should NOT appear in weakPatterns
    const strongTwoPointers = makeProblem({
      id: 'tp-1',
      title: 'Two Sum II',
      difficulty: 'Medium',
      topics: ['Arrays', 'Two Pointers'],
      patterns: ['Two Pointers'],
      dateSolved: '2026-12-01',
      nextRevisionDate: '2027-01-05',
      solveMode: 'independent',
      confidence: 5,
      ladderStep: 4,
      revisionCount: 1,
      attempts: [
        {
          id: 'tp-init',
          date: '2026-12-01',
          timestamp: '2026-12-01T10:00:00.000Z',
          kind: 'initial',
          solveMode: 'independent',
          confidence: 5,
        },
        {
          id: 'tp-r1',
          date: '2026-12-10',
          timestamp: '2026-12-10T10:00:00.000Z',
          kind: 'revision',
          rating: 'independent',
          solveMode: 'independent',
          confidence: 5,
        },
      ],
    });

    const metrics = computeDashboardMetrics(
      [strugglingDp1, strugglingDp2, strongTwoPointers],
      today,
    );

    expect(metrics.weakPatterns).toHaveLength(1);
    const weak = metrics.weakPatterns[0];
    expect(weak.pattern).toBe('Knapsack / Subset Sum');
    expect(weak.forgotCount).toBe(2);
    expect(weak.hintCount).toBe(3); // dp1 init hint + dp1 r2 hint + dp2 init hint
    expect(weak.overdueCount).toBe(1);
    expect(weak.averageConfidence).toBe(2.5);
    expect(weak.reason).toBe('2 forgot · 3 hints · 1 overdue · avg conf 2.5/5');
    expect(weak.problemIds).toEqual(['dp-1', 'dp-2']);

    // Topic progress summarizes mastered counts accurately
    const dpTopic = metrics.topicProgress.find(
      (t) => t.topic === 'Dynamic Programming',
    );
    expect(dpTopic).toEqual({
      topic: 'Dynamic Programming',
      totalProblems: 2,
      easyCount: 0,
      mediumCount: 2,
      hardCount: 0,
      averageConfidence: 2.5,
      overdueCount: 1,
      dueTodayCount: 0,
      masteredCount: 0,
    });
    const arrTopic = metrics.topicProgress.find((t) => t.topic === 'Arrays');
    expect(arrTopic?.masteredCount).toBe(1);
  });
});
