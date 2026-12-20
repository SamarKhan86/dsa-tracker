import type { ConfidenceLevel } from '../../types/models';

export const CONFIDENCE_LEVELS: readonly ConfidenceLevel[] = [1, 2, 3, 4, 5];

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  1: 'Shaky',
  2: 'Low',
  3: 'Okay',
  4: 'Solid',
  5: 'Mastered',
};

export interface ConfidencePickerProps {
  value: ConfidenceLevel;
  onChange: (level: ConfidenceLevel) => void;
  size?: 'sm' | 'md';
  id?: string;
  ariaLabel?: string;
  showLabel?: boolean;
  disabled?: boolean;
  className?: string;
}

function getActiveToneClass(level: ConfidenceLevel): string {
  if (level <= 2) return '!text-[var(--sem-amber-text)] !border-[var(--sem-amber-border)] !bg-[var(--sem-amber-bg)]';
  if (level >= 4) return '!text-[var(--sem-green-text)] !border-[var(--sem-green-border)] !bg-[var(--sem-green-bg)]';
  return '';
}

export function ConfidencePicker({
  value,
  onChange,
  size = 'sm',
  id,
  ariaLabel = 'Confidence level (1 to 5)',
  showLabel = false,
  disabled = false,
  className = '',
}: ConfidencePickerProps) {
  const btnSizeClass =
    size === 'sm' ? 'min-w-[24px] !min-h-[24px] !px-1.5 text-[11px]' : 'min-w-[28px] !min-h-[28px] !px-2 text-[12px]';

  return (
    <div className={`inline-flex items-center gap-2${className ? ` ${className}` : ''}`}>
      <div id={id} role="group" aria-label={ariaLabel} className="segmented">
        {CONFIDENCE_LEVELS.map((level) => {
          const active = value === level;
          return (
            <button
              key={level}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              aria-label={`Confidence ${level} of 5: ${CONFIDENCE_LABELS[level]}`}
              title={`Confidence ${level}/5 (${CONFIDENCE_LABELS[level]})`}
              onClick={() => onChange(level)}
              className={`segmented-item font-mono-tabular ${btnSizeClass}${
                active ? ` is-active ${getActiveToneClass(level)}` : ''
              }`}
            >
              {level}
            </button>
          );
        })}
      </div>
      {showLabel && (
        <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
          {CONFIDENCE_LABELS[value]}
        </span>
      )}
    </div>
  );
}

export interface ConfidenceBadgeProps {
  level: ConfidenceLevel;
  showDots?: boolean;
  compact?: boolean;
  className?: string;
}

function getDotColor(level: ConfidenceLevel): string {
  if (level <= 2) return 'var(--sem-amber)';
  if (level >= 4) return 'var(--sem-green)';
  return 'var(--accent)';
}

export function ConfidenceBadge({
  level,
  showDots = true,
  compact = false,
  className = '',
}: ConfidenceBadgeProps) {
  const fillColor = getDotColor(level);

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono-tabular text-[11px] text-[var(--text-secondary)]${
        className ? ` ${className}` : ''
      }`}
      aria-label={`Confidence ${level} of 5 (${CONFIDENCE_LABELS[level]})`}
      title={`Confidence ${level}/5 — ${CONFIDENCE_LABELS[level]}`}
    >
      <span>{compact ? `C${level}` : `${level}/5`}</span>
      {showDots && (
        <span className="inline-flex items-center gap-[3px]" aria-hidden="true">
          {CONFIDENCE_LEVELS.map((step) => (
            <span
              key={step}
              className="inline-block w-[5px] h-[5px] rounded-[1px]"
              style={{
                backgroundColor: step <= level ? fillColor : 'var(--border-control)',
              }}
            />
          ))}
        </span>
      )}
    </span>
  );
}
