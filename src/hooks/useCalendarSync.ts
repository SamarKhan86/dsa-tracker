import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearCalendarEvents,
  DEFAULT_DB_NAME,
  getCalendarEvents,
  saveCalendarEvents,
} from '../db/database';
import {
  extractDsaReminderCandidates,
  generateRevisionsIcs,
  parseGoogleCalendarJson,
  parseIcsCalendar,
  type DsaReminderCandidate,
  type RevisionIcsItem,
} from '../lib/calendarParser';
import type {
  CalendarEventItem,
  LeetCodeProblemMeta,
  LocalCalendarSnapshotResponse,
} from '../types/models';

export interface UseCalendarSyncOptions {
  /** Custom IndexedDB name (useful for isolated tests). */
  dbName?: string;
  /** Dev-only local Google Calendar bridge route (defaults to '/__local/gcalendar'). */
  bridgeUrl?: string;
  /**
   * Explicitly enable or disable probing the local calendar bridge.
   * Defaults to `true` when `bridgeUrl` is explicitly provided or in Vite dev mode (`import.meta.env.DEV`),
   * and `false` in static production builds to prevent console 404 errors.
   */
  enableBridge?: boolean;
}

export interface CalendarImportResult {
  importedCount: number;
  events: CalendarEventItem[];
}

export interface UseCalendarSyncResult {
  events: CalendarEventItem[];
  loading: boolean;
  syncing: boolean;
  error: string | null;
  localBridgeAvailable: boolean;
  syncedAt: string | null;
  timeZone: string | null;
  icsEventCount: number;
  googleEventCount: number;
  refreshLocalBridge: () => Promise<boolean>;
  importIcsFile: (file: File) => Promise<CalendarImportResult>;
  importGoogleJsonFile: (file: File) => Promise<CalendarImportResult>;
  /**
   * Clears stored calendar events.
   * Pass `'ics-import'` or `'google-local'` to clear a single source,
   * or omit `source` to clear all cached calendar events.
   */
  clearImportedEvents: (source?: CalendarEventItem['source']) => Promise<void>;
  exportRevisionsToIcs: (
    problems: readonly RevisionIcsItem[],
    filename?: string,
  ) => string;
  extractCandidates: (
    index: readonly LeetCodeProblemMeta[],
  ) => DsaReminderCandidate[];
  clearError: () => void;
}

const DEFAULT_BRIDGE_URL = '/__local/gcalendar';

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read selected file'));
    reader.readAsText(file);
  });
}

function getLocalDateSlug(now: Date = new Date()): string {
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractRawGoogleEventsArray(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.events)) return obj.events;
    if (Array.isArray(obj.items)) return obj.items;
  }
  return null;
}

async function fetchLocalBridgeSnapshot(
  bridgeUrl: string,
): Promise<LocalCalendarSnapshotResponse | null> {
  try {
    const response = await fetch(bridgeUrl, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType && !contentType.toLowerCase().includes('json')) {
      // Static production hosts may return 200 text/html SPA fallback; treat silently as unavailable.
      return null;
    }

    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return null;
    }

    const rec = payload as Record<string, unknown>;
    if (rec.available !== true || !Array.isArray(rec.events)) {
      return null;
    }

    return {
      available: true,
      syncedAt: typeof rec.syncedAt === 'string' ? rec.syncedAt : undefined,
      timeZone: typeof rec.timeZone === 'string' ? rec.timeZone : undefined,
      events: rec.events,
    };
  } catch {
    // Offline, 404, non-JSON, or static production build: silently unavailable.
    return null;
  }
}

/**
 * Manages browser-stored CalendarEventItem records (IndexedDB), silent read-only
 * dev bridge synchronization, `.ics` & Google JSON file imports, `.ics` export downloads,
 * and memoized DSA reminder candidate extraction.
 */
export function useCalendarSync(
  options: UseCalendarSyncOptions = {},
): UseCalendarSyncResult {
  const dbName = options.dbName ?? DEFAULT_DB_NAME;
  const bridgeUrl = options.bridgeUrl ?? DEFAULT_BRIDGE_URL;
  const canProbeBridge =
    options.enableBridge ??
    (options.bridgeUrl !== undefined || Boolean(import.meta.env?.DEV));

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [localBridgeAvailable, setLocalBridgeAvailable] = useState<boolean>(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [timeZone, setTimeZone] = useState<string | null>(null);

  const mountedRef = useRef<boolean>(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const syncFromLocalBridge = useCallback(async (): Promise<boolean> => {
    if (!canProbeBridge) {
      if (mountedRef.current) {
        setLocalBridgeAvailable(false);
      }
      return false;
    }

    if (mountedRef.current) {
      setSyncing(true);
    }

    try {
      const snapshot = await fetchLocalBridgeSnapshot(bridgeUrl);
      if (!snapshot) {
        if (mountedRef.current) {
          setLocalBridgeAvailable(false);
        }
        return false;
      }

      const normalized = parseGoogleCalendarJson(snapshot.events);
      // Replace ONLY 'google-local' events so user-uploaded 'ics-import' events stay intact.
      await saveCalendarEvents(normalized, {
        dbName,
        replaceSource: 'google-local',
      });

      const merged = await getCalendarEvents(dbName);
      if (mountedRef.current) {
        setEvents(merged);
        setLocalBridgeAvailable(true);
        setSyncedAt(snapshot.syncedAt ?? null);
        setTimeZone(snapshot.timeZone ?? null);
      }
      return true;
    } catch {
      // Bridge sync errors remain silent so static/offline builds never nag users.
      if (mountedRef.current) {
        setLocalBridgeAvailable(false);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setSyncing(false);
      }
    }
  }, [bridgeUrl, canProbeBridge, dbName]);

  useEffect(() => {
    let active = true;
    setLoading(true);

    (async () => {
      try {
        const stored = await getCalendarEvents(dbName);
        if (active) {
          setEvents(stored);
        }
      } catch {
        // Keep empty list if IndexedDB read fails transiently.
      } finally {
        if (active) {
          setLoading(false);
        }
      }

      if (active) {
        await syncFromLocalBridge();
      }
    })();

    return () => {
      active = false;
    };
  }, [dbName, syncFromLocalBridge]);

  const importIcsFile = useCallback(
    async (file: File): Promise<CalendarImportResult> => {
      setError(null);
      try {
        const text = await readFileAsText(file);
        const parsed = parseIcsCalendar(text);
        if (parsed.length === 0) {
          throw new Error('No valid calendar events were found in this .ics file.');
        }

        await saveCalendarEvents(parsed, { dbName });
        const updated = await getCalendarEvents(dbName);
        if (mountedRef.current) {
          setEvents(updated);
        }
        return { importedCount: parsed.length, events: parsed };
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Failed to import .ics calendar file.';
        if (mountedRef.current) {
          setError(message);
        }
        throw new Error(message);
      }
    },
    [dbName],
  );

  const importGoogleJsonFile = useCallback(
    async (file: File): Promise<CalendarImportResult> => {
      setError(null);
      try {
        const text = await readFileAsText(file);
        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(text);
        } catch {
          throw new Error('Invalid JSON file. Expected a Google Calendar JSON export.');
        }

        const rawArray = extractRawGoogleEventsArray(parsedJson);
        if (!rawArray) {
          throw new Error(
            'Unsupported JSON structure. Expected an array of Google Calendar events or an object with an "events" or "items" array.',
          );
        }

        const normalized = parseGoogleCalendarJson(rawArray);
        if (normalized.length === 0) {
          throw new Error('No valid Google Calendar events were found in this JSON file.');
        }

        await saveCalendarEvents(normalized, {
          dbName,
          replaceSource: 'google-local',
        });

        const updated = await getCalendarEvents(dbName);
        if (mountedRef.current) {
          setEvents(updated);
          if (
            parsedJson &&
            typeof parsedJson === 'object' &&
            !Array.isArray(parsedJson)
          ) {
            const obj = parsedJson as Record<string, unknown>;
            if (typeof obj.syncedAt === 'string') {
              setSyncedAt(obj.syncedAt);
            }
            if (typeof obj.timeZone === 'string') {
              setTimeZone(obj.timeZone);
            }
          }
        }
        return { importedCount: normalized.length, events: normalized };
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to import Google Calendar JSON file.';
        if (mountedRef.current) {
          setError(message);
        }
        throw new Error(message);
      }
    },
    [dbName],
  );

  const clearImportedEvents = useCallback(
    async (source?: CalendarEventItem['source']): Promise<void> => {
      setError(null);
      if (source) {
        await saveCalendarEvents([], { dbName, replaceSource: source });
        const remaining = await getCalendarEvents(dbName);
        if (mountedRef.current) {
          setEvents(remaining);
          if (source === 'google-local') {
            setSyncedAt(null);
          }
        }
        return;
      }

      await clearCalendarEvents(dbName);
      if (mountedRef.current) {
        setEvents([]);
        setSyncedAt(null);
      }
    },
    [dbName],
  );

  const exportRevisionsToIcs = useCallback(
    (problems: readonly RevisionIcsItem[], filename?: string): string => {
      const icsContent = generateRevisionsIcs(problems);
      const targetFilename =
        filename ?? `recalldsa-revisions-${getLocalDateSlug()}.ics`;

      if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([icsContent], {
          type: 'text/calendar;charset=utf-8',
        });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = targetFilename;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(objectUrl);
      }

      return icsContent;
    },
    [],
  );

  // Per-events WeakMap memoization so repeated calls with the same index array return stable references
  const candidatesCacheRef = useRef<{
    events: CalendarEventItem[];
    byIndex: WeakMap<readonly LeetCodeProblemMeta[], DsaReminderCandidate[]>;
  }>({
    events,
    byIndex: new WeakMap(),
  });

  if (candidatesCacheRef.current.events !== events) {
    candidatesCacheRef.current = {
      events,
      byIndex: new WeakMap(),
    };
  }

  const extractCandidates = useCallback(
    (index: readonly LeetCodeProblemMeta[]): DsaReminderCandidate[] => {
      const cache = candidatesCacheRef.current;
      const hit = cache.byIndex.get(index);
      if (hit) {
        return hit;
      }
      const computed = extractDsaReminderCandidates(events, index);
      cache.byIndex.set(index, computed);
      return computed;
    },
    [events],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const { icsEventCount, googleEventCount } = useMemo(() => {
    let ics = 0;
    let google = 0;
    for (const ev of events) {
      if (ev.source === 'ics-import') ics++;
      else if (ev.source === 'google-local') google++;
    }
    return { icsEventCount: ics, googleEventCount: google };
  }, [events]);

  return {
    events,
    loading,
    syncing,
    error,
    localBridgeAvailable,
    syncedAt,
    timeZone,
    icsEventCount,
    googleEventCount,
    refreshLocalBridge: syncFromLocalBridge,
    importIcsFile,
    importGoogleJsonFile,
    clearImportedEvents,
    exportRevisionsToIcs,
    extractCandidates,
    clearError,
  };
}
