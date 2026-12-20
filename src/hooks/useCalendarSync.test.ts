import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeTrackerDb,
  getCalendarEvents,
  saveCalendarEvents,
} from '../db/database';
import type { CalendarEventItem, LeetCodeProblemMeta } from '../types/models';
import { useCalendarSync } from './useCalendarSync';

let dbSeq = 0;
const openedDbs: string[] = [];

function createTestDbName(): string {
  dbSeq += 1;
  const name = `calendar-sync-hook-test-${Date.now()}-${dbSeq}`;
  openedDbs.push(name);
  return name;
}

const SAMPLE_INDEX: LeetCodeProblemMeta[] = [
  { id: 121, title: 'Best Time to Buy and Sell Stock', slug: 'best-time-to-buy-and-sell-stock', difficulty: 'Easy' },
  { id: 146, title: 'LRU Cache', slug: 'lru-cache', difficulty: 'Medium' },
  { id: 200, title: 'Number of Islands', slug: 'number-of-islands', difficulty: 'Medium' },
  { id: 739, title: 'Daily Temperatures', slug: 'daily-temperatures', difficulty: 'Medium' },
];

describe('useCalendarSync', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    while (openedDbs.length > 0) {
      const name = openedDbs.pop();
      if (name) {
        await closeTrackerDb(name);
      }
    }
  });

  it('syncs local Google Calendar bridge while preserving existing ics-import events', async () => {
    const dbName = createTestDbName();

    const preExistingIcs: CalendarEventItem = {
      id: 'ics-saved-1',
      title: 'Revise Dynamic Programming',
      start: '2026-06-15',
      end: '2026-06-16',
      allDay: true,
      source: 'ics-import',
      category: 'dsa-reminder',
    };
    await saveCalendarEvents([preExistingIcs], dbName);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          available: true,
          syncedAt: '2026-06-14T14:00:00.000Z',
          timeZone: 'Asia/Kolkata',
          events: [
            {
              id: 'gcal-multi',
              summary: '121, 146, 200',
              start: { date: '2026-06-14' },
              end: { date: '2026-06-15' },
            },
            {
              id: 'gcal-bday',
              summary: "Alex's Birthday",
              eventType: 'birthday',
              start: { date: '2026-06-18' },
              end: { date: '2026-06-19' },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { result } = renderHook(() => useCalendarSync({ dbName }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.syncing).toBe(false);
      expect(result.current.localBridgeAvailable).toBe(true);
    });

    expect(result.current.error).toBeNull();
    expect(result.current.syncedAt).toBe('2026-06-14T14:00:00.000Z');
    expect(result.current.timeZone).toBe('Asia/Kolkata');
    expect(result.current.events).toHaveLength(3);
    expect(result.current.icsEventCount).toBe(1);
    expect(result.current.googleEventCount).toBe(2);

    // Memoized candidate extraction splits multi-problem reminder + keeps topic reminder
    const candidates1 = result.current.extractCandidates(SAMPLE_INDEX);
    const candidates2 = result.current.extractCandidates(SAMPLE_INDEX);
    expect(candidates1).toBe(candidates2);
    expect(candidates1).toHaveLength(4);
    expect(
      candidates1
        .filter((c) => c.kind === 'problem')
        .map((c) => c.leetcodeNumber),
    ).toEqual([121, 146, 200]);
    expect(
      candidates1.find((c) => c.kind === 'topic')?.topicLabel,
    ).toBe('Dynamic Programming');
  });

  it('skips probing /__local/gcalendar completely when enableBridge is false (static production builds)', async () => {
    const dbName = createTestDbName();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const { result } = renderHook(() =>
      useCalendarSync({ dbName, enableBridge: false }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.syncing).toBe(false);
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.current.localBridgeAvailable).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('silently marks localBridgeAvailable=false on 404 or non-JSON SPA HTML fallback with zero error', async () => {
    const dbName404 = createTestDbName();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Not Found', { status: 404 }),
    );

    const hook404 = renderHook(() => useCalendarSync({ dbName: dbName404 }));
    await waitFor(() => {
      expect(hook404.result.current.loading).toBe(false);
      expect(hook404.result.current.syncing).toBe(false);
    });
    expect(hook404.result.current.localBridgeAvailable).toBe(false);
    expect(hook404.result.current.error).toBeNull();

    const dbNameHtml = createTestDbName();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    const hookHtml = renderHook(() => useCalendarSync({ dbName: dbNameHtml }));
    await waitFor(() => {
      expect(hookHtml.result.current.loading).toBe(false);
      expect(hookHtml.result.current.syncing).toBe(false);
    });
    expect(hookHtml.result.current.localBridgeAvailable).toBe(false);
    expect(hookHtml.result.current.error).toBeNull();
  });

  it('imports .ics files and Google JSON files, clears selectively or completely, and exports .ics downloads', async () => {
    const dbName = createTestDbName();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ available: false, events: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const { result } = renderHook(() => useCalendarSync({ dbName }));
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.syncing).toBe(false);
    });

    // 1. Import .ics file
    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:ics-739',
      'DTSTART;VALUE=DATE:20260616',
      'DTEND;VALUE=DATE:20260617',
      'SUMMARY:739 daily temperatures',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const icsFile = new File([icsContent], 'revisions.ics', {
      type: 'text/calendar',
    });

    await act(async () => {
      const res = await result.current.importIcsFile(icsFile);
      expect(res.importedCount).toBe(1);
    });

    expect(result.current.icsEventCount).toBe(1);
    expect(result.current.events[0]?.parsedLeetCodeNumbers).toEqual([739]);

    // 2. Import Google Calendar JSON file (snapshot wrapper format)
    const gcalJson = JSON.stringify({
      syncedAt: '2026-06-14T15:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      events: [
        {
          id: 'json-146',
          summary: 'LC 146 LRU Cache',
          start: { date: '2026-06-17' },
          end: { date: '2026-06-18' },
        },
      ],
    });
    const jsonFile = new File([gcalJson], 'gcal-snapshot.json', {
      type: 'application/json',
    });

    await act(async () => {
      const res = await result.current.importGoogleJsonFile(jsonFile);
      expect(res.importedCount).toBe(1);
    });

    expect(result.current.events).toHaveLength(2);
    expect(result.current.googleEventCount).toBe(1);
    expect(result.current.icsEventCount).toBe(1);

    // 3. Clear only 'ics-import' preserves 'google-local'
    await act(async () => {
      await result.current.clearImportedEvents('ics-import');
    });
    expect(result.current.icsEventCount).toBe(0);
    expect(result.current.googleEventCount).toBe(1);

    // 4. Clear all calendar events
    await act(async () => {
      await result.current.clearImportedEvents();
    });
    expect(result.current.events).toHaveLength(0);
    expect(await getCalendarEvents(dbName)).toEqual([]);

    // 5. Export revisions to .ics triggers Blob download
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:recalldsa-test');
    const revokeObjectUrlSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const exported = result.current.exportRevisionsToIcs(
      [
        {
          id: 'p-146',
          title: 'LRU Cache',
          leetcodeNumber: 146,
          nextRevisionDate: '2026-06-20',
          patternTrigger: 'Doubly linked list + HashMap',
          url: 'https://leetcode.com/problems/lru-cache/',
        },
      ],
      'my-revisions.ics',
    );

    expect(exported).toContain('SUMMARY:Revise: LC 146 · LRU Cache');
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:recalldsa-test');
  });

  it('surfaces clear validation errors on invalid .ics or JSON uploads and clears them via clearError()', async () => {
    const dbName = createTestDbName();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    const { result } = renderHook(() => useCalendarSync({ dbName }));
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.syncing).toBe(false);
    });
    expect(result.current.error).toBeNull();

    const emptyIcs = new File(['NOT A CALENDAR'], 'bad.ics', { type: 'text/calendar' });
    await act(async () => {
      await expect(result.current.importIcsFile(emptyIcs)).rejects.toThrow(
        'No valid calendar events',
      );
    });
    expect(result.current.error).toContain('No valid calendar events');

    act(() => {
      result.current.clearError();
    });
    expect(result.current.error).toBeNull();

    const badJson = new File(['{not valid json'], 'bad.json', { type: 'application/json' });
    await act(async () => {
      await expect(result.current.importGoogleJsonFile(badJson)).rejects.toThrow(
        'Invalid JSON file',
      );
    });
    expect(result.current.error).toContain('Invalid JSON file');
  });
});
