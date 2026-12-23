import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ExternalLink,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ConfidenceLevel, Difficulty, ProblemRecord } from '../../types/models';
import { diffDays, formatRelativeDue, formatShortDate, parseDateParts } from '../../lib/dateUtils';
import {
  DSA_PATTERNS,
  DSA_TOPICS,
  STRIVER_A2Z_STEPS,
} from '../../lib/taxonomy';
import { isGfgProblemUrl } from '../../lib/gfgSearch';
import { getSafeExternalUrl } from '../../lib/urlSafety';
import { CONFIDENCE_LABELS, ConfidenceBadge } from '../shared/ConfidencePicker';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { DifficultyTag } from '../shared/DifficultyTag';
import { EmptyState } from '../shared/EmptyState';

export type LibraryFilterPreset = {
  topic?: string;
  pattern?: string;
  status?: 'all' | 'overdue' | 'due-today' | 'upcoming';
};

export interface ProblemLibraryViewProps {
  problems: ProblemRecord[];
  today: string;
  initialFilter?: LibraryFilterPreset | null;
  onConsumeInitialFilter?: () => void;
  onSelectProblem: (problemId: string) => void;
  onDeleteProblem: (problemId: string) => Promise<void>;
  onQuickRevisit: (problemId: string) => void;
  onFocusQuickLog: () => void;
}

type RevisionStatusFilter = 'all' | 'overdue' | 'due-today' | 'upcoming';

type SortKey =
  | 'leetcodeNumber'
  | 'title'
  | 'difficulty'
  | 'confidence'
  | 'attempts'
  | 'dateSolved'
  | 'nextRevisionDate';

type SortDirection = 'asc' | 'desc';

const DIFFICULTY_RANK: Record<Difficulty, number> = {
  Easy: 1,
  Medium: 2,
  Hard: 3,
};

const DEFAULT_SORT_DIR: Record<SortKey, SortDirection> = {
  leetcodeNumber: 'asc',
  title: 'asc',
  difficulty: 'asc',
  confidence: 'desc',
  attempts: 'desc',
  dateSolved: 'desc',
  nextRevisionDate: 'asc',
};

const STRIVER_SHORT_BY_LABEL = new Map<string, string>(
  STRIVER_A2Z_STEPS.map((step) => [step.label, step.shortLabel]),
);

function getStriverShortBadge(striverStep?: string): string | null {
  if (!striverStep) return null;
  const matched = STRIVER_SHORT_BY_LABEL.get(striverStep);
  if (matched) {
    // e.g. "S3 · Arrays" -> "S3"
    const prefix = matched.split('·')[0]?.trim();
    return prefix || matched;
  }
  const stepNum = striverStep.match(/step\s*(\d+)/i);
  if (stepNum) return `S${stepNum[1]}`;
  return striverStep.slice(0, 12);
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function matchesSearchQuery(problem: ProblemRecord, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;

  const numClean = normalizedQuery.replace(/^(?:lc\s*[:#]?\s*|#)/, '');
  if (
    problem.leetcodeNumber !== undefined &&
    numClean.length > 0 &&
    /^\d+$/.test(numClean) &&
    String(problem.leetcodeNumber).includes(numClean)
  ) {
    return true;
  }

  if (problem.title.toLowerCase().includes(normalizedQuery)) return true;
  if (problem.patternTrigger.toLowerCase().includes(normalizedQuery)) return true;
  if (problem.notes.toLowerCase().includes(normalizedQuery)) return true;
  if (problem.customTags.some((t) => t.toLowerCase().includes(normalizedQuery))) return true;
  if (problem.topics.some((t) => t.toLowerCase().includes(normalizedQuery))) return true;
  if (problem.patterns.some((p) => p.toLowerCase().includes(normalizedQuery))) return true;

  if (problem.striverStep) {
    if (problem.striverStep.toLowerCase().includes(normalizedQuery)) return true;
    const shortLabel = STRIVER_SHORT_BY_LABEL.get(problem.striverStep);
    if (shortLabel && shortLabel.toLowerCase().includes(normalizedQuery)) return true;
  }

  return false;
}

function getRevisionStatus(nextRevisionDate: string, today: string): Exclude<RevisionStatusFilter, 'all'> {
  const delta = diffDays(today, nextRevisionDate);
  if (delta < 0) return 'overdue';
  if (delta === 0) return 'due-today';
  return 'upcoming';
}

export function ProblemLibraryView({
  problems,
  today,
  initialFilter,
  onConsumeInitialFilter,
  onSelectProblem,
  onDeleteProblem,
  onQuickRevisit,
  onFocusQuickLog,
}: ProblemLibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [topicFilter, setTopicFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<'' | Difficulty>('');
  const [patternFilter, setPatternFilter] = useState('');
  const [confidenceFilter, setConfidenceFilter] = useState<'' | `${ConfidenceLevel}`>('');
  const [statusFilter, setStatusFilter] = useState<RevisionStatusFilter>('all');
  const [striverFilter, setStriverFilter] = useState(''); // '' | '__any__' | step.label
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [sortKey, setSortKey] = useState<SortKey>('dateSolved');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const [pendingDelete, setPendingDelete] = useState<ProblemRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const referenceYear = useMemo(() => parseDateParts(today).year, [today]);

  // Apply external filter preset (e.g. from Dashboard Weak Patterns / Topic Progress click)
  useEffect(() => {
    if (!initialFilter) return;
    setSearchQuery('');
    setTopicFilter(initialFilter.topic ?? '');
    setDifficultyFilter('');
    setPatternFilter(initialFilter.pattern ?? '');
    setConfidenceFilter('');
    setStatusFilter(initialFilter.status ?? 'all');
    setStriverFilter('');
    setDateFrom('');
    setDateTo('');
    onConsumeInitialFilter?.();
  }, [initialFilter, onConsumeInitialFilter]);

  // `/` shortcut focuses Library search input (honoring input & open-dialog guard)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableElement(event.target)) return;
      if (document.querySelector('dialog[open]') !== null) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Build dropdown options combining standard taxonomy + any custom user entries
  const topicOptions = useMemo(() => {
    const set = new Set<string>(DSA_TOPICS);
    for (const p of problems) {
      for (const t of p.topics) {
        const trimmed = t.trim();
        if (trimmed) set.add(trimmed);
      }
    }
    return Array.from(set);
  }, [problems]);

  const patternOptions = useMemo(() => {
    const set = new Set<string>(DSA_PATTERNS.map((p) => p.label));
    for (const p of problems) {
      for (const pat of p.patterns) {
        const trimmed = pat.trim();
        if (trimmed) set.add(trimmed);
      }
    }
    return Array.from(set);
  }, [problems]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      topicFilter ||
      difficultyFilter ||
      patternFilter ||
      confidenceFilter ||
      statusFilter !== 'all' ||
      striverFilter ||
      dateFrom ||
      dateTo,
  );

  const clearAllFilters = () => {
    setSearchQuery('');
    setTopicFilter('');
    setDifficultyFilter('');
    setPatternFilter('');
    setConfidenceFilter('');
    setStatusFilter('all');
    setStriverFilter('');
    setDateFrom('');
    setDateTo('');
  };

  const handleToggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(DEFAULT_SORT_DIR[key]);
    }
  };

  const filteredAndSorted = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const confidenceNum = confidenceFilter ? Number(confidenceFilter) : null;

    const filtered = problems.filter((problem) => {
      if (!matchesSearchQuery(problem, normalizedQuery)) return false;
      if (topicFilter && !problem.topics.includes(topicFilter)) return false;
      if (difficultyFilter && problem.difficulty !== difficultyFilter) return false;
      if (patternFilter && !problem.patterns.includes(patternFilter)) return false;
      if (confidenceNum !== null && problem.confidence !== confidenceNum) return false;

      if (statusFilter !== 'all') {
        const status = getRevisionStatus(problem.nextRevisionDate, today);
        if (status !== statusFilter) return false;
      }

      if (striverFilter === '__any__') {
        if (!problem.striverStep) return false;
      } else if (striverFilter) {
        const expectedShort = STRIVER_SHORT_BY_LABEL.get(striverFilter);
        if (
          problem.striverStep !== striverFilter &&
          (!expectedShort || problem.striverStep !== expectedShort)
        ) {
          return false;
        }
      }

      if (dateFrom && problem.dateSolved < dateFrom) return false;
      if (dateTo && problem.dateSolved > dateTo) return false;

      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'leetcodeNumber': {
          const aHas = a.leetcodeNumber !== undefined;
          const bHas = b.leetcodeNumber !== undefined;
          if (!aHas && !bHas) return a.title.localeCompare(b.title);
          if (!aHas) return 1;
          if (!bHas) return -1;
          cmp = (a.leetcodeNumber ?? 0) - (b.leetcodeNumber ?? 0);
          break;
        }
        case 'title':
          cmp = a.title.localeCompare(b.title);
          break;
        case 'difficulty':
          cmp = DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty];
          break;
        case 'confidence':
          cmp = a.confidence - b.confidence;
          break;
        case 'attempts':
          cmp = a.attempts.length - b.attempts.length;
          break;
        case 'dateSolved':
          cmp = a.dateSolved.localeCompare(b.dateSolved);
          break;
        case 'nextRevisionDate':
          cmp = a.nextRevisionDate.localeCompare(b.nextRevisionDate);
          break;
      }

      if (cmp !== 0) return cmp * dir;
      return a.title.localeCompare(b.title);
    });
  }, [
    problems,
    searchQuery,
    topicFilter,
    difficultyFilter,
    patternFilter,
    confidenceFilter,
    statusFilter,
    striverFilter,
    dateFrom,
    dateTo,
    sortKey,
    sortDir,
    today,
  ]);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (topicFilter) {
      chips.push({
        key: 'topic',
        label: `Topic: ${topicFilter}`,
        clear: () => setTopicFilter(''),
      });
    }
    if (difficultyFilter) {
      chips.push({
        key: 'difficulty',
        label: `Diff: ${difficultyFilter}`,
        clear: () => setDifficultyFilter(''),
      });
    }
    if (patternFilter) {
      chips.push({
        key: 'pattern',
        label: `Pattern: ${patternFilter}`,
        clear: () => setPatternFilter(''),
      });
    }
    if (confidenceFilter) {
      chips.push({
        key: 'confidence',
        label: `Conf: ${confidenceFilter}/5`,
        clear: () => setConfidenceFilter(''),
      });
    }
    if (statusFilter !== 'all') {
      const statusLabel =
        statusFilter === 'overdue'
          ? 'Overdue'
          : statusFilter === 'due-today'
            ? 'Due Today'
            : 'Upcoming';
      chips.push({
        key: 'status',
        label: `Status: ${statusLabel}`,
        clear: () => setStatusFilter('all'),
      });
    }
    if (striverFilter) {
      const label =
        striverFilter === '__any__'
          ? 'Striver A2Z: Any'
          : `Striver: ${STRIVER_SHORT_BY_LABEL.get(striverFilter) ?? striverFilter}`;
      chips.push({
        key: 'striver',
        label,
        clear: () => setStriverFilter(''),
      });
    }
    if (dateFrom || dateTo) {
      chips.push({
        key: 'dateRange',
        label: `Solved: ${dateFrom || '…'} → ${dateTo || '…'}`,
        clear: () => {
          setDateFrom('');
          setDateTo('');
        },
      });
    }
    return chips;
  }, [
    topicFilter,
    difficultyFilter,
    patternFilter,
    confidenceFilter,
    statusFilter,
    striverFilter,
    dateFrom,
    dateTo,
  ]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDeleteProblem(pendingDelete.id);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return (
        <ArrowUpDown
          size={11}
          strokeWidth={1.75}
          aria-hidden="true"
          className="text-[var(--text-muted)] opacity-60"
        />
      );
    }
    return sortDir === 'asc' ? (
      <ArrowUp size={11} strokeWidth={2} aria-hidden="true" className="text-[var(--accent-text)]" />
    ) : (
      <ArrowDown size={11} strokeWidth={2} aria-hidden="true" className="text-[var(--accent-text)]" />
    );
  };

  const getAriaSort = (key: SortKey): 'ascending' | 'descending' | 'none' => {
    if (sortKey !== key) return 'none';
    return sortDir === 'asc' ? 'ascending' : 'descending';
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            Library
          </h1>
          <span className="font-mono-tabular text-[12px] text-[var(--text-muted)]">
            Showing {filteredAndSorted.length} of {problems.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasActiveFilters ? (
            <button type="button" onClick={clearAllFilters} className="btn btn-ghost btn-sm">
              Clear filters
            </button>
          ) : null}
          <button type="button" onClick={onFocusQuickLog} className="btn btn-primary btn-sm">
            <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Log Problem</span>
          </button>
        </div>
      </div>

      {/* Search & Multi-Filter Bar */}
      <section aria-label="Search and filter problems" className="surface p-2.5 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px]">
            <label htmlFor="library-search-input" className="visually-hidden">
              Search problems by title, LeetCode number, notes, pattern trigger, tags, or Striver step
            </label>
            <Search
              size={13}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              ref={searchInputRef}
              id="library-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search #number, title, trigger, notes, tags, Striver…"
              className="field-control field-control-sm !pl-7 !pr-7"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={12} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : (
              <kbd
                className="kbd pointer-events-none hidden sm:inline-flex absolute right-2 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              >
                /
              </kbd>
            )}
          </div>

          {/* Topic Select */}
          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="field-control field-control-sm !w-auto min-w-[126px] max-w-[175px]"
          >
            <option value="">All Topics</option>
            {topicOptions.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>

          {/* Difficulty Select */}
          <select
            aria-label="Filter by difficulty"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value as '' | Difficulty)}
            className="field-control field-control-sm !w-auto min-w-[104px]"
          >
            <option value="">All Diff</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>

          {/* Pattern Select */}
          <select
            aria-label="Filter by pattern"
            value={patternFilter}
            onChange={(e) => setPatternFilter(e.target.value)}
            className="field-control field-control-sm !w-auto min-w-[138px] max-w-[190px]"
          >
            <option value="">All Patterns</option>
            {patternOptions.map((pattern) => (
              <option key={pattern} value={pattern}>
                {pattern}
              </option>
            ))}
          </select>

          {/* Confidence Select */}
          <select
            aria-label="Filter by confidence"
            value={confidenceFilter}
            onChange={(e) =>
              setConfidenceFilter(e.target.value as '' | `${ConfidenceLevel}`)
            }
            className="field-control field-control-sm !w-auto min-w-[110px]"
          >
            <option value="">All Conf</option>
            {([1, 2, 3, 4, 5] as const).map((level) => (
              <option key={level} value={String(level)}>
                C{level} · {CONFIDENCE_LABELS[level]}
              </option>
            ))}
          </select>

          {/* Revision Status Select */}
          <select
            aria-label="Filter by revision status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as RevisionStatusFilter)}
            className="field-control field-control-sm !w-auto min-w-[116px]"
          >
            <option value="all">All Status</option>
            <option value="overdue">Overdue</option>
            <option value="due-today">Due Today</option>
            <option value="upcoming">Upcoming</option>
          </select>

          {/* Striver A2Z Select */}
          <select
            aria-label="Filter by Striver A2Z step"
            value={striverFilter}
            onChange={(e) => setStriverFilter(e.target.value)}
            className="field-control field-control-sm !w-auto min-w-[132px] max-w-[175px]"
          >
            <option value="">Striver A2Z</option>
            <option value="__any__">Any Striver Step</option>
            {STRIVER_A2Z_STEPS.map((step) => (
              <option key={step.id} value={step.label}>
                {step.shortLabel}
              </option>
            ))}
          </select>

          {/* Solved Date Range */}
          <div className="inline-flex items-center gap-1.5">
            <label htmlFor="library-date-from" className="text-[11px] text-[var(--text-muted)] shrink-0">
              From
            </label>
            <input
              id="library-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Date solved from"
              className="field-control field-control-sm font-mono-tabular !w-[132px]"
            />
            <label htmlFor="library-date-to" className="text-[11px] text-[var(--text-muted)] shrink-0">
              To
            </label>
            <input
              id="library-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Date solved to"
              className="field-control field-control-sm font-mono-tabular !w-[132px]"
            />
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeChips.length > 0 ? (
          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5">
            {activeChips.map((chip) => (
              <span key={chip.key} className="tag tag-accent">
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.clear}
                  aria-label={`Remove ${chip.label} filter`}
                  className="text-[var(--accent-text)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X size={10} strokeWidth={2} aria-hidden="true" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={clearAllFilters}
              className="btn btn-ghost btn-xs ml-1"
            >
              Clear all
            </button>
          </div>
        ) : null}
      </section>

      {/* Main Content: Empty State OR Responsive Table / Mobile List */}
      {problems.length === 0 ? (
        <EmptyState
          title="No problems logged yet"
          description="Use the Quick-Log bar in Queue to record your first LeetCode or Striver A2Z problem."
          action={{
            label: 'Log a problem',
            onClick: onFocusQuickLog,
            variant: 'primary',
          }}
        />
      ) : filteredAndSorted.length === 0 ? (
        <EmptyState
          title="No problems match the current filters"
          description="Try removing one or more filters or broadening your search terms."
          action={{
            label: 'Clear filters',
            onClick: clearAllFilters,
          }}
        />
      ) : (
        <>
          {/* Desktop / Tablet Dense Sortable Table */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Problem library table"
            className="table-wrapper hidden sm:block"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col" aria-sort={getAriaSort('leetcodeNumber')} className="w-[58px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('leetcodeNumber')}
                      className="inline-flex items-center gap-1 uppercase tracking-[0.04em] cursor-pointer hover:text-[var(--text-primary)]"
                    >
                      <span>#</span>
                      {renderSortIcon('leetcodeNumber')}
                    </button>
                  </th>
                  <th scope="col" aria-sort={getAriaSort('title')} className="min-w-[230px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('title')}
                      className="inline-flex items-center gap-1 uppercase tracking-[0.04em] cursor-pointer hover:text-[var(--text-primary)]"
                    >
                      <span>Problem</span>
                      {renderSortIcon('title')}
                    </button>
                  </th>
                  <th scope="col" aria-sort={getAriaSort('difficulty')} className="w-[74px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('difficulty')}
                      className="inline-flex items-center gap-1 uppercase tracking-[0.04em] cursor-pointer hover:text-[var(--text-primary)]"
                    >
                      <span>Diff</span>
                      {renderSortIcon('difficulty')}
                    </button>
                  </th>
                  <th scope="col" className="min-w-[170px]">
                    Topics / Patterns
                  </th>
                  <th scope="col" aria-sort={getAriaSort('confidence')} className="w-[88px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('confidence')}
                      className="inline-flex items-center gap-1 uppercase tracking-[0.04em] cursor-pointer hover:text-[var(--text-primary)]"
                    >
                      <span>Conf</span>
                      {renderSortIcon('confidence')}
                    </button>
                  </th>
                  <th scope="col" aria-sort={getAriaSort('attempts')} className="w-[78px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('attempts')}
                      className="inline-flex items-center gap-1 uppercase tracking-[0.04em] cursor-pointer hover:text-[var(--text-primary)]"
                    >
                      <span>Attempts</span>
                      {renderSortIcon('attempts')}
                    </button>
                  </th>
                  <th scope="col" aria-sort={getAriaSort('dateSolved')} className="w-[86px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('dateSolved')}
                      className="inline-flex items-center gap-1 uppercase tracking-[0.04em] cursor-pointer hover:text-[var(--text-primary)]"
                    >
                      <span>Solved</span>
                      {renderSortIcon('dateSolved')}
                    </button>
                  </th>
                  <th scope="col" aria-sort={getAriaSort('nextRevisionDate')} className="w-[126px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('nextRevisionDate')}
                      className="inline-flex items-center gap-1 uppercase tracking-[0.04em] cursor-pointer hover:text-[var(--text-primary)]"
                    >
                      <span>Next Rev</span>
                      {renderSortIcon('nextRevisionDate')}
                    </button>
                  </th>
                  <th scope="col" className="w-[102px] !text-right">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {filteredAndSorted.map((problem) => {
                  const safeUrl = getSafeExternalUrl(problem.url);
                  const striverBadge = getStriverShortBadge(problem.striverStep);
                  const dueDelta = diffDays(today, problem.nextRevisionDate);
                  const isOverdue = dueDelta < 0;
                  const isDueToday = dueDelta === 0;
                  const relativeDue = formatRelativeDue(problem.nextRevisionDate, today);

                  const shownTopics = problem.topics.slice(0, 1);
                  const shownPatterns = problem.patterns.slice(0, 1);
                  const hiddenTaxonomyCount =
                    Math.max(0, problem.topics.length - shownTopics.length) +
                    Math.max(0, problem.patterns.length - shownPatterns.length);

                  return (
                    <tr
                      key={problem.id}
                      onClick={(e) => {
                        const target = e.target as HTMLElement;
                        if (target.closest('button, a')) return;
                        onSelectProblem(problem.id);
                      }}
                      className="group cursor-pointer"
                    >
                      {/* # */}
                      <td className="font-mono-tabular text-[12px] text-[var(--text-muted)]">
                        {problem.leetcodeNumber !== undefined
                          ? `#${problem.leetcodeNumber}`
                          : isGfgProblemUrl(problem.url)
                            ? 'GFG'
                            : '—'}
                      </td>

                      {/* Problem */}
                      <td>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectProblem(problem.id)}
                            className="text-[13px] font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] text-left truncate max-w-[320px] cursor-pointer"
                          >
                            {problem.title}
                          </button>
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${problem.title} on LeetCode`}
                              title="Open problem link"
                              className="inline-flex items-center p-0.5 text-[var(--text-muted)] hover:text-[var(--accent-text)] shrink-0"
                            >
                              <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                            </a>
                          ) : null}
                          {striverBadge ? (
                            <span
                              className="tag font-mono-tabular shrink-0"
                              title={problem.striverStep}
                            >
                              {striverBadge}
                            </span>
                          ) : null}
                        </div>
                        {problem.patternTrigger ? (
                          <div
                            className="mt-0.5 text-[11px] text-[var(--text-muted)] truncate max-w-[380px]"
                            title={problem.patternTrigger}
                          >
                            {problem.patternTrigger}
                          </div>
                        ) : null}
                      </td>

                      {/* Diff */}
                      <td>
                        <DifficultyTag difficulty={problem.difficulty} compact />
                      </td>

                      {/* Topics / Patterns */}
                      <td>
                        <div className="flex flex-wrap items-center gap-1">
                          {shownTopics.map((topic) => (
                            <span key={`t-${topic}`} className="tag max-w-[120px] truncate" title={topic}>
                              {topic}
                            </span>
                          ))}
                          {shownPatterns.map((pattern) => (
                            <span
                              key={`p-${pattern}`}
                              className="tag tag-accent max-w-[150px] truncate"
                              title={pattern}
                            >
                              {pattern}
                            </span>
                          ))}
                          {hiddenTaxonomyCount > 0 ? (
                            <span
                              className="tag font-mono-tabular"
                              title={[...problem.topics, ...problem.patterns].join(', ')}
                            >
                              +{hiddenTaxonomyCount}
                            </span>
                          ) : null}
                          {problem.topics.length === 0 && problem.patterns.length === 0 ? (
                            <span className="text-[11px] text-[var(--text-muted)]">—</span>
                          ) : null}
                        </div>
                      </td>

                      {/* Conf */}
                      <td>
                        <ConfidenceBadge level={problem.confidence} showDots />
                      </td>

                      {/* Attempts */}
                      <td>
                        {problem.attempts.length > 1 ? (
                          <span
                            className="tag tag-accent font-mono-tabular"
                            title={`${problem.attempts.length} logged attempts (${problem.revisionCount} revisions)`}
                          >
                            {problem.attempts.length}×
                          </span>
                        ) : (
                          <span
                            className="font-mono-tabular text-[12px] text-[var(--text-muted)]"
                            title="1 logged attempt"
                          >
                            {problem.attempts.length}×
                          </span>
                        )}
                      </td>

                      {/* Solved */}
                      <td className="font-mono-tabular text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
                        {formatShortDate(problem.dateSolved, { referenceYear })}
                      </td>

                      {/* Next Rev */}
                      <td className="whitespace-nowrap">
                        <div className="flex flex-col leading-[1.3]">
                          <span
                            className={`font-mono-tabular text-[12px] ${
                              isOverdue
                                ? 'text-[var(--sem-red-text)] font-medium'
                                : isDueToday
                                  ? 'text-[var(--accent-text)] font-medium'
                                  : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {isOverdue
                              ? relativeDue
                              : isDueToday
                                ? 'Today'
                                : formatShortDate(problem.nextRevisionDate, { referenceYear })}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                            {isOverdue
                              ? formatShortDate(problem.nextRevisionDate, { referenceYear })
                              : isDueToday
                                ? formatShortDate(problem.nextRevisionDate, { referenceYear })
                                : relativeDue}
                          </span>
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="text-right">
                        <div className="inline-flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            onClick={() => onQuickRevisit(problem.id)}
                            aria-label={`Log revisit for ${problem.title}`}
                            title="Log revisit"
                            className="btn btn-ghost btn-xs !px-1.5"
                          >
                            <RotateCw size={13} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectProblem(problem.id)}
                            aria-label={`Open and edit ${problem.title}`}
                            title="Open / Edit"
                            className="btn btn-ghost btn-xs !px-1.5"
                          >
                            <Pencil size={13} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(problem)}
                            aria-label={`Delete ${problem.title}`}
                            title="Delete"
                            className="btn btn-ghost btn-xs !px-1.5 hover:!text-[var(--sem-red-text)]"
                          >
                            <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact Stacked List (< 640px) */}
          <div className="surface sm:hidden divide-y divide-[var(--border-subtle)]">
            {filteredAndSorted.map((problem) => {
              const dueDelta = diffDays(today, problem.nextRevisionDate);
              const isOverdue = dueDelta < 0;
              const isDueToday = dueDelta === 0;

              return (
                <div
                  key={problem.id}
                  onClick={(e) => {
                    const target = e.target as HTMLElement;
                    if (target.closest('button, a')) return;
                    onSelectProblem(problem.id);
                  }}
                  className="px-3 py-2.5 flex flex-col gap-1.5 cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectProblem(problem.id)}
                      className="flex items-baseline gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {problem.leetcodeNumber !== undefined ? (
                        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                          #{problem.leetcodeNumber}
                        </span>
                      ) : isGfgProblemUrl(problem.url) ? (
                        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                          GFG
                        </span>
                      ) : null}
                      <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                        {problem.title}
                      </span>
                    </button>
                    <DifficultyTag difficulty={problem.difficulty} compact className="shrink-0" />
                  </div>

                  {problem.patternTrigger ? (
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {problem.patternTrigger}
                    </p>
                  ) : null}

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {problem.patterns[0] ? (
                        <span className="tag tag-accent max-w-[140px] truncate">
                          {problem.patterns[0]}
                        </span>
                      ) : problem.topics[0] ? (
                        <span className="tag max-w-[120px] truncate">{problem.topics[0]}</span>
                      ) : null}
                      <ConfidenceBadge level={problem.confidence} showDots={false} compact />
                      {problem.attempts.length > 1 ? (
                        <span className="tag tag-accent font-mono-tabular">
                          {problem.attempts.length}×
                        </span>
                      ) : null}
                      <span
                        className={`font-mono-tabular text-[11px] ${
                          isOverdue
                            ? 'text-[var(--sem-red-text)]'
                            : isDueToday
                              ? 'text-[var(--accent-text)]'
                              : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {isOverdue
                          ? formatRelativeDue(problem.nextRevisionDate, today)
                          : isDueToday
                            ? 'Due today'
                            : formatShortDate(problem.nextRevisionDate, { referenceYear })}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onQuickRevisit(problem.id)}
                        aria-label={`Log revisit for ${problem.title}`}
                        className="btn btn-ghost btn-xs !px-1.5"
                      >
                        <RotateCw size={13} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(problem)}
                        aria-label={`Delete ${problem.title}`}
                        className="btn btn-ghost btn-xs !px-1.5 hover:!text-[var(--sem-red-text)]"
                      >
                        <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete problem"
        variant="danger"
        confirmLabel="Delete"
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        description={
          pendingDelete ? (
            <span>
              Delete{' '}
              <strong className="text-[var(--text-primary)] font-medium">
                {pendingDelete.leetcodeNumber !== undefined
                  ? `#${pendingDelete.leetcodeNumber} ${pendingDelete.title}`
                  : pendingDelete.title}
              </strong>{' '}
              and its{' '}
              <span className="font-mono-tabular">
                {pendingDelete.attempts.length}{' '}
                {pendingDelete.attempts.length === 1 ? 'attempt' : 'attempts'}
              </span>
              ? This also removes links from any related problems and cannot be undone.
            </span>
          ) : (
            ''
          )
        }
      />
    </div>
  );
}
