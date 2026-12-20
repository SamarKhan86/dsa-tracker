import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDialogAction {
  label: string;
  onClick: () => void;
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'danger';
  busy?: boolean;
  secondaryAction?: ConfirmDialogAction;
  onConfirm: () => void;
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

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  busy = false,
  secondaryAction,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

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
      if (!busy) {
        onCancel();
      }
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
      className="w-[min(440px,calc(100vw-24px))] m-auto"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-default)]">
        <div className="flex items-center gap-2 min-w-0">
          {variant === 'danger' && (
            <AlertTriangle
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 text-[var(--sem-red-text)]"
            />
          )}
          <h1
            id={titleId}
            className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] truncate"
          >
            {title}
          </h1>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="Close dialog"
          className="btn btn-ghost btn-xs !px-1.5"
        >
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div
        id={descId}
        className="px-4 py-3.5 text-[13px] leading-[1.55] text-[var(--text-secondary)]"
      >
        {description}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        <div>
          {secondaryAction && (
            <button
              type="button"
              disabled={busy}
              onClick={secondaryAction.onClick}
              className="btn btn-ghost btn-sm"
            >
              {secondaryAction.label}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            autoFocus={variant === 'danger'}
            disabled={busy}
            onClick={onCancel}
            className="btn btn-sm"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            autoFocus={variant !== 'danger'}
            disabled={busy}
            onClick={onConfirm}
            className={`btn btn-sm ${variant === 'danger' ? 'btn-danger' : 'btn-primary'}`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
