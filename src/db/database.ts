import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type CalendarEventItem,
  type JavaTrickRecord,
  type ProblemRecord,
  type PythonTrickRecord,
} from '../types/models';
import {
  cloudBulkPutJavaTricks,
  cloudBulkPutProblems,
  cloudBulkPutPythonTricks,
  cloudClearCalendarEvents,
  cloudClearJavaTricks,
  cloudClearProblems,
  cloudClearPythonTricks,
  cloudDeleteJavaTrick,
  cloudDeleteProblem,
  cloudDeletePythonTrick,
  cloudPutJavaTrick,
  cloudPutProblem,
  cloudPutPythonTrick,
  cloudPutSettings,
  cloudSaveCalendarEvents,
  type CloudStatePayload,
} from '../lib/cloudApi';

export interface CloudSyncConfig {
  dbName: string;
  onSyncError?: (message: string) => void;
}

let activeCloudSync: CloudSyncConfig | null = null;

export function configureCloudSync(config: CloudSyncConfig | null): void {
  activeCloudSync = config;
}

function isCloudSynced(dbName: string): boolean {
  return activeCloudSync !== null && activeCloudSync.dbName === dbName;
}

async function mirrorCloudWrite(dbName: string, fn: () => Promise<void>): Promise<void> {
  if (!isCloudSynced(dbName)) {
    return;
  }
  try {
    await fn();
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to sync change to Cloudflare D1.';
    activeCloudSync?.onSyncError?.(message);
    throw err;
  }
}

export async function hydrateCloudCache(
  dbName: string,
  state: CloudStatePayload,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  const tx = db.transaction(
    ['problems', 'javaTricks', 'pythonTricks', 'calendarEvents', 'settings'],
    'readwrite',
  );

  await tx.objectStore('problems').clear();
  for (const p of state.problems) {
    await tx.objectStore('problems').put(p);
  }

  await tx.objectStore('javaTricks').clear();
  for (const t of state.javaTricks) {
    await tx.objectStore('javaTricks').put(t);
  }

  await tx.objectStore('pythonTricks').clear();
  for (const t of state.pythonTricks) {
    await tx.objectStore('pythonTricks').put(t);
  }

  await tx.objectStore('calendarEvents').clear();
  for (const ev of state.calendarEvents) {
    await tx.objectStore('calendarEvents').put(ev);
  }

  const sanitized = sanitizeSettings(state.settings ?? undefined);
  await tx.objectStore('settings').put({
    key: SETTINGS_RECORD_KEY,
    ...sanitized,
  });

  await tx.done;
}

export const DEFAULT_DB_NAME = 'dsa-tracker-db';
export const DB_VERSION = 3;

const SETTINGS_RECORD_KEY = 'app';

interface StoredSettingsRecord extends AppSettings {
  key: typeof SETTINGS_RECORD_KEY;
}

export interface DsaTrackerDBSchema extends DBSchema {
  problems: {
    key: string;
    value: ProblemRecord;
    indexes: {
      'by-leetcodeNumber': number;
      'by-nextRevisionDate': string;
      'by-dateSolved': string;
      'by-updatedAt': string;
    };
  };
  calendarEvents: {
    key: string;
    value: CalendarEventItem;
    indexes: {
      'by-start': string;
      'by-source': CalendarEventItem['source'];
    };
  };
  settings: {
    key: string;
    value: StoredSettingsRecord;
  };
  javaTricks: {
    key: string;
    value: JavaTrickRecord;
    indexes: {
      'by-nextRevisionDate': string;
      'by-dateAdded': string;
    };
  };
  pythonTricks: {
    key: string;
    value: PythonTrickRecord;
    indexes: {
      'by-nextRevisionDate': string;
      'by-dateAdded': string;
    };
  };
}

export interface DuplicateProblemQuery {
  excludeId?: string;
  leetcodeNumber?: number;
  slug?: string;
  url?: string;
  title?: string;
}

export type DuplicateMatchReason = 'leetcodeNumber' | 'slug' | 'url' | 'title';

export interface DuplicateMatchResult {
  problem: ProblemRecord;
  matchedBy: DuplicateMatchReason;
}

export interface SaveCalendarEventsOptions {
  dbName?: string;
  replace?: boolean;
  replaceSource?: CalendarEventItem['source'];
}

const dbCache = new Map<string, Promise<IDBPDatabase<DsaTrackerDBSchema>>>();

export function openTrackerDb(
  dbName: string = DEFAULT_DB_NAME,
): Promise<IDBPDatabase<DsaTrackerDBSchema>> {
  const existing = dbCache.get(dbName);
  if (existing) {
    return existing;
  }

  const connection = openDB<DsaTrackerDBSchema>(dbName, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('problems')) {
        const problemStore = db.createObjectStore('problems', { keyPath: 'id' });
        problemStore.createIndex('by-leetcodeNumber', 'leetcodeNumber', { unique: false });
        problemStore.createIndex('by-nextRevisionDate', 'nextRevisionDate', { unique: false });
        problemStore.createIndex('by-dateSolved', 'dateSolved', { unique: false });
        problemStore.createIndex('by-updatedAt', 'updatedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('calendarEvents')) {
        const calendarStore = db.createObjectStore('calendarEvents', { keyPath: 'id' });
        calendarStore.createIndex('by-start', 'start', { unique: false });
        calendarStore.createIndex('by-source', 'source', { unique: false });
      }

      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains('javaTricks')) {
        const tricksStore = db.createObjectStore('javaTricks', { keyPath: 'id' });
        tricksStore.createIndex('by-nextRevisionDate', 'nextRevisionDate', { unique: false });
        tricksStore.createIndex('by-dateAdded', 'dateAdded', { unique: false });
      }

      if (!db.objectStoreNames.contains('pythonTricks')) {
        const pyTricksStore = db.createObjectStore('pythonTricks', { keyPath: 'id' });
        pyTricksStore.createIndex('by-nextRevisionDate', 'nextRevisionDate', { unique: false });
        pyTricksStore.createIndex('by-dateAdded', 'dateAdded', { unique: false });
      }
    },
    terminated() {
      dbCache.delete(dbName);
    },
  });

  connection.catch(() => {
    dbCache.delete(dbName);
  });

  dbCache.set(dbName, connection);
  return connection;
}

export async function closeTrackerDb(dbName: string = DEFAULT_DB_NAME): Promise<void> {
  const existing = dbCache.get(dbName);
  if (!existing) {
    return;
  }
  dbCache.delete(dbName);
  try {
    const db = await existing;
    db.close();
  } catch {
    // Connection failed to open; nothing left to close.
  }
}

export function extractLeetCodeSlugFromUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) {
    return undefined;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return undefined;
  }
  const match = trimmed.match(/leetcode\.(?:com|cn)\/problems\/([a-z0-9-]+)/i);
  return match?.[1]?.toLowerCase();
}

export function extractGfgSlugFromUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) {
    return undefined;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return undefined;
  }
  const match = trimmed.match(
    /(?:www\.|practice\.)?geeksforgeeks\.org\/problems\/([a-z0-9-]+)/i,
  );
  return match?.[1]?.toLowerCase();
}

function getExplicitUrlPlatform(rawUrl?: string): 'leetcode' | 'gfg' | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (/leetcode\.(?:com|cn)\b/i.test(trimmed)) return 'leetcode';
  if (/(?:www\.|practice\.)?geeksforgeeks\.org\b/i.test(trimmed)) return 'gfg';
  return undefined;
}

export function normalizeSlug(rawSlug?: string): string | undefined {
  if (!rawSlug) {
    return undefined;
  }
  const normalized = rawSlug
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
  return normalized.length > 0 ? normalized : undefined;
}

export function normalizeProblemUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) {
    return undefined;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return undefined;
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let pathname = parsed.pathname.toLowerCase().replace(/\/+$/, '');

    if (host === 'leetcode.com') {
      const lcMatch = pathname.match(/^\/problems\/([a-z0-9-]+)/);
      if (lcMatch) {
        return `leetcode.com/problems/${lcMatch[1]}`;
      }
    }

    if (host === 'geeksforgeeks.org' || host === 'practice.geeksforgeeks.org') {
      const gfgMatch = pathname.match(/^\/problems\/([a-z0-9-]+)/);
      if (gfgMatch) {
        return `geeksforgeeks.org/problems/${gfgMatch[1]}`;
      }
    }

    const search = parsed.search ? parsed.search.toLowerCase() : '';
    return `${host}${pathname}${search}`;
  } catch {
    const fallback = trimmed.toLowerCase().replace(/\/+$/, '');
    return fallback.length > 0 ? fallback : undefined;
  }
}

export function normalizeProblemTitle(rawTitle?: string): string | undefined {
  if (!rawTitle) {
    return undefined;
  }
  let normalized = rawTitle
    .trim()
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ');

  if (!normalized) {
    return undefined;
  }

  const strippedPrefix = normalized.replace(
    /^(?:(?:lc\s*[:#-]?\s*#?\d+|#\d+)\s*(?:[.:·-]\s*|\s+)|\d+\s*[.:·-]\s*)/i,
    '',
  );
  if (strippedPrefix.trim().length > 0) {
    normalized = strippedPrefix.trim();
  }

  return normalized.length > 0 ? normalized : undefined;
}

export function matchDuplicateProblem(
  problems: readonly ProblemRecord[],
  query: DuplicateProblemQuery,
): DuplicateMatchResult | undefined {
  const candidates = query.excludeId
    ? problems.filter((p) => p.id !== query.excludeId)
    : problems;

  if (
    typeof query.leetcodeNumber === 'number' &&
    Number.isInteger(query.leetcodeNumber) &&
    query.leetcodeNumber > 0
  ) {
    const match = candidates.find((p) => p.leetcodeNumber === query.leetcodeNumber);
    if (match) {
      return { problem: match, matchedBy: 'leetcodeNumber' };
    }
  }

  const queryPlatform = getExplicitUrlPlatform(query.url);
  const targetSlug =
    normalizeSlug(query.slug) ??
    extractLeetCodeSlugFromUrl(query.url) ??
    extractGfgSlugFromUrl(query.url);
  if (targetSlug) {
    const match = candidates.find((p) => {
      const pPlatform = getExplicitUrlPlatform(p.url);
      if (queryPlatform && pPlatform && queryPlatform !== pPlatform) {
        return false;
      }
      const existingSlug =
        normalizeSlug(p.slug) ??
        extractLeetCodeSlugFromUrl(p.url) ??
        extractGfgSlugFromUrl(p.url);
      return existingSlug === targetSlug;
    });
    if (match) {
      return { problem: match, matchedBy: 'slug' };
    }
  }

  const targetUrl = normalizeProblemUrl(query.url);
  if (targetUrl) {
    const match = candidates.find(
      (p) => normalizeProblemUrl(p.url) === targetUrl,
    );
    if (match) {
      return { problem: match, matchedBy: 'url' };
    }
  }

  const targetTitle = normalizeProblemTitle(query.title);
  if (targetTitle) {
    const match = candidates.find((p) => {
      const pPlatform = getExplicitUrlPlatform(p.url);
      if (queryPlatform && pPlatform && queryPlatform !== pPlatform) {
        return false;
      }
      return normalizeProblemTitle(p.title) === targetTitle;
    });
    if (match) {
      return { problem: match, matchedBy: 'title' };
    }
  }

  return undefined;
}

export async function getAllProblems(
  dbName: string = DEFAULT_DB_NAME,
): Promise<ProblemRecord[]> {
  const db = await openTrackerDb(dbName);
  return db.getAll('problems');
}

export async function getProblemById(
  id: string,
  dbName: string = DEFAULT_DB_NAME,
): Promise<ProblemRecord | undefined> {
  const db = await openTrackerDb(dbName);
  return db.get('problems', id);
}

export async function saveProblem(
  problem: ProblemRecord,
  dbName: string = DEFAULT_DB_NAME,
): Promise<ProblemRecord> {
  const db = await openTrackerDb(dbName);
  await db.put('problems', problem);
  await mirrorCloudWrite(dbName, () => cloudPutProblem(problem));
  return problem;
}

export async function deleteProblem(
  id: string,
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  await db.delete('problems', id);
  await mirrorCloudWrite(dbName, () => cloudDeleteProblem(id));
}

export async function bulkPutProblems(
  problems: readonly ProblemRecord[],
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  const tx = db.transaction('problems', 'readwrite');
  for (const problem of problems) {
    await tx.store.put(problem);
  }
  await tx.done;
  if (problems.length > 0) {
    await mirrorCloudWrite(dbName, () => cloudBulkPutProblems(problems));
  }
}

export async function clearAllProblems(
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  await db.clear('problems');
  await mirrorCloudWrite(dbName, () => cloudClearProblems());
}

export async function findDuplicateProblem(
  query: DuplicateProblemQuery,
  dbName: string = DEFAULT_DB_NAME,
): Promise<ProblemRecord | undefined> {
  const problems = await getAllProblems(dbName);
  return matchDuplicateProblem(problems, query)?.problem;
}

export async function getCalendarEvents(
  dbName: string = DEFAULT_DB_NAME,
): Promise<CalendarEventItem[]> {
  const db = await openTrackerDb(dbName);
  const events = await db.getAllFromIndex('calendarEvents', 'by-start');
  return events;
}

export async function saveCalendarEvents(
  events: readonly CalendarEventItem[],
  dbNameOrOptions: string | SaveCalendarEventsOptions = DEFAULT_DB_NAME,
): Promise<void> {
  const options: SaveCalendarEventsOptions =
    typeof dbNameOrOptions === 'string'
      ? { dbName: dbNameOrOptions }
      : dbNameOrOptions;
  const dbName = options.dbName ?? DEFAULT_DB_NAME;

  const db = await openTrackerDb(dbName);
  const tx = db.transaction('calendarEvents', 'readwrite');

  if (options.replace) {
    await tx.store.clear();
  } else if (options.replaceSource) {
    const existingKeys = await tx.store
      .index('by-source')
      .getAllKeys(options.replaceSource);
    for (const key of existingKeys) {
      await tx.store.delete(key);
    }
  }

  for (const event of events) {
    await tx.store.put(event);
  }
  await tx.done;
  await mirrorCloudWrite(dbName, () =>
    cloudSaveCalendarEvents(events, {
      replace: options.replace,
      replaceSource: options.replaceSource,
    }),
  );
}

export async function clearCalendarEvents(
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  await db.clear('calendarEvents');
  await mirrorCloudWrite(dbName, () => cloudClearCalendarEvents());
}

export function normalizeTrickMethod(rawMethod: string): string {
  return rawMethod
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*\(\s*/g, '(')
    .replace(/\s*\)\s*/g, ')')
    .replace(/\s*,\s*/g, ', ')
    .replace(/;+$/g, '');
}

export function matchDuplicateTrick<T extends { id: string; method: string }>(
  tricks: readonly T[],
  method: string,
  excludeId?: string,
): T | undefined {
  const target = normalizeTrickMethod(method);
  if (!target) {
    return undefined;
  }
  return tricks.find((trick) => {
    if (excludeId && trick.id === excludeId) {
      return false;
    }
    return normalizeTrickMethod(trick.method) === target;
  });
}

export function matchDuplicateJavaTrick(
  tricks: readonly JavaTrickRecord[],
  method: string,
  excludeId?: string,
): JavaTrickRecord | undefined {
  return matchDuplicateTrick(tricks, method, excludeId);
}

export async function getAllJavaTricks(
  dbName: string = DEFAULT_DB_NAME,
): Promise<JavaTrickRecord[]> {
  const db = await openTrackerDb(dbName);
  return db.getAll('javaTricks');
}

export async function getJavaTrickById(
  id: string,
  dbName: string = DEFAULT_DB_NAME,
): Promise<JavaTrickRecord | undefined> {
  const db = await openTrackerDb(dbName);
  return db.get('javaTricks', id);
}

export async function saveJavaTrick(
  trick: JavaTrickRecord,
  dbName: string = DEFAULT_DB_NAME,
): Promise<JavaTrickRecord> {
  const db = await openTrackerDb(dbName);
  await db.put('javaTricks', trick);
  await mirrorCloudWrite(dbName, () => cloudPutJavaTrick(trick));
  return trick;
}

export async function deleteJavaTrick(
  id: string,
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  await db.delete('javaTricks', id);
  await mirrorCloudWrite(dbName, () => cloudDeleteJavaTrick(id));
}

export async function bulkPutJavaTricks(
  tricks: readonly JavaTrickRecord[],
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  const tx = db.transaction('javaTricks', 'readwrite');
  for (const trick of tricks) {
    await tx.store.put(trick);
  }
  await tx.done;
  if (tricks.length > 0) {
    await mirrorCloudWrite(dbName, () => cloudBulkPutJavaTricks(tricks));
  }
}

export async function clearAllJavaTricks(
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  await db.clear('javaTricks');
  await mirrorCloudWrite(dbName, () => cloudClearJavaTricks());
}

export async function getAllPythonTricks(
  dbName: string = DEFAULT_DB_NAME,
): Promise<PythonTrickRecord[]> {
  const db = await openTrackerDb(dbName);
  return db.getAll('pythonTricks');
}

export async function getPythonTrickById(
  id: string,
  dbName: string = DEFAULT_DB_NAME,
): Promise<PythonTrickRecord | undefined> {
  const db = await openTrackerDb(dbName);
  return db.get('pythonTricks', id);
}

export async function savePythonTrick(
  trick: PythonTrickRecord,
  dbName: string = DEFAULT_DB_NAME,
): Promise<PythonTrickRecord> {
  const db = await openTrackerDb(dbName);
  await db.put('pythonTricks', trick);
  await mirrorCloudWrite(dbName, () => cloudPutPythonTrick(trick));
  return trick;
}

export async function deletePythonTrick(
  id: string,
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  await db.delete('pythonTricks', id);
  await mirrorCloudWrite(dbName, () => cloudDeletePythonTrick(id));
}

export async function bulkPutPythonTricks(
  tricks: readonly PythonTrickRecord[],
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  const tx = db.transaction('pythonTricks', 'readwrite');
  for (const trick of tricks) {
    await tx.store.put(trick);
  }
  await tx.done;
  if (tricks.length > 0) {
    await mirrorCloudWrite(dbName, () => cloudBulkPutPythonTricks(tricks));
  }
}

export async function clearAllPythonTricks(
  dbName: string = DEFAULT_DB_NAME,
): Promise<void> {
  const db = await openTrackerDb(dbName);
  await db.clear('pythonTricks');
  await mirrorCloudWrite(dbName, () => cloudClearPythonTricks());
}

function sanitizeSettings(raw?: Partial<AppSettings>): AppSettings {
  const rawCap = raw?.dailyRevisionCap;
  const dailyRevisionCap =
    typeof rawCap === 'number' && Number.isFinite(rawCap) && rawCap >= 1
      ? Math.floor(rawCap)
      : DEFAULT_APP_SETTINGS.dailyRevisionCap;

  return {
    dailyRevisionCap,
    showAllCalendarEvents:
      typeof raw?.showAllCalendarEvents === 'boolean'
        ? raw.showAllCalendarEvents
        : DEFAULT_APP_SETTINGS.showAllCalendarEvents,
    dismissedCalendarEventIds: Array.isArray(raw?.dismissedCalendarEventIds)
      ? [...raw.dismissedCalendarEventIds]
      : [...DEFAULT_APP_SETTINGS.dismissedCalendarEventIds],
    importedCalendarEventIds: Array.isArray(raw?.importedCalendarEventIds)
      ? [...raw.importedCalendarEventIds]
      : [...DEFAULT_APP_SETTINGS.importedCalendarEventIds],
    javaTricksSeeded:
      typeof raw?.javaTricksSeeded === 'boolean'
        ? raw.javaTricksSeeded
        : Boolean(DEFAULT_APP_SETTINGS.javaTricksSeeded),
  };
}

export async function getSettings(
  dbName: string = DEFAULT_DB_NAME,
): Promise<AppSettings> {
  const db = await openTrackerDb(dbName);
  const stored = await db.get('settings', SETTINGS_RECORD_KEY);
  return sanitizeSettings(stored);
}

export async function saveSettings(
  settings: Partial<AppSettings>,
  dbName: string = DEFAULT_DB_NAME,
): Promise<AppSettings> {
  const current = await getSettings(dbName);
  const merged = sanitizeSettings({
    ...current,
    ...settings,
  });
  const db = await openTrackerDb(dbName);
  await db.put('settings', {
    key: SETTINGS_RECORD_KEY,
    ...merged,
  });
  await mirrorCloudWrite(dbName, () => cloudPutSettings(merged));
  return merged;
}

export function createDatabase(dbName: string = DEFAULT_DB_NAME) {
  return {
    dbName,
    open: () => openTrackerDb(dbName),
    close: () => closeTrackerDb(dbName),
    getAllProblems: () => getAllProblems(dbName),
    getProblemById: (id: string) => getProblemById(id, dbName),
    saveProblem: (problem: ProblemRecord) => saveProblem(problem, dbName),
    deleteProblem: (id: string) => deleteProblem(id, dbName),
    bulkPutProblems: (problems: readonly ProblemRecord[]) =>
      bulkPutProblems(problems, dbName),
    clearAllProblems: () => clearAllProblems(dbName),
    findDuplicateProblem: (query: DuplicateProblemQuery) =>
      findDuplicateProblem(query, dbName),
    getCalendarEvents: () => getCalendarEvents(dbName),
    saveCalendarEvents: (
      events: readonly CalendarEventItem[],
      options?: Omit<SaveCalendarEventsOptions, 'dbName'>,
    ) => saveCalendarEvents(events, { ...options, dbName }),
    clearCalendarEvents: () => clearCalendarEvents(dbName),
    getAllJavaTricks: () => getAllJavaTricks(dbName),
    getJavaTrickById: (id: string) => getJavaTrickById(id, dbName),
    saveJavaTrick: (trick: JavaTrickRecord) => saveJavaTrick(trick, dbName),
    deleteJavaTrick: (id: string) => deleteJavaTrick(id, dbName),
    bulkPutJavaTricks: (tricks: readonly JavaTrickRecord[]) =>
      bulkPutJavaTricks(tricks, dbName),
    clearAllJavaTricks: () => clearAllJavaTricks(dbName),
    getAllPythonTricks: () => getAllPythonTricks(dbName),
    getPythonTrickById: (id: string) => getPythonTrickById(id, dbName),
    savePythonTrick: (trick: PythonTrickRecord) => savePythonTrick(trick, dbName),
    deletePythonTrick: (id: string) => deletePythonTrick(id, dbName),
    bulkPutPythonTricks: (tricks: readonly PythonTrickRecord[]) =>
      bulkPutPythonTricks(tricks, dbName),
    clearAllPythonTricks: () => clearAllPythonTricks(dbName),
    getSettings: () => getSettings(dbName),
    saveSettings: (settings: Partial<AppSettings>) =>
      saveSettings(settings, dbName),
  };
}

export { DEFAULT_APP_SETTINGS };
