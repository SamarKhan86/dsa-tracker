import { useEffect, useId, useMemo, useRef } from 'react';
import { ArrowRight, CalendarClock, X } from 'lucide-react';
import { formatShortDate } from '../../lib/dateUtils';
import { planSpreadOverdue } from '../../lib/revisionEngine';
import type { ProblemRecord } from '../../types/models';

export interface SpreadOverdueModalProps {
  open: boolean;
  problems: ProblemRecord[];
  today: string;
  dailyCap: number;
  busy?: boolean;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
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

export function SpreadOverdueModal({
  open,
  problems,
  today,
  dailyCap,
  busy = false,
  onConfirm,
  onCancel,
}: SpreadOverdueModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  const plan = useMemo(
    () => planSpreadOverdue(problems, today, dailyCap),
    [problems, today, dailyCap],
  );

  const destinationSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const change of plan.changes) {
      counts.set(change.toDate, (counts.get(change.toDate) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [plan.changes]);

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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (event: Event) => {
      event.preventDefault();
      if (!busy) onCancel();
    };

    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutsideDialog(event, dialog);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutsideDialog(event, dialog) && !busy) {
        onCancel();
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
  }, [busy, onCancel]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="w-[min(560px,calc(100vw-24px))] m-auto"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-default)]">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock
            size={15}
            strokeWidth={1.75}
            aria-hidden="true"
            className="shrink-0 text-[var(--accent-text)]"
          />
          <h1
            id={titleId}
            className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] truncate"
          >
            Spread Overdue Revisions
          </h1>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="Close spread overdue preview"
          className="btn btn-ghost btn-xs !px-1.5"
        >
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="px-4 py-3.5 flex flex-col gap-3">
        <p id={descId} className="text-[13px] leading-[1.5] text-[var(--text-secondary)]">
          Redistributes{' '}
          <span className="font-mono-tabular text-[var(--text-primary)] font-medium">
            {plan.changes.length}
          </span>{' '}
          overdue revision{plan.changes.length === 1 ? '' : 's'} starting{' '}
          <span className="font-mono-tabular text-[var(--text-primary)]">
            {formatShortDate(today)}
          </span>{' '}
          within your{' '}
          <span className="font-mono-tabular text-[var(--text-primary)]">
            {plan.dailyCap}/day
          </span>{' '}
          cap. Attempt history and ladder progress remain unchanged.
        </p>

        {destinationSummary.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {destinationSummary.map(([date, movedCount]) => (
              <span key={date} className="tag font-mono-tabular">
                {formatShortDate(date)} · +{movedCount}
              </span>
            ))}
          </div>
        )}

        {plan.changes.length === 0 ? (
          <div className="rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-input)] px-3 py-3 text-[12px] text-[var(--text-muted)]">
            No overdue revisions to redistribute.
          </div>
        ) : (
          <div className="max-h-[48dvh] overflow-y-auto scroll-thin rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-input)] divide-y divide-[var(--border-subtle)]">
            {plan.changes.map((change) => (
              <div
                key={change.problemId}
                className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-10 shrink-0">
                    {change.leetcodeNumber !== undefined
                      ? `#${change.leetcodeNumber}`
                      : '—'}
                  </span>
                  <span className="truncate text-[var(--text-primary)]">
                    {change.title}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 font-mono-tabular text-[11px] shrink-0">
                  <span className="text-[var(--sem-red-text)]">
                    {formatShortDate(change.fromDate)}
                  </span>
                  <ArrowRight
                    size={11}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="text-[var(--text-muted)]"
                  />
                  <span className="text-[var(--accent-text)] font-medium">
                    {formatShortDate(change.toDate)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="btn btn-sm"
        >
          Cancel
        </button>
        <button
          type="button"
          autoFocus
          disabled={busy || plan.changes.length === 0}
          onClick={() => void onConfirm()}
          className="btn btn-primary btn-sm"
        >
          {busy
            ? 'Applying…'
            : `Confirm spread (${plan.changes.length})`}
        </button>
      </div>
    </dialog>
  );
}
