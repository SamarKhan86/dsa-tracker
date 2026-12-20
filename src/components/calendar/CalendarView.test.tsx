import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UseCalendarSyncResult } from '../../hooks/useCalendarSync';
import type { DsaReminderCandidate } from '../../lib/calendarParser';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type CalendarEventItem,
  type LeetCodeProblemMeta,
  type ProblemRecord,
} from '../../types/models';
import { CalendarView } from './CalendarView';
import { DsaReminderImportModal } from './DsaReminderImportModal';

const TODAY = '2026-06-15';

const SAMPLE_INDEX: LeetCodeProblemMeta[] = [
  { id: 121, title: 'Best Time to Buy and Sell Stock', slug: 'best-time-to-buy-and-sell-stock', difficulty: 'Easy' },
  { id: 146, title: 'LRU Cache', slug: 'lru-cache', difficulty: 'Medium' },
  { id: 200, title: 'Number of Islands', slug: 'number-of-islands', difficulty: 'Medium' },
  { id: 739, title: 'Daily Temperatures', slug: 'daily-temperatures', difficulty: 'Medium' },
];

function makeProblem(overrides: Partial<ProblemRecord> = {}): ProblemRecord {
  return {
    id: overrides.id ?? 'prob-739',
    leetcodeNumber: overrides.leetcodeNumber ?? 739,
    slug: overrides.slug ?? 'daily-temperatures',
    title: overrides.title ?? 'Daily Temperatures',
    url: overrides.url ?? 'https://leetcode.com/problems/daily-temperatures/',
    difficulty: overrides.difficulty ?? 'Medium',
    topics: overrides.topics ?? ['Stack & Queue'],
    patterns: overrides.patterns ?? ['Monotonic Stack / Queue'],
    customTags: [],
    dateSolved: '2026-06-10',
    solveMode: 'independent',
    confidence: 3,
    patternTrigger: 'Decreasing monotonic stack storing indices',
    notes: '',
    relatedProblemIds: [],
    nextRevisionDate: overrides.nextRevisionDate ?? TODAY,
    ladderStep: 1,
    revisionCount: 1,
    attempts: [
      {
        id: 'att-1',
        date: '2026-06-10',
        timestamp: '2026-06-10T10:00:00.000Z',
        kind: 'initial',
        solveMode: 'independent',
        confidence: 3,
      },
    ],
    createdAt: '2026-06-10T10:00:00.000Z',
    updatedAt: '2026-06-10T10:00:00.000Z',
    ...overrides,
  };
}

function makeMockCalendarSync(
  events: CalendarEventItem[],
  candidates: DsaReminderCandidate[] = [],
  overrides: Partial<UseCalendarSyncResult> = {},
): UseCalendarSyncResult {
  return {
    events,
    loading: false,
    syncing: false,
    error: null,
    localBridgeAvailable: true,
    syncedAt: '2026-06-15T12:00:00.000Z',
    timeZone: 'Asia/Kolkata',
    icsEventCount: events.filter((e) => e.source === 'ics-import').length,
    googleEventCount: events.filter((e) => e.source === 'google-local').length,
    refreshLocalBridge: vi.fn().mockResolvedValue(true),
    importIcsFile: vi.fn().mockResolvedValue({ importedCount: 0, events: [] }),
    importGoogleJsonFile: vi.fn().mockResolvedValue({ importedCount: 0, events: [] }),
    clearImportedEvents: vi.fn().mockResolvedValue(undefined),
    exportRevisionsToIcs: vi.fn().mockReturnValue('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'),
    extractCandidates: vi.fn().mockReturnValue(candidates),
    clearError: vi.fn(),
    ...overrides,
  };
}

describe('CalendarView', () => {
  it('filters personal/meeting noise by default and reveals all events when toggled', () => {
    const events: CalendarEventItem[] = [
      {
        id: 'ev-dsa',
        title: 'LC 146 LRU Cache',
        start: TODAY,
        end: '2026-06-16',
        allDay: true,
        source: 'google-local',
        category: 'dsa-reminder',
        parsedLeetCodeNumbers: [146],
      },
      {
        id: 'ev-study',
        title: 'Systems Lab',
        start: `${TODAY}T18:00:00+05:30`,
        end: `${TODAY}T19:00:00+05:30`,
        allDay: false,
        source: 'google-local',
        category: 'study',
      },
      {
        id: 'ev-bday',
        title: "Alex's Birthday",
        start: TODAY,
        end: '2026-06-16',
        allDay: true,
        source: 'google-local',
        category: 'personal',
      },
      {
        id: 'ev-meet',
        title: 'Team Weekly Sync',
        start: `${TODAY}T15:00:00+05:30`,
        end: `${TODAY}T16:00:00+05:30`,
        allDay: false,
        source: 'google-local',
        category: 'meeting',
      },
    ];

    const onUpdateSettings = vi.fn();
    const sync = makeMockCalendarSync(events);

    const { rerender } = render(
      <CalendarView
        problems={[makeProblem()]}
        calendarSync={sync}
        settings={{ ...DEFAULT_APP_SETTINGS, showAllCalendarEvents: false }}
        leetcodeIndex={SAMPLE_INDEX}
        today={TODAY}
        onSelectProblem={vi.fn()}
        onUpdateSettings={onUpdateSettings}
        onOpenImportReminders={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    // Study/DSA events appear; personal & meeting noise are hidden
    expect(screen.getAllByText('LC 146 LRU Cache').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Systems Lab').length).toBeGreaterThan(0);
    expect(screen.queryByText("Alex's Birthday")).toBeNull();
    expect(screen.queryByText('Team Weekly Sync')).toBeNull();

    // Clicking "All events" requests setting update
    fireEvent.click(screen.getByRole('button', { name: /All events/i }));
    expect(onUpdateSettings).toHaveBeenCalledWith({ showAllCalendarEvents: true });

    // Re-render with showAllCalendarEvents: true -> personal & meeting events become visible
    rerender(
      <CalendarView
        problems={[makeProblem()]}
        calendarSync={sync}
        settings={{ ...DEFAULT_APP_SETTINGS, showAllCalendarEvents: true }}
        leetcodeIndex={SAMPLE_INDEX}
        today={TODAY}
        onSelectProblem={vi.fn()}
        onUpdateSettings={onUpdateSettings}
        onOpenImportReminders={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(screen.getAllByText("Alex's Birthday").length).toBeGreaterThan(0);
    expect(screen.getAllByText('Team Weekly Sync').length).toBeGreaterThan(0);
  });

  it('blocks unsafe javascript: htmlLink URLs while rendering safe https: calendar links', () => {
    const events: CalendarEventItem[] = [
      {
        id: 'ev-xss',
        title: 'LC 121 Unsafe Event Link',
        start: TODAY,
        end: '2026-06-16',
        allDay: true,
        source: 'google-local',
        category: 'dsa-reminder',
        htmlLink: 'javascript:alert(1)',
      },
      {
        id: 'ev-safe',
        title: 'LC 146 Safe Event Link',
        start: TODAY,
        end: '2026-06-16',
        allDay: true,
        source: 'google-local',
        category: 'dsa-reminder',
        htmlLink: 'https://calendar.google.com/event?eid=safe123',
      },
    ];

    render(
      <CalendarView
        problems={[]}
        calendarSync={makeMockCalendarSync(events)}
        settings={DEFAULT_APP_SETTINGS}
        leetcodeIndex={SAMPLE_INDEX}
        today={TODAY}
        onSelectProblem={vi.fn()}
        onUpdateSettings={vi.fn()}
        onOpenImportReminders={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole('link', { name: /LC 121 Unsafe Event Link/i }),
    ).toBeNull();
    const safeLink = screen.getByRole('link', {
      name: /LC 146 Safe Event Link/i,
    });
    expect(safeLink).toHaveAttribute(
      'href',
      'https://calendar.google.com/event?eid=safe123',
    );
  });

  it('shows daily-cap warning when scheduled revisions exceed dailyRevisionCap and opens selected problem', () => {
    const problems = [
      makeProblem({ id: 'p-1', leetcodeNumber: 1, title: 'Two Sum', nextRevisionDate: TODAY }),
      makeProblem({ id: 'p-2', leetcodeNumber: 146, title: 'LRU Cache', nextRevisionDate: TODAY }),
      makeProblem({ id: 'p-3', leetcodeNumber: 739, title: 'Daily Temperatures', nextRevisionDate: TODAY }),
    ];

    const onSelectProblem = vi.fn();
    const onNotify = vi.fn();
    const sync = makeMockCalendarSync([], [
      {
        candidateId: 'ev-1::lc-121',
        candidateKey: 'ev-1::lc-121',
        eventId: 'ev-1',
        sourceEventId: 'ev-1',
        eventTitle: '121 Best Time to Buy and Sell Stock',
        scheduledDate: TODAY,
        kind: 'problem',
        leetcodeNumber: 121,
        slug: 'best-time-to-buy-and-sell-stock',
        url: 'https://leetcode.com/problems/best-time-to-buy-and-sell-stock/',
        matchedProblem: SAMPLE_INDEX[0],
        suggestedTitle: 'Best Time to Buy and Sell Stock',
        confidence: 'high',
      },
    ]);

    render(
      <CalendarView
        problems={problems}
        calendarSync={sync}
        settings={{ ...DEFAULT_APP_SETTINGS, dailyRevisionCap: 2 }}
        leetcodeIndex={SAMPLE_INDEX}
        today={TODAY}
        onSelectProblem={onSelectProblem}
        onUpdateSettings={vi.fn()}
        onOpenImportReminders={vi.fn()}
        onNotify={onNotify}
      />,
    );

    expect(screen.getByText(/3 \/ 2 cap/i)).toBeInTheDocument();
    expect(screen.getByText('3/2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Import DSA reminders/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByText('Two Sum')[0]);
    expect(onSelectProblem).toHaveBeenCalledWith('p-1');

    fireEvent.click(screen.getByRole('button', { name: /Export \.ics/i }));
    expect(sync.exportRevisionsToIcs).toHaveBeenCalledWith(problems);
    expect(onNotify).toHaveBeenCalledWith(expect.stringContaining('Exported 3'));
  });
});

describe('DsaReminderImportModal', () => {
  it('pre-selects new LC matches, leaves duplicates and topic-only unchecked, and keeps unselected multi-problem siblings importable', async () => {
    const existingProblems = [
      makeProblem({
        id: 'existing-739',
        leetcodeNumber: 739,
        title: 'Daily Temperatures',
        nextRevisionDate: '2026-06-20',
      }),
    ];

    const candidates: DsaReminderCandidate[] = [
      {
        candidateId: 'ev-multi::lc-121',
        candidateKey: 'ev-multi::lc-121',
        eventId: 'ev-multi',
        sourceEventId: 'ev-multi',
        eventTitle: '121, 146, 200',
        scheduledDate: '2026-06-16',
        kind: 'problem',
        leetcodeNumber: 121,
        slug: 'best-time-to-buy-and-sell-stock',
        url: 'https://leetcode.com/problems/best-time-to-buy-and-sell-stock/',
        matchedProblem: SAMPLE_INDEX[0],
        suggestedTitle: 'Best Time to Buy and Sell Stock',
        confidence: 'high',
      },
      {
        candidateId: 'ev-multi::lc-146',
        candidateKey: 'ev-multi::lc-146',
        eventId: 'ev-multi',
        sourceEventId: 'ev-multi',
        eventTitle: '121, 146, 200',
        scheduledDate: '2026-06-16',
        kind: 'problem',
        leetcodeNumber: 146,
        slug: 'lru-cache',
        url: 'https://leetcode.com/problems/lru-cache/',
        matchedProblem: SAMPLE_INDEX[1],
        suggestedTitle: 'LRU Cache',
        confidence: 'high',
      },
      {
        candidateId: 'ev-multi::lc-200',
        candidateKey: 'ev-multi::lc-200',
        eventId: 'ev-multi',
        sourceEventId: 'ev-multi',
        eventTitle: '121, 146, 200',
        scheduledDate: '2026-06-16',
        kind: 'problem',
        leetcodeNumber: 200,
        slug: 'number-of-islands',
        url: 'https://leetcode.com/problems/number-of-islands/',
        matchedProblem: SAMPLE_INDEX[2],
        suggestedTitle: 'Number of Islands',
        confidence: 'high',
      },
      {
        candidateId: 'ev-dup::lc-739',
        candidateKey: 'ev-dup::lc-739',
        eventId: 'ev-dup',
        sourceEventId: 'ev-dup',
        eventTitle: '739 daily temperatures',
        scheduledDate: '2026-06-17',
        kind: 'problem',
        leetcodeNumber: 739,
        slug: 'daily-temperatures',
        url: 'https://leetcode.com/problems/daily-temperatures/',
        matchedProblem: SAMPLE_INDEX[3],
        suggestedTitle: 'Daily Temperatures',
        confidence: 'high',
      },
      {
        candidateId: 'ev-topic::topic-dynamic-programming',
        candidateKey: 'ev-topic::topic-dynamic-programming',
        eventId: 'ev-topic',
        sourceEventId: 'ev-topic',
        eventTitle: 'Revise Dynamic Programming',
        scheduledDate: '2026-06-18',
        kind: 'topic',
        suggestedTitle: 'Revise Dynamic Programming',
        topicLabel: 'Dynamic Programming',
        confidence: 'medium',
      },
    ];

    // Simulate partial import: only ev-multi::lc-121 was imported previously -> #146 and #200 MUST remain visible!
    const settings: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      importedCalendarEventIds: ['ev-multi::lc-121'],
    };

    const onImportSelected = vi.fn().mockResolvedValue(undefined);
    const onDismissEvents = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <DsaReminderImportModal
        open={true}
        onClose={onClose}
        candidates={candidates}
        existingProblems={existingProblems}
        settings={settings}
        onImportSelected={onImportSelected}
        onDismissEvents={onDismissEvents}
      />,
    );

    // Already-imported sibling #121 is hidden, while #146 & #200 from the same multi-problem event remain importable!
    expect(screen.queryByText('Best Time to Buy and Sell Stock')).toBeNull();
    const cb146 = screen.getByLabelText('Select LRU Cache') as HTMLInputElement;
    const cb200 = screen.getByLabelText('Select Number of Islands') as HTMLInputElement;
    const cb739 = screen.getByLabelText('Select Daily Temperatures') as HTMLInputElement;
    const cbTopic = screen.getByLabelText('Select Revise Dynamic Programming') as HTMLInputElement;

    expect(cb146.checked).toBe(true);
    expect(cb200.checked).toBe(true);
    expect(cb739.checked).toBe(false);
    expect(cbTopic.checked).toBe(false);

    expect(screen.getByText('Already logged')).toBeInTheDocument();
    expect(screen.getByText('Topic-only')).toBeInTheDocument();

    // Dismiss remaining dismisses only the 2 unselected eventIds ('ev-dup', 'ev-topic')
    fireEvent.click(screen.getByRole('button', { name: /Dismiss remaining \(2\)/i }));
    await waitFor(() => {
      expect(onDismissEvents).toHaveBeenCalledWith(['ev-dup', 'ev-topic']);
    });

    // Import selected imports #146 and #200
    fireEvent.click(screen.getByRole('button', { name: /Import selected \(2\)/i }));
    await waitFor(() => {
      expect(onImportSelected).toHaveBeenCalledTimes(1);
    });
    const importedArg = onImportSelected.mock.calls[0][0] as DsaReminderCandidate[];
    expect(importedArg.map((c) => c.leetcodeNumber)).toEqual([146, 200]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
