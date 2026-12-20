import type {
  AttemptKind,
  ConfidenceLevel,
  Difficulty,
  ProblemRecord,
  RevisionRating,
  SolveMode,
} from '../types/models';
import {
  addDays,
  diffDays,
  formatShortDate,
  getDateRange,
  getTodayDate,
} from './dateUtils';

export interface RecentActivityItem {
  id: string;
  problemId: string;
  leetcodeNumber?: number;
  title: string;
  difficulty: Difficulty;
  kind: AttemptKind;
  rating?: RevisionRating;
  solveMode: SolveMode;
  confidence: ConfidenceLevel;
  date: string;
  timestamp: string;
}

export interface TopicProgressItem {
  topic: string;
  totalProblems: number;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  averageConfidence: number;
  overdueCount: number;
  dueTodayCount: number;
  masteredCount: number;
}

export interface WeakPatternItem {
  pattern: string;
  problemCount: number;
  forgotCount: number;
  hintCount: number;
  lowConfidenceCount: number;
  overdueCount: number;
  averageConfidence: number;
  weaknessScore: number;
  reason: string;
  problemIds: string[];
}

export interface UpcomingScheduleProblem {
  id: string;
  leetcodeNumber?: number;
  title: string;
  difficulty: Difficulty;
  confidence: ConfidenceLevel;
}

export interface UpcomingDaySchedule {
  date: string;
  label: string;
  isToday: boolean;
  count: number;
  problems: UpcomingScheduleProblem[];
}

export interface ActivityHeatmapCell {
  date: string;
  solvedCount: number;
  revisionCount: number;
  revisitCount: number;
  totalCount: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface DashboardMetrics {
  today: string;
  solvedToday: number;
  solvedThisWeek: number;
  revisionsToday: number;
  revisionsThisWeek: number;
  overdueCount: number;
  dueTodayCount: number;
  upcoming7DaysCount: number;
  totalProblems: number;
  totalRevisions: number;
  recentActivity: RecentActivityItem[];
  topicProgress: TopicProgressItem[];
  weakPatterns: WeakPatternItem[];
  upcomingSchedule: UpcomingDaySchedule[];
  activityHeatmap: ActivityHeatmapCell[];
}

const HEATMAP_DAYS = 112; // 16 full weeks
const UPCOMING_DAYS = 14;
const MAX_RECENT_ACTIVITY = 20;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function heatmapIntensity(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) {
    return 0;
  }
  if (count === 1) {
    return 1;
  }
  if (count <= 3) {
    return 2;
  }
  if (count <= 5) {
    return 3;
  }
  return 4;
}

function formatWeakPatternReason(
  forgotCount: number,
  hintCount: number,
  overdueCount: number,
  averageConfidence: number,
): string {
  const parts: string[] = [];
  if (forgotCount > 0) {
    parts.push(`${forgotCount} forgot`);
  }
  if (hintCount > 0) {
    parts.push(`${hintCount} ${hintCount === 1 ? 'hint' : 'hints'}`);
  }
  if (overdueCount > 0) {
    parts.push(`${overdueCount} overdue`);
  }
  parts.push(`avg conf ${averageConfidence.toFixed(1)}/5`);
  return parts.join(' · ');
}

/**
 * Computes strictly factual dashboard metrics from real problem and attempt records.
 * Never fabricates trends or conflates revisions with newly solved problems.
 */
export function computeDashboardMetrics(
  problems: readonly ProblemRecord[],
  today: string = getTodayDate(),
): DashboardMetrics {
  const weekStart = addDays(today, -6); // Last 7 days inclusive: today-6 .. today
  const upcoming7End = addDays(today, 7);
  const upcoming14Dates = getDateRange(today, addDays(today, UPCOMING_DAYS - 1));
  const heatmapStart = addDays(today, -(HEATMAP_DAYS - 1));
  const heatmapDates = getDateRange(heatmapStart, today);

  let solvedToday = 0;
  let solvedThisWeek = 0;
  let revisionsToday = 0;
  let revisionsThisWeek = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;
  let upcoming7DaysCount = 0;
  let totalRevisions = 0;

  const recentActivity: RecentActivityItem[] = [];

  const topicMap = new Map<
    string,
    {
      totalProblems: number;
      easyCount: number;
      mediumCount: number;
      hardCount: number;
      confidenceSum: number;
      overdueCount: number;
      dueTodayCount: number;
      masteredCount: number;
    }
  >();

  const patternMap = new Map<
    string,
    {
      problemCount: number;
      forgotCount: number;
      hintCount: number;
      lowConfidenceCount: number;
      overdueCount: number;
      confidenceSum: number;
      problemIds: string[];
    }
  >();

  const upcomingByDate = new Map<string, UpcomingScheduleProblem[]>();
  for (const date of upcoming14Dates) {
    upcomingByDate.set(date, []);
  }

  const heatmapByDate = new Map<
    string,
    { solvedCount: number; revisionCount: number; revisitCount: number }
  >();
  for (const date of heatmapDates) {
    heatmapByDate.set(date, {
      solvedCount: 0,
      revisionCount: 0,
      revisitCount: 0,
    });
  }

  for (const problem of problems) {
    // 1. Newly solved metrics strictly depend on `dateSolved`
    if (problem.dateSolved === today) {
      solvedToday += 1;
    }
    if (
      diffDays(weekStart, problem.dateSolved) >= 0 &&
      diffDays(problem.dateSolved, today) >= 0
    ) {
      solvedThisWeek += 1;
    }

    // 2. Due / overdue / upcoming queue counts
    const dueDelta = diffDays(today, problem.nextRevisionDate);
    const isOverdue = dueDelta < 0;
    const isDueToday = dueDelta === 0;
    if (isOverdue) {
      overdueCount += 1;
    } else if (isDueToday) {
      dueTodayCount += 1;
    } else if (diffDays(problem.nextRevisionDate, upcoming7End) >= 0) {
      upcoming7DaysCount += 1;
    }

    // Populate 14-day schedule bucket
    const upcomingBucket = upcomingByDate.get(problem.nextRevisionDate);
    if (upcomingBucket) {
      upcomingBucket.push({
        id: problem.id,
        ...(problem.leetcodeNumber !== undefined
          ? { leetcodeNumber: problem.leetcodeNumber }
          : {}),
        title: problem.title,
        difficulty: problem.difficulty,
        confidence: problem.confidence,
      });
    }

    // 3. Attempts scan: revisions, recent activity, heatmap, pattern struggles
    let problemRevisionAttempts = 0;
    let problemForgotCount = 0;
    let problemHintCount = 0;
    let hasInitialAttempt = false;

    for (const attempt of problem.attempts) {
      if (attempt.kind === 'initial') {
        hasInitialAttempt = true;
      }

      if (attempt.kind === 'revision') {
        problemRevisionAttempts += 1;
        if (attempt.date === today) {
          revisionsToday += 1;
        }
        if (
          diffDays(weekStart, attempt.date) >= 0 &&
          diffDays(attempt.date, today) >= 0
        ) {
          revisionsThisWeek += 1;
        }
        if (attempt.rating === 'forgot') {
          problemForgotCount += 1;
        } else if (attempt.rating === 'hint') {
          problemHintCount += 1;
        }
      } else if (attempt.solveMode === 'hint') {
        problemHintCount += 1;
      }

      const heatBucket = heatmapByDate.get(attempt.date);
      if (heatBucket) {
        if (attempt.kind === 'initial') {
          heatBucket.solvedCount += 1;
        } else if (attempt.kind === 'revision') {
          heatBucket.revisionCount += 1;
        } else {
          heatBucket.revisitCount += 1;
        }
      }

      recentActivity.push({
        id: attempt.id,
        problemId: problem.id,
        ...(problem.leetcodeNumber !== undefined
          ? { leetcodeNumber: problem.leetcodeNumber }
          : {}),
        title: problem.title,
        difficulty: problem.difficulty,
        kind: attempt.kind,
        ...(attempt.rating !== undefined ? { rating: attempt.rating } : {}),
        solveMode: attempt.solveMode,
        confidence: attempt.confidence,
        date: attempt.date,
        timestamp: attempt.timestamp,
      });
    }

    // Defensive fallback for imported problems lacking an explicit initial AttemptRecord
    if (!hasInitialAttempt) {
      if (problem.solveMode === 'hint') {
        problemHintCount += 1;
      }
      const heatBucket = heatmapByDate.get(problem.dateSolved);
      if (heatBucket) {
        heatBucket.solvedCount += 1;
      }
    }

    totalRevisions += Math.max(problem.revisionCount, problemRevisionAttempts);

    // 4. Topic progress aggregation
    const uniqueTopics = new Set(
      problem.topics.map((t) => t.trim()).filter(Boolean),
    );
    for (const topic of uniqueTopics) {
      let entry = topicMap.get(topic);
      if (!entry) {
        entry = {
          totalProblems: 0,
          easyCount: 0,
          mediumCount: 0,
          hardCount: 0,
          confidenceSum: 0,
          overdueCount: 0,
          dueTodayCount: 0,
          masteredCount: 0,
        };
        topicMap.set(topic, entry);
      }

      entry.totalProblems += 1;
      if (problem.difficulty === 'Easy') entry.easyCount += 1;
      else if (problem.difficulty === 'Medium') entry.mediumCount += 1;
      else entry.hardCount += 1;
      entry.confidenceSum += problem.confidence;
      if (isOverdue) entry.overdueCount += 1;
      if (isDueToday) entry.dueTodayCount += 1;
      if (problem.ladderStep >= 3 && problem.confidence >= 4) {
        entry.masteredCount += 1;
      }
    }

    // 5. Pattern struggle aggregation
    const uniquePatterns = new Set(
      problem.patterns.map((p) => p.trim()).filter(Boolean),
    );
    for (const pattern of uniquePatterns) {
      let entry = patternMap.get(pattern);
      if (!entry) {
        entry = {
          problemCount: 0,
          forgotCount: 0,
          hintCount: 0,
          lowConfidenceCount: 0,
          overdueCount: 0,
          confidenceSum: 0,
          problemIds: [],
        };
        patternMap.set(pattern, entry);
      }

      entry.problemCount += 1;
      entry.forgotCount += problemForgotCount;
      entry.hintCount += problemHintCount;
      if (problem.confidence <= 2) {
        entry.lowConfidenceCount += 1;
      }
      if (isOverdue) {
        entry.overdueCount += 1;
      }
      entry.confidenceSum += problem.confidence;
      entry.problemIds.push(problem.id);
    }
  }

  recentActivity.sort((a, b) => {
    if (a.timestamp !== b.timestamp) {
      return b.timestamp.localeCompare(a.timestamp);
    }
    if (a.date !== b.date) {
      return b.date.localeCompare(a.date);
    }
    return b.id.localeCompare(a.id);
  });

  const topicProgress: TopicProgressItem[] = Array.from(topicMap.entries())
    .map(([topic, data]) => ({
      topic,
      totalProblems: data.totalProblems,
      easyCount: data.easyCount,
      mediumCount: data.mediumCount,
      hardCount: data.hardCount,
      averageConfidence: round1(data.confidenceSum / data.totalProblems),
      overdueCount: data.overdueCount,
      dueTodayCount: data.dueTodayCount,
      masteredCount: data.masteredCount,
    }))
    .sort((a, b) => {
      if (b.totalProblems !== a.totalProblems) {
        return b.totalProblems - a.totalProblems;
      }
      return a.topic.localeCompare(b.topic);
    });

  const weakPatterns: WeakPatternItem[] = Array.from(patternMap.entries())
    .map(([pattern, data]) => {
      const averageConfidence = round1(data.confidenceSum / data.problemCount);
      const hasSignal =
        data.forgotCount > 0 ||
        data.hintCount > 0 ||
        data.lowConfidenceCount > 0 ||
        data.overdueCount > 0 ||
        averageConfidence < 3.5;

      if (!hasSignal) {
        return null;
      }

      const weaknessScore = round1(
        data.forgotCount * 4 +
          data.hintCount * 2 +
          data.lowConfidenceCount * 2 +
          data.overdueCount * 1.5 +
          Math.max(0, 3.5 - averageConfidence) * 2,
      );

      return {
        pattern,
        problemCount: data.problemCount,
        forgotCount: data.forgotCount,
        hintCount: data.hintCount,
        lowConfidenceCount: data.lowConfidenceCount,
        overdueCount: data.overdueCount,
        averageConfidence,
        weaknessScore,
        reason: formatWeakPatternReason(
          data.forgotCount,
          data.hintCount,
          data.overdueCount,
          averageConfidence,
        ),
        problemIds: data.problemIds,
      };
    })
    .filter((item): item is WeakPatternItem => item !== null)
    .sort((a, b) => {
      if (b.weaknessScore !== a.weaknessScore) {
        return b.weaknessScore - a.weaknessScore;
      }
      if (b.forgotCount !== a.forgotCount) {
        return b.forgotCount - a.forgotCount;
      }
      if (a.averageConfidence !== b.averageConfidence) {
        return a.averageConfidence - b.averageConfidence;
      }
      return a.pattern.localeCompare(b.pattern);
    });

  const upcomingSchedule: UpcomingDaySchedule[] = upcoming14Dates.map((date) => {
    const items = upcomingByDate.get(date) ?? [];
    items.sort((a, b) => {
      if (a.confidence !== b.confidence) {
        return a.confidence - b.confidence;
      }
      return a.title.localeCompare(b.title);
    });
    return {
      date,
      label: formatShortDate(date),
      isToday: date === today,
      count: items.length,
      problems: items,
    };
  });

  const activityHeatmap: ActivityHeatmapCell[] = heatmapDates.map((date) => {
    const counts = heatmapByDate.get(date) ?? {
      solvedCount: 0,
      revisionCount: 0,
      revisitCount: 0,
    };
    const totalCount =
      counts.solvedCount + counts.revisionCount + counts.revisitCount;
    return {
      date,
      solvedCount: counts.solvedCount,
      revisionCount: counts.revisionCount,
      revisitCount: counts.revisitCount,
      totalCount,
      intensity: heatmapIntensity(totalCount),
    };
  });

  return {
    today,
    solvedToday,
    solvedThisWeek,
    revisionsToday,
    revisionsThisWeek,
    overdueCount,
    dueTodayCount,
    upcoming7DaysCount,
    totalProblems: problems.length,
    totalRevisions,
    recentActivity: recentActivity.slice(0, MAX_RECENT_ACTIVITY),
    topicProgress,
    weakPatterns,
    upcomingSchedule,
    activityHeatmap,
  };
}
