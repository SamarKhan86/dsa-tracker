import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
} from 'lucide-react';
import type { AppSettings, ProblemRecord, RevisionRating } from '../../types/models';
import {
  computeDashboardMetrics,
  type RecentActivityItem,
  type UpcomingDaySchedule,
} from '../../lib/analyticsEngine';
import { formatShortDate, getDayOfWeek, parseDateParts } from '../../lib/dateUtils';
import { DSA_TOPICS } from '../../lib/taxonomy';
import { DifficultyTag } from '../shared/DifficultyTag';
import { ActivityHeatmap } from './ActivityHeatmap';

export interface DashboardLibraryFilter {
  topic?: string;
  pattern?: string;
  status?: 'overdue' | 'due-today' | 'upcoming';
}

export interface DashboardViewProps {
  problems: ProblemRecord[];
  settings: AppSettings;
  today: string;
  onSelectProblem: (problemId: string) => void;
  onNavigateToQueue: () => void;
  onNavigateToLibraryFilter: (filter: DashboardLibraryFilter) => void;
}

const WEEKDAY_INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

const RATING_LABEL: Record<RevisionRating, string> = {
  forgot: 'Forgot',
  hint: 'Hint',
  remembered: 'Remembered',
  independent: 'Solved',
};

const RATING_TAG_CLASS: Record<RevisionRating, string> = {
  forgot: 'tag-forgot',
  hint: 'tag-hint',
  remembered: 'tag-remembered',
  independent: 'tag-solved',
};

function renderActivityBadge(item: RecentActivityItem) {
  if (item.kind === 'initial') {
    return (
      <span
        className={`tag shrink-0 ${
          item.solveMode === 'hint' ? 'tag-hint' : 'tag-solved'
        }`}
      >
        {item.solveMode === 'hint' ? 'Solved · Hint' : 'Solved'}
      </span>
    );
  }
  if (item.kind === 'revision') {
    if (item.rating) {
      return (
        <span className={`tag shrink-0 ${RATING_TAG_CLASS[item.rating]}`}>
          Revised · {RATING_LABEL[item.rating]}
        </span>
      );
    }
    return <span className="tag tag-accent shrink-0">Revised</span>;
  }
  return <span className="tag tag-accent shrink-0">Revisited</span>;
}

export function DashboardView({
  problems,
  settings,
  today,
  onSelectProblem,
  onNavigateToQueue,
  onNavigateToLibraryFilter,
}: DashboardViewProps) {
  const [selectedScheduleDate, setSelectedScheduleDate] = useState<string | null>(null);
  const [showAllTopics, setShowAllTopics] = useState(false);
  const [showAllActivity, setShowAllActivity] = useState(false);

  const metrics = useMemo(
    () => computeDashboardMetrics(problems, today),
    [problems, today],
  );

  const referenceYear = useMemo(() => parseDateParts(today).year, [today]);

  const difficultyTotals = useMemo(() => {
    let easy = 0;
    let medium = 0;
    let hard = 0;
    for (const problem of problems) {
      if (problem.difficulty === 'Easy') easy += 1;
      else if (problem.difficulty === 'Medium') medium += 1;
      else hard += 1;
    }
    return { easy, medium, hard };
  }, [problems]);

  // Compute strictly factual independent-solve ratios per topic from current problem records.
  const topicIndependentRatio = useMemo(() => {
    const counts = new Map<string, { independent: number; total: number }>();
    for (const problem of problems) {
      const seen = new Set(problem.topics.map((t) => t.trim()).filter(Boolean));
      for (const topic of seen) {
        const entry = counts.get(topic) ?? { independent: 0, total: 0 };
        entry.total += 1;
        if (problem.solveMode === 'independent') {
          entry.independent += 1;
        }
        counts.set(topic, entry);
      }
    }
    const ratios = new Map<string, number>();
    for (const [topic, { independent, total }] of counts.entries()) {
      ratios.set(topic, total > 0 ? Math.round((independent / total) * 100) : 0);
    }
    return ratios;
  }, [problems]);

  const totalDue = metrics.overdueCount + metrics.dueTodayCount;
  const dailyCap = Math.max(1, settings.dailyRevisionCap);

  const { maxScheduleCount, overCapDays, peakDay } = useMemo(() => {
    let maxCount = dailyCap;
    let overDays = 0;
    let highest: UpcomingDaySchedule | null = null;
    for (const day of metrics.upcomingSchedule) {
      if (day.count > maxCount) maxCount = day.count;
      if (day.count > dailyCap) overDays += 1;
      if (!highest || day.count > highest.count) {
        highest = day;
      }
    }
    return {
      maxScheduleCount: Math.max(maxCount, 1),
      overCapDays: overDays,
      peakDay: highest,
    };
  }, [metrics.upcomingSchedule, dailyCap]);

  const activeScheduleDay = useMemo(() => {
    if (!selectedScheduleDate) return null;
    return metrics.upcomingSchedule.find((d) => d.date === selectedScheduleDate) ?? null;
  }, [metrics.upcomingSchedule, selectedScheduleDate]);

  const displayedTopics = useMemo(() => {
    if (!showAllTopics) {
      return metrics.topicProgress;
    }
    const existingByTopic = new Map(metrics.topicProgress.map((t) => [t.topic, t]));
    const full = [...metrics.topicProgress];
    for (const topic of DSA_TOPICS) {
      if (!existingByTopic.has(topic)) {
        full.push({
          topic,
          totalProblems: 0,
          easyCount: 0,
          mediumCount: 0,
          hardCount: 0,
          averageConfidence: 0,
          overdueCount: 0,
          dueTodayCount: 0,
          masteredCount: 0,
        });
      }
    }
    return full;
  }, [metrics.topicProgress, showAllTopics]);

  const maxTopicCount = useMemo(
    () => Math.max(1, ...metrics.topicProgress.map((t) => t.totalProblems)),
    [metrics.topicProgress],
  );

  const visibleActivity = showAllActivity
    ? metrics.recentActivity
    : metrics.recentActivity.slice(0, 8);

  const capLinePercent = Math.min(100, Math.round((dailyCap / maxScheduleCount) * 100));

  return (
    <div className="flex flex-col gap-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
          Dashboard
        </h1>
        <span className="font-mono-tabular text-[12px] text-[var(--text-muted)]">
          {formatShortDate(today, { includeYear: true })} · Cap {dailyCap}/day
        </span>
      </div>

      {/* Row 1: Unified 4-Cell KPI Strip */}
      <section aria-label="Key metrics" className="surface overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-4">
          {/* KPI 1: Solved Today */}
          <div className="px-4 py-3 border-r border-b md:border-b-0 border-[var(--border-subtle)]">
            <div className="text-[12px] text-[var(--text-secondary)]">Solved Today</div>
            <div className="mt-1 font-mono-tabular text-[20px] leading-[24px] font-semibold text-[var(--text-primary)]">
              {metrics.solvedToday}
            </div>
            <div className="mt-1 font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {metrics.revisionsToday} revised today
            </div>
          </div>

          {/* KPI 2: Solved This Week */}
          <div className="px-4 py-3 border-b md:border-b-0 md:border-r border-[var(--border-subtle)]">
            <div className="text-[12px] text-[var(--text-secondary)]">Solved This Week</div>
            <div className="mt-1 font-mono-tabular text-[20px] leading-[24px] font-semibold text-[var(--text-primary)]">
              {metrics.solvedThisWeek}
            </div>
            <div className="mt-1 font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {metrics.revisionsThisWeek} revised · 7d window
            </div>
          </div>

          {/* KPI 3: Revisions Due (clickable -> Queue) */}
          <button
            type="button"
            onClick={onNavigateToQueue}
            className="group px-4 py-3 text-left border-r border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
              <span>Revisions Due</span>
              <ArrowUpRight
                size={13}
                strokeWidth={1.75}
                aria-hidden="true"
                className="text-[var(--text-muted)] group-hover:text-[var(--accent-text)] transition-colors"
              />
            </div>
            <div
              className={`mt-1 font-mono-tabular text-[20px] leading-[24px] font-semibold ${
                metrics.overdueCount > 0
                  ? 'text-[var(--sem-red-text)]'
                  : metrics.dueTodayCount > 0
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-primary)]'
              }`}
            >
              {totalDue}
            </div>
            <div className="mt-1 font-mono-tabular text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-1.5">
              {metrics.overdueCount > 0 ? (
                <>
                  <span className="text-[var(--sem-red-text)] font-medium">
                    {metrics.overdueCount} overdue
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{metrics.dueTodayCount} today</span>
                </>
              ) : (
                <span>
                  {metrics.dueTodayCount} today · {metrics.upcoming7DaysCount} next 7d
                </span>
              )}
            </div>
          </button>

          {/* KPI 4: Total Tracked */}
          <div className="px-4 py-3">
            <div className="text-[12px] text-[var(--text-secondary)]">Total Tracked</div>
            <div className="mt-1 font-mono-tabular text-[20px] leading-[24px] font-semibold text-[var(--text-primary)]">
              {metrics.totalProblems}
            </div>
            <div className="mt-1 font-mono-tabular text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-1.5">
              <span className="text-[var(--sem-green-text)]">{difficultyTotals.easy}E</span>
              <span className="text-[var(--sem-amber-text)]">{difficultyTotals.medium}M</span>
              <span className="text-[var(--sem-red-text)]">{difficultyTotals.hard}H</span>
              <span aria-hidden="true">·</span>
              <span>{metrics.totalRevisions} rev</span>
            </div>
          </div>
        </div>
      </section>

      {/* Row 2: Activity Heatmap + Upcoming 14-Day Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Activity Heatmap */}
        <section aria-labelledby="dash-heatmap-heading" className="surface p-4 lg:col-span-5 flex flex-col justify-between gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="dash-heatmap-heading"
              className="text-[14px] font-semibold text-[var(--text-primary)]"
            >
              Activity Heatmap
            </h2>
            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
              Last 16 weeks (112d)
            </span>
          </div>
          <ActivityHeatmap cells={metrics.activityHeatmap} />
        </section>

        {/* Upcoming 14-Day Schedule */}
        <section aria-labelledby="dash-upcoming-heading" className="surface p-4 lg:col-span-7 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="dash-upcoming-heading"
              className="text-[14px] font-semibold text-[var(--text-primary)]"
            >
              Upcoming 14 Days
            </h2>
            <div className="flex items-center gap-2">
              {overCapDays > 0 ? (
                <span className="tag tag-warning font-mono-tabular">
                  <AlertTriangle size={11} strokeWidth={1.75} aria-hidden="true" />
                  {overCapDays}d over cap
                </span>
              ) : null}
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                Cap: {dailyCap}/day
              </span>
            </div>
          </div>

          <div className="relative pt-4">
            {/* Dashed daily cap reference line aligned to bar baseline (32px above bottom) */}
            <div
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--sem-amber-border)]"
              style={{
                bottom: `${32 + Math.round((capLinePercent / 100) * 96)}px`,
              }}
              aria-hidden="true"
            />

            <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1 items-end">
              {metrics.upcomingSchedule.map((day) => {
                const overCap = day.count > dailyCap;
                const isSelected = selectedScheduleDate === day.date;
                const barHeightPx =
                  day.count === 0
                    ? 2
                    : Math.max(8, Math.round((day.count / maxScheduleCount) * 96));
                const dayNumber = day.date.slice(8);
                const weekdayInitial = WEEKDAY_INITIAL[getDayOfWeek(day.date)];

                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() =>
                      setSelectedScheduleDate((prev) =>
                        prev === day.date ? null : day.date,
                      )
                    }
                    aria-pressed={isSelected}
                    aria-label={`${day.label}${day.isToday ? ' (Today)' : ''}: ${day.count} ${
                      day.count === 1 ? 'revision' : 'revisions'
                    }${overCap ? ` (exceeds cap of ${dailyCap})` : ''}`}
                    title={`${day.label}: ${day.count} scheduled${
                      overCap ? ` (over ${dailyCap}/day cap)` : ''
                    }`}
                    className={`flex flex-col items-center gap-1 rounded-[4px] py-0.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--bg-active)]'
                        : 'hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span
                      className={`font-mono-tabular text-[10px] leading-[12px] ${
                        overCap
                          ? 'text-[var(--sem-amber-text)] font-medium'
                          : day.count > 0
                            ? 'text-[var(--text-secondary)]'
                            : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {day.count > 0 ? day.count : '·'}
                    </span>
                    <span className="w-full h-[96px] flex items-end justify-center px-[2px]">
                      <span
                        className="w-full max-w-[14px] rounded-t-[2px] transition-colors"
                        style={{
                          height: `${barHeightPx}px`,
                          backgroundColor: overCap
                            ? 'var(--sem-amber)'
                            : day.count > 0
                              ? 'var(--accent)'
                              : 'var(--border-default)',
                        }}
                      />
                    </span>
                    <span
                      className={`font-mono-tabular text-[10px] leading-[12px] ${
                        day.isToday
                          ? 'text-[var(--accent-text)] font-semibold'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {dayNumber}
                    </span>
                    <span className="text-[9px] leading-[10px] text-[var(--text-muted)]">
                      {weekdayInitial}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {activeScheduleDay ? (
            <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-[var(--text-primary)]">
                  {activeScheduleDay.label}
                  {activeScheduleDay.isToday ? ' · Today' : ''}
                </span>
                <span
                  className={`font-mono-tabular ${
                    activeScheduleDay.count > dailyCap
                      ? 'text-[var(--sem-amber-text)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {activeScheduleDay.count} / {dailyCap} cap
                </span>
              </div>

              {activeScheduleDay.problems.length === 0 ? (
                <p className="text-[12px] text-[var(--text-muted)]">
                  No revisions scheduled on {activeScheduleDay.label}.
                </p>
              ) : (
                <div className="max-h-[120px] overflow-y-auto scroll-thin divide-y divide-[var(--border-subtle)]">
                  {activeScheduleDay.problems.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectProblem(p.id)}
                      className="w-full flex items-center justify-between gap-2 py-1.5 px-1.5 rounded-[4px] hover:bg-[var(--bg-elevated)] text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-9 shrink-0">
                          {p.leetcodeNumber !== undefined ? `#${p.leetcodeNumber}` : '—'}
                        </span>
                        <span className="text-[12px] text-[var(--text-primary)] truncate">
                          {p.title}
                        </span>
                      </span>
                      <DifficultyTag difficulty={p.difficulty} compact className="shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : peakDay && peakDay.count > dailyCap ? (
            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[var(--sem-amber-text)] font-mono-tabular">
                Peak day: {peakDay.label} ({peakDay.count}/{dailyCap} cap)
              </span>
              <button
                type="button"
                onClick={() => onNavigateToLibraryFilter({ status: 'upcoming' })}
                className="text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                Inspect upcoming
              </button>
            </div>
          ) : (
            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
              <span>Click any day bar to inspect scheduled items.</span>
              <span className="font-mono-tabular">
                {metrics.upcoming7DaysCount} in next 7d
              </span>
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Weak Patterns + Topic Progress + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Weak Patterns Panel */}
        <section
          aria-labelledby="dash-weak-patterns-heading"
          className="surface p-4 lg:col-span-6 flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="dash-weak-patterns-heading"
              className="text-[14px] font-semibold text-[var(--text-primary)]"
            >
              Weak Patterns
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">
              Forgot, hint, overdue &amp; confidence evidence
            </span>
          </div>

          {metrics.weakPatterns.length === 0 ? (
            <div className="py-6 text-[12px] text-[var(--text-muted)] prose-measure">
              {problems.length === 0
                ? 'No problems tracked yet. Log problems with patterns and rate revisions to surface factual struggle signals.'
                : 'No struggle signals detected across tagged patterns right now.'}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] -mx-2">
              {metrics.weakPatterns.slice(0, 8).map((item) => {
                const severe = item.forgotCount > 0 || item.averageConfidence <= 2.2;
                return (
                  <button
                    key={item.pattern}
                    type="button"
                    onClick={() => onNavigateToLibraryFilter({ pattern: item.pattern })}
                    className="group w-full flex items-center justify-between gap-3 px-2 py-2 rounded-[4px] hover:bg-[var(--bg-elevated)] transition-colors text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="status-dot"
                          style={{
                            backgroundColor: severe
                              ? 'var(--sem-red)'
                              : 'var(--sem-amber)',
                          }}
                          aria-hidden="true"
                        />
                        <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {item.pattern}
                        </span>
                      </div>
                      <div className="mt-0.5 pl-3.5 font-mono-tabular text-[11px] text-[var(--text-secondary)] truncate">
                        {item.reason}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="tag font-mono-tabular">
                        {item.problemCount}{' '}
                        {item.problemCount === 1 ? 'problem' : 'problems'}
                      </span>
                      <ChevronRight
                        size={14}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Topic-wise Progress Panel */}
        <section
          aria-labelledby="dash-topics-heading"
          className="surface p-4 lg:col-span-6 flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="dash-topics-heading"
              className="text-[14px] font-semibold text-[var(--text-primary)]"
            >
              Topic Progress
            </h2>
            <div className="flex items-center gap-2">
              <div className="hidden sm:inline-flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="status-dot"
                    style={{ backgroundColor: 'var(--sem-green)' }}
                    aria-hidden="true"
                  />
                  E
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="status-dot"
                    style={{ backgroundColor: 'var(--sem-amber)' }}
                    aria-hidden="true"
                  />
                  M
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="status-dot"
                    style={{ backgroundColor: 'var(--sem-red)' }}
                    aria-hidden="true"
                  />
                  H
                </span>
              </div>
              <div className="segmented" role="group" aria-label="Topic scope">
                <button
                  type="button"
                  aria-pressed={!showAllTopics}
                  onClick={() => setShowAllTopics(false)}
                  className="segmented-item !min-h-[22px] !px-2 !text-[11px]"
                >
                  Active ({metrics.topicProgress.length})
                </button>
                <button
                  type="button"
                  aria-pressed={showAllTopics}
                  onClick={() => setShowAllTopics(true)}
                  className="segmented-item !min-h-[22px] !px-2 !text-[11px]"
                >
                  All ({DSA_TOPICS.length})
                </button>
              </div>
            </div>
          </div>

          {displayedTopics.length === 0 ? (
            <div className="py-6 text-[12px] text-[var(--text-muted)] prose-measure">
              No topic breakdown yet. Tag problems with DSA topics when logging to track coverage.
            </div>
          ) : (
            <div className="max-h-[300px] overflow-y-auto scroll-thin flex flex-col gap-1 -mx-2 px-0.5">
              {displayedTopics.map((item) => {
                const independentPct = topicIndependentRatio.get(item.topic) ?? 0;
                const totalPct =
                  item.totalProblems > 0
                    ? Math.max(4, Math.round((item.totalProblems / maxTopicCount) * 100))
                    : 0;
                const easyShare =
                  item.totalProblems > 0
                    ? (item.easyCount / item.totalProblems) * 100
                    : 0;
                const mediumShare =
                  item.totalProblems > 0
                    ? (item.mediumCount / item.totalProblems) * 100
                    : 0;
                const hardShare =
                  item.totalProblems > 0
                    ? (item.hardCount / item.totalProblems) * 100
                    : 0;

                return (
                  <button
                    key={item.topic}
                    type="button"
                    onClick={() => onNavigateToLibraryFilter({ topic: item.topic })}
                    className="w-full px-2 py-1.5 rounded-[4px] hover:bg-[var(--bg-elevated)] transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span
                        className={`truncate ${
                          item.totalProblems > 0
                            ? 'text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {item.topic}
                      </span>

                      <div className="flex items-center gap-2.5 shrink-0 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                        {item.totalProblems > 0 ? (
                          <>
                            <span title="Independent solve ratio">
                              Solo {independentPct}%
                            </span>
                            <span title="Average confidence">
                              C{item.averageConfidence.toFixed(1)}
                            </span>
                            <span
                              className="hidden sm:inline"
                              title={`Easy ${item.easyCount}, Medium ${item.mediumCount}, Hard ${item.hardCount}`}
                            >
                              <span className="text-[var(--sem-green-text)]">
                                {item.easyCount}
                              </span>
                              /
                              <span className="text-[var(--sem-amber-text)]">
                                {item.mediumCount}
                              </span>
                              /
                              <span className="text-[var(--sem-red-text)]">
                                {item.hardCount}
                              </span>
                            </span>
                            <span className="text-[var(--text-primary)] font-medium min-w-[20px] text-right">
                              {item.totalProblems}
                            </span>
                          </>
                        ) : (
                          <span>0</span>
                        )}
                      </div>
                    </div>

                    <div className="mt-1 h-[4px] w-full rounded-[2px] bg-[var(--bg-elevated)] overflow-hidden">
                      {item.totalProblems > 0 ? (
                        <div
                          className="h-full flex overflow-hidden rounded-[2px]"
                          style={{ width: `${totalPct}%` }}
                        >
                          {item.easyCount > 0 ? (
                            <span
                              style={{
                                width: `${easyShare}%`,
                                backgroundColor: 'var(--sem-green)',
                              }}
                            />
                          ) : null}
                          {item.mediumCount > 0 ? (
                            <span
                              style={{
                                width: `${mediumShare}%`,
                                backgroundColor: 'var(--sem-amber)',
                              }}
                            />
                          ) : null}
                          {item.hardCount > 0 ? (
                            <span
                              style={{
                                width: `${hardShare}%`,
                                backgroundColor: 'var(--sem-red)',
                              }}
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Row 4: Recent Activity Feed */}
      <section aria-labelledby="dash-activity-heading" className="surface p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="dash-activity-heading"
            className="text-[14px] font-semibold text-[var(--text-primary)]"
          >
            Recent Activity
          </h2>
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {metrics.recentActivity.length}{' '}
              {metrics.recentActivity.length === 1 ? 'entry' : 'entries'}
            </span>
            {metrics.recentActivity.length > 8 ? (
              <button
                type="button"
                onClick={() => setShowAllActivity((prev) => !prev)}
                className="btn btn-ghost btn-xs"
              >
                {showAllActivity ? 'Show fewer' : `Show all (${metrics.recentActivity.length})`}
              </button>
            ) : null}
          </div>
        </div>

        {visibleActivity.length === 0 ? (
          <p className="py-4 text-[12px] text-[var(--text-muted)]">
            No solve or revision activity recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] -mx-2">
            {visibleActivity.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectProblem(item.problemId)}
                className="w-full flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-1 px-2 py-2 rounded-[4px] hover:bg-[var(--bg-elevated)] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-[50px] shrink-0">
                    {formatShortDate(item.date, { referenceYear })}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-[42px] shrink-0">
                    {item.leetcodeNumber !== undefined ? `#${item.leetcodeNumber}` : '—'}
                  </span>
                  <span className="text-[13px] text-[var(--text-primary)] truncate">
                    {item.title}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <DifficultyTag difficulty={item.difficulty} compact />
                  {renderActivityBadge(item)}
                  <span
                    className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-[22px] text-right"
                    title={`Confidence ${item.confidence}/5`}
                  >
                    C{item.confidence}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
