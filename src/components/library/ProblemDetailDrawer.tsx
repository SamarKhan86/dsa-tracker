import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Compass,
  ExternalLink,
  Pencil,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AttemptRecord,
  ConfidenceLevel,
  Difficulty,
  ProblemRecord,
  RevisionRating,
  SolveMode,
} from '../../types/models';
import {
  diffDays,
  formatRelativeDue,
  formatShortDate,
  isValidDateString,
  parseDateParts,
} from '../../lib/dateUtils';
import {
  QUICK_INTERVAL_PRESETS,
  inferLadderStepForDays,
  suggestNextRevision,
} from '../../lib/revisionEngine';
import { isGfgProblemUrl, parseGfgUrl } from '../../lib/gfgSearch';
import { parseLeetCodeUrl } from '../../lib/leetcodeSearch';
import { getSafeExternalUrl } from '../../lib/urlSafety';
import {
  CONFIDENCE_LABELS,
  ConfidenceBadge,
  ConfidencePicker,
} from '../shared/ConfidencePicker';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { DifficultyTag } from '../shared/DifficultyTag';
import { JavaCodeViewer } from '../shared/JavaCodeViewer';
import { RelatedProblemsPicker } from '../shared/RelatedProblemsPicker';
import { TaxonomyPicker } from '../shared/TaxonomyPicker';

export interface ProblemDetailDrawerProps {
  problem: ProblemRecord | null;
  allProblems: ProblemRecord[];
  today: string;
  initialMode?: 'view' | 'edit' | 'revisit';
  onClose: () => void;
  onSelectProblem: (problemId: string) => void;
  onUpdateProblem: (updated: ProblemRecord) => Promise<void>;
  onDeleteProblem: (problemId: string) => Promise<void>;
  onRateRevision: (
    problemId: string,
    rating: RevisionRating,
    opts?: {
      overrideDays?: number;
      overrideNextDate?: string;
      timeTakenMinutes?: number;
      confidence?: ConfidenceLevel;
      notes?: string;
      patternTrigger?: string;
    },
  ) => Promise<void>;
  onLogRevisit: (
    problem: ProblemRecord,
    input: {
      date: string;
      solveMode: SolveMode;
      confidence: ConfidenceLevel;
      timeTakenMinutes?: number;
      notes?: string;
      patternTrigger?: string;
      nextRevisionDate?: string;
    },
  ) => Promise<void>;
}

type DrawerMode = 'view' | 'edit' | 'revisit';

interface EditDraft {
  title: string;
  leetcodeNumber: string;
  url: string;
  difficulty: Difficulty;
  dateSolved: string;
  nextRevisionDate: string;
  confidence: ConfidenceLevel;
  solveMode: SolveMode;
  timeTakenMinutes: string;
  patternTrigger: string;
  notes: string;
  javaSolution: string;
  timeComplexity: string;
  spaceComplexity: string;
  topics: string[];
  patterns: string[];
  striverStep: string | undefined;
  customTags: string[];
  relatedProblemIds: string[];
}

const RATING_OPTIONS: ReadonlyArray<{
  rating: RevisionRating;
  label: string;
}> = [
  { rating: 'forgot', label: 'Forgot' },
  { rating: 'hint', label: 'Hint' },
  { rating: 'remembered', label: 'Remembered' },
  { rating: 'independent', label: 'Solved' },
];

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

function createEditDraft(problem: ProblemRecord): EditDraft {
  return {
    title: problem.title,
    leetcodeNumber:
      problem.leetcodeNumber !== undefined ? String(problem.leetcodeNumber) : '',
    url: problem.url,
    difficulty: problem.difficulty,
    dateSolved: problem.dateSolved,
    nextRevisionDate: problem.nextRevisionDate,
    confidence: problem.confidence,
    solveMode: problem.solveMode,
    timeTakenMinutes:
      problem.timeTakenMinutes !== undefined ? String(problem.timeTakenMinutes) : '',
    patternTrigger: problem.patternTrigger,
    notes: problem.notes,
    javaSolution: problem.javaSolution ?? '',
    timeComplexity: problem.timeComplexity ?? '',
    spaceComplexity: problem.spaceComplexity ?? '',
    topics: [...problem.topics],
    patterns: [...problem.patterns],
    striverStep: problem.striverStep,
    customTags: [...problem.customTags],
    relatedProblemIds: [...problem.relatedProblemIds],
  };
}

function isDraftDirty(draft: EditDraft, problem: ProblemRecord): boolean {
  const baseline = createEditDraft(problem);
  return JSON.stringify(draft) !== JSON.stringify(baseline);
}

function isOutsideDialog(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

function sortAttemptsNewestFirst(attempts: readonly AttemptRecord[]): AttemptRecord[] {
  return attempts
    .map((attempt, index) => ({ attempt, index }))
    .sort((a, b) => {
      if (a.attempt.timestamp !== b.attempt.timestamp) {
        return b.attempt.timestamp.localeCompare(a.attempt.timestamp);
      }
      if (a.attempt.date !== b.attempt.date) {
        return b.attempt.date.localeCompare(a.attempt.date);
      }
      return b.index - a.index;
    })
    .map((item) => item.attempt);
}

export function ProblemDetailDrawer({
  problem,
  allProblems,
  today,
  initialMode = 'view',
  onClose,
  onSelectProblem,
  onUpdateProblem,
  onDeleteProblem,
  onRateRevision,
  onLogRevisit,
}: ProblemDetailDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  const [mode, setMode] = useState<DrawerMode>(initialMode);
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Edit mode draft
  const [draft, setDraft] = useState<EditDraft | null>(
    problem ? createEditDraft(problem) : null,
  );

  // Inline Quick Action panel state (Rate Revision vs Log Revisit)
  const [actionTab, setActionTab] = useState<'revision' | 'revisit'>('revision');
  const [showRevisionExtras, setShowRevisionExtras] = useState(false);
  const [revOverrideDays, setRevOverrideDays] = useState<number | undefined>(undefined);
  const [revOverrideDate, setRevOverrideDate] = useState('');
  const [revMinutes, setRevMinutes] = useState('');
  const [revConfidence, setRevConfidence] = useState<ConfidenceLevel | undefined>(undefined);
  const [revNotes, setRevNotes] = useState('');
  const [revTrigger, setRevTrigger] = useState('');

  // Revisit form state
  const [revisitDate, setRevisitDate] = useState(today);
  const [revisitSolveMode, setRevisitSolveMode] = useState<SolveMode>('independent');
  const [revisitConfidence, setRevisitConfidence] = useState<ConfidenceLevel>(3);
  const [revisitMinutes, setRevisitMinutes] = useState('');
  const [revisitNextDate, setRevisitNextDate] = useState('');
  const [revisitTrigger, setRevisitTrigger] = useState('');
  const [revisitNotes, setRevisitNotes] = useState('');

  // Nested confirm dialogs
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [discardAction, setDiscardAction] = useState<'close' | 'cancel-edit'>('close');

  const prevProblemIdRef = useRef<string | null>(null);
  const prevInitialModeRef = useRef<DrawerMode>(initialMode);
  const requestCloseRef = useRef<() => void>(() => {});
  const isOpen = problem !== null;
  const referenceYear = useMemo(() => parseDateParts(today).year, [today]);

  // Synchronize state when opening, switching problem, or changing requested initialMode
  useEffect(() => {
    if (!problem) {
      prevProblemIdRef.current = null;
      prevInitialModeRef.current = initialMode;
      setNavHistory([]);
      setDeleteConfirmOpen(false);
      setDiscardConfirmOpen(false);
      setFormError(null);
      setStatusMessage(null);
      return;
    }

    const switchedProblem = prevProblemIdRef.current !== problem.id;
    const modeChanged = prevInitialModeRef.current !== initialMode;
    prevProblemIdRef.current = problem.id;
    prevInitialModeRef.current = initialMode;

    if (switchedProblem) {
      const nextMode = initialMode ?? 'view';
      setMode(nextMode);
      setActionTab(nextMode === 'revisit' ? 'revisit' : 'revision');
      setDraft(createEditDraft(problem));
      setFormError(null);
      setStatusMessage(null);
      setShowRevisionExtras(false);
      setRevOverrideDays(undefined);
      setRevOverrideDate('');
      setRevMinutes('');
      setRevConfidence(undefined);
      setRevNotes('');
      setRevTrigger('');
      setRevisitDate(today);
      setRevisitSolveMode(problem.solveMode);
      setRevisitConfidence(problem.confidence);
      setRevisitMinutes('');
      setRevisitNextDate('');
      setRevisitTrigger('');
      setRevisitNotes('');
      if (bodyRef.current) {
        bodyRef.current.scrollTop = 0;
      }
    } else if (modeChanged) {
      setMode(initialMode);
      if (initialMode === 'revisit') {
        setActionTab('revisit');
      } else if (initialMode === 'edit') {
        setDraft(createEditDraft(problem));
      }
      setFormError(null);
    }
  }, [problem, initialMode, today]);

  // Manage native <dialog> top-layer modal open/close & focus restoration
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;

    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }

    return () => {
      if (dialog.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus();
      }
    };
  }, [isOpen]);

  const requestClose = () => {
    if (busy) return;
    if (mode === 'edit' && draft && problem && isDraftDirty(draft, problem)) {
      setDiscardAction('close');
      setDiscardConfirmOpen(true);
      return;
    }
    onClose();
  };
  requestCloseRef.current = requestClose;

  const requestCancelEdit = () => {
    if (busy) return;
    if (draft && problem && isDraftDirty(draft, problem)) {
      setDiscardAction('cancel-edit');
      setDiscardConfirmOpen(true);
      return;
    }
    setFormError(null);
    setMode('view');
  };

  // Handle native cancel (Esc) and outside scrim clicks
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;

    const handleCancel = (event: Event) => {
      event.preventDefault();
      if (deleteConfirmOpen || discardConfirmOpen) return;
      requestCloseRef.current();
    };

    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      if (deleteConfirmOpen || discardConfirmOpen) {
        pressedOutside = false;
        return;
      }
      pressedOutside = isOutsideDialog(event, dialog);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (
        pressedOutside &&
        !deleteConfirmOpen &&
        !discardConfirmOpen &&
        isOutsideDialog(event, dialog)
      ) {
        requestCloseRef.current();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isOpen, deleteConfirmOpen, discardConfirmOpen]);

  const sortedAttempts = useMemo(
    () => (problem ? sortAttemptsNewestFirst(problem.attempts) : []),
    [problem],
  );

  if (!problem) {
    return null;
  }

  const safeUrl = getSafeExternalUrl(problem.url);
  const dueDelta = diffDays(today, problem.nextRevisionDate);
  const isOverdue = dueDelta < 0;
  const isDueToday = dueDelta === 0;

  const enterEditMode = () => {
    setDraft(createEditDraft(problem));
    setFormError(null);
    setStatusMessage(null);
    setMode('edit');
  };

  const handleJumpToRelated = (targetId: string) => {
    if (targetId === problem.id) return;
    setNavHistory((prev) =>
      prev[prev.length - 1] === problem.id ? prev : [...prev, problem.id],
    );
    onSelectProblem(targetId);
  };

  const handleNavigateBack = () => {
    if (navHistory.length === 0) return;
    const previousId = navHistory[navHistory.length - 1];
    setNavHistory((prev) => prev.slice(0, -1));
    onSelectProblem(previousId);
  };

  const handleSaveEdit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!draft || busy) return;

    const trimmedTitle = draft.title.trim();
    if (!trimmedTitle) {
      setFormError('Title is required.');
      return;
    }

    let parsedLcNumber: number | undefined;
    const lcRaw = draft.leetcodeNumber.trim();
    if (lcRaw !== '') {
      const n = Number(lcRaw);
      if (!Number.isInteger(n) || n < 1) {
        setFormError('LeetCode # must be a positive whole number.');
        return;
      }
      parsedLcNumber = n;
    }

    const trimmedUrl = draft.url.trim();
    let validatedUrl = '';
    if (trimmedUrl !== '') {
      const safe = getSafeExternalUrl(trimmedUrl);
      if (!safe) {
        setFormError('Problem URL must be a valid http:// or https:// URL.');
        return;
      }
      validatedUrl = safe;
    }

    if (!isValidDateString(draft.dateSolved)) {
      setFormError('Date Solved must be a valid YYYY-MM-DD date.');
      return;
    }
    if (!isValidDateString(draft.nextRevisionDate)) {
      setFormError('Next Revision Date must be a valid YYYY-MM-DD date.');
      return;
    }

    let parsedMinutes: number | undefined;
    const minRaw = draft.timeTakenMinutes.trim();
    if (minRaw !== '') {
      const m = Number(minRaw);
      if (!Number.isFinite(m) || m < 0) {
        setFormError('Time taken must be 0 or more minutes.');
        return;
      }
      parsedMinutes = Math.round(m);
    }

    const nextLadderStep =
      draft.nextRevisionDate !== problem.nextRevisionDate
        ? inferLadderStepForDays(Math.max(0, diffDays(today, draft.nextRevisionDate)))
        : problem.ladderStep;

    const syncedAttempts =
      draft.dateSolved !== problem.dateSolved
        ? problem.attempts.map((attempt) =>
            attempt.kind === 'initial'
              ? { ...attempt, date: draft.dateSolved }
              : attempt,
          )
        : problem.attempts;

    const nextSlug =
      validatedUrl !== problem.url
        ? parseLeetCodeUrl(validatedUrl)?.slug ?? parseGfgUrl(validatedUrl)?.slug
        : problem.slug;

    setFormError(null);
    setBusy(true);
    try {
      const updated: ProblemRecord = {
        ...problem,
        title: trimmedTitle,
        leetcodeNumber: parsedLcNumber,
        slug: nextSlug,
        url: validatedUrl,
        difficulty: draft.difficulty,
        dateSolved: draft.dateSolved,
        nextRevisionDate: draft.nextRevisionDate,
        ladderStep: nextLadderStep,
        attempts: syncedAttempts,
        confidence: draft.confidence,
        solveMode: draft.solveMode,
        timeTakenMinutes: parsedMinutes,
        patternTrigger: draft.patternTrigger.trim(),
        notes: draft.notes,
        javaSolution: draft.javaSolution.trim() ? draft.javaSolution : undefined,
        timeComplexity: draft.timeComplexity.trim() || undefined,
        spaceComplexity: draft.spaceComplexity.trim() || undefined,
        topics: draft.topics,
        patterns: draft.patterns,
        striverStep: draft.striverStep,
        customTags: draft.customTags,
        relatedProblemIds: draft.relatedProblemIds.filter((id) => id !== problem.id),
        updatedAt: new Date().toISOString(),
      };
      await onUpdateProblem(updated);
      setMode('view');
      setStatusMessage('Changes saved.');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save changes. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleQuickRate = async (rating: RevisionRating) => {
    if (busy) return;
    setFormError(null);

    if (revOverrideDate && !isValidDateString(revOverrideDate)) {
      setFormError('Custom next revision date must be a valid YYYY-MM-DD date.');
      return;
    }

    let parsedMinutes: number | undefined;
    if (revMinutes.trim() !== '') {
      const m = Number(revMinutes.trim());
      if (!Number.isFinite(m) || m < 0) {
        setFormError('Revision time must be 0 or more minutes.');
        return;
      }
      parsedMinutes = Math.round(m);
    }

    const opts: {
      overrideDays?: number;
      overrideNextDate?: string;
      timeTakenMinutes?: number;
      confidence?: ConfidenceLevel;
      notes?: string;
      patternTrigger?: string;
    } = {};

    if (revOverrideDate) {
      opts.overrideNextDate = revOverrideDate;
    } else if (revOverrideDays !== undefined) {
      opts.overrideDays = revOverrideDays;
    }
    if (parsedMinutes !== undefined) opts.timeTakenMinutes = parsedMinutes;
    if (revConfidence !== undefined) opts.confidence = revConfidence;
    if (revNotes.trim() !== '') opts.notes = revNotes.trim();
    if (revTrigger.trim() !== '') opts.patternTrigger = revTrigger.trim();

    setBusy(true);
    try {
      await onRateRevision(
        problem.id,
        rating,
        Object.keys(opts).length > 0 ? opts : undefined,
      );
      setRevOverrideDays(undefined);
      setRevOverrideDate('');
      setRevMinutes('');
      setRevConfidence(undefined);
      setRevNotes('');
      setRevTrigger('');
      setShowRevisionExtras(false);
      setStatusMessage(`Recorded revision (${RATING_LABEL[rating]}).`);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to record revision rating.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRevisit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;

    if (!isValidDateString(revisitDate)) {
      setFormError('Revisit date must be a valid YYYY-MM-DD date.');
      return;
    }
    if (revisitNextDate && !isValidDateString(revisitNextDate)) {
      setFormError('Next revision date must be a valid YYYY-MM-DD date.');
      return;
    }

    let parsedMinutes: number | undefined;
    if (revisitMinutes.trim() !== '') {
      const m = Number(revisitMinutes.trim());
      if (!Number.isFinite(m) || m < 0) {
        setFormError('Revisit duration must be 0 or more minutes.');
        return;
      }
      parsedMinutes = Math.round(m);
    }

    setFormError(null);
    setBusy(true);
    try {
      await onLogRevisit(problem, {
        date: revisitDate,
        solveMode: revisitSolveMode,
        confidence: revisitConfidence,
        ...(parsedMinutes !== undefined ? { timeTakenMinutes: parsedMinutes } : {}),
        ...(revisitNotes.trim() !== '' ? { notes: revisitNotes.trim() } : {}),
        ...(revisitTrigger.trim() !== '' ? { patternTrigger: revisitTrigger.trim() } : {}),
        ...(revisitNextDate ? { nextRevisionDate: revisitNextDate } : {}),
      });
      setRevisitMinutes('');
      setRevisitNextDate('');
      setRevisitTrigger('');
      setRevisitNotes('');
      setMode('view');
      setActionTab('revision');
      setStatusMessage('Revisit logged to attempt timeline.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to log revisit.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onDeleteProblem(problem.id);
      setDeleteConfirmOpen(false);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to delete problem.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && mode === 'edit') {
            e.preventDefault();
            void handleSaveEdit();
          }
        }}
        className="drawer-panel !fixed !inset-y-0 !right-0 !left-auto !m-0 !p-0 !w-[min(580px,100vw)] !h-dvh !max-h-dvh !max-w-none !rounded-none !border-0 !border-l !border-[var(--border-control)]"
      >
        {/* Sticky Drawer Header */}
        <header className="shrink-0 flex flex-col gap-2 px-4 py-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {navHistory.length > 0 ? (
                <button
                  type="button"
                  onClick={handleNavigateBack}
                  className="btn btn-ghost btn-xs !px-1.5"
                  aria-label="Back to previous problem"
                >
                  <ArrowLeft size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Back</span>
                </button>
              ) : null}

              {problem.leetcodeNumber !== undefined ? (
                <span className="font-mono-tabular text-[12px] text-[var(--text-muted)] shrink-0">
                  #{problem.leetcodeNumber}
                </span>
              ) : isGfgProblemUrl(problem.url) ? (
                <span className="font-mono-tabular text-[12px] text-[var(--text-muted)] shrink-0">
                  GFG
                </span>
              ) : null}

              <h1
                id={titleId}
                className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] leading-[1.3] break-words"
              >
                {problem.title}
              </h1>

              {safeUrl ? (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${problem.title} externally`}
                  title={safeUrl}
                  className="inline-flex items-center text-[var(--accent-text)] hover:underline shrink-0"
                >
                  <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
                </a>
              ) : null}

              <DifficultyTag difficulty={problem.difficulty} compact />
            </div>

            <button
              type="button"
              onClick={requestClose}
              aria-label="Close problem drawer"
              className="btn btn-ghost btn-xs !px-1.5 shrink-0"
            >
              <X size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {mode === 'edit' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={requestCancelEdit}
                  className="btn btn-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void handleSaveEdit();
                  }}
                  className="btn btn-primary btn-xs"
                >
                  <Check size={12} strokeWidth={2} aria-hidden="true" />
                  <span>{busy ? 'Saving…' : 'Save changes'}</span>
                </button>
                <span className="hidden sm:inline text-[11px] text-[var(--text-muted)]">
                  <kbd className="kbd">Ctrl</kbd>+<kbd className="kbd">Enter</kbd>
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={enterEditMode}
                  className="btn btn-xs"
                >
                  <Pencil size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionTab('revisit');
                    setMode((prev) => (prev === 'revisit' ? 'view' : 'revisit'));
                    setFormError(null);
                  }}
                  aria-pressed={mode === 'revisit' || actionTab === 'revisit'}
                  className={`btn btn-xs ${
                    actionTab === 'revisit' ? '!border-[var(--accent-border)] !bg-[var(--accent-subtle)] !text-[var(--accent-text)]' : ''
                  }`}
                >
                  <RotateCw size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span>Revisit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  className="btn btn-ghost btn-xs hover:!text-[var(--sem-red-text)]"
                >
                  <Trash2 size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            )}

            {statusMessage ? (
              <span role="status" className="text-[11px] text-[var(--sem-green-text)]">
                {statusMessage}
              </span>
            ) : null}
          </div>
        </header>

        {/* Scrollable Body */}
        <div
          ref={bodyRef}
          className="flex-1 overflow-y-auto scroll-thin px-4 py-4 flex flex-col gap-5"
        >
          {formError ? (
            <div
              role="alert"
              className="rounded-[4px] border border-[var(--sem-red-border)] bg-[var(--sem-red-bg)] px-3 py-2 text-[12px] text-[var(--sem-red-text)]"
            >
              {formError}
            </div>
          ) : null}

          {mode === 'edit' && draft ? (
            /* ── EDIT MODE FORM ───────────────────────────────────────── */
            <form
              id="problem-edit-form"
              noValidate
              onSubmit={(e) => {
                void handleSaveEdit(e);
              }}
              className="flex flex-col gap-4"
            >
              {/* Identity: Title, LC#, Difficulty */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3">
                  <label htmlFor="edit-lc-num" className="field-label">
                    LeetCode #
                  </label>
                  <input
                    id="edit-lc-num"
                    type="number"
                    min={1}
                    step={1}
                    value={draft.leetcodeNumber}
                    onChange={(e) =>
                      setDraft({ ...draft, leetcodeNumber: e.target.value })
                    }
                    placeholder="560"
                    className="field-control field-control-sm font-mono-tabular"
                  />
                </div>
                <div className="sm:col-span-9">
                  <label htmlFor="edit-title" className="field-label">
                    Title <span className="text-[var(--sem-red-text)]">*</span>
                  </label>
                  <input
                    id="edit-title"
                    type="text"
                    required
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="field-control field-control-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label htmlFor="edit-url" className="field-label">
                    Problem URL
                  </label>
                  <input
                    id="edit-url"
                    type="url"
                    value={draft.url}
                    onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                    placeholder="https://leetcode.com/problems/..."
                    className="field-control field-control-sm font-mono-tabular"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label htmlFor="edit-difficulty" className="field-label">
                    Difficulty
                  </label>
                  <select
                    id="edit-difficulty"
                    value={draft.difficulty}
                    onChange={(e) =>
                      setDraft({ ...draft, difficulty: e.target.value as Difficulty })
                    }
                    className="field-control field-control-sm"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
              </div>

              {/* Dates & Time */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="edit-date-solved" className="field-label">
                    Date Solved
                  </label>
                  <input
                    id="edit-date-solved"
                    type="date"
                    required
                    value={draft.dateSolved}
                    onChange={(e) =>
                      setDraft({ ...draft, dateSolved: e.target.value })
                    }
                    className="field-control field-control-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="edit-next-rev" className="field-label">
                    Next Revision
                  </label>
                  <input
                    id="edit-next-rev"
                    type="date"
                    required
                    value={draft.nextRevisionDate}
                    onChange={(e) =>
                      setDraft({ ...draft, nextRevisionDate: e.target.value })
                    }
                    className="field-control field-control-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="edit-minutes" className="field-label">
                    Time (min)
                  </label>
                  <input
                    id="edit-minutes"
                    type="number"
                    min={0}
                    step={1}
                    value={draft.timeTakenMinutes}
                    onChange={(e) =>
                      setDraft({ ...draft, timeTakenMinutes: e.target.value })
                    }
                    placeholder="25"
                    className="field-control field-control-sm font-mono-tabular"
                  />
                </div>
              </div>

              {/* Solve Mode & Confidence */}
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <span className="field-label">Solve Mode</span>
                  <div className="segmented" role="group" aria-label="Solve mode">
                    <button
                      type="button"
                      aria-pressed={draft.solveMode === 'independent'}
                      onClick={() => setDraft({ ...draft, solveMode: 'independent' })}
                      className="segmented-item"
                    >
                      Solo
                    </button>
                    <button
                      type="button"
                      aria-pressed={draft.solveMode === 'hint'}
                      onClick={() => setDraft({ ...draft, solveMode: 'hint' })}
                      className="segmented-item"
                    >
                      Hint
                    </button>
                  </div>
                </div>

                <div>
                  <span className="field-label">Confidence</span>
                  <ConfidencePicker
                    value={draft.confidence}
                    onChange={(level) => setDraft({ ...draft, confidence: level })}
                    showLabel
                  />
                </div>
              </div>

              {/* Pattern Trigger */}
              <div>
                <label htmlFor="edit-pattern-trigger" className="field-label">
                  Pattern Trigger / Why I Got Stuck
                </label>
                <input
                  id="edit-pattern-trigger"
                  type="text"
                  value={draft.patternTrigger}
                  onChange={(e) =>
                    setDraft({ ...draft, patternTrigger: e.target.value })
                  }
                  placeholder="Key signal that reveals the optimal pattern…"
                  className="field-control field-control-sm"
                />
              </div>

              {/* Taxonomy Picker (Topics, Patterns, Striver A2Z, Custom Tags) */}
              <div className="pt-3 border-t border-[var(--border-subtle)]">
                <TaxonomyPicker
                  topics={draft.topics}
                  onTopicsChange={(topics) => setDraft({ ...draft, topics })}
                  patterns={draft.patterns}
                  onPatternsChange={(patterns) => setDraft({ ...draft, patterns })}
                  striverStep={draft.striverStep}
                  onStriverStepChange={(striverStep) =>
                    setDraft({ ...draft, striverStep })
                  }
                  customTags={draft.customTags}
                  onCustomTagsChange={(customTags) => setDraft({ ...draft, customTags })}
                  layout="full"
                  showStriver
                  showCustomTags
                />
              </div>

              {/* Complexity */}
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--border-subtle)]">
                <div>
                  <label htmlFor="edit-time-complexity" className="field-label">
                    Time Complexity
                  </label>
                  <input
                    id="edit-time-complexity"
                    type="text"
                    value={draft.timeComplexity}
                    onChange={(e) =>
                      setDraft({ ...draft, timeComplexity: e.target.value })
                    }
                    placeholder="O(n)"
                    className="field-control field-control-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="edit-space-complexity" className="field-label">
                    Space Complexity
                  </label>
                  <input
                    id="edit-space-complexity"
                    type="text"
                    value={draft.spaceComplexity}
                    onChange={(e) =>
                      setDraft({ ...draft, spaceComplexity: e.target.value })
                    }
                    placeholder="O(n)"
                    className="field-control field-control-sm font-mono-tabular"
                  />
                </div>
              </div>

              {/* Personal Notes */}
              <div>
                <label htmlFor="edit-notes" className="field-label">
                  Personal Notes
                </label>
                <textarea
                  id="edit-notes"
                  rows={4}
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  placeholder="Edge cases, invariants, mistakes to avoid…"
                  className="field-control text-[13px] leading-[1.5]"
                />
              </div>

              {/* Java Solution */}
              <div>
                <label htmlFor="edit-java-solution" className="field-label">
                  Java Solution
                </label>
                <textarea
                  id="edit-java-solution"
                  rows={9}
                  spellCheck={false}
                  value={draft.javaSolution}
                  onChange={(e) =>
                    setDraft({ ...draft, javaSolution: e.target.value })
                  }
                  placeholder={'class Solution {\n  // Paste clean Java solution\n}'}
                  className="field-control font-mono text-[12px] leading-[1.55]"
                />
              </div>

              {/* Related Problems */}
              <div className="pt-3 border-t border-[var(--border-subtle)]">
                <span className="field-label">Related Problems</span>
                <RelatedProblemsPicker
                  problems={allProblems}
                  selectedIds={draft.relatedProblemIds}
                  excludeId={problem.id}
                  onChange={(relatedProblemIds) =>
                    setDraft({ ...draft, relatedProblemIds })
                  }
                />
              </div>

              {/* Form Footer Buttons */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={requestCancelEdit}
                  className="btn btn-sm"
                >
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                  {busy ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          ) : (
            /* ── VIEW / REVISIT MODE ──────────────────────────────────── */
            <>
              {/* 1. Pattern Trigger Callout */}
              <section
                aria-label="Pattern trigger"
                className="rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-input)] px-3 py-2.5"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  <Compass size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span>Pattern Trigger</span>
                </div>
                {problem.patternTrigger ? (
                  <p className="mt-1 text-[13px] leading-[1.5] text-[var(--text-primary)]">
                    {problem.patternTrigger}
                  </p>
                ) : (
                  <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                    No pattern trigger saved yet.
                  </p>
                )}
              </section>

              {/* 2. Metadata Strip */}
              <section aria-label="Problem metadata" className="flex flex-col gap-3">
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-[12px]">
                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">Date Solved</dt>
                    <dd className="mt-0.5 font-mono-tabular text-[var(--text-primary)]">
                      {formatShortDate(problem.dateSolved, { includeYear: true })}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">Next Revision</dt>
                    <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono-tabular">
                      <span
                        className={
                          isOverdue
                            ? 'text-[var(--sem-red-text)] font-medium'
                            : isDueToday
                              ? 'text-[var(--accent-text)] font-medium'
                              : 'text-[var(--text-primary)]'
                        }
                      >
                        {formatShortDate(problem.nextRevisionDate, { referenceYear })}
                      </span>
                      <span
                        className={`text-[11px] ${
                          isOverdue
                            ? 'text-[var(--sem-red-text)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        ({formatRelativeDue(problem.nextRevisionDate, today)})
                      </span>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">Confidence</dt>
                    <dd className="mt-0.5 flex items-center gap-1.5">
                      <ConfidenceBadge level={problem.confidence} showDots />
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {CONFIDENCE_LABELS[problem.confidence]}
                      </span>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">Solve Mode</dt>
                    <dd className="mt-0.5">
                      <span
                        className={`tag ${
                          problem.solveMode === 'independent' ? 'tag-solved' : 'tag-hint'
                        }`}
                      >
                        {problem.solveMode === 'independent' ? 'Independent' : 'With Hint'}
                      </span>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">Time Taken</dt>
                    <dd className="mt-0.5 font-mono-tabular text-[var(--text-primary)]">
                      {problem.timeTakenMinutes !== undefined
                        ? `${problem.timeTakenMinutes} min`
                        : '—'}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">Attempts</dt>
                    <dd className="mt-0.5 font-mono-tabular text-[var(--text-primary)]">
                      {problem.attempts.length} total · {problem.revisionCount} rev
                    </dd>
                  </div>
                </dl>

                {/* Topics, Patterns, Striver A2Z, Custom Tags */}
                {(problem.topics.length > 0 ||
                  problem.patterns.length > 0 ||
                  problem.striverStep ||
                  problem.customTags.length > 0) ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                    {problem.striverStep ? (
                      <span className="tag" title={problem.striverStep}>
                        {problem.striverStep}
                      </span>
                    ) : null}
                    {problem.topics.map((topic) => (
                      <span key={`topic-${topic}`} className="tag">
                        {topic}
                      </span>
                    ))}
                    {problem.patterns.map((pattern) => (
                      <span key={`pat-${pattern}`} className="tag tag-accent">
                        {pattern}
                      </span>
                    ))}
                    {problem.customTags.map((tag) => (
                      <span key={`ctag-${tag}`} className="tag font-mono-tabular">
                        #{tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </section>

              {/* 3. Inline Quick Revision / Revisit Form */}
              <section
                aria-label="Quick revision or revisit"
                className="pt-4 border-t border-[var(--border-subtle)] flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="segmented" role="tablist" aria-label="Log activity mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={actionTab === 'revision'}
                      onClick={() => {
                        setActionTab('revision');
                        setMode('view');
                        setFormError(null);
                      }}
                      className="segmented-item !min-h-[24px] !text-[11px]"
                    >
                      Rate Revision
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={actionTab === 'revisit'}
                      onClick={() => {
                        setActionTab('revisit');
                        setMode('revisit');
                        setFormError(null);
                      }}
                      className="segmented-item !min-h-[24px] !text-[11px]"
                    >
                      Log Revisit
                    </button>
                  </div>

                  {actionTab === 'revision' ? (
                    <button
                      type="button"
                      onClick={() => setShowRevisionExtras((prev) => !prev)}
                      aria-expanded={showRevisionExtras}
                      className="btn btn-ghost btn-xs"
                    >
                      {showRevisionExtras ? 'Hide options' : 'Notes / override'}
                    </button>
                  ) : null}
                </div>

                {actionTab === 'revision' ? (
                  <div className="flex flex-col gap-2.5">
                    {showRevisionExtras ? (
                      <div className="rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-input)] p-3 flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-[var(--text-muted)] mr-1">
                            Interval override:
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRevOverrideDays(undefined);
                              setRevOverrideDate('');
                            }}
                            aria-pressed={revOverrideDays === undefined && !revOverrideDate}
                            className={`btn btn-xs ${
                              revOverrideDays === undefined && !revOverrideDate
                                ? '!border-[var(--accent-border)] !bg-[var(--accent-subtle)] !text-[var(--accent-text)]'
                                : ''
                            }`}
                          >
                            Auto
                          </button>
                          {QUICK_INTERVAL_PRESETS.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setRevOverrideDays(preset.days);
                                setRevOverrideDate('');
                              }}
                              aria-pressed={
                                revOverrideDays === preset.days && !revOverrideDate
                              }
                              className={`btn btn-xs font-mono-tabular ${
                                revOverrideDays === preset.days && !revOverrideDate
                                  ? '!border-[var(--accent-border)] !bg-[var(--accent-subtle)] !text-[var(--accent-text)]'
                                  : ''
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                          <input
                            type="date"
                            value={revOverrideDate}
                            onChange={(e) => {
                              setRevOverrideDate(e.target.value);
                              if (e.target.value) setRevOverrideDays(undefined);
                            }}
                            aria-label="Custom next revision date"
                            className="field-control field-control-sm font-mono-tabular !w-[132px] !min-h-[24px] !py-0.5"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label htmlFor="rev-minutes" className="field-label">
                              Time (min, optional)
                            </label>
                            <input
                              id="rev-minutes"
                              type="number"
                              min={0}
                              value={revMinutes}
                              onChange={(e) => setRevMinutes(e.target.value)}
                              placeholder="15"
                              className="field-control field-control-sm font-mono-tabular"
                            />
                          </div>
                          <div>
                            <span className="field-label">Confidence override</span>
                            <ConfidencePicker
                              value={revConfidence ?? problem.confidence}
                              onChange={(lvl) => setRevConfidence(lvl)}
                              size="sm"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="rev-trigger" className="field-label">
                            Updated trigger (optional)
                          </label>
                          <input
                            id="rev-trigger"
                            type="text"
                            value={revTrigger}
                            onChange={(e) => setRevTrigger(e.target.value)}
                            placeholder="Leave blank to keep existing trigger"
                            className="field-control field-control-sm"
                          />
                        </div>

                        <div>
                          <label htmlFor="rev-notes" className="field-label">
                            Attempt note (saved to history)
                          </label>
                          <input
                            id="rev-notes"
                            type="text"
                            value={revNotes}
                            onChange={(e) => setRevNotes(e.target.value)}
                            placeholder="Saved on this attempt only — Personal Notes stay intact…"
                            className="field-control field-control-sm"
                          />
                        </div>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {RATING_OPTIONS.map(({ rating, label }) => {
                        const suggestion = suggestNextRevision(
                          problem.ladderStep,
                          rating,
                          today,
                        );
                        const preview =
                          revOverrideDate && isValidDateString(revOverrideDate)
                            ? formatShortDate(revOverrideDate, { referenceYear })
                            : revOverrideDays !== undefined
                              ? `+${revOverrideDays}d`
                              : `+${suggestion.suggestedDays}d`;

                        return (
                          <button
                            key={rating}
                            type="button"
                            disabled={busy}
                            data-rating={rating}
                            onClick={() => {
                              void handleQuickRate(rating);
                            }}
                            className="btn-rating !py-1.5 flex-col !gap-0.5"
                          >
                            <span>{label}</span>
                            <span className="font-mono-tabular text-[10px] opacity-80">
                              {preview}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      void handleSubmitRevisit(e);
                    }}
                    className="rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-input)] p-3 flex flex-col gap-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label htmlFor="revisit-date" className="field-label">
                          Date
                        </label>
                        <input
                          id="revisit-date"
                          type="date"
                          required
                          value={revisitDate}
                          onChange={(e) => setRevisitDate(e.target.value)}
                          className="field-control field-control-sm font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label htmlFor="revisit-minutes" className="field-label">
                          Time (min)
                        </label>
                        <input
                          id="revisit-minutes"
                          type="number"
                          min={0}
                          value={revisitMinutes}
                          onChange={(e) => setRevisitMinutes(e.target.value)}
                          placeholder="20"
                          className="field-control field-control-sm font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label htmlFor="revisit-next-date" className="field-label">
                          Next Rev (optional)
                        </label>
                        <input
                          id="revisit-next-date"
                          type="date"
                          value={revisitNextDate}
                          onChange={(e) => setRevisitNextDate(e.target.value)}
                          className="field-control field-control-sm font-mono-tabular"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <div>
                        <span className="field-label">Solve Mode</span>
                        <div className="segmented" role="group" aria-label="Revisit solve mode">
                          <button
                            type="button"
                            aria-pressed={revisitSolveMode === 'independent'}
                            onClick={() => setRevisitSolveMode('independent')}
                            className="segmented-item"
                          >
                            Solo
                          </button>
                          <button
                            type="button"
                            aria-pressed={revisitSolveMode === 'hint'}
                            onClick={() => setRevisitSolveMode('hint')}
                            className="segmented-item"
                          >
                            Hint
                          </button>
                        </div>
                      </div>
                      <div>
                        <span className="field-label">Confidence</span>
                        <ConfidencePicker
                          value={revisitConfidence}
                          onChange={setRevisitConfidence}
                          showLabel
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="revisit-trigger" className="field-label">
                        Updated Pattern Trigger (optional)
                      </label>
                      <input
                        id="revisit-trigger"
                        type="text"
                        value={revisitTrigger}
                        onChange={(e) => setRevisitTrigger(e.target.value)}
                        placeholder="Leave blank to keep current trigger"
                        className="field-control field-control-sm"
                      />
                    </div>

                    <div>
                      <label htmlFor="revisit-notes" className="field-label">
                        Attempt note (saved to history)
                      </label>
                      <textarea
                        id="revisit-notes"
                        rows={2}
                        value={revisitNotes}
                        onChange={(e) => setRevisitNotes(e.target.value)}
                        placeholder="Saved on this revisit only — Personal Notes stay intact…"
                        className="field-control text-[12px]"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setActionTab('revision');
                          setMode('view');
                        }}
                        className="btn btn-ghost btn-xs"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="btn btn-primary btn-xs"
                      >
                        {busy ? 'Logging…' : 'Log revisit'}
                      </button>
                    </div>
                  </form>
                )}
              </section>

              {/* 4. Personal Notes */}
              <section
                aria-labelledby="drawer-notes-heading"
                className="pt-4 border-t border-[var(--border-subtle)] flex flex-col gap-1.5"
              >
                <h2
                  id="drawer-notes-heading"
                  className="text-[13px] font-semibold text-[var(--text-primary)]"
                >
                  Personal Notes
                </h2>
                {problem.notes.trim() ? (
                  <p className="text-[13px] leading-[1.6] text-[var(--text-secondary)] whitespace-pre-wrap prose-measure">
                    {problem.notes}
                  </p>
                ) : (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    No personal notes added yet.
                  </p>
                )}
              </section>

              {/* 5. Java Solution (expanded by default in Library drawer) */}
              <section
                aria-labelledby="drawer-java-heading"
                className="pt-4 border-t border-[var(--border-subtle)] flex flex-col gap-2"
              >
                <h2
                  id="drawer-java-heading"
                  className="text-[13px] font-semibold text-[var(--text-primary)]"
                >
                  Java Solution
                </h2>
                <JavaCodeViewer
                  code={problem.javaSolution}
                  timeComplexity={problem.timeComplexity}
                  spaceComplexity={problem.spaceComplexity}
                  defaultHidden={false}
                />
              </section>

              {/* 6. Related Problems (clickable chips jumping between linked siblings) */}
              <section
                aria-labelledby="drawer-related-heading"
                className="pt-4 border-t border-[var(--border-subtle)] flex flex-col gap-2"
              >
                <h2
                  id="drawer-related-heading"
                  className="text-[13px] font-semibold text-[var(--text-primary)]"
                >
                  Related Problems
                </h2>
                <RelatedProblemsPicker
                  problems={allProblems}
                  selectedIds={problem.relatedProblemIds}
                  excludeId={problem.id}
                  readOnly
                  onSelectProblem={handleJumpToRelated}
                />
              </section>

              {/* 7. Attempt & Revision History Timeline (newest first) */}
              <section
                aria-labelledby="drawer-history-heading"
                className="pt-4 border-t border-[var(--border-subtle)] flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="drawer-history-heading"
                    className="text-[13px] font-semibold text-[var(--text-primary)]"
                  >
                    Attempt &amp; Revision History
                  </h2>
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    {sortedAttempts.length}{' '}
                    {sortedAttempts.length === 1 ? 'attempt' : 'attempts'}
                  </span>
                </div>

                {sortedAttempts.length === 0 ? (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    No attempt records stored yet.
                  </p>
                ) : (
                  <ol className="divide-y divide-[var(--border-subtle)]">
                    {sortedAttempts.map((attempt) => (
                      <li key={attempt.id} className="py-2.5 flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 font-mono-tabular text-[var(--text-primary)]">
                            <Calendar size={11} strokeWidth={1.75} aria-hidden="true" className="text-[var(--text-muted)]" />
                            {formatShortDate(attempt.date, { includeYear: true })}
                          </span>

                          <span
                            className={`tag ${
                              attempt.kind === 'initial'
                                ? 'tag-solved'
                                : attempt.kind === 'revisit'
                                  ? 'tag-accent'
                                  : ''
                            }`}
                          >
                            {attempt.kind === 'initial'
                              ? 'Initial'
                              : attempt.kind === 'revision'
                                ? 'Revision'
                                : 'Revisit'}
                          </span>

                          {attempt.rating ? (
                            <span className={`tag ${RATING_TAG_CLASS[attempt.rating]}`}>
                              {RATING_LABEL[attempt.rating]}
                            </span>
                          ) : null}

                          <span className="tag">
                            {attempt.solveMode === 'independent' ? 'Solo' : 'Hint'}
                          </span>

                          <span className="font-mono-tabular text-[var(--text-secondary)]">
                            C{attempt.confidence}/5
                          </span>

                          {attempt.timeTakenMinutes !== undefined ? (
                            <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[var(--text-muted)]">
                              <Clock size={10} strokeWidth={1.75} aria-hidden="true" />
                              {attempt.timeTakenMinutes}m
                            </span>
                          ) : null}

                          {attempt.intervalDaysChosen !== undefined ? (
                            <span className="font-mono-tabular text-[var(--text-muted)] ml-auto">
                              +{attempt.intervalDaysChosen}d
                              {attempt.scheduledNextDate
                                ? ` → ${formatShortDate(attempt.scheduledNextDate, { referenceYear })}`
                                : ''}
                            </span>
                          ) : attempt.scheduledNextDate ? (
                            <span className="font-mono-tabular text-[var(--text-muted)] ml-auto">
                              → {formatShortDate(attempt.scheduledNextDate, { referenceYear })}
                            </span>
                          ) : null}
                        </div>

                        {attempt.patternTrigger ? (
                          <p className="text-[12px] text-[var(--text-secondary)]">
                            <span className="text-[var(--text-muted)]">Trigger: </span>
                            {attempt.patternTrigger}
                          </p>
                        ) : null}

                        {attempt.notes ? (
                          <p className="text-[12px] leading-[1.5] text-[var(--text-secondary)] whitespace-pre-wrap prose-measure">
                            {attempt.notes}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
      </dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteConfirmOpen}
        title="Delete problem"
        variant="danger"
        confirmLabel="Delete"
        busy={busy}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        description={
          <span>
            Permanently delete{' '}
            <strong className="text-[var(--text-primary)] font-medium">
              {problem.leetcodeNumber !== undefined
                ? `#${problem.leetcodeNumber} ${problem.title}`
                : problem.title}
            </strong>{' '}
            and all{' '}
            <span className="font-mono-tabular">
              {problem.attempts.length}{' '}
              {problem.attempts.length === 1 ? 'attempt' : 'attempts'}
            </span>
            ? Linked references from related problems will also be removed.
          </span>
        }
      />

      {/* Unsaved Edit Discard Confirmation */}
      <ConfirmDialog
        open={discardConfirmOpen}
        title="Discard unsaved changes?"
        variant="default"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onCancel={() => setDiscardConfirmOpen(false)}
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          if (discardAction === 'cancel-edit') {
            setFormError(null);
            setDraft(createEditDraft(problem));
            setMode('view');
          } else {
            onClose();
          }
        }}
        description={
          discardAction === 'cancel-edit'
            ? 'You have unsaved edits on this problem. Canceling now will discard them.'
            : 'You have unsaved edits on this problem. Closing now will discard them.'
        }
      />
    </>
  );
}
