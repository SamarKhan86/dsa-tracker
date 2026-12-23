import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { DashboardLibraryFilter } from './components/dashboard/DashboardView';
import type { LibraryFilterPreset } from './components/library/ProblemLibraryView';
import { RevisionQueueView } from './components/queue/RevisionQueueView';
import { AppShell, type AppTab } from './components/shared/AppShell';
import { EmptyState } from './components/shared/EmptyState';
import {
  ToastRegion,
  type ToastItem,
  type ToastTone,
} from './components/shared/ToastRegion';
import { useCalendarSync } from './hooks/useCalendarSync';
import { useGfgIndex } from './hooks/useGfgIndex';
import { useJavaTricksStore } from './hooks/useJavaTricksStore';
import { useLeetCodeIndex } from './hooks/useLeetCodeIndex';
import { usePythonTricksStore } from './hooks/usePythonTricksStore';
import { useTrackerStore } from './hooks/useTrackerStore';
import {
  DEFAULT_DB_NAME,
  configureCloudSync,
  getAllJavaTricks,
  getAllProblems,
  getAllPythonTricks,
  getSettings,
  hydrateCloudCache,
} from './db/database';
import {
  cloudLogout,
  fetchCloudState,
  probeCloudSession,
  type AuthUser,
} from './lib/cloudApi';
import type { DsaReminderCandidate } from './lib/calendarParser';
import { addDays, getTodayDate } from './lib/dateUtils';
import { partitionJavaTricks, partitionTricks } from './lib/javaTricksEngine';
import { buildLeetCodeUrl } from './lib/leetcodeSearch';
import { partitionRevisionQueue } from './lib/revisionEngine';
import { mapLeetCodeTopicsToDsaTopics } from './lib/taxonomy';
import { getSafeExternalUrl } from './lib/urlSafety';
import type {
  ConfidenceLevel,
  ProblemRecord,
  RevisionRating,
  SolveMode,
} from './types/models';

const DashboardView = lazy(() =>
  import('./components/dashboard/DashboardView').then((m) => ({
    default: m.DashboardView,
  })),
);
const ProblemLibraryView = lazy(() =>
  import('./components/library/ProblemLibraryView').then((m) => ({
    default: m.ProblemLibraryView,
  })),
);
const ProblemDetailDrawer = lazy(() =>
  import('./components/library/ProblemDetailDrawer').then((m) => ({
    default: m.ProblemDetailDrawer,
  })),
);
const CalendarView = lazy(() =>
  import('./components/calendar/CalendarView').then((m) => ({
    default: m.CalendarView,
  })),
);
const DsaReminderImportModal = lazy(() =>
  import('./components/calendar/DsaReminderImportModal').then((m) => ({
    default: m.DsaReminderImportModal,
  })),
);
const DataSettingsView = lazy(() =>
  import('./components/data/DataSettingsView').then((m) => ({
    default: m.DataSettingsView,
  })),
);
const JavaTricksView = lazy(() =>
  import('./components/tricks/JavaTricksView').then((m) => ({
    default: m.JavaTricksView,
  })),
);
const PythonTricksView = lazy(() =>
  import('./components/tricks/PythonTricksView').then((m) => ({
    default: m.PythonTricksView,
  })),
);
const AuthScreen = lazy(() =>
  import('./components/auth/AuthScreen').then((m) => ({
    default: m.AuthScreen,
  })),
);

export interface AppProps {
  dbName?: string;
  today?: string;
  leetcodeIndexUrl?: string;
  gfgIndexUrl?: string;
  enableCloudAuth?: boolean;
}

interface DrawerState {
  problemId: string;
  mode: 'view' | 'edit' | 'revisit';
}

function nextToastId(): string {
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function useLiveToday(pinnedToday?: string): string {
  const [liveToday, setLiveToday] = useState<string>(() => getTodayDate());

  useEffect(() => {
    if (pinnedToday !== undefined) {
      return;
    }

    let timerId: number | null = null;

    const refreshIfStale = () => {
      const current = getTodayDate();
      setLiveToday((prev) => (prev === current ? prev : current));
    };

    const scheduleMidnightTick = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        1,
      );
      const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime());
      timerId = window.setTimeout(() => {
        refreshIfStale();
        scheduleMidnightTick();
      }, delayMs);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshIfStale();
      }
    };

    scheduleMidnightTick();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', refreshIfStale);

    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', refreshIfStale);
    };
  }, [pinnedToday]);

  return pinnedToday ?? liveToday;
}

interface WorkspaceProps {
  dbName?: string;
  today?: string;
  leetcodeIndexUrl?: string;
  gfgIndexUrl?: string;
  cloudUser?: AuthUser | null;
  onLogout?: () => void;
  cloudSyncErrorSignal?: string | null;
  onConsumeCloudSyncError?: () => void;
}

interface LegacyLocalData {
  problemsCount: number;
  javaTricksCount: number;
  pythonTricksCount: number;
}

function RecallDsaWorkspace({
  dbName,
  today: todayProp,
  leetcodeIndexUrl,
  gfgIndexUrl,
  cloudUser = null,
  onLogout,
  cloudSyncErrorSignal = null,
  onConsumeCloudSyncError,
}: WorkspaceProps) {
  const today = useLiveToday(todayProp);

  const store = useTrackerStore(dbName);
  const tricksStore = useJavaTricksStore(dbName, today);
  const pythonTricksStore = usePythonTricksStore(dbName, today);
  const leetcodeIndex = useLeetCodeIndex(
    leetcodeIndexUrl ? { indexUrl: leetcodeIndexUrl } : undefined,
  );
  const gfgIndex = useGfgIndex(
    gfgIndexUrl ? { indexUrl: gfgIndexUrl } : undefined,
  );
  const calendarSync = useCalendarSync(dbName ? { dbName } : undefined);

  const [activeTab, setActiveTab] = useState<AppTab>('queue');
  const [focusQuickLogSignal, setFocusQuickLogSignal] = useState<number>(0);
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilterPreset | null>(
    null,
  );
  const [drawerState, setDrawerState] = useState<DrawerState | null>(null);
  const [importRemindersOpen, setImportRemindersOpen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [legacyData, setLegacyData] = useState<LegacyLocalData | null>(null);
  const [migratingLegacy, setMigratingLegacy] = useState(false);

  const pushToast = useCallback(
    (
      message: string,
      tone: ToastTone = 'neutral',
      action?: { label: string; onClick: () => void },
    ) => {
      const item: ToastItem = {
        id: nextToastId(),
        message,
        tone,
        ...(action
          ? { actionLabel: action.label, onAction: action.onClick }
          : {}),
      };
      setToasts((prev) => [...prev.slice(-3), item]);
    },
    [],
  );

  useEffect(() => {
    if (cloudSyncErrorSignal) {
      pushToast(`Cloud sync error: ${cloudSyncErrorSignal}`, 'error');
      onConsumeCloudSyncError?.();
    }
  }, [cloudSyncErrorSignal, onConsumeCloudSyncError, pushToast]);

  // Offer one-click migration if user logs into a fresh cloud account on a device with legacy local data
  useEffect(() => {
    if (!cloudUser || store.loading || store.problems.length > 0) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [localProbs, localJava, localPy] = await Promise.all([
          getAllProblems(DEFAULT_DB_NAME),
          getAllJavaTricks(DEFAULT_DB_NAME),
          getAllPythonTricks(DEFAULT_DB_NAME),
        ]);
        if (
          !cancelled &&
          (localProbs.length > 0 || localJava.length > 0 || localPy.length > 0)
        ) {
          setLegacyData({
            problemsCount: localProbs.length,
            javaTricksCount: localJava.length,
            pythonTricksCount: localPy.length,
          });
        }
      } catch {
        // Legacy DB unavailable or inaccessible — ignore cleanly.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cloudUser, store.loading, store.problems.length]);

  const handleMigrateLegacyToCloud = useCallback(async () => {
    if (migratingLegacy) return;
    setMigratingLegacy(true);
    try {
      const [localProbs, localJava, localPy, localSettings] = await Promise.all([
        getAllProblems(DEFAULT_DB_NAME),
        getAllJavaTricks(DEFAULT_DB_NAME),
        getAllPythonTricks(DEFAULT_DB_NAME),
        getSettings(DEFAULT_DB_NAME),
      ]);
      if (localProbs.length > 0) {
        await store.importBundle(localProbs, 'merge', localSettings);
      }
      if (localJava.length > 0) {
        await tricksStore.importTricks(localJava, 'merge');
      }
      if (localPy.length > 0) {
        await pythonTricksStore.importTricks(localPy, 'merge');
      }
      setLegacyData(null);
      pushToast(
        `Migrated ${localProbs.length} problems, ${localJava.length} Java tricks, and ${localPy.length} Python tricks to Cloudflare D1.`,
        'success',
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to migrate local data.',
        'error',
      );
    } finally {
      setMigratingLegacy(false);
    }
  }, [migratingLegacy, store, tricksStore, pythonTricksStore, pushToast]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const { overdue, dueToday } = useMemo(
    () => partitionRevisionQueue(store.problems, today),
    [store.problems, today],
  );
  const overdueCount = overdue.length;
  const dueCount = overdueCount + dueToday.length;

  const tricksDueCount = useMemo(() => {
    const q = partitionJavaTricks(tricksStore.tricks, today);
    return q.overdue.length + q.dueToday.length;
  }, [tricksStore.tricks, today]);

  const pythonTricksDueCount = useMemo(() => {
    const q = partitionTricks(pythonTricksStore.tricks, today);
    return q.overdue.length + q.dueToday.length;
  }, [pythonTricksStore.tricks, today]);

  const calendarCandidates = useMemo(
    () => calendarSync.extractCandidates(leetcodeIndex.index),
    [calendarSync, leetcodeIndex.index],
  );

  const drawerProblem = useMemo(() => {
    if (!drawerState) return null;
    return (
      store.problems.find((problem) => problem.id === drawerState.problemId) ??
      null
    );
  }, [drawerState, store.problems]);

  const handleFocusQuickLog = useCallback(() => {
    setActiveTab('queue');
    setFocusQuickLogSignal((n) => n + 1);
  }, []);

  const handleOpenProblem = useCallback(
    (problemId: string, mode: 'view' | 'edit' | 'revisit' = 'view') => {
      setDrawerState({ problemId, mode });
    },
    [],
  );

  const handleNavigateToLibraryFilter = useCallback(
    (filter: DashboardLibraryFilter) => {
      setLibraryFilter({
        ...(filter.topic ? { topic: filter.topic } : {}),
        ...(filter.pattern ? { pattern: filter.pattern } : {}),
        ...(filter.status ? { status: filter.status } : {}),
      });
      setActiveTab('library');
    },
    [],
  );

  const handleConsumeLibraryFilter = useCallback(() => {
    setLibraryFilter(null);
  }, []);

  const handleDrawerUpdateProblem = useCallback(
    async (updated: ProblemRecord) => {
      await store.updateProblem(updated);
      pushToast(`Saved changes to ${updated.title}`, 'success');
    },
    [store, pushToast],
  );

  const handleDeleteProblem = useCallback(
    async (problemId: string) => {
      const target = store.problems.find((p) => p.id === problemId);
      await store.deleteProblem(problemId);
      setDrawerState((prev) => (prev?.problemId === problemId ? null : prev));
      pushToast(
        target ? `Deleted ${target.title}` : 'Problem deleted',
        'neutral',
      );
    },
    [store, pushToast],
  );

  const handleDrawerRateRevision = useCallback(
    async (
      problemId: string,
      rating: RevisionRating,
      opts?: {
        overrideDays?: number;
        overrideNextDate?: string;
        timeTakenMinutes?: number;
        confidence?: ConfidenceLevel;
        notes?: string;
        patternTrigger?: string;
      },
    ) => {
      const { previous, updated } = await store.rateRevision(problemId, {
        rating,
        date: today,
        ...opts,
      });
      pushToast(
        `Revised ${updated.title} · next ${updated.nextRevisionDate}`,
        'success',
        {
          label: 'Undo',
          onClick: () => {
            void store
              .restoreProblems([previous])
              .then(() => {
                pushToast(`Reverted revision for ${previous.title}`, 'neutral');
              })
              .catch(() => {
                pushToast('Could not undo revision.', 'error');
              });
          },
        },
      );
    },
    [store, today, pushToast],
  );

  const handleDrawerLogRevisit = useCallback(
    async (
      problem: ProblemRecord,
      input: {
        date: string;
        solveMode: SolveMode;
        confidence: ConfidenceLevel;
        timeTakenMinutes?: number;
        notes?: string;
        patternTrigger?: string;
        nextRevisionDate?: string;
      },
    ) => {
      await store.logRevisitById(problem.id, {
        date: input.date,
        solveMode: input.solveMode,
        confidence: input.confidence,
        timeTakenMinutes: input.timeTakenMinutes,
        notes: input.notes,
        patternTrigger: input.patternTrigger,
        overrideNextDate: input.nextRevisionDate,
      });
      pushToast(`Logged revisit for ${problem.title}`, 'success');
    },
    [store, pushToast],
  );

  const handleImportCalendarReminders = useCallback(
    async (selected: DsaReminderCandidate[]) => {
      if (selected.length === 0) return;

      let createdCount = 0;
      let duplicateCount = 0;
      const importedKeys = new Set(store.settings.importedCalendarEventIds);
      const fallbackSolvedDate = addDays(today, -1);

      for (const candidate of selected) {
        const matched = candidate.matchedProblem;
        const mappedTopics =
          matched?.topics && matched.topics.length > 0
            ? mapLeetCodeTopicsToDsaTopics(matched.topics)
            : candidate.topicLabel
              ? mapLeetCodeTopicsToDsaTopics([candidate.topicLabel])
              : [];

        const title = matched?.title ?? candidate.suggestedTitle;
        const slug = matched?.slug ?? candidate.slug;
        const rawUrl =
          candidate.url ?? (slug ? buildLeetCodeUrl(slug) : '');
        const safeUrl = getSafeExternalUrl(rawUrl) ?? '';
        const noteParts: string[] = [];
        if (candidate.extractedNote) {
          noteParts.push(candidate.extractedNote);
        }
        if (candidate.eventTitle && candidate.eventTitle !== title) {
          noteParts.push(`Imported from calendar: ${candidate.eventTitle}`);
        }

        const dateSolved =
          candidate.inferredSolvedDate ?? fallbackSolvedDate;

        const result = await store.logProblem(
          {
            ...(candidate.leetcodeNumber !== undefined
              ? { leetcodeNumber: candidate.leetcodeNumber }
              : {}),
            ...(slug ? { slug } : {}),
            title,
            url: safeUrl,
            difficulty: matched?.difficulty ?? 'Medium',
            topics: mappedTopics,
            dateSolved,
            solveMode: 'independent',
            confidence: 3,
            patternTrigger: candidate.extractedNote ?? '',
            notes: noteParts.join('\n'),
            overrideNextDate: candidate.scheduledDate,
          },
          { onDuplicate: 'reject' },
        );

        const trackingKey =
          candidate.candidateKey || candidate.sourceEventId || candidate.eventId;
        importedKeys.add(trackingKey);

        if (result.status === 'created') {
          createdCount += 1;
        } else if (result.status === 'duplicate') {
          duplicateCount += 1;
        }
      }

      await store.updateSettings({
        importedCalendarEventIds: Array.from(importedKeys),
      });

      const summary =
        duplicateCount > 0
          ? `Imported ${createdCount} reminder${createdCount === 1 ? '' : 's'} (${duplicateCount} already tracked)`
          : `Imported ${createdCount} reminder${createdCount === 1 ? '' : 's'} into revision queue`;
      pushToast(summary, createdCount > 0 ? 'success' : 'neutral');
    },
    [store, today, pushToast],
  );

  const handleDismissCalendarEvents = useCallback(
    async (eventIds: string[]) => {
      if (eventIds.length === 0) return;
      const merged = Array.from(
        new Set([...store.settings.dismissedCalendarEventIds, ...eventIds]),
      );
      await store.updateSettings({ dismissedCalendarEventIds: merged });
      pushToast(
        `Dismissed ${eventIds.length} calendar reminder${eventIds.length === 1 ? '' : 's'}`,
        'neutral',
      );
    },
    [store, pushToast],
  );

  const handleImportProblems = useCallback(
    async (
      incoming: ProblemRecord[],
      mode: 'merge' | 'replace',
      importedSettings?: Partial<typeof store.settings>,
    ) => {
      const res = await store.importBundle(incoming, mode, importedSettings);
      return {
        addedCount: res.addedCount,
        mergedCount: res.mergedCount,
        skippedCount: 0,
      };
    },
    [store],
  );

  const handleResetAllProblems = useCallback(async () => {
    await store.resetAllProblems();
    setDrawerState(null);
    pushToast('Cleared all tracked problems from IndexedDB', 'warning');
  }, [store, pushToast]);

  const showFatalError =
    store.error !== null && store.problems.length === 0 && !store.loading;

  const viewFallback = (
    <EmptyState variant="loading" title="Loading view" skeletonRows={5} />
  );

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      dueCount={dueCount}
      overdueCount={overdueCount}
      tricksDueCount={tricksDueCount}
      pythonTricksDueCount={pythonTricksDueCount}
      cloudUser={cloudUser}
      onLogout={onLogout}
      onFocusQuickLog={handleFocusQuickLog}
    >
      {legacyData ? (
        <div
          className="load-banner mb-3"
          role="status"
          style={{
            borderColor: 'var(--accent-border)',
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--text-primary)',
          }}
        >
          <span>
            Found local data on this device ({legacyData.problemsCount} problems,{' '}
            {legacyData.javaTricksCount} Java tricks, {legacyData.pythonTricksCount}{' '}
            Python tricks). Upload it to your Cloudflare D1 account?
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={migratingLegacy}
              onClick={() => void handleMigrateLegacyToCloud()}
              className="btn btn-primary btn-xs"
            >
              {migratingLegacy ? 'Uploading…' : 'Import to Cloud'}
            </button>
            <button
              type="button"
              onClick={() => setLegacyData(null)}
              className="btn btn-ghost btn-xs"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}
      {showFatalError ? (
        <EmptyState
          variant="error"
          title="Could not open local IndexedDB storage"
          description={store.error ?? 'Browser storage returned an unexpected error.'}
          action={{ label: 'Retry', onClick: () => void store.reload() }}
        />
      ) : (
        <>
          {activeTab === 'queue' ? (
            <RevisionQueueView
              problems={store.problems}
              settings={store.settings}
              leetcodeIndex={leetcodeIndex}
              gfgIndex={gfgIndex}
              today={today}
              loading={store.loading}
              focusQuickLogSignal={focusQuickLogSignal}
              onLogProblem={store.logProblem}
              onRateRevision={store.rateRevision}
              onUpdateProblem={store.updateProblem}
              onRestoreProblems={store.restoreProblems}
              onApplySpreadOverdue={store.applySpreadOverdue}
              onSelectProblem={(id) => handleOpenProblem(id, 'view')}
              onNotify={pushToast}
            />
          ) : null}

          {activeTab === 'tricks' ? (
            <Suspense fallback={viewFallback}>
              <JavaTricksView
                tricks={tricksStore.tricks}
                today={today}
                loading={tricksStore.loading}
                onAddTrick={tricksStore.addTrick}
                onUpdateTrick={tricksStore.updateTrick}
                onDeleteTrick={tricksStore.deleteTrick}
                onRateTrick={tricksStore.rateTrick}
                onRestoreTrick={tricksStore.restoreTrick}
                onNotify={pushToast}
              />
            </Suspense>
          ) : null}

          {activeTab === 'python-tricks' ? (
            <Suspense fallback={viewFallback}>
              <PythonTricksView
                tricks={pythonTricksStore.tricks}
                today={today}
                loading={pythonTricksStore.loading}
                onAddTrick={pythonTricksStore.addTrick}
                onUpdateTrick={pythonTricksStore.updateTrick}
                onDeleteTrick={pythonTricksStore.deleteTrick}
                onRateTrick={pythonTricksStore.rateTrick}
                onRestoreTrick={pythonTricksStore.restoreTrick}
                onNotify={pushToast}
              />
            </Suspense>
          ) : null}

          {activeTab === 'dashboard' ? (
            store.loading && store.problems.length === 0 ? (
              <EmptyState
                variant="loading"
                title="Loading dashboard"
                skeletonRows={5}
              />
            ) : (
              <Suspense fallback={viewFallback}>
                <DashboardView
                  problems={store.problems}
                  settings={store.settings}
                  today={today}
                  onSelectProblem={(id) => handleOpenProblem(id, 'view')}
                  onNavigateToQueue={() => setActiveTab('queue')}
                  onNavigateToLibraryFilter={handleNavigateToLibraryFilter}
                />
              </Suspense>
            )
          ) : null}

          {activeTab === 'library' ? (
            store.loading && store.problems.length === 0 ? (
              <EmptyState
                variant="loading"
                title="Loading library"
                skeletonRows={6}
              />
            ) : (
              <Suspense fallback={viewFallback}>
                <ProblemLibraryView
                  problems={store.problems}
                  today={today}
                  initialFilter={libraryFilter}
                  onConsumeInitialFilter={handleConsumeLibraryFilter}
                  onSelectProblem={(id) => handleOpenProblem(id, 'view')}
                  onDeleteProblem={handleDeleteProblem}
                  onQuickRevisit={(id) => handleOpenProblem(id, 'revisit')}
                  onFocusQuickLog={handleFocusQuickLog}
                />
              </Suspense>
            )
          ) : null}

          {activeTab === 'calendar' ? (
            <Suspense fallback={viewFallback}>
              <CalendarView
                problems={store.problems}
                calendarSync={calendarSync}
                settings={store.settings}
                leetcodeIndex={leetcodeIndex.index}
                today={today}
                onSelectProblem={(id) => handleOpenProblem(id, 'view')}
                onUpdateSettings={store.updateSettings}
                onOpenImportReminders={() => setImportRemindersOpen(true)}
                onNotify={(msg) => pushToast(msg, 'neutral')}
              />
              {importRemindersOpen ? (
                <DsaReminderImportModal
                  open={importRemindersOpen}
                  onClose={() => setImportRemindersOpen(false)}
                  candidates={calendarCandidates}
                  existingProblems={store.problems}
                  settings={store.settings}
                  onImportSelected={handleImportCalendarReminders}
                  onDismissEvents={handleDismissCalendarEvents}
                />
              ) : null}
            </Suspense>
          ) : null}

          {activeTab === 'data' ? (
            <Suspense fallback={viewFallback}>
              <DataSettingsView
                problems={store.problems}
                javaTricks={tricksStore.tricks}
                pythonTricks={pythonTricksStore.tricks}
                settings={store.settings}
                calendarSync={calendarSync}
                cloudUserEmail={cloudUser?.email ?? null}
                onUpdateSettings={store.updateSettings}
                onImportProblems={handleImportProblems}
                onImportJavaTricks={tricksStore.importTricks}
                onImportPythonTricks={pythonTricksStore.importTricks}
                onResetAllProblems={handleResetAllProblems}
                onNotify={pushToast}
              />
            </Suspense>
          ) : null}
        </>
      )}

      {drawerProblem ? (
        <Suspense fallback={null}>
          <ProblemDetailDrawer
            problem={drawerProblem}
            allProblems={store.problems}
            today={today}
            initialMode={drawerState?.mode ?? 'view'}
            onClose={() => setDrawerState(null)}
            onSelectProblem={(id) => handleOpenProblem(id, 'view')}
            onUpdateProblem={handleDrawerUpdateProblem}
            onDeleteProblem={handleDeleteProblem}
            onRateRevision={handleDrawerRateRevision}
            onLogRevisit={handleDrawerLogRevisit}
          />
        </Suspense>
      ) : null}

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </AppShell>
  );
}

type CloudGateStatus = 'checking' | 'local-only' | 'unauthenticated' | 'hydrating' | 'ready';

export function App({
  dbName,
  today,
  leetcodeIndexUrl,
  gfgIndexUrl,
  enableCloudAuth,
}: AppProps = {}) {
  const shouldProbeCloud = enableCloudAuth ?? dbName === undefined;

  const [status, setStatus] = useState<CloudGateStatus>(() =>
    shouldProbeCloud ? 'checking' : 'local-only',
  );
  const [cloudUser, setCloudUser] = useState<AuthUser | null>(null);
  const [hydrateError, setHydrateError] = useState<string | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  const hydrateAndEnter = useCallback(async (user: AuthUser) => {
    setStatus('hydrating');
    setHydrateError(null);
    const userDbName = `dsa-tracker-cloud-${user.id}`;
    try {
      const state = await fetchCloudState();
      await hydrateCloudCache(userDbName, state);
      configureCloudSync({
        dbName: userDbName,
        onSyncError: (message) => setCloudSyncError(message),
      });
      setCloudUser(user);
      setStatus('ready');
    } catch (err) {
      configureCloudSync(null);
      setHydrateError(
        err instanceof Error
          ? err.message
          : 'Could not load your data from Cloudflare D1.',
      );
      setStatus('unauthenticated');
    }
  }, []);

  useEffect(() => {
    if (!shouldProbeCloud) {
      configureCloudSync(null);
      return;
    }

    let cancelled = false;
    (async () => {
      const session = await probeCloudSession();
      if (cancelled) return;
      if (!session.cloudEnabled) {
        configureCloudSync(null);
        setStatus('local-only');
        return;
      }
      if (!session.user) {
        configureCloudSync(null);
        setCloudUser(null);
        setStatus('unauthenticated');
        return;
      }
      await hydrateAndEnter(session.user);
    })();

    return () => {
      cancelled = true;
    };
  }, [shouldProbeCloud, hydrateAndEnter]);

  const handleLogout = useCallback(async () => {
    try {
      await cloudLogout();
    } catch {
      // Clear local cloud state even if network request fails
    }
    configureCloudSync(null);
    setCloudUser(null);
    setStatus('unauthenticated');
  }, []);

  if (status === 'checking' || status === 'hydrating') {
    return (
      <div className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-[420px]">
          <EmptyState
            variant="loading"
            title={
              status === 'hydrating'
                ? 'Syncing your Cloudflare D1 workspace…'
                : 'Loading RecallDSA…'
            }
            skeletonRows={3}
          />
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <Suspense
        fallback={
          <div className="min-h-dvh w-full bg-[var(--bg-canvas)]" />
        }
      >
        <div className="min-h-dvh w-full bg-[var(--bg-canvas)] flex flex-col">
          {hydrateError ? (
            <div
              role="alert"
              className="max-w-[400px] w-full mx-auto mt-6 px-3 py-2 rounded-[6px] border border-[var(--sem-red-border)] bg-[var(--sem-red-bg)] text-[12px] text-[var(--sem-red-text)]"
            >
              {hydrateError}
            </div>
          ) : null}
          <AuthScreen onAuthenticated={hydrateAndEnter} />
        </div>
      </Suspense>
    );
  }

  const effectiveDbName =
    status === 'ready' && cloudUser
      ? `dsa-tracker-cloud-${cloudUser.id}`
      : dbName;

  return (
    <RecallDsaWorkspace
      key={effectiveDbName ?? 'local-default'}
      dbName={effectiveDbName}
      today={today}
      leetcodeIndexUrl={leetcodeIndexUrl}
      gfgIndexUrl={gfgIndexUrl}
      cloudUser={status === 'ready' ? cloudUser : null}
      onLogout={status === 'ready' ? () => void handleLogout() : undefined}
      cloudSyncErrorSignal={cloudSyncError}
      onConsumeCloudSyncError={() => setCloudSyncError(null)}
    />
  );
}

export default App;
