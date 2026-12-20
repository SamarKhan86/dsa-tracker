import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Inbox, X } from 'lucide-react';
import { matchDuplicateProblem } from '../../db/database';
import type { DsaReminderCandidate } from '../../lib/calendarParser';
import { formatShortDate } from '../../lib/dateUtils';
import type { AppSettings, ProblemRecord } from '../../types/models';
import { DifficultyTag } from '../shared/DifficultyTag';
import { EmptyState } from '../shared/EmptyState';

export interface DsaReminderImportModalProps {
  open: boolean;
  onClose: () => void;
  candidates: DsaReminderCandidate[];
  existingProblems: ProblemRecord[];
  settings: AppSettings;
  onImportSelected: (selected: DsaReminderCandidate[]) => Promise<void>;
  onDismissEvents: (eventIds: string[]) => Promise<void>;
}

interface AnnotatedCandidate {
  candidate: DsaReminderCandidate;
  existingProblem?: ProblemRecord;
  isTopicOnly: boolean;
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

export function DsaReminderImportModal({
  open,
  onClose,
  candidates,
  existingProblems,
  settings,
  onImportSelected,
  onDismissEvents,
}: DsaReminderImportModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { activeItems, skippedHistoryCount } = useMemo(() => {
    const importedSet = new Set(settings.importedCalendarEventIds);
    const dismissedSet = new Set(settings.dismissedCalendarEventIds);

    const active: AnnotatedCandidate[] = [];
    let skipped = 0;

    for (const candidate of candidates) {
      const isImported =
        importedSet.has(candidate.candidateKey) ||
        importedSet.has(candidate.eventId);
      const isDismissed =
        dismissedSet.has(candidate.eventId) ||
        dismissedSet.has(candidate.sourceEventId) ||
        dismissedSet.has(candidate.candidateKey);

      if (isImported || isDismissed) {
        skipped += 1;
        continue;
      }

      const duplicate =
        candidate.kind === 'problem'
          ? matchDuplicateProblem(existingProblems, {
              leetcodeNumber: candidate.leetcodeNumber,
              slug: candidate.matchedProblem?.slug,
              title: candidate.suggestedTitle,
            })
          : undefined;

      active.push({
        candidate,
        existingProblem: duplicate?.problem,
        isTopicOnly: candidate.kind === 'topic',
      });
    }

    active.sort((a, b) =>
      a.candidate.scheduledDate.localeCompare(b.candidate.scheduledDate),
    );

    return { activeItems: active, skippedHistoryCount: skipped };
  }, [
    candidates,
    existingProblems,
    settings.dismissedCalendarEventIds,
    settings.importedCalendarEventIds,
  ]);

  // Synchronize native <dialog> open state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  const wasOpenRef = useRef<boolean>(false);

  // Initialize defaults when opening; preserve user toggles if list updates while open
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setErrorMessage(null);
      const defaults = new Set<string>();
      for (const item of activeItems) {
        // Pre-select clean new LC problem matches; leave duplicates and topic-only unchecked
        if (!item.isTopicOnly && !item.existingProblem) {
          defaults.add(item.candidate.candidateId);
        }
      }
      setSelectedIds(defaults);
      return;
    }

    const activeSet = new Set(activeItems.map((i) => i.candidate.candidateId));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (activeSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [open, activeItems]);

  // Handle native Esc cancel and outside-click close
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (event: Event) => {
      event.preventDefault();
      if (!busy) onClose();
    };

    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutsideDialog(event, dialog);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutsideDialog(event, dialog) && !busy) {
        onClose();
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
  }, [busy, onClose]);

  const toggleCandidate = (candidateId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(candidateId)) {
        next.delete(candidateId);
      } else {
        next.add(candidateId);
      }
      return next;
    });
  };

  const handleSelectAllNew = () => {
    const next = new Set<string>();
    for (const item of activeItems) {
      if (!item.isTopicOnly && !item.existingProblem) {
        next.add(item.candidate.candidateId);
      }
    }
    setSelectedIds(next);
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const selectedCandidates = useMemo(
    () =>
      activeItems
        .filter((item) => selectedIds.has(item.candidate.candidateId))
        .map((item) => item.candidate),
    [activeItems, selectedIds],
  );

  const remainingEventIds = useMemo(() => {
    const ids = new Set<string>();
    const selectedEventIds = new Set(selectedCandidates.map((c) => c.eventId));
    const sourceItems =
      selectedCandidates.length > 0
        ? activeItems.filter((item) => !selectedEventIds.has(item.candidate.eventId))
        : activeItems;
    for (const item of sourceItems) {
      ids.add(item.candidate.eventId);
    }
    return [...ids];
  }, [activeItems, selectedCandidates]);

  const handleImport = async () => {
    if (selectedCandidates.length === 0 || busy) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      await onImportSelected(selectedCandidates);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to import selected reminders.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDismissRemaining = async () => {
    if (remainingEventIds.length === 0 || busy) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      await onDismissEvents(remainingEventIds);
      if (selectedCandidates.length === 0) {
        onClose();
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to dismiss reminders.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-[min(680px,calc(100vw-24px))] m-auto"
    >
      {/* Modal Header */}
      <div className="flex items-center justify-between gap-3 h-[52px] px-4 border-b border-[var(--border-default)]">
        <div className="flex items-center gap-2 min-w-0">
          <Inbox
            size={15}
            strokeWidth={1.75}
            aria-hidden="true"
            className="shrink-0 text-[var(--text-secondary)]"
          />
          <h1
            id={titleId}
            className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] truncate"
          >
            Import DSA Reminders
          </h1>
          <span className="tag font-mono-tabular">{activeItems.length}</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Close modal"
          className="btn btn-ghost btn-xs !px-1.5"
        >
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Modal Body */}
      <div className="max-h-[60dvh] overflow-auto scroll-thin p-4 space-y-3">
        <p className="text-[12px] text-[var(--text-secondary)] leading-[1.5]">
          Review DSA revision reminders detected from your read-only calendar. Selected
          items will be added to your tracker with their scheduled revision dates. Your
          external calendar is never modified.
          {skippedHistoryCount > 0 && (
            <span className="text-[var(--text-muted)]">
              {' '}
              ({skippedHistoryCount} already imported or dismissed hidden.)
            </span>
          )}
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="px-3 py-2 rounded-[4px] border border-[var(--sem-red-border)] bg-[var(--sem-red-bg)] text-[12px] text-[var(--sem-red-text)]"
          >
            {errorMessage}
          </div>
        )}

        {activeItems.length === 0 ? (
          <EmptyState
            icon={Check}
            title="No pending DSA reminders"
            description="All detected calendar reminders have already been imported or dismissed."
            compact
          />
        ) : (
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col" className="w-7 !px-1.5 sm:!px-2.5">
                    <span className="visually-hidden">Select</span>
                  </th>
                  <th scope="col" className="w-[58px] sm:w-[74px] !px-1.5 sm:!px-2.5">
                    Date
                  </th>
                  <th scope="col" className="!px-1.5 sm:!px-2.5">
                    Problem / Note
                  </th>
                  <th
                    scope="col"
                    className="w-[82px] sm:w-[104px] !px-1.5 sm:!px-2.5 whitespace-nowrap"
                  >
                    Status
                  </th>
                  <th scope="col" className="hidden sm:table-cell">
                    Source Event
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeItems.map(({ candidate, existingProblem, isTopicOnly }) => {
                  const checked = selectedIds.has(candidate.candidateId);
                  return (
                    <tr
                      key={candidate.candidateId}
                      data-selected={checked ? 'true' : undefined}
                      onClick={() => toggleCandidate(candidate.candidateId)}
                      className="cursor-pointer"
                    >
                      <td
                        className="!px-1.5 sm:!px-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCandidate(candidate.candidateId)}
                          aria-label={`Select ${candidate.suggestedTitle}`}
                          className="h-3.5 w-3.5 cursor-pointer"
                        />
                      </td>
                      <td className="!px-1.5 sm:!px-2.5 font-mono-tabular text-[11px] sm:text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
                        {formatShortDate(candidate.scheduledDate)}
                      </td>
                      <td className="!px-1.5 sm:!px-2.5">
                        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                          {isTopicOnly ? (
                            <>
                              <span className="text-[12px] sm:text-[13px] font-medium text-[var(--text-primary)]">
                                {candidate.topicLabel ?? candidate.suggestedTitle}
                              </span>
                              <span className="tag">Topic-only</span>
                            </>
                          ) : (
                            <>
                              {candidate.leetcodeNumber !== undefined && (
                                <span className="font-mono-tabular text-[11px] sm:text-[12px] text-[var(--text-muted)]">
                                  #{candidate.leetcodeNumber}
                                </span>
                              )}
                              <span className="text-[12px] sm:text-[13px] font-medium text-[var(--text-primary)]">
                                {candidate.suggestedTitle}
                              </span>
                              {candidate.matchedProblem && (
                                <DifficultyTag
                                  difficulty={candidate.matchedProblem.difficulty}
                                  compact
                                />
                              )}
                            </>
                          )}
                        </div>
                        {candidate.extractedNote && (
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            Note: {candidate.extractedNote}
                          </p>
                        )}
                      </td>
                      <td className="!px-1.5 sm:!px-2.5 whitespace-nowrap">
                        {existingProblem ? (
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="tag tag-warning">Already logged</span>
                            <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                              Due {formatShortDate(existingProblem.nextRevisionDate)}
                            </span>
                          </div>
                        ) : isTopicOnly ? (
                          <span className="tag">Topic note</span>
                        ) : (
                          <span className="tag tag-accent">New</span>
                        )}
                      </td>
                      <td className="hidden sm:table-cell text-[12px] text-[var(--text-muted)] max-w-[160px] truncate">
                        <span title={candidate.eventTitle}>{candidate.eventTitle}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        <div className="flex items-center gap-1.5">
          {activeItems.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleSelectAllNew}
                disabled={busy}
                className="btn btn-ghost btn-xs"
              >
                Select new
              </button>
              <button
                type="button"
                onClick={handleClearSelection}
                disabled={busy || selectedIds.size === 0}
                className="btn btn-ghost btn-xs"
              >
                Clear
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {remainingEventIds.length > 0 && (
            <button
              type="button"
              onClick={handleDismissRemaining}
              disabled={busy}
              className="btn btn-ghost btn-sm"
            >
              Dismiss remaining ({remainingEventIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="btn btn-sm"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={busy || selectedCandidates.length === 0}
            className="btn btn-primary btn-sm"
          >
            {busy
              ? 'Importing…'
              : `Import selected (${selectedCandidates.length})`}
          </button>
        </div>
      </div>
    </dialog>
  );
}
