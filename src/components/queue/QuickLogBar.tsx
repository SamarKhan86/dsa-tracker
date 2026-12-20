import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { matchDuplicateProblem } from '../../db/database';
import type { UseLeetCodeIndexResult } from '../../hooks/useLeetCodeIndex';
import { useStopwatch } from '../../hooks/useStopwatch';
import type {
  LogProblemInput,
  LogProblemResult,
} from '../../hooks/useTrackerStore';
import { addDays, formatShortDate, isValidDateString } from '../../lib/dateUtils';
import {
  buildLeetCodeUrl,
  type LeetCodeProblemMeta,
} from '../../lib/leetcodeSearch';
import { suggestInitialInterval } from '../../lib/revisionEngine';
import {
  mapLeetCodeTopicsToDsaTopics,
  STRIVER_A2Z_STEPS,
} from '../../lib/taxonomy';
import { getSafeExternalUrl } from '../../lib/urlSafety';
import type {
  ConfidenceLevel,
  Difficulty,
  ProblemRecord,
  SolveMode,
} from '../../types/models';
import { ConfidencePicker } from '../shared/ConfidencePicker';
import { DifficultyTag } from '../shared/DifficultyTag';
import { RelatedProblemsPicker } from '../shared/RelatedProblemsPicker';
import {
  PatternMultiSelect,
  TagChipInput,
  TopicMultiSelect,
} from '../shared/TaxonomyPicker';
import type { ToastTone } from '../shared/ToastRegion';

export interface QuickLogBarProps {
  problems: ProblemRecord[];
  leetcodeIndex: UseLeetCodeIndexResult;
  today: string;
  focusSignal: number;
  onLogProblem: (
    input: LogProblemInput,
    options?: { onDuplicate?: 'reject' | 'merge-revisit' },
  ) => Promise<LogProblemResult>;
  onSelectProblem: (problemId: string) => void;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

const INTERVAL_CHIPS = [
  { label: '1d', days: 1 },
  { label: '3d', days: 3 },
  { label: '1w', days: 7 },
  { label: '2w', days: 14 },
  { label: '1m', days: 30 },
] as const;

type IntervalSelection =
  | { mode: 'auto' }
  | { mode: 'preset'; days: number }
  | { mode: 'custom'; date: string };

const UNSAFE_URL_SCHEME_RE = /^\s*(?:javascript|data|vbscript|file):/i;

function titleFromSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function QuickLogBar({
  problems,
  leetcodeIndex,
  today,
  focusSignal,
  onLogProblem,
  onSelectProblem,
  onNotify,
}: QuickLogBarProps) {
  const [query, setQuery] = useState('');
  const [selectedMeta, setSelectedMeta] = useState<LeetCodeProblemMeta | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);

  const [difficulty, setDifficulty] = useState<Difficulty>('Medium');
  const [topics, setTopics] = useState<string[]>([]);
  const [patterns, setPatterns] = useState<string[]>([]);
  const [patternTrigger, setPatternTrigger] = useState('');
  const [solveMode, setSolveMode] = useState<SolveMode>('independent');
  const [confidence, setConfidence] = useState<ConfidenceLevel>(3);
  const [timeMinutesInput, setTimeMinutesInput] = useState('');
  const [intervalChoice, setIntervalChoice] = useState<IntervalSelection>({
    mode: 'auto',
  });

  // Collapsible "More details" state
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [dateSolved, setDateSolved] = useState(today);
  const [customUrl, setCustomUrl] = useState('');
  const [striverStep, setStriverStep] = useState<string | undefined>(undefined);
  const [customTags, setCustomTags] = useState<string[]>([]);
  const [timeComplexity, setTimeComplexity] = useState('');
  const [spaceComplexity, setSpaceComplexity] = useState('');
  const [notes, setNotes] = useState('');
  const [javaSolution, setJavaSolution] = useState('');
  const [relatedProblemIds, setRelatedProblemIds] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);

  const stopwatch = useStopwatch();
  const inputRef = useRef<HTMLInputElement>(null);
  const comboRef = useRef<HTMLDivElement>(null);
  const dateSolvedTouchedRef = useRef(false);
  const autofilledFromIndexRef = useRef(false);
  const searchInputId = useId();
  const listboxId = useId();
  const triggerInputId = useId();
  const dateSolvedId = useId();
  const urlInputId = useId();
  const urlErrorId = useId();
  const striverId = useId();
  const timeCompId = useId();
  const spaceCompId = useId();
  const notesId = useId();
  const javaId = useId();

  // Roll untouched dateSolved forward whenever `today` advances (e.g. tab open past midnight)
  useEffect(() => {
    if (!dateSolvedTouchedRef.current) {
      setDateSolved(today);
    }
  }, [today]);

  // Focus search input when focusSignal increments (/ or n global shortcuts)
  useEffect(() => {
    if (focusSignal > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [focusSignal]);

  // Close autocomplete popover on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [dropdownOpen]);

  const suggestions = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    return leetcodeIndex.search(trimmed, 8);
  }, [leetcodeIndex, query]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, dropdownOpen]);

  // Resolved identity for duplicate checking & submission
  const parsedUrlFromQuery = useMemo(
    () => leetcodeIndex.parseUrl(query),
    [leetcodeIndex, query],
  );

  const resolvedTitle = useMemo(() => {
    if (selectedMeta) return selectedMeta.title;
    const trimmed = query.trim();
    if (!trimmed) return '';
    if (parsedUrlFromQuery) {
      const fromIndex = leetcodeIndex.findBySlug(parsedUrlFromQuery.slug);
      return fromIndex ? fromIndex.title : titleFromSlug(parsedUrlFromQuery.slug);
    }
    return trimmed;
  }, [selectedMeta, query, parsedUrlFromQuery, leetcodeIndex]);

  const urlValidationError = useMemo(() => {
    const trimmedCustom = customUrl.trim();
    if (trimmedCustom && !getSafeExternalUrl(trimmedCustom)) {
      return 'Invalid URL — only http:// and https:// links are allowed.';
    }
    if (UNSAFE_URL_SCHEME_RE.test(query)) {
      return 'Blocked unsafe URL scheme — only http:// and https:// links are allowed.';
    }
    return null;
  }, [customUrl, query]);

  const resolvedUrl = useMemo(() => {
    if (customUrl.trim()) {
      return getSafeExternalUrl(customUrl.trim()) ?? '';
    }
    if (selectedMeta) return buildLeetCodeUrl(selectedMeta.slug);
    if (parsedUrlFromQuery) return buildLeetCodeUrl(parsedUrlFromQuery.slug);
    if (/^https?:\/\//i.test(query.trim())) {
      return getSafeExternalUrl(query.trim()) ?? '';
    }
    return '';
  }, [customUrl, selectedMeta, parsedUrlFromQuery, query]);

  const duplicateMatch = useMemo(() => {
    if (!resolvedTitle && !selectedMeta && !resolvedUrl) return undefined;
    return matchDuplicateProblem(problems, {
      leetcodeNumber: selectedMeta?.id,
      slug: selectedMeta?.slug ?? parsedUrlFromQuery?.slug,
      url: resolvedUrl || undefined,
      title: resolvedTitle || undefined,
    });
  }, [problems, selectedMeta, parsedUrlFromQuery, resolvedUrl, resolvedTitle]);

  const autoSuggestion = useMemo(
    () => suggestInitialInterval(solveMode, confidence),
    [solveMode, confidence],
  );

  const effectiveNextDate = useMemo(() => {
    const base = isValidDateString(dateSolved) ? dateSolved : today;
    if (intervalChoice.mode === 'custom' && isValidDateString(intervalChoice.date)) {
      return intervalChoice.date;
    }
    if (intervalChoice.mode === 'preset') {
      return addDays(base, intervalChoice.days);
    }
    return addDays(base, autoSuggestion.days);
  }, [dateSolved, today, intervalChoice, autoSuggestion.days]);

  const activeIntervalDays =
    intervalChoice.mode === 'preset'
      ? intervalChoice.days
      : intervalChoice.mode === 'auto'
        ? autoSuggestion.days
        : null;

  const filledDetailsCount = useMemo(() => {
    let count = 0;
    if (notes.trim()) count += 1;
    if (javaSolution.trim()) count += 1;
    if (timeComplexity.trim() || spaceComplexity.trim()) count += 1;
    if (striverStep) count += 1;
    if (customTags.length > 0) count += 1;
    if (relatedProblemIds.length > 0) count += 1;
    if (dateSolved && dateSolved !== today) count += 1;
    return count;
  }, [
    notes,
    javaSolution,
    timeComplexity,
    spaceComplexity,
    striverStep,
    customTags.length,
    relatedProblemIds.length,
    dateSolved,
    today,
  ]);

  const applyLeetCodeMeta = (meta: LeetCodeProblemMeta) => {
    setSelectedMeta(meta);
    setQuery(`#${meta.id} ${meta.title}`);
    setDifficulty(meta.difficulty);
    setCustomUrl(buildLeetCodeUrl(meta.slug));
    const mapped = mapLeetCodeTopicsToDsaTopics(meta.topics, 3);
    setTopics(mapped);
    autofilledFromIndexRef.current = true;
    setDropdownOpen(false);
  };

  const handleQueryChange = (nextVal: string) => {
    setQuery(nextVal);
    if (selectedMeta) {
      setSelectedMeta(null);
      setCustomUrl('');
      autofilledFromIndexRef.current = false;
    }
    const parsed = leetcodeIndex.parseUrl(nextVal);
    if (parsed) {
      const matched = leetcodeIndex.findBySlug(parsed.slug);
      if (matched) {
        applyLeetCodeMeta(matched);
        return;
      }
      setCustomUrl(buildLeetCodeUrl(parsed.slug));
    }
    setDropdownOpen(nextVal.trim().length > 0);
  };

  const resetForm = () => {
    setQuery('');
    setSelectedMeta(null);
    autofilledFromIndexRef.current = false;
    dateSolvedTouchedRef.current = false;
    setDropdownOpen(false);
    setDifficulty('Medium');
    setTopics([]);
    setPatterns([]);
    setPatternTrigger('');
    setSolveMode('independent');
    setConfidence(3);
    setTimeMinutesInput('');
    setIntervalChoice({ mode: 'auto' });
    setDateSolved(today);
    setCustomUrl('');
    setStriverStep(undefined);
    setCustomTags([]);
    setTimeComplexity('');
    setSpaceComplexity('');
    setNotes('');
    setJavaSolution('');
    setRelatedProblemIds([]);
    setDetailsOpen(false);
    stopwatch.reset();
  };

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (submitting) return;

    if (urlValidationError) {
      onNotify(urlValidationError, 'error');
      return;
    }

    const finalTitle = resolvedTitle.trim();
    if (!finalTitle) {
      onNotify('Enter a LeetCode number, title, or URL first.', 'warning');
      inputRef.current?.focus();
      return;
    }

    const parsedManualMin = Number.parseInt(timeMinutesInput.trim(), 10);
    const stopwatchMin = stopwatch.toMinutes();
    const finalMinutes =
      Number.isFinite(parsedManualMin) && parsedManualMin > 0
        ? parsedManualMin
        : stopwatchMin > 0
          ? stopwatchMin
          : undefined;

    const payload: LogProblemInput = {
      ...(selectedMeta
        ? {
            leetcodeNumber: selectedMeta.id,
            slug: selectedMeta.slug,
          }
        : parsedUrlFromQuery
          ? { slug: parsedUrlFromQuery.slug }
          : {}),
      title: finalTitle,
      url: resolvedUrl,
      difficulty,
      topics,
      patterns,
      ...(striverStep ? { striverStep } : {}),
      customTags,
      dateSolved: dateSolved || today,
      ...(finalMinutes !== undefined ? { timeTakenMinutes: finalMinutes } : {}),
      solveMode,
      confidence,
      patternTrigger: patternTrigger.trim(),
      notes: notes.trim(),
      ...(javaSolution.trim() ? { javaSolution } : {}),
      ...(timeComplexity.trim() ? { timeComplexity: timeComplexity.trim() } : {}),
      ...(spaceComplexity.trim() ? { spaceComplexity: spaceComplexity.trim() } : {}),
      relatedProblemIds,
      ...(intervalChoice.mode === 'preset'
        ? { overrideDays: intervalChoice.days }
        : intervalChoice.mode === 'custom' && isValidDateString(intervalChoice.date)
          ? { overrideNextDate: intervalChoice.date }
          : {}),
    };

    setSubmitting(true);
    try {
      const result = await onLogProblem(payload, {
        onDuplicate: duplicateMatch ? 'merge-revisit' : 'reject',
      });

      if (result.status === 'duplicate') {
        const merged = await onLogProblem(payload, {
          onDuplicate: 'merge-revisit',
        });
        if (merged.status === 'revisited') {
          const prefix =
            merged.problem.leetcodeNumber !== undefined
              ? `LC ${merged.problem.leetcodeNumber} · `
              : '';
          onNotify(
            `Logged revisit for ${prefix}${merged.problem.title} — next ${formatShortDate(merged.problem.nextRevisionDate)}`,
            'success',
          );
          resetForm();
        }
        return;
      }

      const prefix =
        result.problem.leetcodeNumber !== undefined
          ? `LC ${result.problem.leetcodeNumber} · `
          : '';
      const nextLabel = formatShortDate(result.problem.nextRevisionDate);

      if (result.status === 'revisited') {
        onNotify(
          `Logged revisit for ${prefix}${result.problem.title} — next ${nextLabel}`,
          'success',
        );
      } else {
        onNotify(
          `Logged ${prefix}${result.problem.title} — next revision ${nextLabel}`,
          'success',
        );
      }
      resetForm();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to save problem.';
      onNotify(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSubmit();
    }
  };

  const handleComboKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || suggestions.length === 0) {
      if (event.key === 'Escape') {
        setDropdownOpen(false);
        inputRef.current?.blur();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightIdx((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === 'Enter' && suggestions[highlightIdx]) {
      event.preventDefault();
      applyLeetCodeMeta(suggestions[highlightIdx]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setDropdownOpen(false);
    }
  };

  const lastExistingAttemptDate = duplicateMatch
    ? duplicateMatch.problem.attempts[duplicateMatch.problem.attempts.length - 1]?.date ??
      duplicateMatch.problem.dateSolved
    : null;

  return (
    <div className="lg:[@media(min-height:760px)]:sticky lg:[@media(min-height:760px)]:top-[48px] lg:[@media(min-height:760px)]:pt-2 lg:[@media(min-height:760px)]:-mt-2 bg-[var(--bg-canvas)] z-20">
    <form
      onSubmit={(e) => void handleSubmit(e)}
      onKeyDown={handleFormKeyDown}
      aria-label="Quick log solved problem"
      className="surface p-2.5 sm:p-3"
    >
      {/* Row 1: Primary <15s Capture Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search / LC Autocomplete / URL Input */}
        <div ref={comboRef} className="relative flex-1 min-w-[220px]">
          <label htmlFor={searchInputId} className="visually-hidden">
            Log LeetCode number, problem title, or URL
          </label>
          <Search
            size={14}
            strokeWidth={1.75}
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            ref={inputRef}
            id={searchInputId}
            type="text"
            role="combobox"
            aria-expanded={dropdownOpen && suggestions.length > 0}
            aria-controls={listboxId}
            aria-autocomplete="list"
            value={query}
            onFocus={() => {
              setInputFocused(true);
              if (query.trim() && !selectedMeta) setDropdownOpen(true);
            }}
            onBlur={() => setInputFocused(false)}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={handleComboKeyDown}
            placeholder="Log LC #560, title, or paste leetcode.com URL…"
            className="field-control !pl-8 !pr-9"
          />

          {query ? (
            <button
              type="button"
              onClick={() => {
                const shouldResetAutofill =
                  Boolean(selectedMeta) || autofilledFromIndexRef.current;
                setQuery('');
                setSelectedMeta(null);
                setCustomUrl('');
                setDropdownOpen(false);
                if (shouldResetAutofill) {
                  setTopics([]);
                  setDifficulty('Medium');
                  autofilledFromIndexRef.current = false;
                }
                inputRef.current?.focus();
              }}
              aria-label="Clear problem search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={13} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : !inputFocused ? (
            <kbd
              className="kbd pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 hidden sm:inline-flex"
              aria-hidden="true"
            >
              /
            </kbd>
          ) : null}

          {dropdownOpen && query.trim().length > 0 && (
            <ul
              id={listboxId}
              role="listbox"
              className="popover-panel absolute left-0 right-0 top-[calc(100%+4px)] z-40 max-h-[280px] overflow-y-auto scroll-thin py-1"
            >
              {suggestions.length === 0 ? (
                <li className="px-3 py-2 text-[12px] text-[var(--text-muted)]">
                  No LeetCode index match — press Save to log &ldquo;{resolvedTitle}&rdquo; manually.
                </li>
              ) : (
                suggestions.map((item, idx) => {
                  const active = idx === highlightIdx;
                  const alreadyLogged = Boolean(
                    matchDuplicateProblem(problems, {
                      leetcodeNumber: item.id,
                      slug: item.slug,
                      title: item.title,
                    }),
                  );
                  return (
                    <li
                      key={item.id}
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyLeetCodeMeta(item);
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12px] cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-11 shrink-0">
                          #{item.id}
                        </span>
                        <span className="truncate text-[var(--text-primary)] font-medium">
                          {item.title}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {alreadyLogged && (
                          <span className="tag tag-accent">In Library</span>
                        )}
                        <DifficultyTag difficulty={item.difficulty} compact />
                      </span>
                    </li>
                  );
                })
              )}
            </ul>
          )}
        </div>

        {/* Difficulty Select */}
        <select
          aria-label="Difficulty"
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as Difficulty)}
          className="field-control !w-[92px] shrink-0 text-[12px]"
        >
          <option value="Easy">Easy</option>
          <option value="Medium">Medium</option>
          <option value="Hard">Hard</option>
        </select>

        {/* Solve Mode Segmented */}
        <div
          role="group"
          aria-label="Solve mode"
          className="segmented shrink-0"
        >
          <button
            type="button"
            aria-pressed={solveMode === 'independent'}
            onClick={() => setSolveMode('independent')}
            className={`segmented-item${solveMode === 'independent' ? ' is-active' : ''}`}
          >
            Independent
          </button>
          <button
            type="button"
            aria-pressed={solveMode === 'hint'}
            onClick={() => {
              setSolveMode('hint');
              if (confidence > 3) setConfidence(2);
            }}
            className={`segmented-item${
              solveMode === 'hint'
                ? ' is-active !text-[var(--sem-amber-text)] !border-[var(--sem-amber-border)] !bg-[var(--sem-amber-bg)]'
                : ''
            }`}
          >
            Hint
          </button>
        </div>

        {/* Confidence 1-5 */}
        <ConfidencePicker
          value={confidence}
          onChange={setConfidence}
          size="sm"
          ariaLabel="Confidence 1 to 5"
        />

        {/* Time (min) + Optional Stopwatch */}
        <div className="inline-flex items-center gap-1 shrink-0">
          <input
            type="number"
            min={1}
            max={600}
            inputMode="numeric"
            aria-label="Time taken in minutes"
            value={timeMinutesInput}
            onChange={(e) => setTimeMinutesInput(e.target.value)}
            placeholder="min"
            className="field-control !w-[58px] !px-2 font-mono-tabular text-[12px]"
          />
          <button
            type="button"
            onClick={stopwatch.toggle}
            aria-label={stopwatch.isRunning ? 'Pause stopwatch' : 'Start stopwatch'}
            title={
              stopwatch.isRunning
                ? 'Pause stopwatch'
                : 'Start optional solve timer'
            }
            className={`btn btn-sm font-mono-tabular !px-2 ${
              stopwatch.isRunning
                ? '!border-[var(--accent-border)] !bg-[var(--accent-subtle)] !text-[var(--accent-text)]'
                : ''
            }`}
          >
            {stopwatch.isRunning ? (
              <Pause size={12} strokeWidth={2} aria-hidden="true" />
            ) : stopwatch.elapsedSeconds > 0 ? (
              <Play size={12} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Clock size={12} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{stopwatch.formatted}</span>
          </button>

          {stopwatch.elapsedSeconds > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  const mins = stopwatch.toMinutes();
                  if (mins > 0) setTimeMinutesInput(String(mins));
                  stopwatch.pause();
                }}
                title={`Apply ${stopwatch.toMinutes()}m to Time input`}
                aria-label={`Apply ${stopwatch.toMinutes()} minutes from stopwatch`}
                className="btn btn-xs !px-1.5"
              >
                <Check size={11} strokeWidth={2} aria-hidden="true" />
                <span className="font-mono-tabular">{stopwatch.toMinutes()}m</span>
              </button>
              <button
                type="button"
                onClick={stopwatch.reset}
                aria-label="Reset stopwatch"
                title="Reset stopwatch"
                className="btn btn-ghost btn-xs !px-1"
              >
                <RotateCcw size={12} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {/* Save Primary CTA */}
        <button
          type="submit"
          disabled={submitting || !resolvedTitle.trim()}
          title="Save problem (Ctrl+Enter)"
          className="btn btn-primary btn-sm ml-auto sm:ml-0 shrink-0"
        >
          {submitting
            ? 'Saving…'
            : duplicateMatch
              ? 'Log Revisit'
              : 'Save'}
        </button>
      </div>

      {/* Inline URL Validation Error */}
      {urlValidationError && (
        <div
          id={urlErrorId}
          role="alert"
          className="mt-2 px-2.5 py-1.5 rounded-[4px] border border-[var(--sem-red-border)] bg-[var(--sem-red-bg)] text-[12px] text-[var(--sem-red-text)]"
        >
          {urlValidationError}
        </div>
      )}

      {/* Inline Duplicate Notice */}
      {duplicateMatch && (
        <div
          role="status"
          className="mt-2 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[12px] text-[var(--accent-text)]"
        >
          <span>
            Already in library ({duplicateMatch.problem.attempts.length}×
            {lastExistingAttemptDate
              ? `, last ${formatShortDate(lastExistingAttemptDate)}`
              : ''}
            ) — saving logs a revisit attempt on the existing record.
          </span>
          <button
            type="button"
            onClick={() => onSelectProblem(duplicateMatch.problem.id)}
            className="inline-flex items-center gap-1 font-medium underline hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <span>Inspect existing</span>
            <ExternalLink size={11} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Row 2: Pattern Trigger + Topics/Patterns + Next Revision Preset Chips + More Details */}
      <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor={triggerInputId} className="visually-hidden">
            Pattern trigger or why I got stuck
          </label>
          <input
            id={triggerInputId}
            type="text"
            value={patternTrigger}
            onChange={(e) => setPatternTrigger(e.target.value)}
            placeholder="Pattern trigger / why I got stuck (1 line)…"
            className="field-control field-control-sm"
          />
        </div>

        <TopicMultiSelect
          selected={topics}
          onChange={(nextTopics) => {
            autofilledFromIndexRef.current = false;
            setTopics(nextTopics);
          }}
          placeholder="Topics"
          className="w-[136px]"
        />

        <PatternMultiSelect
          selected={patterns}
          selectedTopics={topics}
          onChange={setPatterns}
          placeholder="Patterns"
          className="w-[158px]"
        />

        {/* Quick Revision Schedule Presets */}
        <div
          role="group"
          aria-label="Next revision interval"
          className="inline-flex flex-wrap items-center gap-1"
        >
          <span className="text-[11px] text-[var(--text-muted)] mr-0.5 hidden xl:inline">
            Next:
          </span>
          {INTERVAL_CHIPS.map((preset) => {
            const isSelected =
              intervalChoice.mode !== 'custom' &&
              activeIntervalDays === preset.days;
            const isAutoMatch =
              intervalChoice.mode === 'auto' &&
              autoSuggestion.days === preset.days;

            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={isSelected}
                title={`Schedule next revision in ${preset.days}d (${formatShortDate(
                  addDays(dateSolved || today, preset.days),
                )})${isAutoMatch ? ' · auto-suggested' : ''}`}
                onClick={() =>
                  setIntervalChoice({ mode: 'preset', days: preset.days })
                }
                className={`btn btn-xs font-mono-tabular ${
                  isSelected
                    ? '!bg-[var(--accent-subtle)] !border-[var(--accent-border)] !text-[var(--accent-text)]'
                    : '!bg-[var(--bg-input)] text-[var(--text-secondary)]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}

          <button
            type="button"
            aria-pressed={intervalChoice.mode === 'custom'}
            onClick={() =>
              setIntervalChoice((prev) =>
                prev.mode === 'custom'
                  ? { mode: 'auto' }
                  : { mode: 'custom', date: effectiveNextDate },
              )
            }
            className={`btn btn-xs ${
              intervalChoice.mode === 'custom'
                ? '!bg-[var(--accent-subtle)] !border-[var(--accent-border)] !text-[var(--accent-text)]'
                : '!bg-[var(--bg-input)] text-[var(--text-secondary)]'
            }`}
          >
            Custom
          </button>

          {intervalChoice.mode === 'custom' ? (
            <input
              type="date"
              aria-label="Custom next revision date"
              value={intervalChoice.date}
              min={today}
              onChange={(e) =>
                setIntervalChoice({ mode: 'custom', date: e.target.value })
              }
              className="field-control field-control-sm !w-[132px] font-mono-tabular"
            />
          ) : (
            <span
              className="font-mono-tabular text-[11px] text-[var(--text-muted)] px-1 hidden 2xl:inline"
              title={
                intervalChoice.mode === 'auto'
                  ? 'Auto-suggested from solve mode & confidence'
                  : 'Manual interval selected'
              }
            >
              {formatShortDate(effectiveNextDate)}
            </span>
          )}
        </div>

        {/* Collapsible Details Disclosure */}
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="btn btn-ghost btn-sm ml-auto shrink-0"
        >
          <SlidersHorizontal size={12} strokeWidth={1.75} aria-hidden="true" />
          <span>More details</span>
          {filledDetailsCount > 0 && (
            <span className="tag tag-accent !h-[16px] !px-1 font-mono-tabular">
              {filledDetailsCount}
            </span>
          )}
          {detailsOpen ? (
            <ChevronUp size={13} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <ChevronDown size={13} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Collapsible More Details Panel (Notes, Java, Complexity, Striver A2Z, Related) */}
      {detailsOpen && (
        <div className="mt-2.5 pt-3 border-t border-[var(--border-subtle)] grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Left Column: Metadata & Links */}
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor={dateSolvedId} className="field-label">
                  Date Solved
                </label>
                <input
                  id={dateSolvedId}
                  type="date"
                  value={dateSolved}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    dateSolvedTouchedRef.current = Boolean(
                      nextDate && nextDate !== today,
                    );
                    setDateSolved(nextDate || today);
                  }}
                  className="field-control field-control-sm font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor={striverId} className="field-label">
                  Striver A2Z Step
                </label>
                <select
                  id={striverId}
                  value={striverStep ?? ''}
                  onChange={(e) => setStriverStep(e.target.value || undefined)}
                  className="field-control field-control-sm"
                >
                  <option value="">None</option>
                  {STRIVER_A2Z_STEPS.map((step) => (
                    <option key={step.id} value={step.label}>
                      {step.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor={timeCompId} className="field-label">
                  Time Complexity
                </label>
                <input
                  id={timeCompId}
                  type="text"
                  value={timeComplexity}
                  onChange={(e) => setTimeComplexity(e.target.value)}
                  placeholder="O(n)"
                  className="field-control field-control-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor={spaceCompId} className="field-label">
                  Space Complexity
                </label>
                <input
                  id={spaceCompId}
                  type="text"
                  value={spaceComplexity}
                  onChange={(e) => setSpaceComplexity(e.target.value)}
                  placeholder="O(1)"
                  className="field-control field-control-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor={urlInputId} className="field-label">
                Problem URL
              </label>
              <input
                id={urlInputId}
                type="url"
                value={customUrl}
                aria-invalid={Boolean(
                  customUrl.trim() && !getSafeExternalUrl(customUrl.trim()),
                )}
                aria-describedby={urlValidationError ? urlErrorId : undefined}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://leetcode.com/problems/..."
                className="field-control field-control-sm font-mono text-[12px]"
              />
            </div>

            <div>
              <span className="field-label">Custom Tags</span>
              <TagChipInput
                tags={customTags}
                onChange={setCustomTags}
                placeholder="e.g. OA-freq, tricky-edge-case…"
              />
            </div>

            <div>
              <span className="field-label">Related Problems</span>
              <RelatedProblemsPicker
                problems={problems}
                selectedIds={relatedProblemIds}
                excludeId={duplicateMatch?.problem.id}
                onChange={setRelatedProblemIds}
                onSelectProblem={onSelectProblem}
              />
            </div>
          </div>

          {/* Right Column: Notes & Java Solution */}
          <div className="flex flex-col gap-2.5">
            <div>
              <label htmlFor={notesId} className="field-label">
                Personal Notes
              </label>
              <textarea
                id={notesId}
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Edge cases, invariants, dry-run intuition…"
                className="field-control field-control-sm resize-y"
              />
            </div>

            <div className="flex-1 flex flex-col">
              <label htmlFor={javaId} className="field-label">
                Java Solution
              </label>
              <textarea
                id={javaId}
                rows={6}
                spellCheck={false}
                value={javaSolution}
                onChange={(e) => setJavaSolution(e.target.value)}
                placeholder={'class Solution {\n  public int solve(...) {\n  }\n}'}
                className="field-control field-control-sm font-mono text-[12px] leading-[1.5] resize-y flex-1"
              />
            </div>
          </div>
        </div>
      )}
    </form>
    </div>
  );
}
