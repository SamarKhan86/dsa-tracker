import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Undo2,
  X,
} from 'lucide-react';
import type { UseGfgIndexResult } from '../../hooks/useGfgIndex';
import type { UseLeetCodeIndexResult } from '../../hooks/useLeetCodeIndex';
import type {
  ApplySpreadOverdueResult,
  LogProblemInput,
  LogProblemResult,
  RateRevisionResult,
} from '../../hooks/useTrackerStore';
import {
  addDays,
  diffDays,
  formatShortDate,
  isValidDateString,
} from '../../lib/dateUtils';
import {
  inferLadderStepForDays,
  partitionRevisionQueue,
  type RevisionAttemptInput,
} from '../../lib/revisionEngine';
import type {
  AppSettings,
  ProblemRecord,
  RevisionRating,
} from '../../types/models';
import { EmptyState } from '../shared/EmptyState';
import type { ToastTone } from '../shared/ToastRegion';
import { QuickLogBar } from './QuickLogBar';
import {
  RevisionQueueRow,
  type QueueRowRateOverride,
} from './RevisionQueueRow';
import { SpreadOverdueModal } from './SpreadOverdueModal';

export interface RevisionQueueViewProps {
  problems: ProblemRecord[];
  settings: AppSettings;
  leetcodeIndex: UseLeetCodeIndexResult;
  gfgIndex?: UseGfgIndexResult;
  today: string;
  loading?: boolean;
  focusQuickLogSignal: number;
  onLogProblem: (
    input: LogProblemInput,
    options?: { onDuplicate?: 'reject' | 'merge-revisit' },
  ) => Promise<LogProblemResult>;
  onRateRevision: (
    problemId: string,
    input: RevisionAttemptInput,
  ) => Promise<RateRevisionResult>;
  onUpdateProblem: (updated: ProblemRecord) => Promise<ProblemRecord>;
  onRestoreProblems: (snapshots: readonly ProblemRecord[]) => Promise<void>;
  onApplySpreadOverdue: (today?: string) => Promise<ApplySpreadOverdueResult>;
  onSelectProblem: (problemId: string) => void;
  onNotify: (
    msg: string,
    tone?: ToastTone,
    action?: { label: string; onClick: () => void },
  ) => void;
}

type QueueScope = 'all' | 'overdue' | 'today' | 'upcoming';

interface RecentRatingState {
  previous: ProblemRecord;
  updated: ProblemRecord;
  rating: RevisionRating;
}

const POST_RATING_CHIPS = [
  { label: '1d', days: 1 },
  { label: '3d', days: 3 },
  { label: '1w', days: 7 },
  { label: '2w', days: 14 },
  { label: '1m', days: 30 },
] as const;

const UPCOMING_DEFAULT_LIMIT = 6;

function ratingDisplayLabel(rating: RevisionRating): string {
  switch (rating) {
    case 'forgot':
      return 'Forgot';
    case 'hint':
      return 'Hint';
    case 'remembered':
      return 'Remembered';
    case 'independent':
      return 'Solved';
  }
}

function ratingBadgeClass(rating: RevisionRating): string {
  switch (rating) {
    case 'forgot':
      return 'tag-forgot';
    case 'hint':
      return 'tag-hint';
    case 'remembered':
      return 'tag-remembered';
    case 'independent':
      return 'tag-solved';
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export function RevisionQueueView({
  problems,
  settings,
  leetcodeIndex,
  gfgIndex,
  today,
  loading = false,
  focusQuickLogSignal,
  onLogProblem,
  onRateRevision,
  onUpdateProblem,
  onRestoreProblems,
  onApplySpreadOverdue,
  onSelectProblem,
  onNotify,
}: RevisionQueueViewProps) {
  const [scope, setScope] = useState<QueueScope>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cursorId, setCursorId] = useState<string | null>(null);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);

  const [spreadModalOpen, setSpreadModalOpen] = useState(false);
  const [spreading, setSpreading] = useState(false);

  const [recentRating, setRecentRating] = useState<RecentRatingState | null>(null);
  const [showCustomOverrideDate, setShowCustomOverrideDate] = useState(false);
  const [overridingRecent, setOverridingRecent] = useState(false);

  const [localFocusTick, setLocalFocusTick] = useState(0);
  const ratingInFlightRef = useRef<Set<string>>(new Set());

  const { overdue, dueToday, upcoming } = useMemo(
    () => partitionRevisionQueue(problems, today),
    [problems, today],
  );

  const totalDue = overdue.length + dueToday.length;
  const isOverCap = totalDue > settings.dailyRevisionCap;

  const visibleUpcoming = useMemo(
    () =>
      showAllUpcoming || scope === 'upcoming'
        ? upcoming
        : upcoming.slice(0, UPCOMING_DEFAULT_LIMIT),
    [upcoming, showAllUpcoming, scope],
  );

  const visibleRows = useMemo(() => {
    const list: ProblemRecord[] = [];
    if (scope === 'all' || scope === 'overdue') list.push(...overdue);
    if (scope === 'all' || scope === 'today') list.push(...dueToday);
    if (scope === 'all' || scope === 'upcoming') list.push(...visibleUpcoming);
    return list;
  }, [scope, overdue, dueToday, visibleUpcoming]);

  // Keep cursor pointing at a valid visible row if one was selected
  useEffect(() => {
    if (cursorId && !visibleRows.some((p) => p.id === cursorId)) {
      setCursorId(visibleRows[0]?.id ?? null);
    }
  }, [cursorId, visibleRows]);

  const handleRate = useCallback(
    async (
      problem: ProblemRecord,
      rating: RevisionRating,
      override?: QueueRowRateOverride,
    ) => {
      if (ratingInFlightRef.current.has(problem.id)) {
        return;
      }
      ratingInFlightRef.current.add(problem.id);
      try {
        const result = await onRateRevision(problem.id, {
          rating,
          date: today,
          ...(override?.overrideDays !== undefined
            ? { overrideDays: override.overrideDays }
            : {}),
          ...(override?.overrideNextDate &&
          isValidDateString(override.overrideNextDate)
            ? { overrideNextDate: override.overrideNextDate }
            : {}),
          ...(override?.notes !== undefined ? { notes: override.notes } : {}),
          ...(override?.patternTrigger !== undefined
            ? { patternTrigger: override.patternTrigger }
            : {}),
        });

        setRecentRating({
          previous: result.previous,
          updated: result.updated,
          rating,
        });
        setShowCustomOverrideDate(false);

        if (expandedId === problem.id) {
          setExpandedId(null);
        }

        const prefix =
          result.updated.leetcodeNumber !== undefined
            ? `LC ${result.updated.leetcodeNumber} · `
            : '';
        onNotify(
          `Rated ${ratingDisplayLabel(rating)}: ${prefix}${result.updated.title} → ${formatShortDate(
            result.updated.nextRevisionDate,
          )}`,
          'success',
          {
            label: 'Undo',
            onClick: () => {
              void onRestoreProblems([result.previous])
                .then(() => {
                  setRecentRating((curr) =>
                    curr?.updated.id === result.updated.id ? null : curr,
                  );
                  onNotify('Reverted last revision rating.', 'neutral');
                })
                .catch((err: unknown) => {
                  const message =
                    err instanceof Error
                      ? err.message
                      : 'Failed to undo revision rating.';
                  onNotify(message, 'error');
                });
            },
          },
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to save revision rating.';
        onNotify(message, 'error');
      } finally {
        ratingInFlightRef.current.delete(problem.id);
      }
    },
    [onRateRevision, today, expandedId, onNotify, onRestoreProblems],
  );

  const handleUndoRecentRating = useCallback(async () => {
    if (!recentRating || overridingRecent) return;
    setOverridingRecent(true);
    try {
      await onRestoreProblems([recentRating.previous]);
      setRecentRating(null);
      setShowCustomOverrideDate(false);
      onNotify('Reverted last revision rating.', 'neutral');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to undo revision rating.';
      onNotify(message, 'error');
    } finally {
      setOverridingRecent(false);
    }
  }, [recentRating, overridingRecent, onRestoreProblems, onNotify]);

  const handleOverrideRecentDate = useCallback(
    async (targetDate: string) => {
      if (!recentRating || overridingRecent || !isValidDateString(targetDate)) {
        return;
      }

      const liveProblem = problems.find(
        (p) => p.id === recentRating.updated.id,
      );
      if (!liveProblem) {
        setRecentRating(null);
        setShowCustomOverrideDate(false);
        onNotify('Problem no longer exists — override skipped.', 'warning');
        return;
      }

      setOverridingRecent(true);
      try {
        const intervalDays = Math.max(0, diffDays(today, targetDate));
        const nextStep = inferLadderStepForDays(intervalDays);
        const attempts = liveProblem.attempts.map((attempt, idx) =>
          idx === liveProblem.attempts.length - 1
            ? {
                ...attempt,
                intervalDaysChosen: intervalDays,
                scheduledNextDate: targetDate,
              }
            : attempt,
        );

        const patched: ProblemRecord = {
          ...liveProblem,
          nextRevisionDate: targetDate,
          ladderStep: nextStep,
          attempts,
          updatedAt: new Date().toISOString(),
        };

        const saved = await onUpdateProblem(patched);
        setRecentRating((prev) => (prev ? { ...prev, updated: saved } : null));
        onNotify(
          `Rescheduled next revision to ${formatShortDate(targetDate)} (+${intervalDays}d).`,
          'neutral',
        );
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reschedule next revision date.';
        onNotify(message, 'error');
      } finally {
        setOverridingRecent(false);
      }
    },
    [recentRating, overridingRecent, problems, today, onUpdateProblem, onNotify],
  );

  const handleConfirmSpread = useCallback(async () => {
    if (spreading) return;
    setSpreading(true);
    try {
      const result = await onApplySpreadOverdue(today);
      setSpreadModalOpen(false);
      if (result.changes.length > 0) {
        onNotify(
          `Spread ${result.changes.length} overdue revision${
            result.changes.length === 1 ? '' : 's'
          } within ${settings.dailyRevisionCap}/day cap.`,
          'success',
          {
            label: 'Undo',
            onClick: () => {
              void onRestoreProblems(result.previousSnapshots)
                .then(() => {
                  onNotify('Restored original overdue dates.', 'neutral');
                })
                .catch((err: unknown) => {
                  const message =
                    err instanceof Error
                      ? err.message
                      : 'Failed to restore original overdue dates.';
                  onNotify(message, 'error');
                });
            },
          },
        );
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to spread overdue revisions.';
      onNotify(message, 'error');
    } finally {
      setSpreading(false);
    }
  }, [
    spreading,
    onApplySpreadOverdue,
    today,
    settings.dailyRevisionCap,
    onNotify,
    onRestoreProblems,
  ]);

  // Queue Keyboard Navigation: / focuses Quick-Log, j/k moves cursor, Enter expands, 1-4 rates, u undoes
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableElement(event.target)) return;
      if (document.querySelector('dialog[open]')) return;

      if (event.key === '/') {
        event.preventDefault();
        setLocalFocusTick((n) => n + 1);
        return;
      }

      if (event.key.toLowerCase() === 'u' && recentRating) {
        event.preventDefault();
        void handleUndoRecentRating();
        return;
      }

      if (visibleRows.length === 0) return;

      const currentIndex = cursorId
        ? visibleRows.findIndex((p) => p.id === cursorId)
        : -1;

      if (event.key === 'j' || event.key === 'ArrowDown') {
        event.preventDefault();
        const nextIdx =
          currentIndex < 0 ? 0 : Math.min(visibleRows.length - 1, currentIndex + 1);
        setCursorId(visibleRows[nextIdx].id);
        return;
      }

      if (event.key === 'k' || event.key === 'ArrowUp') {
        event.preventDefault();
        const prevIdx =
          currentIndex <= 0 ? 0 : currentIndex - 1;
        setCursorId(visibleRows[prevIdx].id);
        return;
      }

      if (currentIndex < 0) return;
      const focusedProblem = visibleRows[currentIndex];

      if (event.key === 'Enter') {
        // Avoid double-triggering if native button currently holds focus
        if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) {
          return;
        }
        event.preventDefault();
        setExpandedId((curr) =>
          curr === focusedProblem.id ? null : focusedProblem.id,
        );
        return;
      }

      const ratingByKey: Record<string, RevisionRating> = {
        '1': 'forgot',
        '2': 'hint',
        '3': 'remembered',
        '4': 'independent',
      };
      const matchedRating = ratingByKey[event.key];
      if (matchedRating) {
        event.preventDefault();
        void handleRate(focusedProblem, matchedRating);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    visibleRows,
    cursorId,
    recentRating,
    handleRate,
    handleUndoRecentRating,
  ]);

  const combinedFocusSignal = focusQuickLogSignal + localFocusTick;

  const recentIntervalDays = recentRating
    ? Math.max(0, diffDays(today, recentRating.updated.nextRevisionDate))
    : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Pinned Inline Quick-Log Bar */}
      <QuickLogBar
        problems={problems}
        leetcodeIndex={leetcodeIndex}
        gfgIndex={gfgIndex}
        today={today}
        focusSignal={combinedFocusSignal}
        onLogProblem={onLogProblem}
        onSelectProblem={onSelectProblem}
        onNotify={(msg, tone) => onNotify(msg, tone)}
      />

      {/* Queue Title & Scope Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            Revision Queue
          </h1>
          <span className="font-mono-tabular text-[12px] text-[var(--text-muted)]">
            <span className={overdue.length > 0 ? 'text-[var(--sem-red-text)]' : ''}>
              {overdue.length} overdue
            </span>
            {' · '}
            <span className={dueToday.length > 0 ? 'text-[var(--text-primary)]' : ''}>
              {dueToday.length} due today
            </span>
            {' · '}
            <span>{upcoming.length} upcoming</span>
          </span>
        </div>

        {problems.length > 0 && (
          <div role="group" aria-label="Filter queue section" className="segmented">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'overdue', label: `Overdue (${overdue.length})` },
                { id: 'today', label: `Today (${dueToday.length})` },
                { id: 'upcoming', label: `Upcoming (${upcoming.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={scope === opt.id}
                onClick={() => setScope(opt.id)}
                className={`segmented-item font-mono-tabular ${
                  scope === opt.id ? 'is-active' : ''
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Soft Daily-Load Warning Banner (> dailyRevisionCap) */}
      {isOverCap && (
        <div role="status" className="load-banner flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0"
            />
            <span className="leading-[1.4]">
              <span className="font-mono-tabular font-medium">{totalDue}</span> revisions
              due (daily cap:{' '}
              <span className="font-mono-tabular font-medium">
                {settings.dailyRevisionCap}
              </span>
              ).
              {overdue.length > 0
                ? ' Spread overdue items across upcoming days to stay within cap.'
                : ' High load scheduled for today.'}
            </span>
          </div>

          {overdue.length > 0 && (
            <button
              type="button"
              onClick={() => setSpreadModalOpen(true)}
              className="btn btn-sm shrink-0"
            >
              <CalendarClock size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Spread Overdue ({overdue.length})</span>
            </button>
          )}
        </div>
      )}

      {/* Inline Recent-Rating Quick-Override Strip */}
      {recentRating && (
        <div
          role="status"
          aria-live="polite"
          className="surface px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-elevated)]"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0 text-[12px]">
            <CheckCircle2
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 text-[var(--sem-green-text)]"
            />
            <span className={`tag ${ratingBadgeClass(recentRating.rating)}`}>
              {ratingDisplayLabel(recentRating.rating)}
            </span>
            <span className="text-[var(--text-primary)] font-medium truncate max-w-[240px]">
              {recentRating.updated.leetcodeNumber !== undefined
                ? `#${recentRating.updated.leetcodeNumber} `
                : ''}
              {recentRating.updated.title}
            </span>
            <span className="font-mono-tabular text-[var(--text-secondary)]">
              → Next: {formatShortDate(recentRating.updated.nextRevisionDate)} (+
              {recentIntervalDays}d)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] text-[var(--text-muted)] mr-0.5">
              Override:
            </span>
            {POST_RATING_CHIPS.map((chip) => {
              const targetDate = addDays(today, chip.days);
              const isCurrent = recentRating.updated.nextRevisionDate === targetDate;
              return (
                <button
                  key={chip.label}
                  type="button"
                  disabled={overridingRecent}
                  aria-pressed={isCurrent}
                  onClick={() => void handleOverrideRecentDate(targetDate)}
                  className={`btn btn-xs font-mono-tabular ${
                    isCurrent
                      ? '!bg-[var(--accent-subtle)] !border-[var(--accent-border)] !text-[var(--accent-text)]'
                      : '!bg-[var(--bg-input)] text-[var(--text-secondary)]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}

            <button
              type="button"
              disabled={overridingRecent}
              aria-pressed={showCustomOverrideDate}
              onClick={() => setShowCustomOverrideDate((prev) => !prev)}
              className={`btn btn-xs ${
                showCustomOverrideDate
                  ? '!bg-[var(--accent-subtle)] !border-[var(--accent-border)] !text-[var(--accent-text)]'
                  : '!bg-[var(--bg-input)] text-[var(--text-secondary)]'
              }`}
            >
              Custom
            </button>

            {showCustomOverrideDate && (
              <input
                type="date"
                aria-label="Custom next revision date"
                min={today}
                value={recentRating.updated.nextRevisionDate}
                onChange={(e) => {
                  if (e.target.value) {
                    void handleOverrideRecentDate(e.target.value);
                  }
                }}
                className="field-control field-control-sm !w-[130px] !min-h-[24px] font-mono-tabular"
              />
            )}

            <button
              type="button"
              disabled={overridingRecent}
              onClick={() => void handleUndoRecentRating()}
              title="Undo last rating (u)"
              className="btn btn-ghost btn-xs ml-1"
            >
              <Undo2 size={11} strokeWidth={1.75} aria-hidden="true" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              aria-label="Dismiss recent rating bar"
              onClick={() => {
                setRecentRating(null);
                setShowCustomOverrideDate(false);
              }}
              className="btn btn-ghost btn-xs !px-1"
            >
              <X size={12} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Main Queue Content */}
      {loading ? (
        <EmptyState variant="loading" title="Loading revision queue" skeletonRows={4} />
      ) : problems.length === 0 ? (
        <EmptyState
          title="No problems tracked yet"
          description="Press / and type a LeetCode number, problem title, or URL in the Quick-Log bar above to log your first solve."
          action={{
            label: 'Focus Quick-Log',
            onClick: () => setLocalFocusTick((n) => n + 1),
            variant: 'primary',
          }}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Overdue Section */}
          {(scope === 'all' || scope === 'overdue') && overdue.length > 0 && (
            <section aria-labelledby="queue-overdue-heading">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <h2
                    id="queue-overdue-heading"
                    className="text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Overdue
                  </h2>
                  <span className="tag tag-overdue font-mono-tabular">
                    {overdue.length}
                  </span>
                </div>
                {!isOverCap && (
                  <button
                    type="button"
                    onClick={() => setSpreadModalOpen(true)}
                    className="btn btn-ghost btn-xs"
                  >
                    <CalendarClock size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>Spread Overdue</span>
                  </button>
                )}
              </div>

              <div className="surface divide-y divide-[var(--border-subtle)]">
                {overdue.map((problem) => (
                  <RevisionQueueRow
                    key={problem.id}
                    problem={problem}
                    allProblems={problems}
                    today={today}
                    isCursor={cursorId === problem.id}
                    isExpanded={expandedId === problem.id}
                    onFocusRow={() => setCursorId(problem.id)}
                    onToggleExpand={() =>
                      setExpandedId((curr) =>
                        curr === problem.id ? null : problem.id,
                      )
                    }
                    onRate={handleRate}
                    onOpenDetail={onSelectProblem}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Due Today Section */}
          {(scope === 'all' || scope === 'today') && (
            <section aria-labelledby="queue-today-heading">
              <div className="flex items-center gap-2 mb-1.5">
                <h2
                  id="queue-today-heading"
                  className="text-[12px] font-semibold text-[var(--text-secondary)]"
                >
                  Due Today
                </h2>
                <span className="tag font-mono-tabular">{dueToday.length}</span>
              </div>

              {dueToday.length > 0 ? (
                <div className="surface divide-y divide-[var(--border-subtle)]">
                  {dueToday.map((problem) => (
                    <RevisionQueueRow
                      key={problem.id}
                      problem={problem}
                      allProblems={problems}
                      today={today}
                      isCursor={cursorId === problem.id}
                      isExpanded={expandedId === problem.id}
                      onFocusRow={() => setCursorId(problem.id)}
                      onToggleExpand={() =>
                        setExpandedId((curr) =>
                          curr === problem.id ? null : problem.id,
                        )
                      }
                      onRate={handleRate}
                      onOpenDetail={onSelectProblem}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  compact
                  icon={CheckCircle2}
                  title={
                    overdue.length === 0
                      ? 'Queue clear — 0 overdue, 0 due today'
                      : 'No additional revisions due today'
                  }
                  description={
                    upcoming[0]
                      ? `Next scheduled revision: ${formatShortDate(
                          upcoming[0].nextRevisionDate,
                        )} (${
                          upcoming.filter(
                            (p) => p.nextRevisionDate === upcoming[0].nextRevisionDate,
                          ).length
                        } problem${
                          upcoming.filter(
                            (p) => p.nextRevisionDate === upcoming[0].nextRevisionDate,
                          ).length === 1
                            ? ''
                            : 's'
                        }).`
                      : 'Log a new problem above to schedule upcoming revisions.'
                  }
                />
              )}
            </section>
          )}

          {/* Upcoming Section */}
          {(scope === 'all' || scope === 'upcoming') && upcoming.length > 0 && (
            <section aria-labelledby="queue-upcoming-heading">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <h2
                    id="queue-upcoming-heading"
                    className="text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Upcoming
                  </h2>
                  <span className="tag font-mono-tabular">{upcoming.length}</span>
                </div>
                {scope === 'all' && upcoming.length > UPCOMING_DEFAULT_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAllUpcoming((prev) => !prev)}
                    className="btn btn-ghost btn-xs"
                  >
                    {showAllUpcoming
                      ? 'Show fewer'
                      : `Show all ${upcoming.length} upcoming`}
                  </button>
                )}
              </div>

              <div className="surface divide-y divide-[var(--border-subtle)]">
                {visibleUpcoming.map((problem) => (
                  <RevisionQueueRow
                    key={problem.id}
                    problem={problem}
                    allProblems={problems}
                    today={today}
                    isCursor={cursorId === problem.id}
                    isExpanded={expandedId === problem.id}
                    onFocusRow={() => setCursorId(problem.id)}
                    onToggleExpand={() =>
                      setExpandedId((curr) =>
                        curr === problem.id ? null : problem.id,
                      )
                    }
                    onRate={handleRate}
                    onOpenDetail={onSelectProblem}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Empty filtered scope notice */}
          {scope === 'overdue' && overdue.length === 0 && (
            <EmptyState
              compact
              icon={CheckCircle2}
              title="No overdue revisions"
              description="All past-due items are cleared."
              action={{ label: 'Show all sections', onClick: () => setScope('all') }}
            />
          )}
          {scope === 'upcoming' && upcoming.length === 0 && (
            <EmptyState
              compact
              title="No upcoming revisions scheduled"
              description="Log a problem or rate a due revision to populate upcoming dates."
              action={{ label: 'Show all sections', onClick: () => setScope('all') }}
            />
          )}
        </div>
      )}

      {/* Spread Overdue Preview Modal */}
      <SpreadOverdueModal
        open={spreadModalOpen}
        problems={problems}
        today={today}
        dailyCap={settings.dailyRevisionCap}
        busy={spreading}
        onConfirm={handleConfirmSpread}
        onCancel={() => setSpreadModalOpen(false)}
      />
    </div>
  );
}
