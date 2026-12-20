import { isValidElement, type ComponentType, type ReactNode } from 'react';
import { AlertCircle, Inbox, type LucideIcon } from 'lucide-react';

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
}

export interface EmptyStateProps {
  icon?: LucideIcon | ReactNode;
  title: string;
  description?: string;
  variant?: 'empty' | 'error' | 'loading';
  action?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  compact?: boolean;
  skeletonRows?: number;
  className?: string;
}

function isRenderableIconComponent(
  value: unknown,
): value is ComponentType<{
  size?: number;
  strokeWidth?: number;
  'aria-hidden'?: boolean | 'true' | 'false';
}> {
  if (typeof value === 'function') {
    return true;
  }
  if (typeof value === 'object' && value !== null && !isValidElement(value)) {
    const maybeExotic = value as { $$typeof?: symbol; render?: unknown };
    return (
      typeof maybeExotic.render === 'function' ||
      maybeExotic.$$typeof === Symbol.for('react.forward_ref') ||
      maybeExotic.$$typeof === Symbol.for('react.memo')
    );
  }
  return false;
}

function renderIcon(icon: LucideIcon | ReactNode | undefined, variant: 'empty' | 'error'): ReactNode {
  if (icon === null) return null;
  if (isValidElement(icon)) {
    return icon;
  }
  if (isRenderableIconComponent(icon)) {
    const IconComponent = icon;
    return <IconComponent size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (icon !== undefined) {
    return icon as ReactNode;
  }
  return variant === 'error' ? (
    <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" />
  ) : (
    <Inbox size={16} strokeWidth={1.75} aria-hidden="true" />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  variant = 'empty',
  action,
  secondaryAction,
  compact = false,
  skeletonRows = 3,
  className = '',
}: EmptyStateProps) {
  if (variant === 'loading') {
    return (
      <div
        role="status"
        aria-label={title || 'Loading'}
        className={`surface divide-y divide-[var(--border-subtle)] overflow-hidden${
          className ? ` ${className}` : ''
        }`}
      >
        <span className="visually-hidden">{title || 'Loading content'}</span>
        {Array.from({ length: skeletonRows }, (_, idx) => (
          <div key={idx} className="flex items-center gap-3 px-3 py-2.5 min-h-[44px]">
            <div className="skeleton h-3.5 w-10 shrink-0" />
            <div className="skeleton h-3.5 flex-1 max-w-[260px]" />
            <div className="skeleton h-4 w-12 hidden sm:block" />
            <div className="skeleton h-6 w-36 ml-auto hidden md:block" />
          </div>
        ))}
      </div>
    );
  }

  const isError = variant === 'error';
  const containerClasses = isError
    ? 'rounded-[6px] border border-[var(--sem-red-border)] bg-[var(--sem-red-bg)]'
    : 'surface';

  const paddingClasses = compact ? 'px-3.5 py-3' : 'px-4 py-6';

  return (
    <div
      role={isError ? 'alert' : undefined}
      className={`${containerClasses} ${paddingClasses}${className ? ` ${className}` : ''}`}
    >
      <div
        className={`flex ${
          compact ? 'flex-row items-center justify-between gap-3 flex-wrap' : 'flex-col items-start gap-2'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span
            className={`mt-0.5 shrink-0 ${
              isError ? 'text-[var(--sem-red-text)]' : 'text-[var(--text-muted)]'
            }`}
          >
            {renderIcon(icon, isError ? 'error' : 'empty')}
          </span>
          <div className="min-w-0">
            <p
              className={`text-[13px] font-medium ${
                isError ? 'text-[var(--sem-red-text)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {title}
            </p>
            {description && (
              <p
                className={`mt-0.5 text-[12px] leading-[1.45] prose-measure ${
                  isError ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {description}
              </p>
            )}
          </div>
        </div>

        {(action || secondaryAction) && (
          <div className={`flex items-center gap-2 ${compact ? 'shrink-0' : 'mt-1.5 pl-6'}`}>
            {action && (
              <button
                type="button"
                onClick={action.onClick}
                className={`btn btn-sm ${
                  action.variant === 'primary' ? 'btn-primary' : ''
                }`}
              >
                {action.label}
              </button>
            )}
            {secondaryAction && (
              <button
                type="button"
                onClick={secondaryAction.onClick}
                className="btn btn-ghost btn-sm"
              >
                {secondaryAction.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
