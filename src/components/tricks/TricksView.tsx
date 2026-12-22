import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Code2,
  Eye,
  EyeOff,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { matchDuplicateTrick } from '../../db/database';
import {
  addDays,
  diffDays,
  formatRelativeDue,
  formatShortDate,
  isValidDateString,
} from '../../lib/dateUtils';
import { tokenizeJava } from '../../lib/javaHighlight';
import {
  partitionTricks,
  type JavaTrickRevisionInput,
} from '../../lib/javaTricksEngine';
import { tokenizePython } from '../../lib/pythonHighlight';
import { inferLadderStepForDays, suggestNextRevision } from '../../lib/revisionEngine';
import type { RevisionRating, TrickRecord } from '../../types/models';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { EmptyState } from '../shared/EmptyState';
import { JavaCodeViewer } from '../shared/JavaCodeViewer';
import type { ToastTone } from '../shared/ToastRegion';

export interface AddTrickInput<TCategory extends string> {
  method: string;
  purpose: string;
  category: TCategory;
  example?: string;
  notes?: string;
  dateAdded?: string; // YYYY-MM-DD
  nextRevisionDate?: string; // YYYY-MM-DD
}

export type AddTrickResult<TCategory extends string> =
  | { status: 'created'; trick: TrickRecord<TCategory> }
  | { status: 'duplicate'; existing: TrickRecord<TCategory> };

export interface RateTrickResult<TCategory extends string> {
  previous: TrickRecord<TCategory>;
  updated: TrickRecord<TCategory>;
}

export interface TricksViewProps<TCategory extends string> {
  language: 'java' | 'python';
  languageLabel: string;
  title: string;
  subtitle: string;
  categories: readonly TCategory[];
  defaultCategory: TCategory;
  methodPlaceholder: string;
  examplePlaceholder: string;
  notesPlaceholder: string;
  emptyTitle: string;
  emptyDescription: string;
  tricks: TrickRecord<TCategory>[];
  today: string;
  loading?: boolean;
  onAddTrick: (input: AddTrickInput<TCategory>) => Promise<AddTrickResult<TCategory>>;
  onUpdateTrick: (updated: TrickRecord<TCategory>) => Promise<TrickRecord<TCategory>>;
  onDeleteTrick: (id: string) => Promise<void>;
  onRateTrick: (
    trickId: string,
    input: JavaTrickRevisionInput,
  ) => Promise<RateTrickResult<TCategory>>;
  onRestoreTrick: (snapshot: TrickRecord<TCategory>) => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

type TrickScope = 'all' | 'due' | 'upcoming';

const RATING_BUTTONS: ReadonlyArray<{
  rating: RevisionRating;
  label: string;
}> = [
  { rating: 'forgot', label: 'Forgot' },
  { rating: 'hint', label: 'Hint' },
  { rating: 'remembered', label: 'Remembered' },
  { rating: 'independent', label: 'Solved' },
];

const INTERVAL_CHIPS = [
  { label: '1d', days: 1 },
  { label: '3d', days: 3 },
  { label: '1w', days: 7 },
  { label: '2w', days: 14 },
  { label: '1m', days: 30 },
] as const;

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

function HighlightedMethod({
  code,
  language,
}: {
  code: string;
  language: 'java' | 'python';
}) {
  const tokens = useMemo(
    () => (language === 'python' ? tokenizePython(code) : tokenizeJava(code)),
    [code, language],
  );
  return (
    <code className="font-mono text-[13px] font-medium leading-[1.4] break-words">
      {tokens.map((tok, idx) => (
        <span key={idx} className={`java-tok-${tok.type}`}>
          {tok.value}
        </span>
      ))}
    </code>
  );
}

interface RecentTrickRating<TCategory extends string> {
  previous: TrickRecord<TCategory>;
  updated: TrickRecord<TCategory>;
  rating: RevisionRating;
}

interface TrickEditDraft<TCategory extends string> {
  id: string;
  method: string;
  purpose: string;
  category: TCategory;
  example: string;
  notes: string;
  nextRevisionDate: string;
}

export function TricksView<TCategory extends string>({
  language,
  languageLabel,
  title,
  subtitle,
  categories,
  defaultCategory,
  methodPlaceholder,
  examplePlaceholder,
  notesPlaceholder,
  emptyTitle,
  emptyDescription,
  tricks,
  today,
  loading = false,
  onAddTrick,
  onUpdateTrick,
  onDeleteTrick,
  onRateTrick,
  onRestoreTrick,
  onNotify,
}: TricksViewProps<TCategory>) {
  // Quick-add state
  const [method, setMethod] = useState('');
  const [purpose, setPurpose] = useState('');
  const [category, setCategory] = useState<TCategory>(defaultCategory);
  const [intervalDays, setIntervalDays] = useState<number>(1);
  const [example, setExample] = useState('');
  const [notes, setNotes] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const methodInputRef = useRef<HTMLInputElement>(null);

  // Filters & view state
  const [scope, setScope] = useState<TrickScope>('all');
  const [categoryFilter, setCategoryFilter] = useState<TCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [recallMode, setRecallMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());

  // Recent rating override strip
  const [recentRating, setRecentRating] = useState<RecentTrickRating<TCategory> | null>(null);
  const ratingInFlightRef = useRef<Set<string>>(new Set());

  // Edit & Delete dialogs
  const [editDraft, setEditDraft] = useState<TrickEditDraft<TCategory> | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TrickRecord<TCategory> | null>(null);
  const [deleting, setDeleting] = useState(false);

  const editDialogRef = useRef<HTMLDialogElement>(null);
  const editTitleId = useId();
  const methodFieldId = useId();
  const purposeFieldId = useId();
  const exampleInputId = useId();
  const notesInputId = useId();
  const editMethodId = useId();
  const editPurposeId = useId();
  const editCategoryId = useId();
  const editDateId = useId();
  const editExampleId = useId();
  const editNotesId = useId();

  useEffect(() => {
    const dialog = editDialogRef.current;
    if (!dialog) return;
    if (editDraft && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!editDraft && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [editDraft]);

  useEffect(() => {
    const dialog = editDialogRef.current;
    if (!dialog) return;
    const handleCancel = (event: Event) => {
      event.preventDefault();
      setEditDraft(null);
      setEditError(null);
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, []);

  const duplicateMatch = useMemo(
    () => (method.trim() ? matchDuplicateTrick(tricks, method) : undefined),
    [tricks, method],
  );

  const partitioned = useMemo(
    () => partitionTricks(tricks, today),
    [tricks, today],
  );
  const dueCount = partitioned.overdue.length + partitioned.dueToday.length;

  const visibleTricks = useMemo(() => {
    let base: TrickRecord<TCategory>[];
    if (scope === 'due') {
      base = [...partitioned.overdue, ...partitioned.dueToday];
    } else if (scope === 'upcoming') {
      base = partitioned.upcoming;
    } else {
      base = [...partitioned.overdue, ...partitioned.dueToday, ...partitioned.upcoming];
    }

    const q = searchQuery.trim().toLowerCase();
    return base.filter((trick) => {
      if (categoryFilter !== 'all' && trick.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        trick.method.toLowerCase().includes(q) ||
        trick.purpose.toLowerCase().includes(q) ||
        trick.category.toLowerCase().includes(q) ||
        (trick.example?.toLowerCase().includes(q) ?? false) ||
        (trick.notes?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [scope, partitioned, categoryFilter, searchQuery]);

  const handleToggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleRecallMode = () => {
    setRecallMode((prev) => {
      const next = !prev;
      if (next) {
        setRevealedIds(new Set());
      }
      return next;
    });
  };

  const submitQuickAdd = async () => {
    if (adding) return;
    const trimmedMethod = method.trim();
    const trimmedPurpose = purpose.trim();
    if (!trimmedMethod) {
      setAddError(`Enter a ${languageLabel} method signature.`);
      methodInputRef.current?.focus();
      return;
    }
    if (!trimmedPurpose) {
      setAddError('Enter a short purpose for this method.');
      return;
    }
    if (duplicateMatch) {
      setAddError(`"${duplicateMatch.method}" is already saved.`);
      return;
    }

    setAddError(null);
    setAdding(true);
    try {
      const result = await onAddTrick({
        method: trimmedMethod,
        purpose: trimmedPurpose,
        category,
        example: example.trim() || undefined,
        notes: notes.trim() || undefined,
        dateAdded: today,
        nextRevisionDate: addDays(today, intervalDays),
      });
      if (result.status === 'duplicate') {
        setAddError(`"${result.existing.method}" is already saved.`);
        return;
      }
      setMethod('');
      setPurpose('');
      setExample('');
      setNotes('');
      setIntervalDays(1);
      setShowDetails(false);
      onNotify(`Added ${result.trick.method}`, 'success');
      methodInputRef.current?.focus();
    } catch (err) {
      setAddError(
        err instanceof Error ? err.message : `Failed to save ${languageLabel} trick.`,
      );
    } finally {
      setAdding(false);
    }
  };

  const handleAddFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitQuickAdd();
  };

  const handleFormKeyDown = (event: ReactKeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void submitQuickAdd();
    }
  };

  const handleRate = async (trick: TrickRecord<TCategory>, rating: RevisionRating) => {
    if (ratingInFlightRef.current.has(trick.id)) return;
    ratingInFlightRef.current.add(trick.id);
    try {
      const { previous, updated } = await onRateTrick(trick.id, {
        rating,
        date: today,
      });
      setRecentRating({ previous, updated, rating });
      setRevealedIds((prev) => {
        if (!prev.has(trick.id)) return prev;
        const next = new Set(prev);
        next.delete(trick.id);
        return next;
      });
      onNotify(
        `${trick.method} → ${formatRelativeDue(updated.nextRevisionDate, today)}`,
        rating === 'forgot' ? 'warning' : 'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not save trick rating.',
        'error',
      );
    } finally {
      ratingInFlightRef.current.delete(trick.id);
    }
  };

  const handleOverrideRecent = async (days: number) => {
    if (!recentRating) return;
    const live = tricks.find((t) => t.id === recentRating.updated.id);
    if (!live) {
      setRecentRating(null);
      return;
    }
    const nextDate = addDays(today, days);
    const updatedAttempts = live.attempts.map((a, idx) =>
      idx === live.attempts.length - 1
        ? { ...a, intervalDaysChosen: days, scheduledNextDate: nextDate }
        : a,
    );
    const patched: TrickRecord<TCategory> = {
      ...live,
      nextRevisionDate: nextDate,
      ladderStep: inferLadderStepForDays(days),
      attempts: updatedAttempts,
    };
    try {
      const saved = await onUpdateTrick(patched);
      setRecentRating({ ...recentRating, updated: saved });
      onNotify(`Rescheduled ${saved.method} to ${formatShortDate(nextDate)}`, 'neutral');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : `Could not reschedule ${languageLabel} trick.`,
        'error',
      );
    }
  };

  const handleUndoRecent = async () => {
    if (!recentRating) return;
    const snapshot = recentRating.previous;
    try {
      await onRestoreTrick(snapshot);
      setRecentRating(null);
      onNotify(`Undid rating for ${snapshot.method}`, 'neutral');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not undo rating.',
        'error',
      );
    }
  };

  const openEdit = (trick: TrickRecord<TCategory>) => {
    setEditError(null);
    setEditDraft({
      id: trick.id,
      method: trick.method,
      purpose: trick.purpose,
      category: trick.category,
      example: trick.example ?? '',
      notes: trick.notes ?? '',
      nextRevisionDate: trick.nextRevisionDate,
    });
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editDraft || savingEdit) return;
    const target = tricks.find((t) => t.id === editDraft.id);
    if (!target) {
      setEditDraft(null);
      return;
    }
    if (!editDraft.method.trim()) {
      setEditError(`${languageLabel} method is required.`);
      return;
    }
    if (!editDraft.purpose.trim()) {
      setEditError('Purpose is required.');
      return;
    }
    if (!isValidDateString(editDraft.nextRevisionDate)) {
      setEditError('Enter a valid next revision date (YYYY-MM-DD).');
      return;
    }

    const nextDate = editDraft.nextRevisionDate;
    const nextLadderStep =
      nextDate !== target.nextRevisionDate
        ? inferLadderStepForDays(Math.max(0, diffDays(today, nextDate)))
        : target.ladderStep;

    setEditError(null);
    setSavingEdit(true);
    try {
      await onUpdateTrick({
        ...target,
        method: editDraft.method.trim(),
        purpose: editDraft.purpose.trim(),
        category: editDraft.category,
        example: editDraft.example.trim() || undefined,
        notes: editDraft.notes.trim() || undefined,
        nextRevisionDate: nextDate,
        ladderStep: nextLadderStep,
      });
      setEditDraft(null);
      onNotify(`Updated ${editDraft.method.trim()}`, 'success');
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : `Could not update ${languageLabel} trick.`,
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await onDeleteTrick(deleteTarget.id);
      if (recentRating?.updated.id === deleteTarget.id) {
        setRecentRating(null);
      }
      onNotify(`Deleted ${deleteTarget.method}`, 'neutral');
      setDeleteTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : `Could not delete ${languageLabel} trick.`,
        'error',
      );
    } finally {
      setDeleting(false);
    }
  };

  const editingTrick = editDraft
    ? tricks.find((t) => t.id === editDraft.id) ?? null
    : null;

  return (
    <div className="flex flex-col gap-3">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            {title}
          </h1>
          <span className="tag font-mono-tabular">
            {tricks.length} total
          </span>
          {dueCount > 0 ? (
            <span
              className={`tag font-mono-tabular ${
                partitioned.overdue.length > 0 ? 'tag-overdue' : 'tag-due'
              }`}
            >
              {dueCount} due
            </span>
          ) : null}
        </div>
        <span className="text-[12px] text-[var(--text-muted)]">
          {subtitle}
        </span>
      </div>

      {/* Pinned Inline Quick-Add Bar */}
      <form
        onSubmit={handleAddFormSubmit}
        onKeyDown={handleFormKeyDown}
        className="surface p-3 flex flex-col gap-2.5"
        aria-label={`Add ${languageLabel} DSA trick`}
      >
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_180px_auto] gap-2 items-center">
          <div className="relative">
            <label htmlFor={methodFieldId} className="visually-hidden">
              {languageLabel} method
            </label>
            <input
              id={methodFieldId}
              ref={methodInputRef}
              type="text"
              value={method}
              onChange={(e) => {
                setMethod(e.target.value);
                if (addError) setAddError(null);
              }}
              placeholder={methodPlaceholder}
              className="field-control w-full font-mono text-[12px]"
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          <div>
            <label htmlFor={purposeFieldId} className="visually-hidden">
              Purpose
            </label>
            <input
              id={purposeFieldId}
              type="text"
              value={purpose}
              onChange={(e) => {
                setPurpose(e.target.value);
                if (addError) setAddError(null);
              }}
              placeholder="Purpose (what it does)"
              className="field-control w-full text-[12px]"
            />
          </div>

          <select
            aria-label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value as TCategory)}
            className="field-control text-[12px]"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={adding || Boolean(duplicateMatch)}
            className="btn btn-primary shrink-0"
            title={`Add ${languageLabel} trick (Ctrl+Enter)`}
          >
            <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-muted)] mr-0.5">
              First review:
            </span>
            {INTERVAL_CHIPS.map((chip) => {
              const active = intervalDays === chip.days;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setIntervalDays(chip.days)}
                  aria-pressed={active}
                  className={`btn btn-xs font-mono-tabular ${
                    active
                      ? '!bg-[var(--bg-active)] !border-[var(--accent)] !text-[var(--accent-text)]'
                      : 'btn-ghost'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            className="btn btn-ghost btn-xs"
            aria-expanded={showDetails}
          >
            {showDetails ? (
              <ChevronDown size={13} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronRight size={13} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>Example & notes</span>
          </button>
        </div>

        {showDetails ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={exampleInputId}
                className="text-[11px] font-medium text-[var(--text-secondary)]"
              >
                {languageLabel} snippet (optional)
              </label>
              <textarea
                id={exampleInputId}
                value={example}
                onChange={(e) => setExample(e.target.value)}
                rows={2}
                placeholder={examplePlaceholder}
                className="field-control !h-auto py-1.5 font-mono text-[12px]"
                spellCheck={false}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={notesInputId}
                className="text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Notes / gotchas (optional)
              </label>
              <textarea
                id={notesInputId}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder={notesPlaceholder}
                className="field-control !h-auto py-1.5 text-[12px]"
              />
            </div>
          </div>
        ) : null}

        {duplicateMatch ? (
          <div
            role="status"
            className="flex items-center gap-2 text-[12px] text-[var(--sem-amber)] bg-[var(--sem-amber-bg)] border border-[var(--sem-amber-border)] rounded-[4px] px-2.5 py-1.5"
          >
            <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>
              <code className="font-mono">{duplicateMatch.method}</code> is already in your list.
            </span>
          </div>
        ) : addError ? (
          <div
            role="alert"
            className="text-[12px] text-[var(--sem-red)] px-1"
          >
            {addError}
          </div>
        ) : null}
      </form>

      {/* Inline Post-Rating Quick-Override Strip */}
      {recentRating ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[6px] border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[12px]"
          role="status"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className={`tag ${getRatingTagClass(recentRating.rating)}`}>
              {formatRatingLabel(recentRating.rating)}
            </span>
            <code className="font-mono text-[var(--text-primary)] truncate">
              {recentRating.updated.method}
            </code>
            <span className="text-[var(--text-secondary)]">
              → next{' '}
              <span className="font-mono-tabular text-[var(--text-primary)]">
                {formatShortDate(recentRating.updated.nextRevisionDate)}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {INTERVAL_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => void handleOverrideRecent(chip.days)}
                className="btn btn-ghost btn-xs font-mono-tabular"
              >
                {chip.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void handleUndoRecent()}
              className="btn btn-xs ml-1"
            >
              <RotateCcw size={12} strokeWidth={1.75} aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={() => setRecentRating(null)}
              aria-label="Dismiss override bar"
              className="btn btn-ghost btn-xs !px-1.5"
            >
              <X size={13} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="segmented"
            role="group"
            aria-label="Filter tricks by status"
          >
            <button
              type="button"
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
              className="px-2.5 gap-1.5"
            >
              <span>All</span>
              <span className="font-mono-tabular opacity-75">{tricks.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={scope === 'due'}
              onClick={() => setScope('due')}
              className="px-2.5 gap-1.5"
            >
              <span>Due</span>
              <span className="font-mono-tabular opacity-75">{dueCount}</span>
            </button>
            <button
              type="button"
              aria-pressed={scope === 'upcoming'}
              onClick={() => setScope('upcoming')}
              className="px-2.5 gap-1.5"
            >
              <span>Upcoming</span>
              <span className="font-mono-tabular opacity-75">
                {partitioned.upcoming.length}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleRecallMode}
            aria-pressed={recallMode}
            className={`btn btn-sm ${
              recallMode
                ? '!border-[var(--accent)] !text-[var(--accent-text)] !bg-[var(--bg-active)]'
                : ''
            }`}
          >
            {recallMode ? (
              <EyeOff size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>Recall mode</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-[200px]">
            <Search
              size={13}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search methods…"
              aria-label={`Search ${languageLabel} tricks`}
              className="field-control w-full !pl-7 text-[12px]"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as TCategory | 'all')
            }
            className="field-control text-[12px]"
          >
            <option value="all">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Trick List */}
      {loading && tricks.length === 0 ? (
        <EmptyState
          variant="loading"
          title={`Loading ${languageLabel} tricks`}
          skeletonRows={5}
        />
      ) : visibleTricks.length === 0 ? (
        <EmptyState
          icon={Code2}
          title={
            tricks.length === 0
              ? emptyTitle
              : scope === 'due'
                ? `No ${languageLabel} tricks due right now`
                : `No matching ${languageLabel} tricks`
          }
          description={
            tricks.length === 0
              ? emptyDescription
              : searchQuery || categoryFilter !== 'all'
                ? 'Try clearing your search or category filter.'
                : 'Switch to All to browse or test yourself with Recall mode.'
          }
          action={
            searchQuery || categoryFilter !== 'all' || scope !== 'all'
              ? {
                  label: 'Show all',
                  onClick: () => {
                    setSearchQuery('');
                    setCategoryFilter('all');
                    setScope('all');
                  },
                }
              : undefined
          }
        />
      ) : (
        <div className="surface overflow-hidden divide-y divide-[var(--border-subtle)]">
          {visibleTricks.map((trick) => {
            const isOverdue = trick.nextRevisionDate < today;
            const isDueToday = trick.nextRevisionDate === today;
            const isExpanded = expandedIds.has(trick.id);
            const isPurposeHidden = recallMode && !revealedIds.has(trick.id);

            return (
              <div key={trick.id} className="bg-[var(--bg-surface)]">
                <div className="px-3 py-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 hover:bg-[var(--bg-elevated)] transition-colors">
                  {/* Left: Expand + Method + Purpose + Meta */}
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleToggleExpand(trick.id)}
                      aria-expanded={isExpanded}
                      aria-label={`${isExpanded ? 'Collapse' : 'Expand'} details for ${trick.method}`}
                      className="mt-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 p-0.5"
                    >
                      {isExpanded ? (
                        <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <HighlightedMethod code={trick.method} language={language} />
                        <span className="tag !h-[18px] !text-[10px] !px-1.5">
                          {trick.category}
                        </span>
                        <span
                          className={`tag !h-[18px] !text-[10px] !px-1.5 font-mono-tabular ${
                            isOverdue ? 'tag-overdue' : isDueToday ? 'tag-due' : ''
                          }`}
                        >
                          {formatRelativeDue(trick.nextRevisionDate, today)}
                        </span>
                        {trick.revisionCount > 0 ? (
                          <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                            {trick.revisionCount} rev
                          </span>
                        ) : null}
                      </div>

                      {isPurposeHidden ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] text-[var(--text-muted)] italic">
                            Purpose hidden
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleReveal(trick.id)}
                            className="btn btn-xs"
                          >
                            <Eye size={12} strokeWidth={1.75} aria-hidden="true" />
                            <span>Reveal</span>
                          </button>
                        </div>
                      ) : (
                        <p className="text-[12px] text-[var(--text-secondary)] leading-[1.4]">
                          {trick.purpose}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: 1-Click Ratings + Edit/Delete */}
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2 shrink-0">
                    <div
                      className="grid grid-cols-2 min-[430px]:grid-cols-4 sm:flex gap-1.5 sm:gap-1"
                      role="group"
                      aria-label={`Rate ${trick.method}`}
                    >
                      {RATING_BUTTONS.map(({ rating, label }) => {
                        const suggestion = suggestNextRevision(
                          trick.ladderStep,
                          rating,
                          today,
                        );
                        return (
                          <button
                            key={rating}
                            type="button"
                            data-rating={rating}
                            onClick={() => void handleRate(trick, rating)}
                            title={`Next: ${suggestion.suggestedDays}d (${formatShortDate(suggestion.suggestedDate)})`}
                            className="btn-rating"
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1 justify-end">
                      <button
                        type="button"
                        onClick={() => openEdit(trick)}
                        aria-label={`Edit ${trick.method}`}
                        title="Edit"
                        className="btn btn-ghost btn-xs !px-1.5"
                      >
                        <Pencil size={13} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(trick)}
                        aria-label={`Delete ${trick.method}`}
                        title="Delete"
                        className="btn btn-ghost btn-xs !px-1.5 hover:!text-[var(--sem-red)]"
                      >
                        <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expanded Detail Panel */}
                {isExpanded ? (
                  <div className="px-3 pb-3 pt-2 sm:pl-9 border-t border-[var(--border-subtle)] bg-[var(--bg-input)] flex flex-col gap-2.5">
                    {trick.example ? (
                      <JavaCodeViewer code={trick.example} language={language} compact />
                    ) : null}

                    {trick.notes ? (
                      <p className="text-[12px] text-[var(--text-secondary)] whitespace-pre-wrap">
                        {trick.notes}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)] font-mono-tabular">
                      <span>Added: {formatShortDate(trick.dateAdded)}</span>
                      <span>Next: {formatShortDate(trick.nextRevisionDate)}</span>
                      <span>Ladder step: {trick.ladderStep + 1}/5</span>
                    </div>

                    {trick.attempts.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          <History size={12} strokeWidth={1.75} aria-hidden="true" />
                          <span>Revision history ({trick.attempts.length})</span>
                        </div>
                        <div className="divide-y divide-[var(--border-subtle)] rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
                          {[...trick.attempts].reverse().map((attempt) => (
                            <div
                              key={attempt.id}
                              className="px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="flex items-center gap-2">
                                <span className={`tag !h-[17px] !text-[10px] ${getRatingTagClass(attempt.rating)}`}>
                                  {formatRatingLabel(attempt.rating)}
                                </span>
                                <span className="font-mono-tabular text-[var(--text-secondary)]">
                                  {formatShortDate(attempt.date)}
                                </span>
                              </div>
                              <span className="font-mono-tabular text-[var(--text-muted)]">
                                +{attempt.intervalDaysChosen}d → {formatShortDate(attempt.scheduledNextDate)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        No revisions logged yet.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Dialog */}
      <dialog
        ref={editDialogRef}
        aria-labelledby={editTitleId}
        className="w-[min(520px,calc(100vw-24px))] m-auto"
      >
        {editDraft && editingTrick ? (
          <form onSubmit={(e) => void handleSaveEdit(e)} className="flex flex-col">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-default)]">
              <h2
                id={editTitleId}
                className="text-[14px] font-semibold text-[var(--text-primary)]"
              >
                Edit {languageLabel} Trick
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditDraft(null);
                  setEditError(null);
                }}
                aria-label="Close edit dialog"
                className="btn btn-ghost btn-xs !px-1.5"
              >
                <X size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="px-4 py-3 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor={editMethodId}
                  className="text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Method
                </label>
                <input
                  id={editMethodId}
                  type="text"
                  value={editDraft.method}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, method: e.target.value })
                  }
                  className="field-control font-mono text-[12px]"
                  spellCheck={false}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor={editPurposeId}
                  className="text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Purpose
                </label>
                <input
                  id={editPurposeId}
                  type="text"
                  value={editDraft.purpose}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, purpose: e.target.value })
                  }
                  className="field-control text-[12px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor={editCategoryId}
                    className="text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    Category
                  </label>
                  <select
                    id={editCategoryId}
                    value={editDraft.category}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        category: e.target.value as TCategory,
                      })
                    }
                    className="field-control text-[12px]"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor={editDateId}
                    className="text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    Next revision date
                  </label>
                  <input
                    id={editDateId}
                    type="date"
                    value={editDraft.nextRevisionDate}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        nextRevisionDate: e.target.value,
                      })
                    }
                    className="field-control font-mono-tabular text-[12px]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor={editExampleId}
                  className="text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Example snippet (optional)
                </label>
                <textarea
                  id={editExampleId}
                  value={editDraft.example}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, example: e.target.value })
                  }
                  rows={3}
                  className="field-control !h-auto py-1.5 font-mono text-[12px]"
                  spellCheck={false}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor={editNotesId}
                  className="text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Notes (optional)
                </label>
                <textarea
                  id={editNotesId}
                  value={editDraft.notes}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, notes: e.target.value })
                  }
                  rows={2}
                  className="field-control !h-auto py-1.5 text-[12px]"
                />
              </div>

              {editError ? (
                <div role="alert" className="text-[12px] text-[var(--sem-red)]">
                  {editError}
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
              <button
                type="button"
                onClick={() => {
                  setEditDraft(null);
                  setEditError(null);
                }}
                className="btn btn-ghost btn-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="btn btn-primary btn-sm"
              >
                Save changes
              </button>
            </div>
          </form>
        ) : null}
      </dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Delete ${languageLabel} trick?`}
        description={
          deleteTarget
            ? `Remove "${deleteTarget.method}" and its revision history from your ${languageLabel} Tricks list.`
            : ''
        }
        confirmLabel="Delete"
        variant="danger"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
