import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Inbox,
  Lock,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { UseCalendarSyncResult } from '../../hooks/useCalendarSync';
import {
  formatDateKey,
  formatRelativeDue,
  formatShortDate,
  getMonthCalendarGrid,
  parseDateParts,
} from '../../lib/dateUtils';
import { getSafeExternalUrl } from '../../lib/urlSafety';
import type {
  AppSettings,
  CalendarEventCategory,
  CalendarEventItem,
  LeetCodeProblemMeta,
  ProblemRecord,
} from '../../types/models';
import { DifficultyTag } from '../shared/DifficultyTag';
import { EmptyState } from '../shared/EmptyState';
import type { ToastTone } from '../shared/ToastRegion';

export interface CalendarViewProps {
  problems: ProblemRecord[];
  calendarSync: UseCalendarSyncResult;
  settings: AppSettings;
  leetcodeIndex: LeetCodeProblemMeta[];
  today: string;
  initialSelectedDate?: string;
  onSelectProblem: (problemId: string) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<unknown> | void;
  onOpenImportReminders: () => void;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

const WEEKDAYS_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const CATEGORY_LABELS: Record<CalendarEventCategory, string> = {
  'dsa-reminder': 'DSA reminder',
  study: 'Study',
  meeting: 'Meeting',
  personal: 'Personal',
  other: 'Other',
};

const HAS_EXPLICIT_TZ_RE = /(?:[Zz]|[+-]\d{2}:\d{2})$/;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function getEventLocalDateKey(isoOrYmd: string, allDay: boolean): string {
  if (allDay) {
    return isoOrYmd.slice(0, 10);
  }
  if (HAS_EXPLICIT_TZ_RE.test(isoOrYmd.trim())) {
    const dt = new Date(isoOrYmd);
    if (!Number.isNaN(dt.getTime())) {
      return formatDateKey(dt);
    }
  }
  return isoOrYmd.slice(0, 10);
}

function formatLocalClockTime(iso: string): string | null {
  if (HAS_EXPLICIT_TZ_RE.test(iso.trim())) {
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
    }
  }
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : null;
}

function eventOccursOnDate(event: CalendarEventItem, dateKey: string): boolean {
  const startDay = getEventLocalDateKey(event.start, event.allDay);
  if (event.allDay) {
    const endDay = getEventLocalDateKey(event.end, true);
    if (endDay && endDay > startDay) {
      return dateKey >= startDay && dateKey < endDay;
    }
    return startDay === dateKey;
  }
  return startDay === dateKey;
}

function formatEventTimeRange(event: CalendarEventItem): string {
  if (event.allDay) return 'All day';
  const startTime = formatLocalClockTime(event.start);
  const endTime = formatLocalClockTime(event.end);
  if (startTime && endTime && startTime !== endTime) {
    return `${startTime}–${endTime}`;
  }
  if (startTime) return startTime;
  return 'Timed';
}

function formatAgendaHeading(dateKey: string, today: string): string {
  const parts = parseDateParts(dateKey);
  const dow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  const base = `${SHORT_WEEKDAYS[dow]}, ${formatShortDate(dateKey, {
    referenceYear: parseDateParts(today).year,
  })}`;
  const rel = formatRelativeDue(dateKey, today);
  return `${base} · ${rel}`;
}

function formatSyncedTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isStudyOrDsaCategory(category: CalendarEventCategory): boolean {
  return category === 'dsa-reminder' || category === 'study';
}

export function CalendarView({
  problems,
  calendarSync,
  settings,
  leetcodeIndex,
  today,
  initialSelectedDate,
  onSelectProblem,
  onUpdateSettings,
  onOpenImportReminders,
  onNotify,
}: CalendarViewProps) {
  const effectiveInitialDate = initialSelectedDate ?? today;
  const initialParts = parseDateParts(effectiveInitialDate);

  const [viewYear, setViewYear] = useState<number>(initialParts.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParts.month);
  const [selectedDate, setSelectedDate] = useState<string>(effectiveInitialDate);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!initialSelectedDate) return;
    try {
      const parts = parseDateParts(initialSelectedDate);
      setSelectedDate(initialSelectedDate);
      setViewYear(parts.year);
      setViewMonth(parts.month);
    } catch {
      // Ignore malformed external date
    }
  }, [initialSelectedDate]);

  const gridCells = useMemo(
    () => getMonthCalendarGrid(viewYear, viewMonth, 1),
    [viewYear, viewMonth],
  );

  // Map YYYY-MM-DD -> ProblemRecord[] scheduled for revision on that day
  const revisionsByDate = useMemo(() => {
    const map = new Map<string, ProblemRecord[]>();
    for (const problem of problems) {
      const key = problem.nextRevisionDate;
      if (!key) continue;
      const list = map.get(key);
      if (list) {
        list.push(problem);
      } else {
        map.set(key, [problem]);
      }
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          (a.leetcodeNumber ?? Number.MAX_SAFE_INTEGER) -
            (b.leetcodeNumber ?? Number.MAX_SAFE_INTEGER) ||
          a.title.localeCompare(b.title),
      );
    }
    return map;
  }, [problems]);

  // Filter external read-only calendar events according to noise filter setting
  const visibleCalendarEvents = useMemo(() => {
    if (settings.showAllCalendarEvents) {
      return calendarSync.events;
    }
    return calendarSync.events.filter((ev) => isStudyOrDsaCategory(ev.category));
  }, [calendarSync.events, settings.showAllCalendarEvents]);

  const hiddenNoiseCount = calendarSync.events.length - visibleCalendarEvents.length;

  // Map grid cell dates -> CalendarEventItem[] for O(1) cell rendering
  const eventsByCellDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const cell of gridCells) {
      const matching = visibleCalendarEvents.filter((ev) =>
        eventOccursOnDate(ev, cell.date),
      );
      if (matching.length > 0) {
        map.set(cell.date, matching);
      }
    }
    return map;
  }, [gridCells, visibleCalendarEvents]);

  // Pending DSA reminder candidates (tracked per candidateKey so partial multi-problem imports keep remaining siblings)
  const pendingReminderInfo = useMemo(() => {
    const allCandidates = calendarSync.extractCandidates(leetcodeIndex);
    const importedSet = new Set(settings.importedCalendarEventIds);
    const dismissedSet = new Set(settings.dismissedCalendarEventIds);

    const pending = allCandidates.filter((c) => {
      const isImported =
        importedSet.has(c.candidateKey) || importedSet.has(c.eventId);
      const isDismissed =
        dismissedSet.has(c.eventId) ||
        dismissedSet.has(c.sourceEventId) ||
        dismissedSet.has(c.candidateKey);
      return !isImported && !isDismissed;
    });
    const pendingEventIds = new Set(pending.map((c) => c.eventId));
    return {
      count: pending.length,
      pendingEventIds,
    };
  }, [
    calendarSync,
    leetcodeIndex,
    settings.dismissedCalendarEventIds,
    settings.importedCalendarEventIds,
  ]);

  const selectedRevisions = revisionsByDate.get(selectedDate) ?? [];
  const selectedEvents = useMemo(
    () =>
      visibleCalendarEvents.filter((ev) => eventOccursOnDate(ev, selectedDate)),
    [visibleCalendarEvents, selectedDate],
  );

  const selectedOverCap = selectedRevisions.length > settings.dailyRevisionCap;

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const parts = parseDateParts(today);
    setViewYear(parts.year);
    setViewMonth(parts.month);
    setSelectedDate(today);
  };

  const handleSelectCellDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    const parts = parseDateParts(dateKey);
    if (parts.year !== viewYear || parts.month !== viewMonth) {
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
  };

  const handleExportIcs = () => {
    if (problems.length === 0) {
      onNotify('No scheduled revisions to export.');
      return;
    }
    calendarSync.exportRevisionsToIcs(problems);
    onNotify(
      `Exported ${problems.length} scheduled revision${problems.length === 1 ? '' : 's'} to .ics.`,
    );
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.json') || file.type === 'application/json') {
        const res = await calendarSync.importGoogleJsonFile(file);
        onNotify(
          `Imported ${res.importedCount} read-only event${res.importedCount === 1 ? '' : 's'} from ${file.name}.`,
        );
      } else {
        const res = await calendarSync.importIcsFile(file);
        onNotify(
          `Imported ${res.importedCount} read-only event${res.importedCount === 1 ? '' : 's'} from ${file.name}.`,
        );
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Calendar file import failed.';
      onNotify(message);
    }
  };

  const handleRefreshLocal = async () => {
    const ok = await calendarSync.refreshLocalBridge();
    onNotify(
      ok
        ? 'Refreshed local Google Calendar snapshot (read-only).'
        : 'Local Google Calendar bridge is not available.',
    );
  };

  return (
    <section aria-label="Calendar view" className="space-y-3">
      {/* Header & Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            Calendar
          </h1>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="btn btn-sm !px-1.5"
            >
              <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <span className="min-w-[126px] text-center text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
              {MONTH_NAMES[viewMonth - 1]} {viewYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="btn btn-sm !px-1.5"
            >
              <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleJumpToday}
              className="btn btn-ghost btn-sm ml-0.5"
            >
              Today
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Noise Filter Segmented Control */}
          <div
            role="group"
            aria-label="Calendar event filter"
            className="segmented"
          >
            <button
              type="button"
              aria-pressed={!settings.showAllCalendarEvents}
              onClick={() => onUpdateSettings({ showAllCalendarEvents: false })}
              className="segmented-item"
            >
              Study / DSA only
            </button>
            <button
              type="button"
              aria-pressed={settings.showAllCalendarEvents}
              onClick={() => onUpdateSettings({ showAllCalendarEvents: true })}
              className="segmented-item"
            >
              All events
              {!settings.showAllCalendarEvents && hiddenNoiseCount > 0 && (
                <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  +{hiddenNoiseCount}
                </span>
              )}
            </button>
          </div>

          {/* Pending DSA Reminder Import Trigger */}
          {pendingReminderInfo.count > 0 && (
            <button
              type="button"
              onClick={onOpenImportReminders}
              className="btn btn-sm"
            >
              <Inbox size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Import DSA reminders</span>
              <span className="tag tag-accent font-mono-tabular">
                {pendingReminderInfo.count}
              </span>
            </button>
          )}

          {/* Export / Import / Refresh */}
          <button
            type="button"
            onClick={handleExportIcs}
            className="btn btn-sm"
            title="Download scheduled revisions as RFC 5545 .ics"
          >
            <Download size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Export .ics</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-sm"
            title="Import read-only events from .ics or Google Calendar JSON"
          >
            <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Import .ics / JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".ics,.json,text/calendar,application/json"
            onChange={handleFileChange}
            className="visually-hidden"
            aria-label="Import .ics or Google Calendar JSON file"
          />

          {calendarSync.localBridgeAvailable && (
            <button
              type="button"
              onClick={handleRefreshLocal}
              disabled={calendarSync.syncing}
              className="btn btn-ghost btn-sm"
              title="Re-read local read-only Google Calendar snapshot"
            >
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{calendarSync.syncing ? 'Syncing…' : 'Refresh local'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split: 7-Column Month Grid + 360px Selected-Day Agenda */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.55fr)_360px] gap-4 items-start">
        {/* Left: Month Grid */}
        <div className="surface overflow-hidden">
          <div className="grid grid-cols-7 bg-[var(--bg-elevated)] border-b border-[var(--border-default)]">
            {WEEKDAYS_MON_FIRST.map((dayLabel) => (
              <div
                key={dayLabel}
                className="h-[28px] px-2 flex items-center text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]"
              >
                {dayLabel}
              </div>
            ))}
          </div>

          <div
            role="grid"
            aria-label={`${MONTH_NAMES[viewMonth - 1]} ${viewYear}`}
            className="grid grid-cols-7 gap-[1px] bg-[var(--border-subtle)]"
          >
            {gridCells.map((cell) => {
              const dayRevisions = revisionsByDate.get(cell.date) ?? [];
              const dayEvents = eventsByCellDate.get(cell.date) ?? [];
              const isToday = cell.date === today;
              const isSelected = cell.date === selectedDate;
              const isPast = cell.date < today;
              const overCap = dayRevisions.length > settings.dailyRevisionCap;

              // Combine items for desktop cell chip preview (revisions prioritized first)
              const maxChips = 3;
              const revChips = dayRevisions.slice(0, maxChips);
              const remainingSlots = Math.max(0, maxChips - revChips.length);
              const eventChips = dayEvents.slice(0, remainingSlots);
              const overflowCount =
                dayRevisions.length + dayEvents.length - (revChips.length + eventChips.length);

              return (
                <div
                  key={cell.date}
                  role="gridcell"
                  aria-selected={isSelected}
                  onClick={() => handleSelectCellDate(cell.date)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectCellDate(cell.date);
                    }
                  }}
                  tabIndex={0}
                  className={`min-h-[52px] sm:min-h-[72px] lg:min-h-[96px] p-1.5 text-left cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[var(--bg-active)] shadow-[inset_0_0_0_1px_var(--accent)]'
                      : cell.inCurrentMonth
                        ? 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]'
                        : 'bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  {/* Day Header Row */}
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-[4px] font-mono-tabular text-[11px] ${
                        isToday
                          ? 'bg-[var(--accent-solid)] text-[var(--text-inverse)] font-semibold'
                          : cell.inCurrentMonth
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] opacity-60'
                      }`}
                    >
                      {cell.dayOfMonth}
                    </span>

                    {dayRevisions.length > 0 && (
                      <span
                        title={
                          overCap
                            ? `${dayRevisions.length} revisions scheduled (daily cap: ${settings.dailyRevisionCap})`
                            : `${dayRevisions.length} revision${dayRevisions.length === 1 ? '' : 's'}`
                        }
                        className={`hidden sm:inline-flex font-mono-tabular text-[10px] leading-none px-1 py-0.5 rounded-[3px] border ${
                          isPast
                            ? 'bg-[var(--sem-red-bg)] border-[var(--sem-red-border)] text-[var(--sem-red-text)]'
                            : overCap
                              ? 'bg-[var(--sem-amber-bg)] border-[var(--sem-amber-border)] text-[var(--sem-amber-text)]'
                              : 'border-transparent text-[var(--text-muted)]'
                        }`}
                      >
                        {overCap
                          ? `${dayRevisions.length}/${settings.dailyRevisionCap}`
                          : dayRevisions.length}
                      </span>
                    )}
                  </div>

                  {/* Desktop / Tablet Chips */}
                  <div className="hidden sm:flex flex-col gap-1">
                    {revChips.map((prob) => (
                      <button
                        key={prob.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(cell.date);
                          onSelectProblem(prob.id);
                        }}
                        title={`${prob.leetcodeNumber ? `#${prob.leetcodeNumber} ` : ''}${prob.title}`}
                        className={`w-full h-[18px] px-1 rounded-[3px] border text-left text-[11px] leading-[16px] truncate cursor-pointer ${
                          isPast
                            ? 'bg-[var(--sem-red-bg)] border-[var(--sem-red-border)] text-[var(--sem-red-text)]'
                            : 'bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-text)]'
                        }`}
                      >
                        {prob.leetcodeNumber ? (
                          <span className="font-mono-tabular mr-1">
                            #{prob.leetcodeNumber}
                          </span>
                        ) : null}
                        {prob.title}
                      </button>
                    ))}

                    {eventChips.map((ev) => {
                      const isStudy = isStudyOrDsaCategory(ev.category);
                      return (
                        <div
                          key={ev.id}
                          title={`${ev.title} (${CATEGORY_LABELS[ev.category]}, read-only)`}
                          className={`w-full h-[18px] px-1 rounded-[3px] text-[11px] leading-[16px] truncate ${
                            isStudy
                              ? 'bg-[var(--bg-elevated)] border border-dashed border-[var(--border-control)] text-[var(--text-secondary)]'
                              : 'bg-[var(--cal-ext-bg)] border border-[var(--cal-ext-border)] text-[var(--cal-ext-text)]'
                          }`}
                        >
                          {ev.title}
                        </div>
                      );
                    })}

                    {overflowCount > 0 && (
                      <span className="font-mono-tabular text-[10px] text-[var(--text-muted)] pl-0.5">
                        +{overflowCount} more
                      </span>
                    )}
                  </div>

                  {/* Mobile Compact Count Markers (< 640px) */}
                  {(dayRevisions.length > 0 || dayEvents.length > 0) && (
                    <div className="flex sm:hidden items-center gap-1.5 mt-1">
                      {dayRevisions.length > 0 && (
                        <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[10px] text-[var(--text-secondary)]">
                          <span
                            className="status-dot"
                            style={{
                              backgroundColor: isPast
                                ? 'var(--sem-red)'
                                : overCap
                                  ? 'var(--sem-amber)'
                                  : 'var(--accent)',
                            }}
                          />
                          {dayRevisions.length}
                        </span>
                      )}
                      {dayEvents.length > 0 && (
                        <span className="inline-flex items-center gap-0.5 font-mono-tabular text-[10px] text-[var(--text-muted)]">
                          <span
                            className="status-dot"
                            style={{ backgroundColor: 'var(--border-strong)' }}
                          />
                          {dayEvents.length}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Selected-Day Agenda Panel */}
        <aside
          aria-label="Selected day agenda"
          className="surface p-3.5 flex flex-col gap-3"
        >
          {/* Agenda Date Header */}
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                {formatAgendaHeading(selectedDate, today)}
              </h2>
              <p className="font-mono-tabular text-[11px] text-[var(--text-muted)] mt-0.5">
                {selectedDate}
              </p>
            </div>
            <span
              className={`tag font-mono-tabular shrink-0 ${
                selectedOverCap ? 'tag-warning' : ''
              }`}
              title={`Daily revision soft cap: ${settings.dailyRevisionCap}`}
            >
              {selectedOverCap && (
                <AlertTriangle size={11} strokeWidth={1.75} aria-hidden="true" />
              )}
              {selectedRevisions.length} / {settings.dailyRevisionCap} cap
            </span>
          </div>

          {/* Scheduled Revisions List */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Scheduled Revisions
              </h3>
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                {selectedRevisions.length}
              </span>
            </div>

            {selectedRevisions.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)] py-2">
                No revisions scheduled on {formatShortDate(selectedDate)}.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-[4px] overflow-hidden">
                {selectedRevisions.map((prob) => {
                  const isOverdue = selectedDate < today;
                  return (
                    <li key={prob.id}>
                      <button
                        type="button"
                        onClick={() => onSelectProblem(prob.id)}
                        className="w-full px-2.5 py-2 text-left bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                              {prob.leetcodeNumber ? `#${prob.leetcodeNumber}` : '—'}
                            </span>
                            <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                              {prob.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {isOverdue && (
                              <span className="tag tag-overdue">Overdue</span>
                            )}
                            <DifficultyTag difficulty={prob.difficulty} compact />
                          </div>
                        </div>
                        {prob.patternTrigger && (
                          <p className="mt-1 text-[11px] text-[var(--text-secondary)] truncate">
                            {prob.patternTrigger}
                          </p>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Read-Only Calendar Events */}
          <div className="pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-1.5">
                <h3 className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  Calendar Events
                </h3>
                <span
                  className="tag text-[10px]"
                  title="External calendar events are strictly read-only"
                >
                  <Lock size={10} strokeWidth={1.75} aria-hidden="true" />
                  Read-only
                </span>
              </div>
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                {selectedEvents.length}
              </span>
            </div>

            {calendarSync.loading ? (
              <EmptyState variant="loading" title="Loading calendar events" skeletonRows={2} />
            ) : selectedEvents.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)] py-2">
                No {settings.showAllCalendarEvents ? '' : 'study/DSA '}calendar
                events on {formatShortDate(selectedDate)}.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {selectedEvents.map((ev) => {
                  const canImport =
                    ev.category === 'dsa-reminder' &&
                    pendingReminderInfo.pendingEventIds.has(ev.id);
                  const isStudy = isStudyOrDsaCategory(ev.category);
                  const safeHtmlLink = getSafeExternalUrl(ev.htmlLink);

                  return (
                    <li
                      key={ev.id}
                      className={`p-2 rounded-[4px] border ${
                        isStudy
                          ? 'bg-[var(--bg-elevated)] border-dashed border-[var(--border-control)]'
                          : 'bg-[var(--cal-ext-bg)] border-[var(--cal-ext-border)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <CalendarIcon
                              size={12}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              className="shrink-0 text-[var(--text-muted)]"
                            />
                            <span className="text-[12px] font-medium text-[var(--text-primary)] break-words">
                              {ev.title}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                              {formatEventTimeRange(ev)}
                            </span>
                            <span
                              className={`tag ${
                                ev.category === 'dsa-reminder'
                                  ? 'tag-accent'
                                  : ev.category === 'study'
                                    ? 'tag-remembered'
                                    : ''
                              }`}
                            >
                              {CATEGORY_LABELS[ev.category]}
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {ev.source === 'google-local'
                                ? 'Google Calendar (read-only)'
                                : 'ICS (read-only)'}
                            </span>
                          </div>
                        </div>

                        {safeHtmlLink && (
                          <a
                            href={safeHtmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${ev.title} in Google Calendar`}
                            className="btn btn-ghost btn-xs !px-1 shrink-0"
                          >
                            <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      {ev.description && (
                        <p className="mt-1.5 text-[11px] leading-[1.45] text-[var(--text-secondary)] line-clamp-2">
                          {ev.description}
                        </p>
                      )}

                      {canImport && (
                        <div className="mt-2 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-end">
                          <button
                            type="button"
                            onClick={onOpenImportReminders}
                            className="btn btn-xs"
                          >
                            Review import
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Read-Only Sync Status Footer */}
          <div className="pt-2.5 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] leading-[1.45]">
            {calendarSync.localBridgeAvailable ? (
              <p>
                Google Calendar (read-only) synced
                {calendarSync.syncedAt
                  ? ` ${formatSyncedTimestamp(calendarSync.syncedAt)}`
                  : ''}
                {' · '}
                <span className="font-mono-tabular">
                  {calendarSync.googleEventCount}
                </span>{' '}
                event{calendarSync.googleEventCount === 1 ? '' : 's'}
                {calendarSync.icsEventCount > 0
                  ? ` · ${calendarSync.icsEventCount} ICS`
                  : ''}
                .
              </p>
            ) : (
              <p>
                Read-only calendar overlay · Import an <code className="text-[11px]">.ics</code> or
                Google JSON export, or run{' '}
                <code className="text-[11px] text-[var(--text-secondary)]">
                  npm run sync:calendar
                </code>{' '}
                locally.
              </p>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
