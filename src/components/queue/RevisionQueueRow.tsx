import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  ExternalLink,
  History,
  Lightbulb,
  Pencil,
} from 'lucide-react';
import {
  addDays,
  diffDays,
  formatRelativeDue,
  formatShortDate,
  isValidDateString,
} from '../../lib/dateUtils';
import { isGfgProblemUrl } from '../../lib/gfgSearch';
import { suggestNextRevision } from '../../lib/revisionEngine';
import { STRIVER_A2Z_STEPS } from '../../lib/taxonomy';
import { getSafeExternalUrl } from '../../lib/urlSafety';
import type {
  AttemptRecord,
  ProblemRecord,
  RevisionRating,
} from '../../types/models';
import { ConfidenceBadge } from '../shared/ConfidencePicker';
import { DifficultyTag } from '../shared/DifficultyTag';
import { JavaCodeViewer } from '../shared/JavaCodeViewer';
import { RelatedProblemsPicker } from '../shared/RelatedProblemsPicker';

export interface QueueRowRateOverride {
  overrideDays?: number;
  overrideNextDate?: string;
  notes?: string;
  patternTrigger?: string;
}

export interface RevisionQueueRowProps {
  problem: ProblemRecord;
  allProblems: ProblemRecord[];
  today: string;
  isCursor: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onFocusRow: () => void;
  onRate: (
    problem: ProblemRecord,
    rating: RevisionRating,
    override?: QueueRowRateOverride,
  ) => Promise<void>;
  onOpenDetail: (problemId: string) => void;
}

export const RATING_BUTTONS: ReadonlyArray<{
  rating: RevisionRating;
  label: string;
  shortcut: string;
}> = [
  { rating: 'forgot', label: 'Forgot', shortcut: '1' },
  { rating: 'hint', label: 'Hint', shortcut: '2' },
  { rating: 'remembered', label: 'Remembered', shortcut: '3' },
  { rating: 'independent', label: 'Solved', shortcut: '4' },
];

const OVERRIDE_CHIPS = [
  { label: '1d', days: 1 },
  { label: '3d', days: 3 },
  { label: '1w', days: 7 },
  { label: '2w', days: 14 },
  { label: '1m', days: 30 },
] as const;

type OverrideMode =
  | { kind: 'auto' }
  | { kind: 'days'; days: number }
  | { kind: 'date'; date: string };

function getRatingTagClass(rating: RevisionRating): string {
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

function formatRatingLabel(rating: RevisionRating): string {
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

function getStriverShortLabel(striverStep?: string): string | undefined {
  if (!striverStep) return undefined;
  const found = STRIVER_A2Z_STEPS.find(
    (s) => s.label === striverStep || s.id === striverStep || s.shortLabel === striverStep,
  );
  return found ? found.shortLabel : striverStep;
}

function formatAttemptKindLabel(attempt: AttemptRecord): string {
  if (attempt.kind === 'revision' && attempt.rating) {
    return formatRatingLabel(attempt.rating);
  }
  if (attempt.kind === 'initial') return 'Initial';
  return 'Revisit';
}

export function RevisionQueueRow({
  problem,
  allProblems,
  today,
  isCursor,
  isExpanded,
  onToggleExpand,
  onFocusRow,
  onRate,
  onOpenDetail,
}: RevisionQueueRowProps) {
  const [hoveredRating, setHoveredRating] = useState<RevisionRating | null>(null);
  const [busyRating, setBusyRating] = useState<RevisionRating | null>(null);
  const [overrideMode, setOverrideMode] = useState<OverrideMode>({ kind: 'auto' });
  const [quickNote, setQuickNote] = useState('');
  const [quickTrigger, setQuickTrigger] = useState('');

  const codeContainerRef = useRef<HTMLDivElement>(null);
  const noteInputId = useId();
  const triggerInputId = useId();

  // Reset inline pre-rating draft inputs when collapsing or switching problem
  useEffect(() => {
    if (!isExpanded) {
      setOverrideMode({ kind: 'auto' });
      setQuickNote('');
      setQuickTrigger('');
    }
  }, [isExpanded, problem.id]);

  // Support `s` shortcut to reveal/hide Java solution inside the focused expanded row
  useEffect(() => {
    if (!isCursor || !isExpanded) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('dialog[open]')) return;

      if (event.key.toLowerCase() === 's') {
        const container = codeContainerRef.current;
        if (!container) return;
        const toggleBtn = container.querySelector<HTMLButtonElement>(
          'button[aria-expanded], button:not([aria-label*="Copy"])',
        );
        if (toggleBtn) {
          event.preventDefault();
          toggleBtn.click();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCursor, isExpanded]);

  const suggestions = useMemo(() => {
    return {
      forgot: suggestNextRevision(problem.ladderStep, 'forgot', today),
      hint: suggestNextRevision(problem.ladderStep, 'hint', today),
      remembered: suggestNextRevision(problem.ladderStep, 'remembered', today),
      independent: suggestNextRevision(problem.ladderStep, 'independent', today),
    };
  }, [problem.ladderStep, today]);

  const dueDelta = useMemo(
    () => diffDays(today, problem.nextRevisionDate),
    [today, problem.nextRevisionDate],
  );
  const isOverdue = dueDelta < 0;
  const relativeDue = formatRelativeDue(problem.nextRevisionDate, today);

  const striverShort = getStriverShortLabel(problem.striverStep);
  const primaryPattern = problem.patterns[0];
  const extraPatternCount = Math.max(0, problem.patterns.length - 1);

  const orderedAttempts = useMemo(
    () => [...problem.attempts].reverse(),
    [problem.attempts],
  );

  const activePreview = hoveredRating ? suggestions[hoveredRating] : null;
  const safeExternalUrl = useMemo(
    () => getSafeExternalUrl(problem.url),
    [problem.url],
  );
  const validOverrideDate =
    overrideMode.kind === 'date' && isValidDateString(overrideMode.date)
      ? overrideMode.date
      : null;

  const handleRateClick = async (rating: RevisionRating) => {
    if (busyRating) return;
    onFocusRow();
    setBusyRating(rating);
    try {
      const override: QueueRowRateOverride = {};
      if (overrideMode.kind === 'days') {
        override.overrideDays = overrideMode.days;
      } else if (validOverrideDate) {
        override.overrideNextDate = validOverrideDate;
      }
      if (quickNote.trim()) {
        override.notes = quickNote.trim();
      }
      if (quickTrigger.trim()) {
        override.patternTrigger = quickTrigger.trim();
      }
      const hasOverride = Object.keys(override).length > 0;
      await onRate(problem, rating, hasOverride ? override : undefined);
    } finally {
      setBusyRating(null);
    }
  };

  return (
    <div
      data-cursor={isCursor ? 'true' : undefined}
      className="queue-row"
      onClick={onFocusRow}
    >
      {/* Main Row */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 px-3 py-2 min-h-[44px]">
        {/* Left & Center Info */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={`Toggle recall details for ${problem.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onFocusRow();
              onToggleExpand();
            }}
            className="inline-flex items-center justify-center w-6 h-6 -ml-1 rounded-[4px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-active)] transition-colors cursor-pointer shrink-0"
          >
            <ChevronRight
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className={`transition-transform duration-150 ${
                isExpanded ? 'rotate-90 text-[var(--text-primary)]' : ''
              }`}
            />
          </button>

          <span className="font-mono-tabular text-[12px] text-[var(--text-muted)] w-[44px] shrink-0">
            {problem.leetcodeNumber !== undefined
              ? `#${problem.leetcodeNumber}`
              : isGfgProblemUrl(problem.url)
                ? 'GFG'
                : '—'}
          </span>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 flex-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFocusRow();
                onToggleExpand();
              }}
              className="text-[13.5px] font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors text-left truncate max-w-full cursor-pointer"
              title={problem.title}
            >
              {problem.title}
            </button>

            {safeExternalUrl && (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                aria-label={`Open ${problem.title} external link`}
                title="Open problem link"
                className="inline-flex items-center text-[var(--text-muted)] hover:text-[var(--accent-text)] shrink-0"
              >
                <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
              </a>
            )}

            <DifficultyTag difficulty={problem.difficulty} compact />

            {primaryPattern && (
              <span className="tag max-w-[170px] truncate" title={problem.patterns.join(', ')}>
                <span className="truncate">{primaryPattern}</span>
                {extraPatternCount > 0 && (
                  <span className="font-mono-tabular text-[var(--text-muted)]">
                    +{extraPatternCount}
                  </span>
                )}
              </span>
            )}

            <span
              className={
                isOverdue
                  ? 'tag tag-overdue font-mono-tabular'
                  : 'font-mono-tabular text-[11px] text-[var(--text-muted)]'
              }
              title={`Scheduled for ${problem.nextRevisionDate}`}
            >
              {relativeDue}
            </span>
          </div>

          <div className="hidden xl:inline-flex items-center gap-2 shrink-0 text-[11px] font-mono-tabular text-[var(--text-muted)]">
            <ConfidenceBadge level={problem.confidence} compact showDots={false} />
            <span title={`${problem.revisionCount} completed revisions`}>
              R{problem.revisionCount}
            </span>
          </div>
        </div>

        {/* Right: 1-Click Rating Controls + Hover Adaptive Preview */}
        <div
          className="flex flex-col sm:items-end gap-1 shrink-0 pl-0"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="grid grid-cols-2 min-[430px]:grid-cols-4 sm:flex items-center gap-1.5 sm:gap-1">
            {RATING_BUTTONS.map(({ rating, label, shortcut }) => {
              const suggestion = suggestions[rating];
              const tooltip =
                overrideMode.kind === 'days'
                  ? `Rate ${label} → Custom +${overrideMode.days}d (${formatShortDate(
                      addDays(today, overrideMode.days),
                    )})`
                  : validOverrideDate
                    ? `Rate ${label} → Custom ${formatShortDate(validOverrideDate)}`
                    : `Rate ${label} [${shortcut}] → Next ${formatShortDate(
                        suggestion.suggestedDate,
                      )} (+${suggestion.suggestedDays}d)`;

              return (
                <button
                  key={rating}
                  type="button"
                  data-rating={rating}
                  disabled={busyRating !== null}
                  title={tooltip}
                  aria-label={`${label} (${problem.title}) — next revision ${formatShortDate(
                    suggestion.suggestedDate,
                  )}`}
                  onMouseEnter={() => setHoveredRating(rating)}
                  onMouseLeave={() =>
                    setHoveredRating((curr) => (curr === rating ? null : curr))
                  }
                  onFocus={() => setHoveredRating(rating)}
                  onBlur={() =>
                    setHoveredRating((curr) => (curr === rating ? null : curr))
                  }
                  onClick={() => void handleRateClick(rating)}
                  className="btn-rating"
                >
                  <span>{busyRating === rating ? '…' : label}</span>
                </button>
              );
            })}
          </div>

          {/* Subtle non-shifting hover/focus adaptive next-date hint */}
          {activePreview && (
            <span
              role="status"
              className="hidden sm:inline font-mono-tabular text-[11px] text-[var(--text-muted)] leading-none"
            >
              {overrideMode.kind === 'days'
                ? `Override → ${formatShortDate(addDays(today, overrideMode.days))} (+${overrideMode.days}d)`
                : validOverrideDate
                  ? `Override → ${formatShortDate(validOverrideDate)}`
                  : `Next → ${formatShortDate(activePreview.suggestedDate)} (+${activePreview.suggestedDays}d)`}
            </span>
          )}
        </div>
      </div>

      {/* Expanded Recall Panel */}
      {isExpanded && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-[var(--bg-elevated)] border-t border-[var(--border-subtle)] px-3 py-3.5 sm:pl-[46px] sm:pr-4 flex flex-col gap-3.5"
        >
          {/* Metadata Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <ConfidenceBadge level={problem.confidence} />
              <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                · {problem.revisionCount} rev · {problem.attempts.length} att · solved{' '}
                {formatShortDate(problem.dateSolved)}
              </span>
              {striverShort && (
                <span className="tag tag-accent" title={problem.striverStep}>
                  {striverShort}
                </span>
              )}
              {problem.topics.map((topic) => (
                <span key={topic} className="tag">
                  {topic}
                </span>
              ))}
              {problem.customTags.map((tag) => (
                <span key={tag} className="tag font-mono text-[var(--text-muted)]">
                  #{tag}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onOpenDetail(problem.id)}
              className="btn btn-xs shrink-0"
            >
              <Pencil size={11} strokeWidth={1.75} aria-hidden="true" />
              <span>Edit in Library</span>
            </button>
          </div>

          {/* 2-Column Recall Body */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-4">
            {/* Left Column: Trigger, Notes, Related, Pre-rating Override, History */}
            <div className="flex flex-col gap-3 min-w-0">
              {/* Pattern Trigger Callout */}
              <div className="surface px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  <Lightbulb
                    size={12}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="text-[var(--sem-amber-text)]"
                  />
                  <span>Pattern trigger / why I got stuck</span>
                </div>
                {problem.patternTrigger ? (
                  <p className="text-[13px] leading-[1.5] text-[var(--text-primary)] prose-measure">
                    {problem.patternTrigger}
                  </p>
                ) : (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    No pattern trigger saved yet — add one below or edit in Library.
                  </p>
                )}
              </div>

              {/* Personal Notes */}
              {problem.notes.trim() && (
                <div>
                  <h3 className="text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    Personal notes
                  </h3>
                  <p className="text-[13px] leading-[1.55] text-[var(--text-secondary)] whitespace-pre-wrap prose-measure">
                    {problem.notes}
                  </p>
                </div>
              )}

              {/* Related Problems */}
              {problem.relatedProblemIds.length > 0 && (
                <div>
                  <h3 className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                    Related problems
                  </h3>
                  <RelatedProblemsPicker
                    problems={allProblems}
                    selectedIds={problem.relatedProblemIds}
                    readOnly
                    onSelectProblem={onOpenDetail}
                  />
                </div>
              )}

              {/* Inline Override & Quick Note Before Rating */}
              <div className="surface px-3 py-2.5 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Optional override &amp; note for next rating
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={overrideMode.kind === 'auto'}
                      onClick={() => setOverrideMode({ kind: 'auto' })}
                      className={`btn btn-xs ${
                        overrideMode.kind === 'auto'
                          ? '!bg-[var(--accent-subtle)] !border-[var(--accent-border)] !text-[var(--accent-text)]'
                          : '!bg-[var(--bg-input)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Auto
                    </button>
                    {OVERRIDE_CHIPS.map((chip) => {
                      const active =
                        overrideMode.kind === 'days' && overrideMode.days === chip.days;
                      return (
                        <button
                          key={chip.label}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setOverrideMode({ kind: 'days', days: chip.days })
                          }
                          className={`btn btn-xs font-mono-tabular ${
                            active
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
                      aria-pressed={overrideMode.kind === 'date'}
                      onClick={() =>
                        setOverrideMode((prev) =>
                          prev.kind === 'date'
                            ? { kind: 'auto' }
                            : { kind: 'date', date: addDays(today, 3) },
                        )
                      }
                      className={`btn btn-xs ${
                        overrideMode.kind === 'date'
                          ? '!bg-[var(--accent-subtle)] !border-[var(--accent-border)] !text-[var(--accent-text)]'
                          : '!bg-[var(--bg-input)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Custom
                    </button>
                    {overrideMode.kind === 'date' && (
                      <input
                        type="date"
                        aria-label="Override next revision date"
                        value={overrideMode.date}
                        min={today}
                        onChange={(e) =>
                          setOverrideMode({ kind: 'date', date: e.target.value })
                        }
                        className="field-control field-control-sm !w-[130px] !min-h-[24px] font-mono-tabular"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <div>
                    <label htmlFor={noteInputId} className="visually-hidden">
                      Append quick note to revision
                    </label>
                    <input
                      id={noteInputId}
                      type="text"
                      value={quickNote}
                      onChange={(e) => setQuickNote(e.target.value)}
                      placeholder="Attempt note (saved to history)…"
                      className="field-control field-control-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor={triggerInputId} className="visually-hidden">
                      Update pattern trigger before rating
                    </label>
                    <input
                      id={triggerInputId}
                      type="text"
                      value={quickTrigger}
                      onChange={(e) => setQuickTrigger(e.target.value)}
                      placeholder="Update pattern trigger (optional)…"
                      className="field-control field-control-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Full Revision History */}
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                  <History size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span>Revision history ({orderedAttempts.length})</span>
                </div>
                <div className="max-h-[168px] overflow-y-auto scroll-thin rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                  {orderedAttempts.map((attempt) => (
                    <div
                      key={attempt.id}
                      className="px-2.5 py-1.5 text-[12px] flex flex-col gap-0.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                            {formatShortDate(attempt.date)}
                          </span>
                          <span
                            className={`tag !h-[18px] ${
                              attempt.rating ? getRatingTagClass(attempt.rating) : ''
                            }`}
                          >
                            {formatAttemptKindLabel(attempt)}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {attempt.solveMode === 'hint' ? 'Hint' : 'Independent'}
                          </span>
                          {attempt.timeTakenMinutes !== undefined && (
                            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                              · {attempt.timeTakenMinutes}m
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                          <span>C{attempt.confidence}</span>
                          {attempt.intervalDaysChosen !== undefined && (
                            <span>→ +{attempt.intervalDaysChosen}d</span>
                          )}
                        </div>
                      </div>
                      {attempt.notes && (
                        <p className="text-[11px] text-[var(--text-secondary)] leading-[1.4] truncate">
                          {attempt.notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Active-Recall Java Solution */}
            <div ref={codeContainerRef} className="min-w-0">
              <JavaCodeViewer
                code={problem.javaSolution}
                timeComplexity={problem.timeComplexity}
                spaceComplexity={problem.spaceComplexity}
                defaultHidden={true}
                compact={true}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
