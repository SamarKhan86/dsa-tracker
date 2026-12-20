import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UseCalendarSyncResult } from '../../hooks/useCalendarSync';
import { exportToCsv, exportToJson } from '../../lib/importExport';
import {
  DEFAULT_APP_SETTINGS,
  type ProblemRecord,
} from '../../types/models';
import { DataSettingsView } from './DataSettingsView';

function makeProblem(overrides: Partial<ProblemRecord> = {}): ProblemRecord {
  return {
    id: overrides.id ?? 'prob-146',
    leetcodeNumber: overrides.leetcodeNumber ?? 146,
    slug: overrides.slug ?? 'lru-cache',
    title: overrides.title ?? 'LRU Cache',
    url: overrides.url ?? 'https://leetcode.com/problems/lru-cache/',
    difficulty: overrides.difficulty ?? 'Medium',
    topics: overrides.topics ?? ['Linked List', 'Hashing'],
    patterns: overrides.patterns ?? ['Linked List'],
    customTags: [],
    dateSolved: '2026-06-10',
    solveMode: 'independent',
    confidence: 3,
    patternTrigger: 'Doubly linked list + HashMap',
    notes: 'Check capacity = 1 edge case',
    relatedProblemIds: [],
    nextRevisionDate: '2026-06-17',
    ladderStep: 1,
    revisionCount: 0,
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
  overrides: Partial<UseCalendarSyncResult> = {},
): UseCalendarSyncResult {
  return {
    events: [],
    loading: false,
    syncing: false,
    error: null,
    localBridgeAvailable: false,
    syncedAt: null,
    timeZone: null,
    icsEventCount: 0,
    googleEventCount: 0,
    refreshLocalBridge: vi.fn().mockResolvedValue(false),
    importIcsFile: vi.fn().mockResolvedValue({ importedCount: 0, events: [] }),
    importGoogleJsonFile: vi.fn().mockResolvedValue({ importedCount: 0, events: [] }),
    clearImportedEvents: vi.fn().mockResolvedValue(undefined),
    exportRevisionsToIcs: vi.fn().mockReturnValue('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'),
    extractCandidates: vi.fn().mockReturnValue([]),
    clearError: vi.fn(),
    ...overrides,
  };
}

describe('DataSettingsView', () => {
  it('validates JSON and CSV backup imports, counts existing and intra-file duplicates, and commits with accurate toast tones', async () => {
    const existing = [
      makeProblem({
        id: 'prob-146',
        leetcodeNumber: 146,
        title: 'LRU Cache',
      }),
    ];

    const incomingWithIntraDupe = [
      makeProblem({
        id: 'prob-146-import',
        leetcodeNumber: 146,
        title: 'LRU Cache',
      }),
      makeProblem({
        id: 'prob-200-a',
        leetcodeNumber: 200,
        slug: 'number-of-islands',
        title: 'Number of Islands',
        url: 'https://leetcode.com/problems/number-of-islands/',
      }),
      makeProblem({
        id: 'prob-200-b',
        leetcodeNumber: 200,
        slug: 'number-of-islands',
        title: 'Number of Islands',
        url: 'https://leetcode.com/problems/number-of-islands/',
      }),
    ];

    const onImportProblems = vi
      .fn()
      .mockResolvedValue({ addedCount: 1, mergedCount: 1, skippedCount: 0 });
    const onNotify = vi.fn();

    render(
      <DataSettingsView
        problems={existing}
        settings={DEFAULT_APP_SETTINGS}
        calendarSync={makeMockCalendarSync()}
        onUpdateSettings={vi.fn()}
        onImportProblems={onImportProblems}
        onResetAllProblems={vi.fn()}
        onNotify={onNotify}
      />,
    );

    const fileInput = screen.getByLabelText(
      /Upload JSON or CSV backup file/i,
    ) as HTMLInputElement;

    // 1. Valid JSON bundle with 1 existing match + 1 net new + 1 intra-file duplicate
    const validJsonFile = new File(
      [
        exportToJson(incomingWithIntraDupe, {
          ...DEFAULT_APP_SETTINGS,
          dailyRevisionCap: 8,
        }),
      ],
      'backup.json',
      { type: 'application/json' },
    );
    fireEvent.change(fileInput, { target: { files: [validJsonFile] } });

    await waitFor(() => {
      expect(screen.getByText('3 valid')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/1 new · 1 matching existing · 1 duplicate in file/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Also updates saved preferences from this backup/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Import 3 problems/i }));
    await waitFor(() => {
      expect(onImportProblems).toHaveBeenCalledTimes(1);
    });
    expect(onImportProblems.mock.calls[0][1]).toBe('merge');
    expect(onImportProblems.mock.calls[0][2]).toMatchObject({ dailyRevisionCap: 8 });
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringContaining('Import complete (merge)'),
      'success',
    );

    // 2. Valid CSV file -> switch to 'replace' mode and commit
    const validCsvFile = new File(
      [exportToCsv(incomingWithIntraDupe.slice(0, 2))],
      'problems.csv',
      { type: 'text/csv' },
    );
    fireEvent.change(fileInput, { target: { files: [validCsvFile] } });

    await waitFor(() => {
      expect(screen.getByText('2 valid')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText(/Replace all/i));
    fireEvent.click(screen.getByRole('button', { name: /Import 2 problems/i }));
    await waitFor(() => {
      expect(onImportProblems).toHaveBeenCalledTimes(2);
    });
    expect(onImportProblems.mock.calls[1][1]).toBe('replace');
  });

  it('shows a clear validation error without crashing on malformed/corrupted files and notifies with error tone on commit failure', async () => {
    const onImportProblems = vi
      .fn()
      .mockRejectedValue(new Error('IndexedDB write failed'));
    const onNotify = vi.fn();

    render(
      <DataSettingsView
        problems={[makeProblem()]}
        settings={DEFAULT_APP_SETTINGS}
        calendarSync={makeMockCalendarSync()}
        onUpdateSettings={vi.fn()}
        onImportProblems={onImportProblems}
        onResetAllProblems={vi.fn()}
        onNotify={onNotify}
      />,
    );

    const fileInput = screen.getByLabelText(
      /Upload JSON or CSV backup file/i,
    ) as HTMLInputElement;

    const brokenJson = new File(['{"version": 1, "problems": [broken'], 'corrupt.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [brokenJson] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByText(/Validation failed for corrupt\.json/i)).toBeInTheDocument();
    expect(onImportProblems).not.toHaveBeenCalled();

    // Commit failure emits 'error' tone toast
    const validJson = new File([exportToJson([makeProblem()], DEFAULT_APP_SETTINGS)], 'ok.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [validJson] } });
    await waitFor(() => {
      expect(screen.getByText('1 valid')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Import 1 problem$/i }));
    await waitFor(() => {
      expect(onNotify).toHaveBeenCalledWith('IndexedDB write failed', 'error');
    });
  });

  it('updates dailyRevisionCap, resets both reminder markers, and requires explicit dialog confirmation before deleting all problems', async () => {
    const onUpdateSettings = vi.fn().mockResolvedValue(undefined);
    const onResetAllProblems = vi.fn().mockResolvedValue(undefined);
    const onNotify = vi.fn();

    render(
      <DataSettingsView
        problems={[makeProblem()]}
        settings={{
          ...DEFAULT_APP_SETTINGS,
          dismissedCalendarEventIds: ['ev-1'],
          importedCalendarEventIds: ['ev-2::lc-146'],
        }}
        calendarSync={makeMockCalendarSync()}
        onUpdateSettings={onUpdateSettings}
        onImportProblems={vi.fn()}
        onResetAllProblems={onResetAllProblems}
        onNotify={onNotify}
      />,
    );

    // Preset click updates dailyRevisionCap
    fireEvent.click(screen.getByRole('button', { name: '8' }));
    await waitFor(() => {
      expect(onUpdateSettings).toHaveBeenCalledWith({ dailyRevisionCap: 8 });
    });

    // Numeric input clamps & updates on blur
    const capInput = screen.getByLabelText(/Daily revision soft cap/i);
    fireEvent.change(capInput, { target: { value: '12' } });
    fireEvent.blur(capInput);
    await waitFor(() => {
      expect(onUpdateSettings).toHaveBeenCalledWith({ dailyRevisionCap: 12 });
    });

    // Reset reminder markers clears BOTH dismissed and imported markers
    fireEvent.click(screen.getByRole('button', { name: /Reset reminder markers \(2\)/i }));
    await waitFor(() => {
      expect(onUpdateSettings).toHaveBeenCalledWith({
        dismissedCalendarEventIds: [],
        importedCalendarEventIds: [],
      });
    });

    onNotify.mockClear();

    // Danger zone requires confirmation dialog — Cancel does NOT delete
    fireEvent.click(screen.getByRole('button', { name: /Delete all tracked problems/i }));
    expect(screen.getByText('Delete all tracked problems?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onResetAllProblems).not.toHaveBeenCalled();

    // Confirming "Delete everything" triggers onResetAllProblems without duplicate DataSettings toast
    fireEvent.click(screen.getByRole('button', { name: /Delete all tracked problems/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete everything' }));
    await waitFor(() => {
      expect(onResetAllProblems).toHaveBeenCalledTimes(1);
    });
    expect(onNotify).not.toHaveBeenCalled();
  });
});
