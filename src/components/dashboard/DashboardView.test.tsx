import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type ProblemRecord,
} from '../../types/models';
import { ActivityHeatmap } from './ActivityHeatmap';
import {
  DashboardView,
  type DashboardLibraryFilter,
} from './DashboardView';
import { computeDashboardMetrics } from '../../lib/analyticsEngine';

const TODAY = '2026-12-20';

function makeProblem(overrides: Partial<ProblemRecord> = {}): ProblemRecord {
  return {
    id: overrides.id ?? 'prob-1',
    leetcodeNumber: overrides.leetcodeNumber ?? 560,
    slug: overrides.slug ?? 'subarray-sum-equals-k',
    title: overrides.title ?? 'Subarray Sum Equals K',
    url: overrides.url ?? 'https://leetcode.com/problems/subarray-sum-equals-k/',
    difficulty: overrides.difficulty ?? 'Medium',
    topics: overrides.topics ?? ['Arrays', 'Hashing'],
    patterns: overrides.patterns ?? ['Prefix Sum + HashMap'],
    customTags: overrides.customTags ?? [],
    dateSolved: overrides.dateSolved ?? TODAY,
    solveMode: overrides.solveMode ?? 'independent',
    confidence: overrides.confidence ?? 4,
    patternTrigger: overrides.patternTrigger ?? 'Subarray sum target -> prefix sum map',
    notes: overrides.notes ?? '',
    relatedProblemIds: overrides.relatedProblemIds ?? [],
    nextRevisionDate: overrides.nextRevisionDate ?? '2026-12-23',
    ladderStep: overrides.ladderStep ?? 1,
    revisionCount: overrides.revisionCount ?? 0,
    attempts: overrides.attempts ?? [
      {
        id: 'att-init-1',
        date: overrides.dateSolved ?? TODAY,
        timestamp: `${overrides.dateSolved ?? TODAY}T09:00:00.000Z`,
        kind: 'initial',
        solveMode: overrides.solveMode ?? 'independent',
        confidence: overrides.confidence ?? 4,
      },
    ],
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
    ...overrides,
  };
}

function buildSampleProblems(): ProblemRecord[] {
  // 1. Solved today, upcoming revision
  const solvedToday = makeProblem({
    id: 'prob-560',
    leetcodeNumber: 560,
    title: 'Subarray Sum Equals K',
    difficulty: 'Medium',
    topics: ['Arrays', 'Hashing'],
    patterns: ['Prefix Sum + HashMap'],
    dateSolved: TODAY,
    solveMode: 'independent',
    confidence: 4,
    nextRevisionDate: '2026-12-23',
    revisionCount: 0,
    attempts: [
      {
        id: 'att-560-init',
        date: TODAY,
        timestamp: '2026-12-20T08:30:00.000Z',
        kind: 'initial',
        solveMode: 'independent',
        confidence: 4,
      },
    ],
  });

  // 2. Solved earlier this week (Dec 16), revised today with 'forgot', overdue revision
  const revisedTodayOverdue = makeProblem({
    id: 'prob-303',
    leetcodeNumber: 303,
    title: 'Range Sum Query - Immutable',
    difficulty: 'Easy',
    topics: ['Arrays'],
    patterns: ['Prefix Sum + HashMap'],
    dateSolved: '2026-12-16',
    solveMode: 'hint',
    confidence: 2,
    nextRevisionDate: '2026-12-18',
    revisionCount: 1,
    attempts: [
      {
        id: 'att-303-init',
        date: '2026-12-16',
        timestamp: '2026-12-16T10:00:00.000Z',
        kind: 'initial',
        solveMode: 'hint',
        confidence: 2,
      },
      {
        id: 'att-303-rev',
        date: TODAY,
        timestamp: '2026-12-20T10:15:00.000Z',
        kind: 'revision',
        rating: 'forgot',
        solveMode: 'hint',
        confidence: 1,
      },
    ],
  });

  // 3. Solved last month, due today, revisited on Dec 19
  const dueTodayOlder = makeProblem({
    id: 'prob-76',
    leetcodeNumber: 76,
    title: 'Minimum Window Substring',
    difficulty: 'Hard',
    topics: ['Strings', 'Sliding Window'],
    patterns: ['Sliding Window (Fixed/Variable)'],
    dateSolved: '2026-12-01',
    solveMode: 'independent',
    confidence: 4,
    nextRevisionDate: TODAY,
    revisionCount: 1,
    attempts: [
      {
        id: 'att-76-init',
        date: '2026-12-01',
        timestamp: '2026-12-01T11:00:00.000Z',
        kind: 'initial',
        solveMode: 'independent',
        confidence: 3,
      },
      {
        id: 'att-76-rev',
        date: '2026-12-08',
        timestamp: '2026-12-08T11:00:00.000Z',
        kind: 'revision',
        rating: 'independent',
        solveMode: 'independent',
        confidence: 4,
      },
      {
        id: 'att-76-revisit',
        date: '2026-12-19',
        timestamp: '2026-12-19T14:00:00.000Z',
        kind: 'revisit',
        solveMode: 'independent',
        confidence: 4,
      },
    ],
  });

  return [solvedToday, revisedTodayOverdue, dueTodayOlder];
}

describe('DashboardView & ActivityHeatmap', () => {
  it('computes factual KPI strip metrics without revisions inflating Solved Today and routes Revisions Due to Queue', () => {
    const problems = buildSampleProblems();
    const onSelectProblem = vi.fn<(id: string) => void>();
    const onNavigateToQueue = vi.fn<() => void>();
    const onNavigateToLibraryFilter = vi.fn<(filter: DashboardLibraryFilter) => void>();

    render(
      <DashboardView
        problems={problems}
        settings={DEFAULT_APP_SETTINGS}
        today={TODAY}
        onSelectProblem={onSelectProblem}
        onNavigateToQueue={onNavigateToQueue}
        onNavigateToLibraryFilter={onNavigateToLibraryFilter}
      />,
    );

    const kpiSection = screen.getByRole('region', { name: 'Key metrics' });
    // Solved Today = 1 (prob-560 only; prob-303 revised today must NOT inflate Solved Today)
    expect(within(kpiSection).getByText('Solved Today')).toBeInTheDocument();
    expect(within(kpiSection).getByText('1 revised today')).toBeInTheDocument();
    expect(within(kpiSection).getByText('1 revised · 7d window')).toBeInTheDocument();

    // Verify exact KPI numerals per card
    const solvedTodayCell = within(kpiSection).getByText('Solved Today').parentElement!;
    expect(within(solvedTodayCell).getByText('1')).toBeInTheDocument();

    const solvedWeekCell = within(kpiSection).getByText('Solved This Week').parentElement!;
    expect(within(solvedWeekCell).getByText('2')).toBeInTheDocument();

    const dueButton = within(kpiSection).getByRole('button', { name: /Revisions Due/i });
    expect(within(dueButton).getByText('2')).toBeInTheDocument();
    expect(within(dueButton).getByText('1 overdue')).toBeInTheDocument();
    expect(within(dueButton).getByText('1 today')).toBeInTheDocument();

    const totalCell = within(kpiSection).getByText('Total Tracked').parentElement!;
    expect(within(totalCell).getByText('3')).toBeInTheDocument();
    expect(within(totalCell).getByText('1E')).toBeInTheDocument();
    expect(within(totalCell).getByText('1M')).toBeInTheDocument();
    expect(within(totalCell).getByText('1H')).toBeInTheDocument();
    expect(within(totalCell).getByText('2 rev')).toBeInTheDocument();

    fireEvent.click(dueButton);
    expect(onNavigateToQueue).toHaveBeenCalledTimes(1);
  });

  it('renders factual Weak Patterns evidence and wires pattern, topic, cap-warning, and activity clicks', () => {
    const problems = [
      ...buildSampleProblems(),
      makeProblem({
        id: 'prob-238',
        leetcodeNumber: 238,
        title: 'Product of Array Except Self',
        difficulty: 'Medium',
        topics: ['Arrays'],
        patterns: ['Prefix Sum + HashMap'],
        dateSolved: '2026-12-10',
        nextRevisionDate: TODAY, // second problem due today to exceed cap=1
        confidence: 3,
      }),
    ];
    const tightSettings: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      dailyRevisionCap: 1,
    };

    const onSelectProblem = vi.fn<(id: string) => void>();
    const onNavigateToQueue = vi.fn<() => void>();
    const onNavigateToLibraryFilter = vi.fn<(filter: DashboardLibraryFilter) => void>();

    render(
      <DashboardView
        problems={problems}
        settings={tightSettings}
        today={TODAY}
        onSelectProblem={onSelectProblem}
        onNavigateToQueue={onNavigateToQueue}
        onNavigateToLibraryFilter={onNavigateToLibraryFilter}
      />,
    );

    // 1. Weak Patterns section shows factual struggle reason & routes to Library filter
    const weakSection = screen.getByRole('region', { name: 'Weak Patterns' });
    const weakBtn = within(weakSection).getByRole('button', {
      name: /Prefix Sum \+ HashMap/i,
    });
    expect(within(weakBtn).getByText(/1 forgot/i)).toBeInTheDocument();
    expect(within(weakBtn).getByText(/avg conf/i)).toBeInTheDocument();
    expect(within(weakBtn).getByText('3 problems')).toBeInTheDocument();

    fireEvent.click(weakBtn);
    expect(onNavigateToLibraryFilter).toHaveBeenCalledWith({
      pattern: 'Prefix Sum + HashMap',
    });

    // 2. Topic Progress click routes to Library filtered by topic
    const topicsSection = screen.getByRole('region', { name: 'Topic Progress' });
    const arraysBtn = within(topicsSection).getByRole('button', { name: /Arrays/i });
    expect(within(arraysBtn).getByText(/Solo 67%/i)).toBeInTheDocument();
    fireEvent.click(arraysBtn);
    expect(onNavigateToLibraryFilter).toHaveBeenCalledWith({ topic: 'Arrays' });

    // 3. Upcoming 14 Days flags over-cap day (2 due today > cap 1) and lets user inspect problems
    const upcomingSection = screen.getByRole('region', { name: 'Upcoming 14 Days' });
    expect(within(upcomingSection).getByText('1d over cap')).toBeInTheDocument();
    const todayBar = within(upcomingSection).getByRole('button', {
      name: /Dec 20 \(Today\): 2 revisions \(exceeds cap of 1\)/i,
    });
    fireEvent.click(todayBar);
    const scheduledBtn = within(upcomingSection).getByRole('button', {
      name: /Product of Array Except Self/i,
    });
    fireEvent.click(scheduledBtn);
    expect(onSelectProblem).toHaveBeenCalledWith('prob-238');

    // 4. Recent Activity distinguishes Solved, Revised (with rating), and Revisited
    const activitySection = screen.getByRole('region', { name: 'Recent Activity' });
    expect(within(activitySection).getByText('Revised · Forgot')).toBeInTheDocument();
    expect(within(activitySection).getByText('Revisited')).toBeInTheDocument();
    expect(within(activitySection).getAllByText('Solved').length).toBeGreaterThan(0);

    const activityRow = within(activitySection).getByRole('button', {
      name: /Minimum Window Substring.*Revisited/i,
    });
    fireEvent.click(activityRow);
    expect(onSelectProblem).toHaveBeenCalledWith('prob-76');
  });

  it('renders 112 ActivityHeatmap cells with accurate intensity levels and interactive hover/focus readout', () => {
    const problems = buildSampleProblems();
    const metrics = computeDashboardMetrics(problems, TODAY);

    render(<ActivityHeatmap cells={metrics.activityHeatmap} />);

    const heatmapGroup = screen.getByRole('group', {
      name: '16-week DSA activity heatmap',
    });
    const cellButtons = within(heatmapGroup).getAllByRole('button');
    expect(cellButtons).toHaveLength(112);

    // On TODAY (2026-12-20): 1 initial solve + 1 revision = 2 total -> intensity level 2
    const todayCell = within(heatmapGroup).getByRole('button', {
      name: /Dec 20, 2026: 1 solved · 1 revised/i,
    });
    expect(todayCell).toHaveAttribute('data-level', '2');

    // Focus triggers floating tooltip + live footer readout
    fireEvent.focus(todayCell);
    const tooltip = screen.getByRole('tooltip');
    expect(within(tooltip).getByText(/Dec 20, 2026/)).toBeInTheDocument();
    expect(within(tooltip).getByText('1 solved · 1 revised')).toBeInTheDocument();

    // Legend Less .. More exists
    expect(
      screen.getByLabelText('Activity intensity scale from less to more'),
    ).toBeInTheDocument();
  });

  it('renders honest empty states and zero KPIs when no problems are tracked yet', () => {
    render(
      <DashboardView
        problems={[]}
        settings={DEFAULT_APP_SETTINGS}
        today={TODAY}
        onSelectProblem={vi.fn()}
        onNavigateToQueue={vi.fn()}
        onNavigateToLibraryFilter={vi.fn()}
      />,
    );

    const kpiSection = screen.getByRole('region', { name: 'Key metrics' });
    expect(within(kpiSection).getAllByText('0')).toHaveLength(4);
    expect(screen.getByText(/No problems tracked yet/i)).toBeInTheDocument();
    expect(screen.getByText(/No topic breakdown yet/i)).toBeInTheDocument();
    expect(screen.getByText(/No solve or revision activity recorded yet/i)).toBeInTheDocument();
  });
});
