import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { matchDuplicateProblem } from '../../db/database';
import type { UseCalendarSyncResult } from '../../hooks/useCalendarSync';
import { getTodayDate } from '../../lib/dateUtils';
import {
  exportToCsv,
  exportToJson,
  parseCsvImport,
  parseJsonImport,
  type ImportMergeMode,
} from '../../lib/importExport';
import type {
  AppSettings,
  JavaTrickRecord,
  ProblemRecord,
  PythonTrickRecord,
} from '../../types/models';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import type { ToastTone } from '../shared/ToastRegion';

export interface DataSettingsViewProps {
  problems: ProblemRecord[];
  javaTricks?: JavaTrickRecord[];
  pythonTricks?: PythonTrickRecord[];
  settings: AppSettings;
  calendarSync: UseCalendarSyncResult;
  cloudUserEmail?: string | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<unknown> | void;
  onImportProblems: (
    incoming: ProblemRecord[],
    mode: 'merge' | 'replace',
    importedSettings?: Partial<AppSettings>,
  ) => Promise<{ addedCount: number; mergedCount: number; skippedCount?: number }>;
  onImportJavaTricks?: (
    incoming: JavaTrickRecord[],
    mode: 'merge' | 'replace',
  ) => Promise<{ addedCount: number; mergedCount: number; totalCount: number }>;
  onImportPythonTricks?: (
    incoming: PythonTrickRecord[],
    mode: 'merge' | 'replace',
  ) => Promise<{ addedCount: number; mergedCount: number; totalCount: number }>;
  onResetAllProblems: () => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

interface StagedImportPreview {
  fileName: string;
  format: 'json' | 'csv';
  ok: boolean;
  problems: ProblemRecord[];
  javaTricks?: JavaTrickRecord[];
  pythonTricks?: PythonTrickRecord[];
  importedSettings?: Partial<AppSettings>;
  warnings: string[];
  errors: string[];
  newCount: number;
  duplicateCount: number;
  intraFileDuplicateCount: number;
}

const CAP_PRESETS = [4, 6, 8, 10] as const;

function triggerTextDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsText(file);
  });
}

function formatSyncTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function DataSettingsView({
  problems,
  javaTricks = [],
  pythonTricks = [],
  settings,
  calendarSync,
  cloudUserEmail = null,
  onUpdateSettings,
  onImportProblems,
  onImportJavaTricks,
  onImportPythonTricks,
  onResetAllProblems,
  onNotify,
}: DataSettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [capInput, setCapInput] = useState<string>(String(settings.dailyRevisionCap));

  useEffect(() => {
    setCapInput(String(settings.dailyRevisionCap));
  }, [settings.dailyRevisionCap]);
  const [staged, setStaged] = useState<StagedImportPreview | null>(null);
  const [mergeMode, setMergeMode] = useState<ImportMergeMode>('merge');
  const [importing, setImporting] = useState<boolean>(false);
  const [resetDialogOpen, setResetDialogOpen] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [copiedCmd, setCopiedCmd] = useState<boolean>(false);

  const inventory = useMemo(() => {
    let attemptCount = 0;
    for (const p of problems) {
      attemptCount += p.attempts.length;
    }
    const approxBytes = new Blob([
      JSON.stringify({ problems, javaTricks, pythonTricks }),
    ]).size;
    const approxKb = Math.max(1, Math.round(approxBytes / 1024));
    return { attemptCount, approxKb };
  }, [problems, javaTricks, pythonTricks]);

  const handleExportJson = () => {
    const payload = exportToJson(
      problems,
      settings,
      undefined,
      javaTricks,
      pythonTricks,
    );
    const filename = `recalldsa-backup-${getTodayDate()}.json`;
    triggerTextDownload(payload, filename, 'application/json;charset=utf-8');
    const extras: string[] = [];
    if (javaTricks.length > 0) extras.push(`${javaTricks.length} Java tricks`);
    if (pythonTricks.length > 0) extras.push(`${pythonTricks.length} Python tricks`);
    const tricksSuffix = extras.length > 0 ? ` and ${extras.join(', ')}` : '';
    onNotify(
      `Exported ${problems.length} problems${tricksSuffix} to ${filename}.`,
      'success',
    );
  };

  const handleExportCsv = () => {
    const payload = exportToCsv(problems);
    const filename = `recalldsa-problems-${getTodayDate()}.csv`;
    triggerTextDownload(payload, filename, 'text/csv;charset=utf-8');
    onNotify(`Exported ${problems.length} problems to ${filename}.`, 'success');
  };

  const handleExportIcs = () => {
    if (problems.length === 0) {
      onNotify('No scheduled revisions to export.', 'warning');
      return;
    }
    calendarSync.exportRevisionsToIcs(problems);
    onNotify(`Exported ${problems.length} scheduled revisions to .ics.`, 'success');
  };

  const analyzeDuplicates = (incomingProblems: readonly ProblemRecord[]) => {
    let existingMatches = 0;
    let intraFileDuplicates = 0;
    const seenIncoming: ProblemRecord[] = [];

    for (const incoming of incomingProblems) {
      const query = {
        leetcodeNumber: incoming.leetcodeNumber,
        slug: incoming.slug,
        url: incoming.url,
        title: incoming.title,
      };
      if (matchDuplicateProblem(problems, query)) {
        existingMatches += 1;
      } else if (matchDuplicateProblem(seenIncoming, query)) {
        intraFileDuplicates += 1;
      } else {
        seenIncoming.push(incoming);
      }
    }

    return {
      newCount: seenIncoming.length,
      duplicateCount: existingMatches,
      intraFileDuplicateCount: intraFileDuplicates,
    };
  };

  const handleSelectImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await readFileText(file);
      const isCsv =
        file.name.toLowerCase().endsWith('.csv') ||
        file.type === 'text/csv';

      if (isCsv) {
        const res = parseCsvImport(text);
        if (!res.ok) {
          setStaged({
            fileName: file.name,
            format: 'csv',
            ok: false,
            problems: [],
            warnings: [],
            errors: res.errors,
            newCount: 0,
            duplicateCount: 0,
            intraFileDuplicateCount: 0,
          });
          return;
        }

        const counts = analyzeDuplicates(res.problems);
        setStaged({
          fileName: file.name,
          format: 'csv',
          ok: true,
          problems: res.problems,
          warnings: res.warnings,
          errors: [],
          ...counts,
        });
        setMergeMode('merge');
        return;
      }

      const res = parseJsonImport(text);
      if (!res.ok) {
        setStaged({
          fileName: file.name,
          format: 'json',
          ok: false,
          problems: [],
          warnings: [],
          errors: res.errors,
          newCount: 0,
          duplicateCount: 0,
          intraFileDuplicateCount: 0,
        });
        return;
      }

      const counts = analyzeDuplicates(res.bundle.problems);
      setStaged({
        fileName: file.name,
        format: 'json',
        ok: true,
        problems: res.bundle.problems,
        javaTricks: res.bundle.javaTricks,
        pythonTricks: res.bundle.pythonTricks,
        importedSettings: res.bundle.settings,
        warnings: res.warnings,
        errors: [],
        ...counts,
      });
      setMergeMode('merge');
    } catch (err: unknown) {
      setStaged({
        fileName: file.name,
        format: 'json',
        ok: false,
        problems: [],
        warnings: [],
        errors: [
          err instanceof Error ? err.message : 'Unable to read selected file.',
        ],
        newCount: 0,
        duplicateCount: 0,
        intraFileDuplicateCount: 0,
      });
    }
  };

  const handleCommitImport = async () => {
    if (!staged || !staged.ok || importing) return;
    setImporting(true);
    try {
      const summary = await onImportProblems(
        staged.problems,
        mergeMode,
        staged.importedSettings,
      );
      let tricksPart = '';
      if (staged.javaTricks && onImportJavaTricks) {
        const tricksSummary = await onImportJavaTricks(
          staged.javaTricks,
          mergeMode,
        );
        if (tricksSummary.addedCount > 0 || tricksSummary.mergedCount > 0) {
          tricksPart += ` · ${tricksSummary.addedCount} Java tricks added, ${tricksSummary.mergedCount} merged`;
        }
      }
      if (staged.pythonTricks && onImportPythonTricks) {
        const pySummary = await onImportPythonTricks(
          staged.pythonTricks,
          mergeMode,
        );
        if (pySummary.addedCount > 0 || pySummary.mergedCount > 0) {
          tricksPart += ` · ${pySummary.addedCount} Python tricks added, ${pySummary.mergedCount} merged`;
        }
      }
      const parts: string[] = [];
      if (summary.addedCount > 0) parts.push(`${summary.addedCount} added`);
      if (summary.mergedCount > 0) parts.push(`${summary.mergedCount} merged`);
      if ((summary.skippedCount ?? 0) > 0) parts.push(`${summary.skippedCount} skipped`);
      onNotify(
        `Import complete (${mergeMode}): ${parts.join(', ') || 'no changes'}${tricksPart}.`,
        'success',
      );
      setStaged(null);
    } catch (err: unknown) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to commit imported data.',
        'error',
      );
    } finally {
      setImporting(false);
    }
  };

  const commitDailyCap = async (value: number) => {
    const clamped = Math.max(1, Math.min(30, Math.floor(value)));
    setCapInput(String(clamped));
    if (clamped !== settings.dailyRevisionCap) {
      await onUpdateSettings({ dailyRevisionCap: clamped });
      onNotify(`Daily revision soft cap updated to ${clamped}/day.`, 'neutral');
    }
  };

  const handleCapBlur = () => {
    const parsed = Number.parseInt(capInput, 10);
    if (!Number.isFinite(parsed)) {
      setCapInput(String(settings.dailyRevisionCap));
      return;
    }
    void commitDailyCap(parsed);
  };

  const handleCopySyncCommand = async () => {
    try {
      await navigator.clipboard.writeText('npm run sync:calendar');
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      onNotify(
        'Run `npm run sync:calendar` in your terminal to refresh the local snapshot.',
        'neutral',
      );
    }
  };

  const handleClearIcsCache = async () => {
    await calendarSync.clearImportedEvents('ics-import');
    onNotify('Cleared imported .ics calendar events.', 'neutral');
  };

  const handleClearAllCalendarCache = async () => {
    await calendarSync.clearImportedEvents();
    onNotify('Cleared all cached calendar events from IndexedDB.', 'neutral');
  };

  const handleResetReminderHistory = async () => {
    await onUpdateSettings({
      dismissedCalendarEventIds: [],
      importedCalendarEventIds: [],
    });
    onNotify('Reset dismissed and imported calendar reminder markers.', 'neutral');
  };

  const handleConfirmDeleteAll = async () => {
    setResetting(true);
    try {
      await onResetAllProblems();
      setResetDialogOpen(false);
    } finally {
      setResetting(false);
    }
  };

  const totalReminderMarkers =
    settings.dismissedCalendarEventIds.length +
    settings.importedCalendarEventIds.length;

  return (
    <section
      aria-label="Data and settings"
      className="max-w-[780px] mx-auto space-y-4"
    >
      {/* Page Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
          Data & Settings
        </h1>
        <span className="font-mono-tabular text-[12px] text-[var(--text-muted)]">
          {cloudUserEmail ? (
            <span className="tag tag-solved mr-2 !h-[18px] !text-[10px]">
              Cloudflare D1 synced
            </span>
          ) : null}
          {problems.length} problems · {inventory.attemptCount} attempts
          {javaTricks.length > 0 ? ` · ${javaTricks.length} Java tricks` : ''}
          {pythonTricks.length > 0 ? ` · ${pythonTricks.length} Python tricks` : ''} · ~
          {inventory.approxKb} KB in IndexedDB
        </span>
      </div>

      {/* 1. Revision Preferences */}
      <div className="surface p-4 space-y-3.5">
        <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
          Revision Preferences
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <label htmlFor="daily-cap-input" className="field-label !mb-0.5">
              Daily revision soft cap
            </label>
            <p className="text-[12px] text-[var(--text-muted)]">
              Shows a soft load warning and guides &ldquo;Spread Overdue&rdquo; when
              due items exceed this limit (1–30).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="segmented" role="group" aria-label="Daily cap presets">
              {CAP_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={settings.dailyRevisionCap === preset}
                  onClick={() => void commitDailyCap(preset)}
                  className="segmented-item font-mono-tabular"
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              id="daily-cap-input"
              type="number"
              min={1}
              max={30}
              value={capInput}
              onChange={(e) => setCapInput(e.target.value)}
              onBlur={handleCapBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleCapBlur();
                }
              }}
              className="field-control field-control-sm !w-[68px] font-mono-tabular text-center"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="field-label !mb-0.5">Default calendar event filter</span>
            <p className="text-[12px] text-[var(--text-muted)]">
              Hide personal noise (birthdays, unrelated meetings) by default on the
              Calendar view.
            </p>
          </div>

          <div className="segmented" role="group" aria-label="Default calendar filter">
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
            </button>
          </div>
        </div>
      </div>

      {/* 2. Backup & Export */}
      <div className="surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Backup & Export
          </h2>
          <span className="text-[12px] text-[var(--text-muted)]">
            100% local browser storage — export regularly for backup
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="btn btn-primary btn-sm"
          >
            <Download size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="btn btn-sm"
          >
            <FileSpreadsheet size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportIcs}
            className="btn btn-sm"
          >
            <CalendarIcon size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Export Revisions (.ics)</span>
          </button>
        </div>
      </div>

      {/* 3. Import Backup */}
      <div className="surface p-4 space-y-3">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Import Backup
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
            Restore from a RecallDSA JSON bundle or RFC 4180 CSV export. Files are
            validated before writing to IndexedDB.
          </p>
        </div>

        <div className="rounded-[6px] border border-dashed border-[var(--border-control)] bg-[var(--bg-input)] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 text-[var(--text-muted)]"
            />
            <div className="min-w-0">
              <p className="text-[13px] text-[var(--text-primary)] truncate">
                {staged ? staged.fileName : 'Select a .json or .csv backup file'}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Supports RecallDSA v1 JSON bundles and spreadsheet CSV exports
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-sm shrink-0"
          >
            <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Choose file</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            onChange={handleSelectImportFile}
            className="visually-hidden"
            aria-label="Upload JSON or CSV backup file"
          />
        </div>

        {/* Inline Validation & Duplicate Review Box */}
        {staged && !staged.ok && (
          <div
            role="alert"
            className="rounded-[4px] border border-[var(--sem-red-border)] bg-[var(--sem-red-bg)] p-3 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--sem-red-text)]">
                Validation failed for {staged.fileName} ({staged.errors.length}{' '}
                error{staged.errors.length === 1 ? '' : 's'})
              </span>
              <button
                type="button"
                onClick={() => setStaged(null)}
                className="btn btn-ghost btn-xs"
              >
                Dismiss
              </button>
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[12px] text-[var(--text-secondary)] max-h-[140px] overflow-auto scroll-thin">
              {staged.errors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {staged && staged.ok && (
          <div className="rounded-[4px] border border-[var(--border-control)] bg-[var(--bg-elevated)] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tag tag-solved font-mono-tabular">
                  {staged.problems.length} valid
                </span>
                <span className="font-mono-tabular text-[12px] text-[var(--text-secondary)]">
                  {staged.newCount} new · {staged.duplicateCount} matching existing
                  {staged.intraFileDuplicateCount > 0
                    ? ` · ${staged.intraFileDuplicateCount} duplicate in file`
                    : ''}
                  {staged.javaTricks && staged.javaTricks.length > 0
                    ? ` · ${staged.javaTricks.length} Java tricks`
                    : ''}
                  {staged.pythonTricks && staged.pythonTricks.length > 0
                    ? ` · ${staged.pythonTricks.length} Python tricks`
                    : ''}
                </span>
              </div>
              <span className="font-mono-tabular text-[11px] uppercase text-[var(--text-muted)]">
                {staged.format}
              </span>
            </div>

            {staged.warnings.length > 0 && (
              <div className="rounded-[4px] border border-[var(--sem-amber-border)] bg-[var(--sem-amber-bg)] px-2.5 py-2 text-[11px] text-[var(--sem-amber-text)]">
                <p className="font-medium mb-0.5">
                  {staged.warnings.length} warning
                  {staged.warnings.length === 1 ? '' : 's'}:
                </p>
                <ul className="list-disc pl-4 space-y-0.5 max-h-[80px] overflow-auto scroll-thin">
                  {staged.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <fieldset className="space-y-1.5">
              <legend className="text-[12px] font-medium text-[var(--text-secondary)]">
                Import mode
              </legend>
              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
                <input
                  type="radio"
                  name="import-merge-mode"
                  value="merge"
                  checked={mergeMode === 'merge'}
                  onChange={() => setMergeMode('merge')}
                  className="mt-0.5"
                />
                <span>
                  <strong>Merge with existing (deduplicate)</strong> — adds{' '}
                  {staged.newCount} new problem{staged.newCount === 1 ? '' : 's'} and
                  merges attempt timelines for {staged.duplicateCount} existing match
                  {staged.duplicateCount === 1 ? '' : 'es'}
                  {staged.intraFileDuplicateCount > 0
                    ? ` (collapsing ${staged.intraFileDuplicateCount} duplicate row${
                        staged.intraFileDuplicateCount === 1 ? '' : 's'
                      } inside file)`
                    : ''}
                  .{staged.importedSettings ? ' Also updates saved preferences from this backup.' : ''}
                </span>
              </label>
              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
                <input
                  type="radio"
                  name="import-merge-mode"
                  value="replace"
                  checked={mergeMode === 'replace'}
                  onChange={() => setMergeMode('replace')}
                  className="mt-0.5"
                />
                <span>
                  <strong>Replace all</strong> — clears current{' '}
                  <span className="font-mono-tabular">{problems.length}</span> tracked
                  problem{problems.length === 1 ? '' : 's'} and replaces with{' '}
                  <span className="font-mono-tabular">{staged.problems.length}</span>{' '}
                  imported record{staged.problems.length === 1 ? '' : 's'}.
                </span>
              </label>
            </fieldset>

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setStaged(null)}
                disabled={importing}
                className="btn btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={importing}
                className={`btn btn-sm ${
                  mergeMode === 'replace' ? 'btn-danger' : 'btn-primary'
                }`}
              >
                {importing
                  ? 'Importing…'
                  : `Import ${staged.problems.length} problem${
                      staged.problems.length === 1 ? '' : 's'
                    }`}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. Calendar & Local Storage */}
      <div className="surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="text-[var(--text-secondary)]"
            />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Calendar & Local Storage
            </h2>
          </div>
          <span className="tag">
            <Lock size={10} strokeWidth={1.75} aria-hidden="true" />
            Read-only sync
          </span>
        </div>

        {/* Status Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2">
            <p className="text-[11px] text-[var(--text-muted)]">Local Google bridge</p>
            <p className="mt-0.5 text-[12px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
              <span
                className="status-dot"
                style={{
                  backgroundColor: calendarSync.localBridgeAvailable
                    ? 'var(--sem-green)'
                    : 'var(--border-strong)',
                }}
              />
              {calendarSync.localBridgeAvailable ? 'Connected' : 'Unavailable'}
            </p>
            <p className="mt-0.5 font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {calendarSync.syncedAt
                ? formatSyncTime(calendarSync.syncedAt)
                : 'Static / offline mode'}
            </p>
          </div>

          <div className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2">
            <p className="text-[11px] text-[var(--text-muted)]">Cached calendar events</p>
            <p className="mt-0.5 font-mono-tabular text-[13px] font-medium text-[var(--text-primary)]">
              {calendarSync.events.length}
            </p>
            <p className="mt-0.5 font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {calendarSync.googleEventCount} Google · {calendarSync.icsEventCount} ICS
            </p>
          </div>

          <div className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2">
            <p className="text-[11px] text-[var(--text-muted)]">Reminder history</p>
            <p className="mt-0.5 font-mono-tabular text-[13px] font-medium text-[var(--text-primary)]">
              {settings.importedCalendarEventIds.length} imported
            </p>
            <p className="mt-0.5 font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {settings.dismissedCalendarEventIds.length} dismissed
            </p>
          </div>
        </div>

        {!calendarSync.localBridgeAvailable && (
          <div className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="text-[var(--text-secondary)]">
              To refresh your read-only local Google Calendar snapshot during dev, run:
            </span>
            <div className="inline-flex items-center gap-1.5">
              <code className="px-2 py-0.5 rounded-[3px] bg-[var(--bg-input)] border border-[var(--border-control)] text-[11px] text-[var(--text-primary)]">
                npm run sync:calendar
              </code>
              <button
                type="button"
                onClick={handleCopySyncCommand}
                aria-label="Copy sync command"
                className="btn btn-ghost btn-xs !px-1.5"
              >
                {copiedCmd ? (
                  <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {calendarSync.localBridgeAvailable && (
            <button
              type="button"
              onClick={async () => {
                const ok = await calendarSync.refreshLocalBridge();
                onNotify(
                  ok
                    ? 'Refreshed local Google Calendar snapshot (read-only).'
                    : 'Local calendar bridge unavailable.',
                  ok ? 'success' : 'warning',
                );
              }}
              disabled={calendarSync.syncing}
              className="btn btn-sm"
            >
              <RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>{calendarSync.syncing ? 'Syncing…' : 'Refresh local snapshot'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleClearIcsCache}
            disabled={calendarSync.icsEventCount === 0}
            className="btn btn-sm"
          >
            <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Clear imported .ics ({calendarSync.icsEventCount})</span>
          </button>

          <button
            type="button"
            onClick={handleClearAllCalendarCache}
            disabled={calendarSync.events.length === 0}
            className="btn btn-sm"
          >
            <span>Clear all calendar cache</span>
          </button>

          <button
            type="button"
            onClick={handleResetReminderHistory}
            disabled={totalReminderMarkers === 0}
            className="btn btn-ghost btn-sm"
          >
            <RotateCcw size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Reset reminder markers ({totalReminderMarkers})</span>
          </button>
        </div>
      </div>

      {/* 5. Danger Zone */}
      <div className="surface p-4 !border-[var(--sem-red-border)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--sem-red-text)] flex items-center gap-1.5">
            <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
            Danger Zone
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            Permanently remove all tracked problems and revision history from this
            browser&apos;s IndexedDB. Export a JSON backup first.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setResetDialogOpen(true)}
          disabled={problems.length === 0}
          className="btn btn-danger-subtle btn-sm shrink-0"
        >
          <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>Delete all tracked problems</span>
        </button>
      </div>

      <ConfirmDialog
        open={resetDialogOpen}
        title="Delete all tracked problems?"
        description={
          <span>
            This permanently deletes{' '}
            <strong className="font-mono-tabular text-[var(--text-primary)]">
              {problems.length}
            </strong>{' '}
            problem{problems.length === 1 ? '' : 's'} and{' '}
            <strong className="font-mono-tabular text-[var(--text-primary)]">
              {inventory.attemptCount}
            </strong>{' '}
            recorded attempt{inventory.attemptCount === 1 ? '' : 's'} from local
            IndexedDB. This action cannot be undone.
          </span>
        }
        confirmLabel="Delete everything"
        cancelLabel="Cancel"
        variant="danger"
        busy={resetting}
        secondaryAction={{
          label: 'Download JSON backup first',
          onClick: handleExportJson,
        }}
        onConfirm={handleConfirmDeleteAll}
        onCancel={() => setResetDialogOpen(false)}
      />
    </section>
  );
}
