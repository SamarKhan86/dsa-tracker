import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeTrackerDb, getAllProblems, saveCalendarEvents } from './db/database';
import { resetGfgIndexCache } from './hooks/useGfgIndex';
import { resetLeetCodeIndexCache } from './hooks/useLeetCodeIndex';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { App } from './App';

const MOCK_LEETCODE_INDEX = {
  version: 1,
  source: 'test-fixture',
  generatedAt: '2026-06-15T00:00:00.000Z',
  count: 5,
  topics: ['Array', 'Hash Table', 'Prefix Sum', 'Design', 'Graph'],
  problems: [
    [560, 'Subarray Sum Equals K', '', 2, 0, [0, 1, 2]],
    [1, 'Two Sum', '', 1, 0, [0, 1]],
    [121, 'Best Time to Buy and Sell Stock', '', 1, 0, [0]],
    [146, 'LRU Cache', '', 2, 0, [1, 3]],
    [200, 'Number of Islands', '', 2, 0, [4]],
  ],
};

let dbSeq = 0;
const createdDbs: string[] = [];

function nextDbName(): string {
  dbSeq += 1;
  const name = `recall-dsa-e2e-${Date.now()}-${dbSeq}`;
  createdDbs.push(name);
  return name;
}

const MOCK_GFG_INDEX = {
  version: 1,
  source: 'test-fixture',
  generatedAt: '2026-12-23T00:00:00.000Z',
  count: 2,
  topics: ['Arrays', 'Prefix Sum', 'Searching'],
  companies: ['Amazon', 'Google', 'Visa'],
  problems: [
    [701236, 'Indexes of Subarray Sum', 'subarray-with-given-sum-1587115621', 2, [0, 1, 2], [0, 1, 2]],
    [700101, 'Print Elements of Array', 'print-elements-of-array4910', 0, [0], [0]],
  ],
};

beforeEach(() => {
  resetLeetCodeIndexCache();
  resetGfgIndexCache();

  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('leetcode-index.json')) {
        return Promise.resolve(
          new Response(JSON.stringify(MOCK_LEETCODE_INDEX), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('gfg-index.json')) {
        return Promise.resolve(
          new Response(JSON.stringify(MOCK_GFG_INDEX), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/__local/gcalendar')) {
        return Promise.resolve(
          new Response(JSON.stringify({ available: false, events: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('Not found', { status: 404 }));
    }),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  while (createdDbs.length > 0) {
    const dbName = createdDbs.pop()!;
    await closeTrackerDb(dbName);
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  }
});

describe('App end-to-end persistence & core revision workflow', () => {
  it('logs LC #560 via autocomplete, shows in Queue/Dashboard/Library, rates revision preserving dateSolved, and persists across reload', async () => {
    const dbName = nextDbName();

    // 1. Mount App on Day 1 (2026-06-19)
    const firstMount = render(<App dbName={dbName} today="2026-06-19" />);

    const searchInput = await screen.findByPlaceholderText(/Log LC #560/i);

    // Search LC #560 -> autocomplete -> select
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: '560' } });

    const option = await screen.findByRole('option', {
      name: /Subarray Sum Equals K/i,
    });
    fireEvent.mouseDown(option);

    // Pattern trigger input + pick 1d interval (due 2026-06-20)
    const triggerInput = await screen.findByPlaceholderText(
      /Pattern trigger \/ why I got stuck/i,
    );
    fireEvent.change(triggerInput, {
      target: { value: 'Prefix sum frequency map checking (sum - k)' },
    });

    // Pick explicit 1d interval chip inside Quick-Log form
    const form = searchInput.closest('form');
    expect(form).not.toBeNull();
    const oneDayBtn = within(form!).getByRole('button', { name: '1d' });
    fireEvent.click(oneDayBtn);

    // Save problem
    const saveBtn = within(form!).getByRole('button', { name: /^Save$/i });
    fireEvent.click(saveBtn);

    // Appears in Queue (Upcoming for Jun 20)
    expect(await screen.findByText('Subarray Sum Equals K')).toBeInTheDocument();

    // Verify Dashboard shows Solved Today = 1
    const nav = screen.getByRole('navigation', { name: /^Primary$/i });
    fireEvent.click(within(nav).getByRole('button', { name: /^Dashboard$/i }));

    await waitFor(() => {
      expect(screen.getByText('Solved Today')).toBeInTheDocument();
    });
    const solvedTodayCard = screen.getByText('Solved Today').parentElement!;
    expect(within(solvedTodayCard).getByText('1')).toBeInTheDocument();

    // Verify Library shows LC #560 record
    fireEvent.click(within(nav).getByRole('button', { name: /^Library$/i }));
    const libraryTable = await screen.findByRole('table');
    expect(within(libraryTable).getByText('Subarray Sum Equals K')).toBeInTheDocument();
    expect(within(libraryTable).getByText('#560')).toBeInTheDocument();

    // 2. Unmount and remount on Day 2 (2026-06-20) against the SAME IndexedDB
    firstMount.unmount();

    const secondMount = render(<App dbName={dbName} today="2026-06-20" />);

    // Persisted record now lands in Due Today with 1-click rating buttons
    expect(await screen.findByText('Subarray Sum Equals K')).toBeInTheDocument();
    const solvedRatingBtn = await screen.findByRole('button', {
      name: /^Solved \(Subarray Sum Equals K\)/i,
    });

    // 1-click rate revision -> reschedules nextRevisionDate, increments revisionCount, preserves dateSolved
    fireEvent.click(solvedRatingBtn);

    await waitFor(async () => {
      const stored = await getAllProblems(dbName);
      expect(stored).toHaveLength(1);
      expect(stored[0].revisionCount).toBe(1);
      expect(stored[0].dateSolved).toBe('2026-06-19');
      expect(stored[0].nextRevisionDate).toBe('2026-06-23');
      expect(stored[0].attempts).toHaveLength(2);
      expect(stored[0].attempts[1].kind).toBe('revision');
      expect(stored[0].attempts[1].rating).toBe('independent');
    });

    // Verify Dashboard on Day 2: Solved Today is 0 (revision never inflates solvedToday), while 1 revised today
    const nav2 = screen.getByRole('navigation', { name: /^Primary$/i });
    fireEvent.click(within(nav2).getByRole('button', { name: /^Dashboard$/i }));
    await waitFor(() => {
      expect(screen.getByText('Solved Today')).toBeInTheDocument();
    });
    const solvedTodayDay2 = screen.getByText('Solved Today').parentElement!;
    expect(within(solvedTodayDay2).getByText('0')).toBeInTheDocument();
    expect(screen.getByText(/1 revised today/i)).toBeInTheDocument();

    // 3. Unmount and remount again to verify rated state persists cleanly across reload
    secondMount.unmount();
    render(<App dbName={dbName} today="2026-06-20" />);

    const nav3 = screen.getByRole('navigation', { name: /^Primary$/i });
    fireEvent.click(within(nav3).getByRole('button', { name: /^Library$/i }));
    const libraryTableAfterReload = await screen.findByRole('table');
    expect(
      within(libraryTableAfterReload).getByText('Subarray Sum Equals K'),
    ).toBeInTheDocument();
    expect(within(libraryTableAfterReload).getByText('2×')).toBeInTheDocument();
  });

  it('tracks partial multi-problem calendar imports per candidate without inflating Solved Today', async () => {
    const dbName = nextDbName();

    // Seed a synthetic multi-problem reminder into IndexedDB calendar store
    await saveCalendarEvents(
      [
        {
          id: 'synth-multi-evt',
          title: '121, 146, 200',
          start: '2026-06-24',
          end: '2026-06-25',
          allDay: true,
          source: 'ics-import',
          category: 'dsa-reminder',
          parsedLeetCodeNumbers: [121, 146, 200],
        },
      ],
      dbName,
    );

    render(<App dbName={dbName} today="2026-06-20" />);

    const nav = await screen.findByRole('navigation', { name: /^Primary$/i });
    fireEvent.click(within(nav).getByRole('button', { name: /^Calendar$/i }));

    // Open Import DSA Reminders modal
    const importTrigger = await screen.findByRole('button', {
      name: /Import DSA reminders/i,
    });
    fireEvent.click(importTrigger);

    // Wait for all 3 synthetic candidates to appear
    expect(
      await screen.findByText(/Best Time to Buy and Sell Stock/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/LRU Cache/i)).toBeInTheDocument();
    expect(screen.getByText(/Number of Islands/i)).toBeInTheDocument();

    // Uncheck #146 and #200 so only #121 is imported
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(3);
    fireEvent.click(checkboxes[1]);
    fireEvent.click(checkboxes[2]);

    fireEvent.click(screen.getByRole('button', { name: /Import selected \(1\)/i }));

    // Verify only #121 was imported, scheduled on 2026-06-24, and dateSolved != today (does NOT inflate Solved Today)
    await waitFor(async () => {
      const stored = await getAllProblems(dbName);
      expect(stored).toHaveLength(1);
      expect(stored[0].leetcodeNumber).toBe(121);
      expect(stored[0].nextRevisionDate).toBe('2026-06-24');
      expect(stored[0].dateSolved).not.toBe('2026-06-20');
    });

    // Wait for modal to close after import completes before re-opening
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    // Re-open Import DSA Reminders modal -> remaining 2 siblings (#146 & #200) must still be importable,
    // while #121 is already on the Calendar grid and excluded from the modal checklist!
    const reopenTrigger = await screen.findByRole('button', {
      name: /Import DSA reminders/i,
    });
    fireEvent.click(reopenTrigger);

    const reopenedDialog = await screen.findByRole('dialog');
    expect(within(reopenedDialog).getByText(/LRU Cache/i)).toBeInTheDocument();
    expect(within(reopenedDialog).getByText(/Number of Islands/i)).toBeInTheDocument();
    expect(
      within(reopenedDialog).queryByText(/Best Time to Buy and Sell Stock/i),
    ).toBeNull();
  });

  it('catches uncaught render errors inside ErrorBoundary with a Reload app recovery action', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    function Boom(): never {
      throw new Error('Synthetic render failure');
    }

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByText('Synthetic render failure')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Reload app/i }),
    ).toBeInTheDocument();

    spy.mockRestore();
  });

  it('shows separate Java Tricks tab with 5 seeded methods, persists additions without affecting DSA Solved Today', async () => {
    const dbName = nextDbName();
    const { unmount } = render(
      <App
        dbName={dbName}
        today="2026-12-21"
        leetcodeIndexUrl="/data/leetcode-index.json"
      />,
    );

    const nav = await screen.findByRole('navigation', { name: /^Primary$/i });
    fireEvent.click(within(nav).getByRole('button', { name: /Java Tricks/i }));

    expect(
      await screen.findByText('Returns a collection of all values in a HashMap.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Converts an array into its string representation.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Inserts a value only if the key is absent or mapped to null.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Creates an ArrayList from an existing collection.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Adds an element to a list stored inside a HashMap.'),
    ).toBeInTheDocument();

    // Add a 6th trick
    fireEvent.change(screen.getByPlaceholderText(/Method, e\.g\./i), {
      target: { value: 'map.merge(k, 1, Integer::sum)' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Purpose \(what it does\)/i), {
      target: { value: 'Increments frequency count for a key cleanly.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(
      await screen.findByText('Increments frequency count for a key cleanly.'),
    ).toBeInTheDocument();

    // DSA Dashboard Solved Today must remain 0
    fireEvent.click(within(nav).getByRole('button', { name: /^Dashboard$/i }));
    const solvedTodayCard = (await screen.findByText('Solved Today')).closest('div');
    expect(solvedTodayCard?.parentElement?.textContent).toContain('0');

    // Reload and confirm Java trick persisted
    unmount();
    render(
      <App
        dbName={dbName}
        today="2026-12-21"
        leetcodeIndexUrl="/data/leetcode-index.json"
      />,
    );
    const nav2 = await screen.findByRole('navigation', { name: /^Primary$/i });
    fireEvent.click(within(nav2).getByRole('button', { name: /Java Tricks/i }));
    expect(
      await screen.findByText('Increments frequency count for a key cleanly.'),
    ).toBeInTheDocument();
  });

  it('shows separate Python Tricks tab, persists additions without affecting DSA Solved Today', async () => {
    const dbName = nextDbName();
    const { unmount } = render(
      <App
        dbName={dbName}
        today="2026-12-22"
        leetcodeIndexUrl="/data/leetcode-index.json"
      />,
    );

    const nav = await screen.findByRole('navigation', { name: /^Primary$/i });
    fireEvent.click(within(nav).getByRole('button', { name: /Python Tricks/i }));

    expect(
      await screen.findByText('No Python tricks saved yet'),
    ).toBeInTheDocument();

    // Add a Python trick
    fireEvent.change(screen.getByPlaceholderText(/Method \/ idiom/i), {
      target: { value: 'defaultdict(list)' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Purpose \(what it does\)/i), {
      target: { value: 'Creates an empty list for missing dict keys.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(
      await screen.findByText('Creates an empty list for missing dict keys.'),
    ).toBeInTheDocument();

    // Rate it -> should reschedule without affecting DSA Solved Today
    const rateGroup = screen.getByRole('group', { name: 'Rate defaultdict(list)' });
    fireEvent.click(within(rateGroup).getByRole('button', { name: 'Solved' }));
    expect(await screen.findByText('1 rev')).toBeInTheDocument();

    fireEvent.click(within(nav).getByRole('button', { name: /^Dashboard$/i }));
    const solvedTodayCard = (await screen.findByText('Solved Today')).closest('div');
    expect(solvedTodayCard?.parentElement?.textContent).toContain('0');

    // Reload and confirm Python trick and revision count persisted
    unmount();
    render(
      <App
        dbName={dbName}
        today="2026-12-22"
        leetcodeIndexUrl="/data/leetcode-index.json"
      />,
    );
    const nav2 = await screen.findByRole('navigation', { name: /^Primary$/i });
    fireEvent.click(within(nav2).getByRole('button', { name: /Python Tricks/i }));
    expect(
      await screen.findByText('Creates an empty list for missing dict keys.'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 rev')).toBeInTheDocument();
  });
});
