import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Calendar,
  Code2,
  Database,
  Keyboard,
  LayoutDashboard,
  Library,
  ListTodo,
  LogOut,
  Plus,
  RotateCcw,
  Terminal,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { AuthUser } from '../../lib/cloudApi';

export type AppTab =
  | 'queue'
  | 'tricks'
  | 'python-tricks'
  | 'dashboard'
  | 'library'
  | 'calendar'
  | 'data';

export interface AppShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  dueCount: number;
  overdueCount: number;
  tricksDueCount?: number;
  pythonTricksDueCount?: number;
  cloudUser?: AuthUser | null;
  onLogout?: () => void;
  onFocusQuickLog: () => void;
  children: ReactNode;
}

interface NavItem {
  id: AppTab;
  label: string;
  mobileLabel: string;
  shortcut: string;
  icon: LucideIcon;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: 'queue', label: 'Queue', mobileLabel: 'Queue', shortcut: 'q', icon: ListTodo },
  { id: 'tricks', label: 'Java Tricks', mobileLabel: 'Java', shortcut: 't', icon: Code2 },
  { id: 'python-tricks', label: 'Python Tricks', mobileLabel: 'Python', shortcut: 'p', icon: Terminal },
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Dash', shortcut: 'd', icon: LayoutDashboard },
  { id: 'library', label: 'Library', mobileLabel: 'Library', shortcut: 'l', icon: Library },
  { id: 'calendar', label: 'Calendar', mobileLabel: 'Cal', shortcut: 'c', icon: Calendar },
  { id: 'data', label: 'Data', mobileLabel: 'Data', shortcut: 's', icon: Database },
];

const SHORTCUT_GROUPS: ReadonlyArray<{
  heading: string;
  items: ReadonlyArray<{ keys: readonly string[]; description: string }>;
}> = [
  {
    heading: 'Navigation',
    items: [
      { keys: ['g', 'q'], description: 'Go to Queue' },
      { keys: ['g', 't'], description: 'Go to Java Tricks' },
      { keys: ['g', 'p'], description: 'Go to Python Tricks' },
      { keys: ['g', 'd'], description: 'Go to Dashboard' },
      { keys: ['g', 'l'], description: 'Go to Library' },
      { keys: ['g', 'c'], description: 'Go to Calendar' },
      { keys: ['g', 's'], description: 'Go to Data' },
    ],
  },
  {
    heading: 'Global & Forms',
    items: [
      { keys: ['/'], description: 'Focus Quick-Log or Library search' },
      { keys: ['n'], description: 'Jump to Queue & focus Quick-Log' },
      { keys: ['?'], description: 'Toggle keyboard shortcuts' },
      { keys: ['Esc'], description: 'Close modal, drawer, or clear focus' },
      { keys: ['Ctrl', 'Enter'], description: 'Submit Quick-Log or save drawer edits' },
    ],
  },
  {
    heading: 'Revision Queue',
    items: [
      { keys: ['j', '↓'], description: 'Move row cursor down' },
      { keys: ['k', '↑'], description: 'Move row cursor up' },
      { keys: ['Enter'], description: 'Expand / collapse focused row' },
      { keys: ['1', '2', '3', '4'], description: 'Rate Forgot / Hint / Remembered / Solved' },
      { keys: ['s'], description: 'Reveal / hide Java solution in expanded row' },
      { keys: ['u'], description: 'Undo most recent rating' },
    ],
  },
];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function hasOpenModalDialog(): boolean {
  return document.querySelector('dialog[open]') !== null;
}

function isOutsideDialog(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

export function AppShell({
  activeTab,
  onTabChange,
  dueCount,
  overdueCount,
  tricksDueCount = 0,
  pythonTricksDueCount = 0,
  cloudUser = null,
  onLogout,
  onFocusQuickLog,
  children,
}: AppShellProps) {
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const chordPendingRef = useRef<number | null>(null);
  const shortcutsTitleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (shortcutsOpen && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!shortcutsOpen && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [shortcutsOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (event: Event) => {
      event.preventDefault();
      setShortcutsOpen(false);
    };

    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutsideDialog(event, dialog);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutsideDialog(event, dialog)) {
        setShortcutsOpen(false);
      }
      pressedOutside = false;
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  useEffect(() => {
    const clearChord = () => {
      if (chordPendingRef.current !== null) {
        window.clearTimeout(chordPendingRef.current);
        chordPendingRef.current = null;
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === '?') {
        if (!shortcutsOpen && hasOpenModalDialog()) return;
        event.preventDefault();
        clearChord();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (hasOpenModalDialog()) return;

      const lower = event.key.toLowerCase();

      if (chordPendingRef.current !== null) {
        const matched = NAV_ITEMS.find((item) => item.shortcut === lower);
        clearChord();
        if (matched) {
          event.preventDefault();
          onTabChange(matched.id);
        }
        return;
      }

      if (lower === 'g') {
        chordPendingRef.current = window.setTimeout(() => {
          chordPendingRef.current = null;
        }, 700);
        return;
      }

      if (event.key === '/' || lower === 'n') {
        event.preventDefault();
        onFocusQuickLog();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearChord();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onTabChange, onFocusQuickLog, shortcutsOpen]);

  const mainMaxWidth = activeTab === 'library' ? 'max-w-[1360px]' : 'max-w-[1280px]';

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to content
      </a>

      <header className="app-topbar">
        <div className="mx-auto max-w-[1360px] h-full px-3 sm:px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => onTabChange('queue')}
              className="inline-flex items-center gap-2 text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="text-[var(--accent)]"
              />
              <span>RecallDSA</span>
            </button>

            <nav aria-label="Primary" className="hidden sm:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const isActive = activeTab === item.id;
                const showDueBadge = item.id === 'queue' && dueCount > 0;
                const showTricksBadge = item.id === 'tricks' && tricksDueCount > 0;
                const showPythonBadge =
                  item.id === 'python-tricks' && pythonTricksDueCount > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onTabChange(item.id)}
                    className="nav-tab"
                  >
                    <span>{item.label}</span>
                    {showDueBadge && (
                      <span
                        className={`tag !h-[17px] !px-1.5 font-mono-tabular ${
                          overdueCount > 0 ? 'tag-overdue' : ''
                        }`}
                        aria-label={`${dueCount} due${overdueCount > 0 ? `, ${overdueCount} overdue` : ''}`}
                      >
                        {dueCount}
                      </span>
                    )}
                    {showTricksBadge && (
                      <span
                        className="tag !h-[17px] !px-1.5 font-mono-tabular"
                        aria-label={`${tricksDueCount} Java tricks due`}
                      >
                        {tricksDueCount}
                      </span>
                    )}
                    {showPythonBadge && (
                      <span
                        className="tag !h-[17px] !px-1.5 font-mono-tabular"
                        aria-label={`${pythonTricksDueCount} Python tricks due`}
                      >
                        {pythonTricksDueCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onFocusQuickLog}
              className="btn btn-sm"
              title="Log solved problem (/ or n)"
            >
              <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Log</span>
              <kbd className="kbd hidden md:inline-flex" aria-hidden="true">
                /
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="btn btn-ghost btn-sm !px-2"
            >
              <Keyboard size={15} strokeWidth={1.75} aria-hidden="true" />
              <kbd className="kbd hidden lg:inline-flex" aria-hidden="true">
                ?
              </kbd>
            </button>

            {cloudUser && onLogout ? (
              <div className="inline-flex items-center gap-1 pl-1.5 ml-1 border-l border-[var(--border-default)]">
                <span
                  className="hidden xl:inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] max-w-[140px] truncate"
                  title={`Cloud synced as ${cloudUser.email}`}
                >
                  <span
                    className="status-dot shrink-0"
                    style={{ backgroundColor: 'var(--sem-green)' }}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {cloudUser.displayName || cloudUser.email}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign out"
                  title={`Sign out (${cloudUser.email})`}
                  className="btn btn-ghost btn-sm !px-2"
                >
                  <LogOut size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span className="hidden md:inline">Sign out</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className={`flex-1 w-full ${mainMaxWidth} mx-auto px-3 pt-3 pb-[72px] sm:px-4 sm:py-4 lg:px-5 lg:pb-8 focus:outline-none`}
      >
        {children}
      </main>

      <nav aria-label="Mobile primary" className="mobile-bottom-nav sm:hidden">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const Icon = item.icon;
          const showDot =
            (item.id === 'queue' && dueCount > 0) ||
            (item.id === 'tricks' && tricksDueCount > 0) ||
            (item.id === 'python-tricks' && pythonTricksDueCount > 0);
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onTabChange(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'text-[var(--accent-text)] bg-[var(--bg-active)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <span className="relative inline-flex">
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                {showDot && (
                  <span
                    className="status-dot absolute -top-0.5 -right-1.5"
                    style={{
                      backgroundColor:
                        item.id === 'queue' && overdueCount > 0
                          ? 'var(--sem-red)'
                          : 'var(--accent)',
                    }}
                    aria-hidden="true"
                  />
                )}
              </span>
              <span>{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      <dialog
        ref={dialogRef}
        aria-labelledby={shortcutsTitleId}
        className="w-[min(560px,calc(100vw-24px))] m-auto"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-default)]">
          <h1
            id={shortcutsTitleId}
            className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
          >
            Keyboard Shortcuts
          </h1>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            aria-label="Close keyboard shortcuts"
            className="btn btn-ghost btn-xs !px-1.5"
          >
            <X size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 py-3.5 max-h-[70dvh] overflow-y-auto scroll-thin flex flex-col gap-4">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.heading}>
              <h2 className="text-[12px] font-semibold text-[var(--text-secondary)] mb-2">
                {group.heading}
              </h2>
              <div className="divide-y divide-[var(--border-subtle)] rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-input)]">
                {group.items.map((item) => (
                  <div
                    key={item.description}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]"
                  >
                    <span className="text-[var(--text-secondary)]">{item.description}</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {item.keys.map((keyLabel) => (
                        <kbd key={keyLabel} className="kbd">
                          {keyLabel}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] text-[var(--text-muted)]">
          Single-key shortcuts pause automatically while typing in inputs, textareas, or selects.
        </div>
      </dialog>
    </div>
  );
}
