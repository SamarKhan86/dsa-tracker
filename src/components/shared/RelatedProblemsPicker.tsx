import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link2, Search, X } from 'lucide-react';
import type { ProblemRecord } from '../../types/models';
import { DifficultyTag } from './DifficultyTag';

export interface RelatedProblemsPickerProps {
  problems: readonly ProblemRecord[];
  selectedIds: readonly string[];
  excludeId?: string;
  onChange?: (ids: string[]) => void;
  onSelectProblem?: (id: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
}

function formatProblemChipLabel(problem: ProblemRecord): string {
  return problem.leetcodeNumber !== undefined
    ? `LC ${problem.leetcodeNumber} · ${problem.title}`
    : problem.title;
}

export function RelatedProblemsPicker({
  problems,
  selectedIds,
  excludeId,
  onChange,
  onSelectProblem,
  readOnly = false,
  placeholder = 'Link related problem (#number or title)…',
  className = '',
}: RelatedProblemsPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const inputId = useId();

  const problemById = useMemo(() => {
    const map = new Map<string, ProblemRecord>();
    for (const item of problems) {
      map.set(item.id, item);
    }
    return map;
  }, [problems]);

  const linkedProblems = useMemo(
    () =>
      selectedIds
        .map((id) => problemById.get(id))
        .filter((p): p is ProblemRecord => p !== undefined),
    [selectedIds, problemById],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const candidates = useMemo(() => {
    const raw = query.trim().toLowerCase();
    const numMatch = raw.match(/^(?:lc\s*[:#]?\s*|#)?(\d+)$/);
    const numericPrefix = numMatch ? numMatch[1] : null;

    const available = problems.filter(
      (p) => p.id !== excludeId && !selectedSet.has(p.id),
    );

    if (!raw) {
      return available.slice(0, 8);
    }

    const scored: Array<{ problem: ProblemRecord; score: number }> = [];
    for (const problem of available) {
      const numStr = problem.leetcodeNumber !== undefined ? String(problem.leetcodeNumber) : '';
      const titleLower = problem.title.toLowerCase();
      let score = 0;

      if (numericPrefix && numStr === numericPrefix) {
        score = 100;
      } else if (numericPrefix && numStr.startsWith(numericPrefix)) {
        score = 80;
      } else if (titleLower === raw) {
        score = 95;
      } else if (titleLower.startsWith(raw)) {
        score = 70;
      } else if (titleLower.includes(raw)) {
        score = 50;
      } else if (problem.patterns.some((pat) => pat.toLowerCase().includes(raw))) {
        score = 30;
      } else if (numStr && numStr.includes(raw.replace(/^#/, ''))) {
        score = 40;
      }

      if (score > 0) {
        scored.push({ problem, score });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.problem.title.localeCompare(b.problem.title));
    return scored.slice(0, 8).map((entry) => entry.problem);
  }, [problems, excludeId, selectedSet, query]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEsc, true);
    };
  }, [open]);

  const handleAdd = (id: string) => {
    if (!onChange || selectedSet.has(id)) return;
    onChange([...selectedIds, id]);
    setQuery('');
    setOpen(false);
  };

  const handleRemove = (id: string) => {
    if (!onChange) return;
    onChange(selectedIds.filter((existing) => existing !== id));
  };

  const canEdit = !readOnly && Boolean(onChange);

  return (
    <div ref={containerRef} className={`flex flex-col gap-2${className ? ` ${className}` : ''}`}>
      {linkedProblems.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {linkedProblems.map((problem) => {
            const label = formatProblemChipLabel(problem);
            return (
              <span
                key={problem.id}
                className="inline-flex items-center max-w-full rounded-[4px] border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[11px] leading-none"
              >
                {onSelectProblem ? (
                  <button
                    type="button"
                    onClick={() => onSelectProblem(problem.id)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors truncate max-w-[260px] cursor-pointer"
                    title={label}
                  >
                    <Link2 size={11} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
                    {problem.leetcodeNumber !== undefined && (
                      <span className="font-mono-tabular text-[var(--text-muted)] shrink-0">
                        LC {problem.leetcodeNumber}
                      </span>
                    )}
                    <span className="truncate">
                      {problem.leetcodeNumber !== undefined ? `· ${problem.title}` : problem.title}
                    </span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[var(--text-secondary)] truncate max-w-[260px]">
                    <Link2 size={11} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
                    <span className="truncate">{label}</span>
                  </span>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleRemove(problem.id)}
                    aria-label={`Unlink ${label}`}
                    className="inline-flex items-center justify-center px-1.5 py-1 border-l border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--sem-red-text)] cursor-pointer"
                  >
                    <X size={11} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      ) : readOnly ? (
        <p className="text-[12px] text-[var(--text-muted)]">No related problems linked.</p>
      ) : null}

      {canEdit && (
        <div className="relative">
          <label htmlFor={inputId} className="visually-hidden">
            Search related problems to link
          </label>
          <Search
            size={13}
            strokeWidth={1.75}
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            value={query}
            placeholder={placeholder}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setOpen(true);
                setHighlightIndex((prev) =>
                  candidates.length > 0 ? (prev + 1) % candidates.length : 0,
                );
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setOpen(true);
                setHighlightIndex((prev) =>
                  candidates.length > 0 ? (prev - 1 + candidates.length) % candidates.length : 0,
                );
              } else if (e.key === 'Enter' && open && candidates[highlightIndex]) {
                e.preventDefault();
                handleAdd(candidates[highlightIndex].id);
              } else if (e.key === 'Escape' && open) {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              }
            }}
            className="field-control field-control-sm !pl-7"
          />

          {open && (
            <ul
              id={listboxId}
              role="listbox"
              className="popover-panel absolute left-0 right-0 top-[calc(100%+4px)] z-40 max-h-[220px] overflow-y-auto scroll-thin py-1"
            >
              {candidates.length === 0 ? (
                <li className="px-2.5 py-2 text-[12px] text-[var(--text-muted)]">
                  {problems.length <= (excludeId ? 1 : 0)
                    ? 'Log another problem first to link siblings.'
                    : 'No matching problems found.'}
                </li>
              ) : (
                candidates.map((item, idx) => {
                  const highlighted = idx === highlightIndex;
                  return (
                    <li
                      key={item.id}
                      role="option"
                      aria-selected={highlighted}
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleAdd(item.id);
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12px] cursor-pointer ${
                        highlighted
                          ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-10 shrink-0">
                          {item.leetcodeNumber !== undefined ? `#${item.leetcodeNumber}` : '—'}
                        </span>
                        <span className="truncate text-[var(--text-primary)]">{item.title}</span>
                      </span>
                      <DifficultyTag difficulty={item.difficulty} compact className="shrink-0" />
                    </li>
                  );
                })
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
