import { useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Undo2, X } from 'lucide-react';

export type ToastTone = 'neutral' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  /** Auto-dismiss duration in ms. Defaults to 6500 with actionLabel, else 4500. Set 0 to stay open. */
  durationMs?: number;
}

export interface ToastRegionProps {
  toasts: readonly ToastItem[];
  onDismiss: (id: string) => void;
}

interface ToastCardProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

function ToneIcon({ tone }: { tone: ToastTone }) {
  switch (tone) {
    case 'success':
      return (
        <CheckCircle2
          size={14}
          strokeWidth={1.75}
          aria-hidden="true"
          className="shrink-0 text-[var(--sem-green-text)]"
        />
      );
    case 'warning':
      return (
        <AlertTriangle
          size={14}
          strokeWidth={1.75}
          aria-hidden="true"
          className="shrink-0 text-[var(--sem-amber-text)]"
        />
      );
    case 'error':
      return (
        <AlertCircle
          size={14}
          strokeWidth={1.75}
          aria-hidden="true"
          className="shrink-0 text-[var(--sem-red-text)]"
        />
      );
    default:
      return (
        <Info
          size={14}
          strokeWidth={1.75}
          aria-hidden="true"
          className="shrink-0 text-[var(--accent-text)]"
        />
      );
  }
}

function ToastCard({ toast, onDismiss }: ToastCardProps) {
  const tone: ToastTone = toast.tone ?? 'neutral';
  const defaultDuration = toast.actionLabel ? 6500 : 4500;
  const totalMs = toast.durationMs ?? defaultDuration;

  const [paused, setPaused] = useState(false);
  const remainingRef = useRef<number>(totalMs);
  const startedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    remainingRef.current = totalMs;
  }, [totalMs, toast.id]);

  useEffect(() => {
    if (totalMs <= 0 || paused) return;

    startedAtRef.current = Date.now();
    const timerId = window.setTimeout(() => {
      onDismiss(toast.id);
    }, Math.max(0, remainingRef.current));

    return () => {
      window.clearTimeout(timerId);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [paused, totalMs, toast.id, onDismiss]);

  const borderTone =
    tone === 'error'
      ? 'border-[var(--sem-red-border)]'
      : tone === 'warning'
        ? 'border-[var(--sem-amber-border)]'
        : 'border-[var(--border-control)]';

  const isUndo = toast.actionLabel?.toLowerCase() === 'undo';

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto flex items-center gap-2.5 max-w-[min(440px,calc(100vw-24px))] px-3 py-2 rounded-[6px] border ${borderTone} bg-[var(--bg-elevated)] text-[12px] text-[var(--text-primary)]`}
      style={{ boxShadow: 'var(--shadow-popover)' }}
    >
      <ToneIcon tone={tone} />
      <span className="min-w-0 flex-1 leading-[1.4]">{toast.message}</span>

      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss(toast.id);
          }}
          className="btn btn-xs shrink-0"
        >
          {isUndo && <Undo2 size={11} strokeWidth={1.75} aria-hidden="true" />}
          {toast.actionLabel}
        </button>
      )}

      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="btn btn-ghost btn-xs !px-1 shrink-0"
      >
        <X size={13} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-label="Notifications"
      className="fixed bottom-[64px] sm:bottom-4 right-3 sm:right-4 z-[60] flex flex-col items-end gap-2 pointer-events-none"
    >
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
