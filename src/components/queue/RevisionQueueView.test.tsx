import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { UseGfgIndexResult } from '../../hooks/useGfgIndex';
import type { UseLeetCodeIndexResult } from '../../hooks/useLeetCodeIndex';
import type {
  ApplySpreadOverdueResult,
  LogProblemInput,
  LogProblemResult,
  RateRevisionResult,
} from '../../hooks/useTrackerStore';
import {
  findGfgProblemBySlug,
  parseGfgUrl,
  searchGfgProblems,
  type GfgProblemMeta,
} from '../../lib/gfgSearch';
import {
  findProblemByNumber,
  findProblemBySlug,
  parseLeetCodeUrl,
  searchLeetCodeProblems,
  type LeetCodeProblemMeta,
} from '../../lib/leetcodeSearch';
import { applyRevisionAttempt, planSpreadOverdue } from '../../lib/revisionEngine';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type ProblemRecord,
} from '../../types/models';
import {
  RevisionQueueView,
  type RevisionQueueViewProps,
} from './RevisionQueueView';

const TODAY = '2026-12-20';

const MOCK_LC_INDEX: LeetCodeProblemMeta[] = [
  {
    id: 1,
    title: 'Two Sum',
    slug: 'two-sum',
    difficulty: 'Easy',
    topics: ['Array', 'Hash Table'],
  },
  {
    id: 238,
    title: 'Product of Array Except Self',
    slug: 'product-of-array-except-self',
    difficulty: 'Medium',
    topics: ['Array', 'Prefix Sum'],
  },
  {
    id: 560,
    title: 'Subarray Sum Equals K',
    slug: 'subarray-sum-equals-k',
    difficulty: 'Medium',
    topics: ['Array', 'Hash Table', 'Prefix Sum'],
  },
  {
    id: 724,
    title: 'Find Pivot Index',
    slug: 'find-pivot-index',
    difficulty: 'Easy',
    topics: ['Array', 'Prefix Sum'],
  },
];

const MOCK_GFG_INDEX: GfgProblemMeta[] = [
  {
    id: 701236,
    title: 'Indexes of Subarray Sum',
    slug: 'subarray-with-given-sum-1587115621',
    difficulty: 'Medium',
    gfgDifficulty: 'Medium',
    topics: ['Arrays', 'Prefix Sum', 'Searching'],
    companies: ['Amazon', 'Facebook', 'Google', 'Visa'],
  },
  {
    id: 700101,
    title: 'Print Elements of Array',
    slug: 'print-elements-of-array4910',
    difficulty: 'Easy',
    gfgDifficulty: 'Basic',
    topics: ['Arrays'],
    companies: ['Flipkart'],
  },
];

function createMockGfgIndex(
  items: GfgProblemMeta[] = MOCK_GFG_INDEX,
): UseGfgIndexResult {
  return {
    index: items,
    loading: false,
    error: null,
    search: (query, options) => searchGfgProblems(items, query, options),
    findBySlug: (slug) => findGfgProblemBySlug(items, slug),
    parseUrl: (url) => parseGfgUrl(url),
    reload: vi.fn().mockResolvedValue(undefined),
  };
}

function createMockLeetCodeIndex(
  items: LeetCodeProblemMeta[] = MOCK_LC_INDEX,
): UseLeetCodeIndexResult {
  return {
    index: items,
    loading: false,
    error: null,
    search: (query, limit = 10) => searchLeetCodeProblems(items, query, limit),
    findByNumber: (num) => findProblemByNumber(items, num),
    findBySlug: (slug) => findProblemBySlug(items, slug),
    parseUrl: (url) => parseLeetCodeUrl(url),
    reload: vi.fn().mockResolvedValue(undefined),
  };
}

function makeProblem(overrides: Partial<ProblemRecord> = {}): ProblemRecord {
  const id = overrides.id ?? 'prob-560';
  const dateSolved = overrides.dateSolved ?? '2026-12-12';
  const nextRevisionDate = overrides.nextRevisionDate ?? TODAY;
  return {
    id,
    leetcodeNumber: 560,
    slug: 'subarray-sum-equals-k',
    title: 'Subarray Sum Equals K',
    url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
    difficulty: 'Medium',
    topics: ['Arrays', 'Hashing'],
    patterns: ['Prefix Sum + HashMap'],
    striverStep: 'Step 3: Solve Problems on Arrays',
    customTags: ['prefix'],
    dateSolved,
    timeTakenMinutes: 22,
    solveMode: 'independent',
    confidence: 3,
    patternTrigger: 'Prefix sum map: count(currSum - k), initialize map with {0: 1}',
    notes: 'Watch out for negative numbers — sliding window does not apply here.',
    javaSolution: [
      'class Solution {',
      '  public int subarraySum(int[] nums, int k) {',
      '    return 0;',
      '  }',
      '}',
    ].join('\n'),
    timeComplexity: 'O(n)',
    spaceComplexity: 'O(n)',
    relatedProblemIds: [],
    nextRevisionDate,
    ladderStep: 1,
    revisionCount: 1,
    attempts: [
      {
        id: `${id}-init`,
        date: dateSolved,
        timestamp: `${dateSolved}T10:00:00.000Z`,
        kind: 'initial',
        solveMode: 'hint',
        confidence: 2,
        timeTakenMinutes: 28,
        intervalDaysChosen: 1,
        scheduledNextDate: '2026-12-13',
      },
      {
        id: `${id}-rev1`,
        date: '2026-12-15',
        timestamp: '2026-12-15T11:00:00.000Z',
        kind: 'revision',
        rating: 'remembered',
        solveMode: 'independent',
        confidence: 3,
        timeTakenMinutes: 14,
        intervalDaysChosen: 3,
        scheduledNextDate: nextRevisionDate,
        notes: 'Remembered {0:1} seed immediately',
      },
    ],
    createdAt: `${dateSolved}T10:00:00.000Z`,
    updatedAt: '2026-12-15T11:00:00.000Z',
    ...overrides,
  };
}

function renderQueueView(options: {
  problems?: ProblemRecord[];
  settings?: Partial<AppSettings>;
  onLogProblem?: Mock<RevisionQueueViewProps['onLogProblem']>;
  onRateRevision?: Mock<RevisionQueueViewProps['onRateRevision']>;
  onUpdateProblem?: Mock<RevisionQueueViewProps['onUpdateProblem']>;
  onRestoreProblems?: Mock<RevisionQueueViewProps['onRestoreProblems']>;
  onApplySpreadOverdue?: Mock<RevisionQueueViewProps['onApplySpreadOverdue']>;
  onSelectProblem?: Mock<RevisionQueueViewProps['onSelectProblem']>;
  onNotify?: Mock<RevisionQueueViewProps['onNotify']>;
} = {}) {
  const problems = options.problems ?? [];
  const settings: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    ...options.settings,
  };

  const onLogProblem: Mock<RevisionQueueViewProps['onLogProblem']> =
    options.onLogProblem ??
    vi.fn<RevisionQueueViewProps['onLogProblem']>(
      async (input: LogProblemInput): Promise<LogProblemResult> => ({
        status: 'created',
        problem: makeProblem({
          id: 'prob-created',
          leetcodeNumber: input.leetcodeNumber,
          slug: input.slug,
          title: input.title,
          url: input.url ?? '',
          difficulty: input.difficulty,
          topics: input.topics ?? [],
          patterns: input.patterns ?? [],
          nextRevisionDate: '2026-12-23',
        }),
      }),
    );

  const onRateRevision: Mock<RevisionQueueViewProps['onRateRevision']> =
    options.onRateRevision ??
    vi.fn<RevisionQueueViewProps['onRateRevision']>(
      async (problemId, input): Promise<RateRevisionResult> => {
        const previous =
          problems.find((p) => p.id === problemId) ??
          makeProblem({ id: problemId });
        const updated = applyRevisionAttempt(previous, input);
        return { previous, updated };
      },
    );

  const onUpdateProblem: Mock<RevisionQueueViewProps['onUpdateProblem']> =
    options.onUpdateProblem ??
    vi.fn<RevisionQueueViewProps['onUpdateProblem']>(
      async (updated: ProblemRecord): Promise<ProblemRecord> => updated,
    );

  const onRestoreProblems: Mock<RevisionQueueViewProps['onRestoreProblems']> =
    options.onRestoreProblems ??
    vi.fn<RevisionQueueViewProps['onRestoreProblems']>(
      async (): Promise<void> => undefined,
    );

  const onApplySpreadOverdue: Mock<
    RevisionQueueViewProps['onApplySpreadOverdue']
  > =
    options.onApplySpreadOverdue ??
    vi.fn<RevisionQueueViewProps['onApplySpreadOverdue']>(
      async (todayArg?: string): Promise<ApplySpreadOverdueResult> => {
        const plan = planSpreadOverdue(
          problems,
          todayArg ?? TODAY,
          settings.dailyRevisionCap,
        );
        const changedIds = new Set(plan.changes.map((c) => c.problemId));
        return {
          changes: plan.changes,
          previousSnapshots: problems.filter((p) => changedIds.has(p.id)),
          updatedProblems: plan.updatedProblems,
        };
      },
    );

  const onSelectProblem: Mock<RevisionQueueViewProps['onSelectProblem']> =
    options.onSelectProblem ?? vi.fn<RevisionQueueViewProps['onSelectProblem']>();
  const onNotify: Mock<RevisionQueueViewProps['onNotify']> =
    options.onNotify ?? vi.fn<RevisionQueueViewProps['onNotify']>();

  const view = render(
    <RevisionQueueView
      problems={problems}
      settings={settings}
      leetcodeIndex={createMockLeetCodeIndex()}
      gfgIndex={createMockGfgIndex()}
      today={TODAY}
      focusQuickLogSignal={0}
      onLogProblem={onLogProblem}
      onRateRevision={onRateRevision}
      onUpdateProblem={onUpdateProblem}
      onRestoreProblems={onRestoreProblems}
      onApplySpreadOverdue={onApplySpreadOverdue}
      onSelectProblem={onSelectProblem}
      onNotify={onNotify}
    />,
  );

  return {
    ...view,
    onLogProblem,
    onRateRevision,
    onUpdateProblem,
    onRestoreProblems,
    onApplySpreadOverdue,
    onSelectProblem,
    onNotify,
  };
}

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe('RevisionQueueView', () => {
  it('autofills LC#, title, difficulty, URL, and mapped topics from autocomplete selection', async () => {
    const { onLogProblem } = renderQueueView({ problems: [] });

    const searchInput = screen.getByRole('combobox', {
      name: /Log LeetCode or GFG problem number, title, or URL/i,
    });
    fireEvent.change(searchInput, { target: { value: '560' } });

    const option = await screen.findByRole('option', {
      name: /#560\s*Subarray Sum Equals K/i,
    });
    fireEvent.mouseDown(option);

    expect(searchInput).toHaveValue('#560 Subarray Sum Equals K');
    expect(screen.getByLabelText('Platform')).toHaveValue('leetcode');
    expect(screen.getByRole('button', { name: /Arrays, Hashing/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(onLogProblem).toHaveBeenCalledTimes(1);
    });

    const [submittedPayload] = onLogProblem.mock.calls[0];
    expect(submittedPayload).toMatchObject({
      leetcodeNumber: 560,
      slug: 'subarray-sum-equals-k',
      title: 'Subarray Sum Equals K',
      url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
      difficulty: 'Medium',
      topics: ['Arrays', 'Hashing'],
      solveMode: 'independent',
      confidence: 3,
    });
  });

  it('autofills metadata on LeetCode URL paste and supports manual non-LeetCode fallback', async () => {
    const { onLogProblem } = renderQueueView({ problems: [] });

    const searchInput = screen.getByRole('combobox', {
      name: /Log LeetCode or GFG problem number, title, or URL/i,
    });

    // 1. Paste LeetCode URL -> instant autofill
    fireEvent.change(searchInput, {
      target: {
        value: 'https://leetcode.com/problems/subarray-sum-equals-k/description/',
      },
    });
    expect(searchInput).toHaveValue('#560 Subarray Sum Equals K');

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(onLogProblem).toHaveBeenCalledTimes(1));
    expect(onLogProblem.mock.calls[0][0]).toMatchObject({
      leetcodeNumber: 560,
      slug: 'subarray-sum-equals-k',
      url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
    });

    // 2. Manual non-LeetCode entry fallback (Difficulty override inside More details)
    fireEvent.change(searchInput, {
      target: { value: 'Allocate Minimum Pages' },
    });
    fireEvent.click(screen.getByRole('button', { name: /More details/i }));
    fireEvent.change(screen.getByLabelText('Difficulty'), {
      target: { value: 'Hard' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(onLogProblem).toHaveBeenCalledTimes(2));
    const [manualPayload] = onLogProblem.mock.calls[1];
    expect(manualPayload.leetcodeNumber).toBeUndefined();
    expect(manualPayload.title).toBe('Allocate Minimum Pages');
    expect(manualPayload.difficulty).toBe('Hard');
  });

  it('shows live duplicate notice and merges revisit instead of duplicating', async () => {
    const existing = makeProblem({
      id: 'prob-560',
      leetcodeNumber: 560,
      title: 'Subarray Sum Equals K',
    });
    const onLogProblem = vi.fn<RevisionQueueViewProps['onLogProblem']>(
      async (): Promise<LogProblemResult> => ({
        status: 'revisited',
        problem: existing,
      }),
    );

    const { onSelectProblem } = renderQueueView({
      problems: [existing],
      onLogProblem,
    });

    const searchInput = screen.getByRole('combobox', {
      name: /Log LeetCode or GFG problem number, title, or URL/i,
    });
    fireEvent.change(searchInput, { target: { value: '560' } });
    fireEvent.mouseDown(
      await screen.findByRole('option', { name: /Subarray Sum Equals K/i }),
    );

    expect(
      screen.getByText(/Already in library .* saving logs a revisit attempt/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Inspect existing/i }));
    expect(onSelectProblem).toHaveBeenCalledWith('prob-560');

    fireEvent.click(screen.getByRole('button', { name: /Log Revisit/i }));
    await waitFor(() => expect(onLogProblem).toHaveBeenCalledTimes(1));
    expect(onLogProblem.mock.calls[0][1]).toEqual({
      onDuplicate: 'merge-revisit',
    });
  });

  it('starts, pauses, and applies optional stopwatch minutes into the time-taken field', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));

    renderQueueView({ problems: [] });

    const startBtn = screen.getByRole('button', { name: /Start stopwatch/i });
    fireEvent.click(startBtn);

    act(() => {
      vi.advanceTimersByTime(125_000);
    });

    expect(screen.getByText('02:05')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pause stopwatch/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /Apply 2 minutes from stopwatch/i }),
    );

    expect(screen.getByLabelText('Time taken in minutes')).toHaveValue(2);
  });

  it('commits 1-click rating, displays inline quick-override strip, updates nextRevisionDate, and supports Undo', async () => {
    const dueProblem = makeProblem({
      id: 'prob-560',
      ladderStep: 1,
      nextRevisionDate: TODAY,
    });

    const { onRateRevision, onUpdateProblem, onRestoreProblems } = renderQueueView({
      problems: [dueProblem],
    });

    fireEvent.click(
      screen.getByRole('button', { name: /^Solved \(Subarray Sum Equals K\)/i }),
    );

    await waitFor(() => {
      expect(onRateRevision).toHaveBeenCalledWith('prob-560', {
        rating: 'independent',
        date: TODAY,
      });
    });

    // Inline quick-override strip appears right after rating
    expect(screen.getByText(/Override:/i)).toBeInTheDocument();
    expect(screen.getByText(/Next: Dec 27 \(\+7d\)/i)).toBeInTheDocument();

    // Override to 2w (+14d -> 2027-01-03) scoped inside the inline override strip
    const overrideBar = screen.getByText(/Override:/i).closest('div');
    expect(overrideBar).not.toBeNull();
    fireEvent.click(within(overrideBar!).getByRole('button', { name: /^2w$/i }));

    await waitFor(() => expect(onUpdateProblem).toHaveBeenCalledTimes(1));
    const patchedProblem: ProblemRecord = onUpdateProblem.mock.calls[0][0];
    expect(patchedProblem.nextRevisionDate).toBe('2027-01-03');

    // Click Undo in the inline strip -> restores previous snapshot
    fireEvent.click(screen.getByRole('button', { name: /^Undo$/i }));
    await waitFor(() => {
      expect(onRestoreProblems).toHaveBeenCalledWith([dueProblem]);
    });
  });

  it('expands a queue row to show pattern trigger, active-recall hidden JavaCodeViewer, and revision history', () => {
    const dueProblem = makeProblem({
      id: 'prob-560',
      nextRevisionDate: TODAY,
    });

    const { container } = renderQueueView({ problems: [dueProblem] });

    // Collapsed initially
    expect(
      screen.queryByText(/Java solution hidden for active recall/i),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: /Toggle recall details for Subarray Sum Equals K/i,
      }),
    );

    // Pattern trigger + Notes + Hidden JavaCodeViewer + Revision history visible
    expect(
      screen.getByText(/Prefix sum map: count\(currSum - k\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Watch out for negative numbers/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Java solution hidden for active recall/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Revision history \(2\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Remembered \{0:1\} seed immediately/i),
    ).toBeInTheDocument();

    // Reveal Java solution on click
    fireEvent.click(
      screen.getByRole('button', { name: /Reveal Java solution/i }),
    );
    expect(container.querySelector('.code-block')).not.toBeNull();
  });

  it('shows soft daily-load warning banner and opens SpreadOverdueModal preview + confirm', async () => {
    const overloadedProblems: ProblemRecord[] = [
      makeProblem({
        id: 'p1',
        leetcodeNumber: 1,
        title: 'Two Sum',
        nextRevisionDate: '2026-12-17',
      }),
      makeProblem({
        id: 'p2',
        leetcodeNumber: 238,
        title: 'Product of Array Except Self',
        nextRevisionDate: '2026-12-18',
      }),
      makeProblem({
        id: 'p3',
        leetcodeNumber: 560,
        title: 'Subarray Sum Equals K',
        nextRevisionDate: '2026-12-19',
      }),
      makeProblem({
        id: 'p4',
        leetcodeNumber: 724,
        title: 'Find Pivot Index',
        nextRevisionDate: TODAY,
      }),
    ];

    const { onApplySpreadOverdue, onNotify } = renderQueueView({
      problems: overloadedProblems,
      settings: { dailyRevisionCap: 2 },
    });

    // Soft daily-load warning banner appears (4 due > cap 2)
    expect(screen.getByText(/revisions due \(daily cap:/i)).toBeInTheDocument();

    const spreadBtn = screen.getByRole('button', { name: /Spread Overdue \(3\)/i });
    fireEvent.click(spreadBtn);

    // SpreadOverdueModal previews all 3 overdue moves
    expect(screen.getByText('Spread Overdue Revisions')).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', { name: /Confirm spread \(3\)/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(onApplySpreadOverdue).toHaveBeenCalledWith(TODAY);
    });
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringMatching(/Spread 3 overdue revisions/i),
      'success',
      expect.objectContaining({ label: 'Undo' }),
    );
  });

  it('supports keyboard cursor navigation (j), row expansion (Enter), and 1-key rating (1)', async () => {
    const dueProblem = makeProblem({
      id: 'prob-560',
      nextRevisionDate: TODAY,
    });

    const { container, onRateRevision } = renderQueueView({
      problems: [dueProblem],
    });

    fireEvent.keyDown(window, { key: 'j' });
    expect(container.querySelector('[data-cursor="true"]')).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Enter' });
    expect(
      screen.getByText(/Java solution hidden for active recall/i),
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '1' });
    await waitFor(() => {
      expect(onRateRevision).toHaveBeenCalledWith('prob-560', {
        rating: 'forgot',
        date: TODAY,
      });
    });
  });

  it('blocks javascript: and data: URLs on RevisionQueueRow links and QuickLogBar validation', async () => {
    const xssProblem = makeProblem({
      id: 'prob-xss',
      title: 'Malicious Link Problem',
      url: 'javascript:alert(1)',
      nextRevisionDate: TODAY,
    });

    const { onLogProblem, onNotify } = renderQueueView({
      problems: [xssProblem],
    });

    // Queue row MUST NOT render an external <a> link for javascript: URLs
    expect(
      screen.queryByRole('link', { name: /Open Malicious Link Problem/i }),
    ).not.toBeInTheDocument();

    // QuickLogBar rejects javascript: URL in Details Problem URL input
    const searchInput = screen.getByRole('combobox', {
      name: /Log LeetCode or GFG problem number, title, or URL/i,
    });
    fireEvent.change(searchInput, { target: { value: 'Custom Safe Title' } });

    fireEvent.click(screen.getByRole('button', { name: /More details/i }));
    const urlInput = screen.getByLabelText('Problem URL');
    fireEvent.change(urlInput, { target: { value: 'javascript:alert(1)' } });

    expect(screen.getByRole('alert')).toHaveTextContent(
      /only http:\/\/ and https:\/\/ links are allowed/i,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(onLogProblem).not.toHaveBeenCalled();
    expect(onNotify).toHaveBeenCalledWith(
      expect.stringMatching(/only http:\/\/ and https:\/\/ links are allowed/i),
      'error',
    );
  });

  it('handles clearing the Custom override date input to "" without crashing and preserves per-attempt note cleanly', async () => {
    const dueProblem = makeProblem({
      id: 'prob-560',
      nextRevisionDate: TODAY,
      notes: 'Original detailed personal notes.',
    });

    const { onRateRevision } = renderQueueView({ problems: [dueProblem] });

    // Expand row
    fireEvent.click(
      screen.getByRole('button', {
        name: /Toggle recall details for Subarray Sum Equals K/i,
      }),
    );

    // Click the Custom override chip inside the expanded panel
    const customButtons = screen.getAllByRole('button', { name: /^Custom$/i });
    const rowCustomBtn = customButtons[customButtons.length - 1];
    fireEvent.click(rowCustomBtn);

    // Clear the native date input to "" — must NOT throw RangeError/Error
    const overrideDateInput = screen.getByLabelText(
      'Override next revision date',
    );
    fireEvent.change(overrideDateInput, { target: { value: '' } });
    expect(overrideDateInput).toHaveValue('');

    // Hover a rating button to verify preview rendering also stays crash-free
    const solvedBtn = screen.getByRole('button', {
      name: /^Solved \(Subarray Sum Equals K\)/i,
    });
    fireEvent.mouseEnter(solvedBtn);

    // Type a fresh per-attempt note
    fireEvent.change(
      screen.getByLabelText(/Append quick note to revision/i),
      { target: { value: 'Solved cleanly in 12m' } },
    );

    fireEvent.click(solvedBtn);
    await waitFor(() => expect(onRateRevision).toHaveBeenCalledTimes(1));

    const [, payload] = onRateRevision.mock.calls[0];
    // Cleared invalid override date is NOT passed, and note is ONLY the new per-attempt note
    expect(payload.overrideNextDate).toBeUndefined();
    expect(payload.notes).toBe('Solved cleanly in 12m');
    expect(payload.notes).not.toContain('Original detailed personal notes.');
  });

  it('prevents rapid double-press 4 from double-rating while a rating is in flight', async () => {
    const dueProblem = makeProblem({
      id: 'prob-560',
      nextRevisionDate: TODAY,
    });

    let resolveRating!: (result: RateRevisionResult) => void;
    const pendingRate = vi.fn<RevisionQueueViewProps['onRateRevision']>(
      () =>
        new Promise<RateRevisionResult>((resolve) => {
          resolveRating = resolve;
        }),
    );

    renderQueueView({
      problems: [dueProblem],
      onRateRevision: pendingRate,
    });

    // Select first row with keyboard cursor, then press '4' twice rapidly
    fireEvent.keyDown(window, { key: 'j' });
    fireEvent.keyDown(window, { key: '4' });
    fireEvent.keyDown(window, { key: '4' });

    expect(pendingRate).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRating({
        previous: dueProblem,
        updated: applyRevisionAttempt(dueProblem, {
          rating: 'independent',
          date: TODAY,
        }),
      });
    });

    expect(pendingRate).toHaveBeenCalledTimes(1);
  });

  it('resets autofilled topics and difficulty when clicking Clear problem search (X) in QuickLogBar', async () => {
    renderQueueView({ problems: [] });

    const searchInput = screen.getByRole('combobox', {
      name: /Log LeetCode or GFG problem number, title, or URL/i,
    });
    fireEvent.change(searchInput, { target: { value: '1' } });
    fireEvent.mouseDown(
      await screen.findByRole('option', { name: /#1\s*Two Sum/i }),
    );

    fireEvent.click(screen.getByRole('button', { name: /More details/i }));
    expect(screen.getByLabelText('Difficulty')).toHaveValue('Easy');
    expect(
      screen.getByRole('button', { name: /Arrays, Hashing/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear problem search/i }));

    expect(searchInput).toHaveValue('');
    expect(screen.getByLabelText('Difficulty')).toHaveValue('Medium');
    expect(screen.getByRole('button', { name: /^Topics$/i })).toBeInTheDocument();
  });

  it('switches to GFG platform, shows Companies toggle, autocompletes Basic->Easy and Medium problems', async () => {
    const { onLogProblem } = renderQueueView({ problems: [] });

    expect(screen.queryByRole('button', { name: /^Companies$/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Platform'), {
      target: { value: 'gfg' },
    });
    expect(screen.getByRole('button', { name: /^Companies$/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const searchInput = screen.getByRole('combobox', {
      name: /Log LeetCode or GFG problem number, title, or URL/i,
    });
    fireEvent.change(searchInput, { target: { value: 'Print Elements' } });

    const basicOption = await screen.findByRole('option', {
      name: /GFG\s*Print Elements of Array/i,
    });
    expect(within(basicOption).getByText('Basic')).toBeInTheDocument();
    expect(within(basicOption).getByText(/Flipkart/i)).toBeInTheDocument();
    fireEvent.mouseDown(basicOption);

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(onLogProblem).toHaveBeenCalledTimes(1));

    const [payload] = onLogProblem.mock.calls[0];
    expect(payload.leetcodeNumber).toBeUndefined();
    expect(payload).toMatchObject({
      slug: 'print-elements-of-array4910',
      title: 'Print Elements of Array',
      url: 'https://www.geeksforgeeks.org/problems/print-elements-of-array4910/1',
      difficulty: 'Easy',
      topics: ['Arrays'],
      customTags: ['Flipkart'],
    });
  });

  it('toggles GFG company tags in search and auto-tagging without removing manual tags', async () => {
    const { onLogProblem } = renderQueueView({ problems: [] });

    fireEvent.change(screen.getByLabelText('Platform'), {
      target: { value: 'gfg' },
    });
    const searchInput = screen.getByRole('combobox', {
      name: /Log LeetCode or GFG problem number, title, or URL/i,
    });
    const companiesBtn = screen.getByRole('button', { name: /^Companies$/i });

    // Search by company when ON -> finds match
    fireEvent.change(searchInput, { target: { value: 'google' } });
    const option = await screen.findByRole('option', {
      name: /Indexes of Subarray Sum/i,
    });
    fireEvent.mouseDown(option);

    // Add a manual tag inside More details (placeholder hides when chips are already present)
    fireEvent.click(screen.getByRole('button', { name: /More details/i }));
    const tagInput = screen.getByText('Custom Tags').parentElement?.querySelector('input');
    expect(tagInput).toBeInstanceOf(HTMLInputElement);
    fireEvent.change(tagInput!, { target: { value: 'my-manual-tag' } });
    fireEvent.keyDown(tagInput!, { key: 'Enter' });

    // Toggle Companies OFF -> removes auto company tags, preserves manual tag
    fireEvent.click(companiesBtn);
    expect(companiesBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(onLogProblem).toHaveBeenCalledTimes(1));
    expect(onLogProblem.mock.calls[0][0].customTags).toEqual(['my-manual-tag']);

    // Search by company when OFF -> no match
    fireEvent.change(searchInput, { target: { value: 'google' } });
    expect(screen.queryByRole('option', { name: /Indexes of Subarray Sum/i })).not.toBeInTheDocument();
  });

  it('auto-switches Platform to GFG when pasting a geeksforgeeks.org problem URL', async () => {
    const { onLogProblem } = renderQueueView({ problems: [] });

    const platformSelect = screen.getByLabelText('Platform');
    expect(platformSelect).toHaveValue('leetcode');

    const searchInput = screen.getByRole('combobox', {
      name: /Log LeetCode or GFG problem number, title, or URL/i,
    });
    fireEvent.change(searchInput, {
      target: {
        value: 'https://practice.geeksforgeeks.org/problems/subarray-with-given-sum-1587115621/0',
      },
    });

    expect(platformSelect).toHaveValue('gfg');
    expect(searchInput).toHaveValue('Indexes of Subarray Sum');

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(onLogProblem).toHaveBeenCalledTimes(1));
    expect(onLogProblem.mock.calls[0][0]).toMatchObject({
      slug: 'subarray-with-given-sum-1587115621',
      url: 'https://www.geeksforgeeks.org/problems/subarray-with-given-sum-1587115621/1',
      difficulty: 'Medium',
      topics: ['Arrays'],
    });
    expect(onLogProblem.mock.calls[0][0].customTags).toEqual([
      'Amazon',
      'Facebook',
      'Google',
      'Visa',
    ]);
  });
});
