import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import {
  DSA_PATTERNS,
  DSA_TOPICS,
  STRIVER_A2Z_STEPS,
  getPatternsForTopics,
} from '../../lib/taxonomy';

export interface TopicMultiSelectProps {
  selected: string[];
  onChange: (topics: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function TopicMultiSelect({
  selected,
  onChange,
  disabled = false,
  placeholder = 'Topics',
  className = '',
}: TopicMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const popoverId = useId();

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filteredTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...DSA_TOPICS];
    return DSA_TOPICS.filter((topic) => topic.toLowerCase().includes(q));
  }, [query]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc, true);
    };
  }, [open]);

  const toggleTopic = (topic: string) => {
    if (selectedSet.has(topic)) {
      onChange(selected.filter((t) => t !== topic));
    } else {
      onChange([...selected, topic]);
    }
  };

  const triggerText =
    selected.length === 0
      ? placeholder
      : selected.length <= 2
        ? selected.join(', ')
        : `${selected[0]}, ${selected[1]} +${selected.length - 2}`;

  return (
    <div ref={containerRef} className={`relative${className ? ` ${className}` : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => setOpen((prev) => !prev)}
        className="btn btn-sm w-full justify-between !bg-[var(--bg-input)] !font-normal text-left min-w-0"
      >
        <span
          className={`truncate ${
            selected.length === 0 ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
          }`}
        >
          {triggerText}
        </span>
        <ChevronDown
          size={13}
          strokeWidth={1.75}
          aria-hidden="true"
          className="shrink-0 text-[var(--text-muted)]"
        />
      </button>

      {open && (
        <div
          id={popoverId}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              triggerRef.current?.focus();
            }
          }}
          className="popover-panel absolute left-0 top-[calc(100%+4px)] z-40 w-[min(260px,calc(100vw-24px))] p-1.5"
        >
          <div className="relative mb-1.5">
            <Search
              size={12}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter topics…"
              aria-label="Filter DSA topics"
              className="field-control field-control-sm !pl-6 !min-h-[26px]"
            />
          </div>

          <div className="max-h-[220px] overflow-y-auto scroll-thin flex flex-col gap-0.5">
            {filteredTopics.length === 0 ? (
              <p className="px-2 py-2 text-[12px] text-[var(--text-muted)]">No matching topics.</p>
            ) : (
              filteredTopics.map((topic) => {
                const checked = selectedSet.has(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => toggleTopic(topic)}
                    className={`flex items-center justify-between gap-2 w-full px-2 py-1.5 rounded-[4px] text-left text-[12px] cursor-pointer transition-colors ${
                      checked
                        ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">{topic}</span>
                    {checked && (
                      <Check
                        size={13}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--accent-text)]"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {selected.length > 0 && (
            <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                {selected.length} selected
              </span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="btn btn-ghost btn-xs"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface PatternMultiSelectProps {
  selected: string[];
  selectedTopics?: readonly string[];
  onChange: (patterns: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function PatternMultiSelect({
  selected,
  selectedTopics = [],
  onChange,
  disabled = false,
  placeholder = 'Patterns',
  className = '',
}: PatternMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const popoverId = useId();

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const { recommended, others, canAddCustom } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const relevantDefs = selectedTopics.length > 0 ? getPatternsForTopics(selectedTopics) : [];
    const relevantIds = new Set(relevantDefs.map((p) => p.id));

    const matches = (label: string, hint: string) =>
      !q || label.toLowerCase().includes(q) || hint.toLowerCase().includes(q);

    const recList =
      selectedTopics.length > 0
        ? relevantDefs.filter((p) => matches(p.label, p.hint))
        : [];
    const otherList = DSA_PATTERNS.filter(
      (p) => !relevantIds.has(p.id) && matches(p.label, p.hint),
    );

    const exactExists =
      DSA_PATTERNS.some((p) => p.label.toLowerCase() === q) ||
      selected.some((s) => s.toLowerCase() === q);

    return {
      recommended: recList,
      others: otherList,
      canAddCustom: q.length > 0 && !exactExists,
    };
  }, [query, selectedTopics, selected]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc, true);
    };
  }, [open]);

  const togglePattern = (label: string) => {
    if (selectedSet.has(label)) {
      onChange(selected.filter((p) => p !== label));
    } else {
      onChange([...selected, label]);
    }
  };

  const addCustomPattern = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    if (!selected.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      onChange([...selected, trimmed]);
    }
    setQuery('');
  };

  const triggerText =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? selected[0]
        : `${selected[0]} +${selected.length - 1}`;

  return (
    <div ref={containerRef} className={`relative${className ? ` ${className}` : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => setOpen((prev) => !prev)}
        className="btn btn-sm w-full justify-between !bg-[var(--bg-input)] !font-normal text-left min-w-0"
      >
        <span
          className={`truncate ${
            selected.length === 0 ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
          }`}
        >
          {triggerText}
        </span>
        <ChevronDown
          size={13}
          strokeWidth={1.75}
          aria-hidden="true"
          className="shrink-0 text-[var(--text-muted)]"
        />
      </button>

      {open && (
        <div
          id={popoverId}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              triggerRef.current?.focus();
            }
          }}
          className="popover-panel absolute left-0 top-[calc(100%+4px)] z-40 w-[min(320px,calc(100vw-24px))] p-1.5"
        >
          <div className="relative mb-1.5">
            <Search
              size={12}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canAddCustom) {
                  e.preventDefault();
                  addCustomPattern();
                }
              }}
              placeholder="Search or add custom pattern…"
              aria-label="Search or add DSA pattern"
              className="field-control field-control-sm !pl-6 !min-h-[26px]"
            />
          </div>

          <div className="max-h-[250px] overflow-y-auto scroll-thin flex flex-col gap-0.5">
            {recommended.length > 0 && (
              <>
                <div className="px-2 pt-1 pb-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                  Matching selected topics
                </div>
                {recommended.map((pattern) => {
                  const checked = selectedSet.has(pattern.label);
                  return (
                    <button
                      key={pattern.id}
                      type="button"
                      onClick={() => togglePattern(pattern.label)}
                      className={`flex items-start justify-between gap-2 w-full px-2 py-1.5 rounded-[4px] text-left cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block text-[12px] leading-[1.3]">{pattern.label}</span>
                        <span className="block text-[11px] text-[var(--text-muted)] leading-[1.3] truncate">
                          {pattern.hint}
                        </span>
                      </span>
                      {checked && (
                        <Check
                          size={13}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="shrink-0 mt-0.5 text-[var(--accent-text)]"
                        />
                      )}
                    </button>
                  );
                })}
              </>
            )}

            {others.length > 0 && (
              <>
                {recommended.length > 0 && (
                  <div className="px-2 pt-2 pb-0.5 text-[11px] font-medium text-[var(--text-muted)] border-t border-[var(--border-subtle)] mt-1">
                    All patterns
                  </div>
                )}
                {others.map((pattern) => {
                  const checked = selectedSet.has(pattern.label);
                  return (
                    <button
                      key={pattern.id}
                      type="button"
                      onClick={() => togglePattern(pattern.label)}
                      className={`flex items-start justify-between gap-2 w-full px-2 py-1.5 rounded-[4px] text-left cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block text-[12px] leading-[1.3]">{pattern.label}</span>
                        <span className="block text-[11px] text-[var(--text-muted)] leading-[1.3] truncate">
                          {pattern.hint}
                        </span>
                      </span>
                      {checked && (
                        <Check
                          size={13}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="shrink-0 mt-0.5 text-[var(--accent-text)]"
                        />
                      )}
                    </button>
                  );
                })}
              </>
            )}

            {canAddCustom && (
              <button
                type="button"
                onClick={addCustomPattern}
                className="flex items-center gap-1.5 w-full px-2 py-1.5 mt-1 rounded-[4px] text-left text-[12px] text-[var(--accent-text)] bg-[var(--accent-subtle)] border border-[var(--accent-border)] cursor-pointer"
              >
                <Plus size={12} strokeWidth={2} aria-hidden="true" className="shrink-0" />
                <span className="truncate">Add custom pattern &ldquo;{query.trim()}&rdquo;</span>
              </button>
            )}
          </div>

          {selected.length > 0 && (
            <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                {selected.length} selected
              </span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="btn btn-ghost btn-xs"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface TagChipInputProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

export function TagChipInput({
  tags,
  onChange,
  placeholder = 'Add tag, press Enter…',
  disabled = false,
  id,
  className = '',
}: TagChipInputProps) {
  const [draft, setDraft] = useState('');

  const commitDraft = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    if (!tags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      onChange([...tags, cleaned]);
    }
    setDraft('');
  };

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 min-h-[30px] px-2 py-1 rounded-[4px] border border-[var(--border-control)] bg-[var(--bg-input)] focus-within:border-[var(--accent)]${
        className ? ` ${className}` : ''
      }`}
    >
      {tags.map((tag) => (
        <span key={tag} className="tag">
          <span>{tag}</span>
          {!disabled && (
            <button
              type="button"
              onClick={() => onChange(tags.filter((t) => t !== tag))}
              aria-label={`Remove tag ${tag}`}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={10} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </span>
      ))}
      <input
        id={id}
        type="text"
        disabled={disabled}
        value={draft}
        placeholder={tags.length === 0 ? placeholder : ''}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commitDraft(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            commitDraft(draft);
          } else if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
            onChange(tags.slice(0, -1));
          }
        }}
        className="flex-1 min-w-[96px] bg-transparent border-0 text-[12px] text-[var(--text-primary)] focus:outline-none"
      />
    </div>
  );
}

export interface TaxonomyPickerProps {
  topics: string[];
  onTopicsChange: (topics: string[]) => void;
  patterns: string[];
  onPatternsChange: (patterns: string[]) => void;
  striverStep?: string;
  onStriverStepChange?: (step: string | undefined) => void;
  customTags?: string[];
  onCustomTagsChange?: (tags: string[]) => void;
  layout?: 'compact' | 'full';
  showStriver?: boolean;
  showCustomTags?: boolean;
  disabled?: boolean;
  className?: string;
}

export function TaxonomyPicker({
  topics,
  onTopicsChange,
  patterns,
  onPatternsChange,
  striverStep,
  onStriverStepChange,
  customTags = [],
  onCustomTagsChange,
  layout = 'full',
  showStriver = Boolean(onStriverStepChange),
  showCustomTags = Boolean(onCustomTagsChange),
  disabled = false,
  className = '',
}: TaxonomyPickerProps) {
  const striverId = useId();
  const tagsId = useId();

  if (layout === 'compact') {
    return (
      <div className={`flex flex-wrap items-center gap-2${className ? ` ${className}` : ''}`}>
        <TopicMultiSelect
          selected={topics}
          onChange={onTopicsChange}
          disabled={disabled}
          className="w-[156px]"
        />
        <PatternMultiSelect
          selected={patterns}
          selectedTopics={topics}
          onChange={onPatternsChange}
          disabled={disabled}
          className="w-[184px]"
        />
        {showStriver && onStriverStepChange && (
          <select
            aria-label="Striver A2Z Step"
            disabled={disabled}
            value={striverStep ?? ''}
            onChange={(e) => onStriverStepChange(e.target.value || undefined)}
            className="field-control field-control-sm !w-[164px]"
          >
            <option value="">Striver A2Z (none)</option>
            {STRIVER_A2Z_STEPS.map((step) => (
              <option key={step.id} value={step.label}>
                {step.shortLabel}
              </option>
            ))}
          </select>
        )}
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-3${className ? ` ${className}` : ''}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <span className="field-label">Topics</span>
          <TopicMultiSelect
            selected={topics}
            onChange={onTopicsChange}
            disabled={disabled}
            placeholder="Select topics…"
          />
          {topics.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {topics.map((topic) => (
                <span key={topic} className="tag">
                  <span>{topic}</span>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => onTopicsChange(topics.filter((t) => t !== topic))}
                      aria-label={`Remove topic ${topic}`}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X size={10} strokeWidth={2} aria-hidden="true" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <span className="field-label">Patterns</span>
          <PatternMultiSelect
            selected={patterns}
            selectedTopics={topics}
            onChange={onPatternsChange}
            disabled={disabled}
            placeholder="Select or add pattern…"
          />
          {patterns.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {patterns.map((pattern) => (
                <span key={pattern} className="tag tag-accent">
                  <span>{pattern}</span>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => onPatternsChange(patterns.filter((p) => p !== pattern))}
                      aria-label={`Remove pattern ${pattern}`}
                      className="text-[var(--accent-text)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X size={10} strokeWidth={2} aria-hidden="true" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {showStriver && onStriverStepChange && (
        <div>
          <label htmlFor={striverId} className="field-label">
            Striver&apos;s A2Z Step (optional)
          </label>
          <select
            id={striverId}
            disabled={disabled}
            value={striverStep ?? ''}
            onChange={(e) => onStriverStepChange(e.target.value || undefined)}
            className="field-control field-control-sm"
          >
            <option value="">None</option>
            {STRIVER_A2Z_STEPS.map((step) => (
              <option key={step.id} value={step.label}>
                {step.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {showCustomTags && onCustomTagsChange && (
        <div>
          <label htmlFor={tagsId} className="field-label">
            Custom Tags
          </label>
          <TagChipInput
            id={tagsId}
            tags={customTags}
            onChange={onCustomTagsChange}
            disabled={disabled}
          />
        </div>
      )}
    </div>
  );
}
