import { useMemo, useRef, useState } from 'react';
import type { ActivityHeatmapCell } from '../../lib/analyticsEngine';
import { formatShortDate, getDayOfWeek, parseDateParts } from '../../lib/dateUtils';

export interface ActivityHeatmapProps {
  cells: readonly ActivityHeatmapCell[];
  className?: string;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const LEGEND_LEVELS: readonly (0 | 1 | 2 | 3 | 4)[] = [0, 1, 2, 3, 4];

interface WeekColumn {
  weekIndex: number;
  slots: Array<ActivityHeatmapCell | null>; // 7 entries: 0=Sun .. 6=Sat
}

interface MonthLabel {
  weekIndex: number;
  label: string;
}

interface ActiveTooltipState {
  cell: ActivityHeatmapCell;
  leftPx: number;
  topPx: number;
  align: 'left' | 'center' | 'right';
}

function formatCellBreakdown(cell: ActivityHeatmapCell): string {
  const parts: string[] = [
    `${cell.solvedCount} solved`,
    `${cell.revisionCount} revised`,
  ];
  if (cell.revisitCount > 0) {
    parts.push(`${cell.revisitCount} revisited`);
  }
  return parts.join(' · ');
}

function formatCellDateWithWeekday(date: string): string {
  const dow = WEEKDAY_SHORT[getDayOfWeek(date)];
  return `${dow}, ${formatShortDate(date, { includeYear: true })}`;
}

export function ActivityHeatmap({ cells, className = '' }: ActivityHeatmapProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [activeTooltip, setActiveTooltip] = useState<ActiveTooltipState | null>(null);

  const { weeks, monthLabels, activeDaysCount, totalActionsCount } = useMemo(() => {
    if (cells.length === 0) {
      return {
        weeks: [] as WeekColumn[],
        monthLabels: [] as MonthLabel[],
        activeDaysCount: 0,
        totalActionsCount: 0,
      };
    }

    const firstDow = getDayOfWeek(cells[0].date);
    const padded: Array<ActivityHeatmapCell | null> = [
      ...Array.from({ length: firstDow }, () => null),
      ...cells,
    ];
    const trailing = (7 - (padded.length % 7)) % 7;
    for (let i = 0; i < trailing; i += 1) {
      padded.push(null);
    }

    const builtWeeks: WeekColumn[] = [];
    for (let i = 0; i < padded.length; i += 7) {
      builtWeeks.push({
        weekIndex: builtWeeks.length,
        slots: padded.slice(i, i + 7),
      });
    }

    const labels: MonthLabel[] = [];
    let lastShownMonth = -1;
    let lastLabelWeek = -10;

    for (const week of builtWeeks) {
      const firstOfMonthCell = week.slots.find((slot) => {
        if (!slot) return false;
        return parseDateParts(slot.date).day === 1;
      });

      if (firstOfMonthCell) {
        const { month } = parseDateParts(firstOfMonthCell.date);
        if (month !== lastShownMonth) {
          if (labels.length > 0 && week.weekIndex - lastLabelWeek < 2) {
            labels.pop();
          }
          labels.push({
            weekIndex: week.weekIndex,
            label: SHORT_MONTHS[month - 1],
          });
          lastShownMonth = month;
          lastLabelWeek = week.weekIndex;
        }
      } else if (week.weekIndex === 0) {
        const firstReal = week.slots.find(
          (slot): slot is ActivityHeatmapCell => slot !== null,
        );
        if (firstReal) {
          const { month } = parseDateParts(firstReal.date);
          labels.push({
            weekIndex: 0,
            label: SHORT_MONTHS[month - 1],
          });
          lastShownMonth = month;
          lastLabelWeek = 0;
        }
      }
    }

    let activeDays = 0;
    let totalActions = 0;
    for (const cell of cells) {
      if (cell.totalCount > 0) {
        activeDays += 1;
        totalActions += cell.totalCount;
      }
    }

    return {
      weeks: builtWeeks,
      monthLabels: labels,
      activeDaysCount: activeDays,
      totalActionsCount: totalActions,
    };
  }, [cells]);

  const monthByWeek = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of monthLabels) {
      map.set(item.weekIndex, item.label);
    }
    return map;
  }, [monthLabels]);

  const showCellTooltip = (
    cell: ActivityHeatmapCell,
    target: HTMLButtonElement,
  ) => {
    const wrapper = wrapperRef.current;
    if (!wrapper) {
      setActiveTooltip({ cell, leftPx: 0, topPx: 0, align: 'left' });
      return;
    }
    const wrapperRect = wrapper.getBoundingClientRect();
    const cellRect = target.getBoundingClientRect();
    const centerX = cellRect.left - wrapperRect.left + cellRect.width / 2;
    const topPx = cellRect.top - wrapperRect.top;
    const ratio = wrapperRect.width > 0 ? centerX / wrapperRect.width : 0.5;
    const align: 'left' | 'center' | 'right' =
      ratio < 0.22 ? 'left' : ratio > 0.78 ? 'right' : 'center';

    setActiveTooltip({
      cell,
      leftPx: align === 'left' ? Math.max(0, cellRect.left - wrapperRect.left) : align === 'right' ? Math.min(wrapperRect.width, cellRect.right - wrapperRect.left) : centerX,
      topPx,
      align,
    });
  };

  if (weeks.length === 0) {
    return (
      <p className="text-[12px] text-[var(--text-muted)]">
        No activity window available.
      </p>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={`relative flex flex-col gap-2.5${className ? ` ${className}` : ''}`}
      onMouseLeave={() => setActiveTooltip(null)}
    >
      {/* Floating non-clipping tooltip rendered outside overflow container */}
      {activeTooltip ? (
        <div
          role="tooltip"
          className="popover-panel pointer-events-none absolute z-30 px-2 py-1 text-[11px] leading-[1.35] whitespace-nowrap"
          style={{
            left: `${activeTooltip.leftPx}px`,
            top: `${activeTooltip.topPx - 6}px`,
            transform:
              activeTooltip.align === 'left'
                ? 'translate(0, -100%)'
                : activeTooltip.align === 'right'
                  ? 'translate(-100%, -100%)'
                  : 'translate(-50%, -100%)',
          }}
        >
          <div className="font-medium text-[var(--text-primary)]">
            {formatCellDateWithWeekday(activeTooltip.cell.date)}
          </div>
          <div className="font-mono-tabular text-[var(--text-secondary)]">
            {formatCellBreakdown(activeTooltip.cell)}
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto scroll-thin pb-1">
        <div className="inline-flex flex-col gap-1 min-w-max">
          {/* Month labels row */}
          <div className="flex items-end">
            <div className="w-[28px] sm:w-[30px] xl:w-[32px] shrink-0" aria-hidden="true" />
            <div className="flex gap-[3px] sm:gap-[4px]">
              {weeks.map((week) => {
                const label = monthByWeek.get(week.weekIndex);
                return (
                  <div
                    key={week.weekIndex}
                    className="w-[11px] sm:w-[14px] xl:w-[16px] h-[14px] relative text-[10px] leading-[14px] text-[var(--text-muted)] select-none"
                  >
                    {label ? (
                      <span className="absolute left-0 top-0 whitespace-nowrap">
                        {label}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Weekday axis + 7-row × N-week cell grid */}
          <div className="flex items-start">
            <div
              className="w-[28px] sm:w-[30px] xl:w-[32px] shrink-0 flex flex-col gap-[3px] sm:gap-[4px] pr-1.5 text-[10px] leading-[11px] sm:leading-[14px] xl:leading-[16px] text-[var(--text-muted)] select-none"
              aria-hidden="true"
            >
              <span className="h-[11px] sm:h-[14px] xl:h-[16px]" />
              <span className="h-[11px] sm:h-[14px] xl:h-[16px]">Mon</span>
              <span className="h-[11px] sm:h-[14px] xl:h-[16px]" />
              <span className="h-[11px] sm:h-[14px] xl:h-[16px]">Wed</span>
              <span className="h-[11px] sm:h-[14px] xl:h-[16px]" />
              <span className="h-[11px] sm:h-[14px] xl:h-[16px]">Fri</span>
              <span className="h-[11px] sm:h-[14px] xl:h-[16px]" />
            </div>

            <div
              className="flex gap-[3px] sm:gap-[4px]"
              role="group"
              aria-label="16-week DSA activity heatmap"
            >
              {weeks.map((week) => (
                <div key={week.weekIndex} className="flex flex-col gap-[3px] sm:gap-[4px]">
                  {week.slots.map((cell, dayIndex) => {
                    if (!cell) {
                      return (
                        <span
                          key={`empty-${week.weekIndex}-${dayIndex}`}
                          className="w-[11px] h-[11px] sm:w-[14px] sm:h-[14px] xl:w-[16px] xl:h-[16px] block"
                          aria-hidden="true"
                        />
                      );
                    }

                    const dateLabel = formatCellDateWithWeekday(cell.date);
                    const breakdown = formatCellBreakdown(cell);
                    const fullLabel = `${dateLabel}: ${breakdown}`;

                    return (
                      <button
                        key={cell.date}
                        type="button"
                        className="heatmap-cell sm:!w-[14px] sm:!h-[14px] xl:!w-[16px] xl:!h-[16px] block p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1"
                        data-level={cell.intensity}
                        aria-label={fullLabel}
                        onMouseEnter={(e) => showCellTooltip(cell, e.currentTarget)}
                        onFocus={(e) => showCellTooltip(cell, e.currentTarget)}
                        onBlur={() =>
                          setActiveTooltip((prev) =>
                            prev?.cell.date === cell.date ? null : prev,
                          )
                        }
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Footer: live readout on hover/focus + understated Less..More legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <div className="min-w-0 font-mono-tabular truncate" aria-live="polite">
          {activeTooltip ? (
            <span className="text-[var(--text-secondary)]">
              {formatCellDateWithWeekday(activeTooltip.cell.date)} —{' '}
              {formatCellBreakdown(activeTooltip.cell)}
            </span>
          ) : (
            <span>
              {activeDaysCount} active {activeDaysCount === 1 ? 'day' : 'days'} ·{' '}
              {totalActionsCount} {totalActionsCount === 1 ? 'entry' : 'entries'}
            </span>
          )}
        </div>

        <div
          className="inline-flex items-center gap-1 shrink-0 select-none"
          aria-label="Activity intensity scale from less to more"
        >
          <span>Less</span>
          {LEGEND_LEVELS.map((level) => (
            <span
              key={level}
              className="heatmap-cell inline-block"
              data-level={level}
              aria-hidden="true"
            />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}
