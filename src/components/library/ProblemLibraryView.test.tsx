import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  ConfidenceLevel,
  ProblemRecord,
  RevisionRating,
  SolveMode,
} from '../../types/models';
import {
  ProblemLibraryView,
  type LibraryFilterPreset,
} from './ProblemLibraryView';
import { ProblemDetailDrawer } from './ProblemDetailDrawer';

const TODAY = '2026-12-20';

function buildFixtureProblems(): ProblemRecord[] {
  return [
    {
      id: 'prob-560',
      leetcodeNumber: 560,
      slug: 'subarray-sum-equals-k',
      title: 'Subarray Sum Equals K',
      url: 'https://leetcode.com/problems/subarray-sum-equals-k/',
      difficulty: 'Medium',
      topics: ['Arrays', 'Hashing'],
      patterns: ['Prefix Sum + HashMap'],
      striverStep: 'Step 3: Solve Problems on Arrays',
      customTags: ['blind75', 'prefix'],
      dateSolved: '2026-12-10',
      timeTakenMinutes: 22,
      solveMode: 'independent',
      confidence: 4,
      patternTrigger: 'Count subarrays with sum k -> running prefix frequency map',
      notes: 'Seed map with (0 -> 1) before iterating.',
      javaSolution:
        'class Solution {\n  public int subarraySum(int[] nums, int k) {\n    return 0;\n  }\n}',
      timeComplexity: 'O(n)',
      spaceComplexity: 'O(n)',
      relatedProblemIds: ['prob-303'],
      nextRevisionDate: '2026-12-20', // due-today
      ladderStep: 2,
      revisionCount: 1,
      attempts: [
        {
          id: 'att-560-1',
          date: '2026-12-10',
          timestamp: '2026-12-10T09:00:00.000Z',
          kind: 'initial',
          solveMode: 'hint',
          confidence: 2,
          timeTakenMinutes: 30,
          notes: 'Forgot negative numbers break sliding window.',
        },
        {
          id: 'att-560-2',
          date: '2026-12-14',
          timestamp: '2026-12-14T09:00:00.000Z',
          kind: 'revision',
          rating: 'remembered',
          solveMode: 'independent',
          confidence: 4,
          timeTakenMinutes: 18,
          intervalDaysChosen: 6,
          scheduledNextDate: '2026-12-20',
          notes: 'Clean Java pass with HashMap.',
        },
        {
          id: 'att-560-3',
          date: '2026-12-18',
          timestamp: '2026-12-18T11:30:00.000Z',
          kind: 'revisit',
          solveMode: 'independent',
          confidence: 4,
          timeTakenMinutes: 12,
          notes: 'Quick timed drill before mock.',
        },
      ],
      createdAt: '2026-12-10T09:00:00.000Z',
      updatedAt: '2026-12-18T11:30:00.000Z',
    },
    {
      id: 'prob-303',
      leetcodeNumber: 303,
      slug: 'range-sum-query-immutable',
      title: 'Range Sum Query - Immutable',
      url: 'https://leetcode.com/problems/range-sum-query-immutable/',
      difficulty: 'Easy',
      topics: ['Arrays'],
      patterns: ['Prefix Sum + HashMap'],
      striverStep: 'Step 3: Solve Problems on Arrays',
      customTags: ['warmup'],
      dateSolved: '2026-12-05',
      timeTakenMinutes: 10,
      solveMode: 'independent',
      confidence: 5,
      patternTrigger: 'Static range sums -> 1-indexed prefix array',
      notes: 'Prefix array size n+1 avoids left==0 branch.',
      relatedProblemIds: ['prob-560'],
      nextRevisionDate: '2026-12-28', // upcoming
      ladderStep: 3,
      revisionCount: 2,
      attempts: [
        {
          id: 'att-303-1',
          date: '2026-12-05',
          timestamp: '2026-12-05T08:00:00.000Z',
          kind: 'initial',
          solveMode: 'independent',
          confidence: 5,
        },
      ],
      createdAt: '2026-12-05T08:00:00.000Z',
      updatedAt: '2026-12-05T08:00:00.000Z',
    },
    {
      id: 'prob-76',
      leetcodeNumber: 76,
      slug: 'minimum-window-substring',
      title: 'Minimum Window Substring',
      url: 'https://leetcode.com/problems/minimum-window-substring/',
      difficulty: 'Hard',
      topics: ['Strings', 'Sliding Window'],
      patterns: ['Sliding Window (Fixed/Variable)'],
      striverStep: 'Step 10: Sliding Window & Two Pointer Combined',
      customTags: ['interview-fav'],
      dateSolved: '2026-12-18',
      timeTakenMinutes: 42,
      solveMode: 'hint',
      confidence: 2,
      patternTrigger: 'Smallest substring covering char counts -> shrinkable window',
      notes: 'Track formed vs required unique counts carefully.',
      relatedProblemIds: [],
      nextRevisionDate: '2026-12-17', // overdue
      ladderStep: 0,
      revisionCount: 0,
      attempts: [
        {
          id: 'att-76-1',
          date: '2026-12-18',
          timestamp: '2026-12-18T16:00:00.000Z',
          kind: 'initial',
          solveMode: 'hint',
          confidence: 2,
        },
      ],
      createdAt: '2026-12-18T16:00:00.000Z',
      updatedAt: '2026-12-18T16:00:00.000Z',
    },
    {
      id: 'prob-207',
      leetcodeNumber: 207,
      slug: 'course-schedule',
      title: 'Course Schedule',
      url: 'https://leetcode.com/problems/course-schedule/',
      difficulty: 'Medium',
      topics: ['Graphs'],
      patterns: ['Topological Sort'],
      customTags: ['kahn'],
      dateSolved: '2026-12-19',
      timeTakenMinutes: 25,
      solveMode: 'independent',
      confidence: 3,
      patternTrigger: 'Prerequisite ordering -> Kahn BFS indegree queue',
      notes: 'Cycle exists iff processed count < numCourses.',
      relatedProblemIds: [],
      nextRevisionDate: '2026-12-22', // upcoming
      ladderStep: 1,
      revisionCount: 0,
      attempts: [
        {
          id: 'att-207-1',
          date: '2026-12-19',
          timestamp: '2026-12-19T19:00:00.000Z',
          kind: 'initial',
          solveMode: 'independent',
          confidence: 3,
        },
      ],
      createdAt: '2026-12-19T19:00:00.000Z',
      updatedAt: '2026-12-19T19:00:00.000Z',
    },
  ];
}

describe('ProblemLibraryView', () => {
  it('filters by search, all multi-filter controls, initialFilter preset, and clears filters cleanly', () => {
    const problems = buildFixtureProblems();
    const onConsumeInitialFilter = vi.fn<() => void>();
    const initialFilter: LibraryFilterPreset = {
      pattern: 'Sliding Window (Fixed/Variable)',
      status: 'overdue',
    };

    render(
      <ProblemLibraryView
        problems={problems}
        today={TODAY}
        initialFilter={initialFilter}
        onConsumeInitialFilter={onConsumeInitialFilter}
        onSelectProblem={vi.fn()}
        onDeleteProblem={vi.fn().mockResolvedValue(undefined)}
        onQuickRevisit={vi.fn()}
        onFocusQuickLog={vi.fn()}
      />,
    );

    // Preset applied immediately & consumed
    expect(onConsumeInitialFilter).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();
    const tableRegion = screen.getByRole('region', { name: 'Problem library table' });
    expect(within(tableRegion).getByText('Minimum Window Substring')).toBeInTheDocument();

    // Clear filters -> restores all 4 problems
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Showing 4 of 4')).toBeInTheDocument();

    // Search by custom tag + LC#
    const searchInput = screen.getByPlaceholderText(/Search #number, title, trigger/i);
    fireEvent.change(searchInput, { target: { value: 'kahn' } });
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();
    expect(within(tableRegion).getByText('Course Schedule')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: '#560' } });
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();
    expect(within(tableRegion).getByText('Subarray Sum Equals K')).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: '' } });

    // Topic + Difficulty + Confidence + Striver A2Z + Date Solved range filters
    fireEvent.change(screen.getByLabelText('Filter by topic'), {
      target: { value: 'Arrays' },
    });
    expect(screen.getByText('Showing 2 of 4')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter by difficulty'), {
      target: { value: 'Easy' },
    });
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();
    expect(within(tableRegion).getByText('Range Sum Query - Immutable')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

    fireEvent.change(screen.getByLabelText('Filter by confidence'), {
      target: { value: '2' },
    });
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();
    expect(within(tableRegion).getByText('Minimum Window Substring')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

    fireEvent.change(screen.getByLabelText('Filter by Striver A2Z step'), {
      target: { value: 'Step 3: Solve Problems on Arrays' },
    });
    expect(screen.getByText('Showing 2 of 4')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Date solved from'), {
      target: { value: '2026-12-08' },
    });
    fireEvent.change(screen.getByLabelText('Date solved to'), {
      target: { value: '2026-12-15' },
    });
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();
    expect(within(tableRegion).getByText('Subarray Sum Equals K')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

    fireEvent.change(screen.getByLabelText('Filter by revision status'), {
      target: { value: 'due-today' },
    });
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();
    expect(within(tableRegion).getByText('Subarray Sum Equals K')).toBeInTheDocument();
  });

  it('sorts rows, displays single main record with 3x attempt badge, triggers revisit, and guards delete behind ConfirmDialog', async () => {
    const problems = buildFixtureProblems();
    const onSelectProblem = vi.fn<(id: string) => void>();
    const onDeleteProblem = vi.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined);
    const onQuickRevisit = vi.fn<(id: string) => void>();

    render(
      <ProblemLibraryView
        problems={problems}
        today={TODAY}
        onSelectProblem={onSelectProblem}
        onDeleteProblem={onDeleteProblem}
        onQuickRevisit={onQuickRevisit}
        onFocusQuickLog={vi.fn()}
      />,
    );

    const tableRegion = screen.getByRole('region', { name: 'Problem library table' });
    const rows = within(tableRegion).getAllByRole('row');
    // 1 header row + 4 problem rows (1 main record per problem, no duplicates)
    expect(rows).toHaveLength(5);
    // Multi-attempt problem (#560) shows 3× attempt badge
    expect(within(tableRegion).getByText('3×')).toBeInTheDocument();

    // Sort by LeetCode # ascending -> #76 first
    const lcSortBtn = within(tableRegion).getByRole('button', { name: '#' });
    fireEvent.click(lcSortBtn);
    const bodyRowsAsc = within(tableRegion).getAllByRole('row').slice(1);
    expect(within(bodyRowsAsc[0]).getByText('#76')).toBeInTheDocument();
    expect(lcSortBtn.closest('th')).toHaveAttribute('aria-sort', 'ascending');

    // Click again -> descending -> #560 first
    fireEvent.click(lcSortBtn);
    const bodyRowsDesc = within(tableRegion).getAllByRole('row').slice(1);
    expect(within(bodyRowsDesc[0]).getByText('#560')).toBeInTheDocument();
    expect(lcSortBtn.closest('th')).toHaveAttribute('aria-sort', 'descending');

    // Quick revisit button
    fireEvent.click(
      within(tableRegion).getByRole('button', {
        name: 'Log revisit for Subarray Sum Equals K',
      }),
    );
    expect(onQuickRevisit).toHaveBeenCalledWith('prob-560');

    // Delete button opens ConfirmDialog; Cancel aborts deletion
    fireEvent.click(
      within(tableRegion).getByRole('button', {
        name: 'Delete Subarray Sum Equals K',
      }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete problem' });
    expect(within(dialog).getByText(/3 attempts/i)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onDeleteProblem).not.toHaveBeenCalled();

    // Reopen and confirm deletion
    fireEvent.click(
      within(tableRegion).getByRole('button', {
        name: 'Delete Subarray Sum Equals K',
      }),
    );
    const confirmDialog = screen.getByRole('dialog', { name: 'Delete problem' });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(onDeleteProblem).toHaveBeenCalledWith('prob-560');
    });
  });
});

describe('ProblemDetailDrawer', () => {
  it('renders view mode with Pattern Trigger, expanded JavaCodeViewer, newest-first history, clickable related sibling, and quick revision rating', async () => {
    const problems = buildFixtureProblems();
    const target = problems[0]; // prob-560
    const onSelectProblem = vi.fn<(id: string) => void>();
    const onRateRevision = vi
      .fn<
        (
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
        ) => Promise<void>
      >()
      .mockResolvedValue(undefined);

    render(
      <ProblemDetailDrawer
        problem={target}
        allProblems={problems}
        today={TODAY}
        onClose={vi.fn()}
        onSelectProblem={onSelectProblem}
        onUpdateProblem={vi.fn().mockResolvedValue(undefined)}
        onDeleteProblem={vi.fn().mockResolvedValue(undefined)}
        onRateRevision={onRateRevision}
        onLogRevisit={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    // Pattern trigger callout & personal notes visible
    expect(
      screen.getByText('Count subarrays with sum k -> running prefix frequency map'),
    ).toBeInTheDocument();
    expect(screen.getByText('Seed map with (0 -> 1) before iterating.')).toBeInTheDocument();

    // JavaCodeViewer is expanded by default in Library drawer (defaultHidden={false})
    expect(screen.getByText('Time: O(n)')).toBeInTheDocument();
    expect(screen.getByText('Space: O(n)')).toBeInTheDocument();
    expect(screen.getByText(/subarraySum/)).toBeInTheDocument();
    expect(screen.queryByText(/Reveal Java solution/i)).not.toBeInTheDocument();

    // Attempt & Revision History timeline renders all 3 attempts newest-first
    const historySection = screen.getByRole('region', {
      name: 'Attempt & Revision History',
    });
    const historyItems = within(historySection).getAllByRole('listitem');
    expect(historyItems).toHaveLength(3);
    expect(within(historyItems[0]).getByText('Revisit')).toBeInTheDocument();
    expect(within(historyItems[0]).getByText(/Quick timed drill/i)).toBeInTheDocument();
    expect(within(historyItems[1]).getByText('Revision')).toBeInTheDocument();
    expect(within(historyItems[1]).getByText('Remembered')).toBeInTheDocument();
    expect(within(historyItems[2]).getByText('Initial')).toBeInTheDocument();

    // Clicking related sibling chip jumps seamlessly via onSelectProblem
    fireEvent.click(
      screen.getByRole('button', {
        name: /LC 303.*Range Sum Query - Immutable/i,
      }),
    );
    expect(onSelectProblem).toHaveBeenCalledWith('prob-303');

    // 1-click quick rating inside drawer invokes onRateRevision
    fireEvent.click(screen.getByRole('button', { name: /Solved/i }));
    await waitFor(() => {
      expect(onRateRevision).toHaveBeenCalledWith('prob-560', 'independent', undefined);
    });
  });

  it('validates and saves Edit mode changes via onUpdateProblem and logs revisits via onLogRevisit', async () => {
    const problems = buildFixtureProblems();
    const target = problems[0];
    const onUpdateProblem = vi
      .fn<(updated: ProblemRecord) => Promise<void>>()
      .mockResolvedValue(undefined);
    const onLogRevisit = vi
      .fn<
        (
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
        ) => Promise<void>
      >()
      .mockResolvedValue(undefined);
    const onDeleteProblem = vi
      .fn<(id: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    const onClose = vi.fn<() => void>();

    const { rerender } = render(
      <ProblemDetailDrawer
        problem={target}
        allProblems={problems}
        today={TODAY}
        initialMode="edit"
        onClose={onClose}
        onSelectProblem={vi.fn()}
        onUpdateProblem={onUpdateProblem}
        onDeleteProblem={onDeleteProblem}
        onRateRevision={vi.fn().mockResolvedValue(undefined)}
        onLogRevisit={onLogRevisit}
      />,
    );

    // Validation: clearing title blocks submit with accessible alert
    const titleInput = screen.getByLabelText(/Title/i);
    fireEvent.change(titleInput, { target: { value: '   ' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save changes' })[0]);
    expect(screen.getByRole('alert')).toHaveTextContent('Title is required.');
    expect(onUpdateProblem).not.toHaveBeenCalled();

    // Valid edit saves updated ProblemRecord
    fireEvent.change(titleInput, { target: { value: 'Subarray Sum Equals K (Updated)' } });
    fireEvent.change(screen.getByLabelText('Time Complexity'), {
      target: { value: 'O(n) avg' },
    });
    fireEvent.change(screen.getByLabelText('Personal Notes'), {
      target: { value: 'Updated invariant notes.' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save changes' })[0]);

    await waitFor(() => {
      expect(onUpdateProblem).toHaveBeenCalledTimes(1);
    });
    const savedArg = onUpdateProblem.mock.calls[0][0];
    expect(savedArg.id).toBe('prob-560');
    expect(savedArg.title).toBe('Subarray Sum Equals K (Updated)');
    expect(savedArg.timeComplexity).toBe('O(n) avg');
    expect(savedArg.notes).toBe('Updated invariant notes.');
    expect(savedArg.attempts).toHaveLength(3);

    // Switch to revisit mode & submit revisit form
    rerender(
      <ProblemDetailDrawer
        problem={target}
        allProblems={problems}
        today={TODAY}
        initialMode="revisit"
        onClose={onClose}
        onSelectProblem={vi.fn()}
        onUpdateProblem={onUpdateProblem}
        onDeleteProblem={onDeleteProblem}
        onRateRevision={vi.fn().mockResolvedValue(undefined)}
        onLogRevisit={onLogRevisit}
      />,
    );

    const revisitModeGroup = screen.getByRole('group', { name: 'Revisit solve mode' });
    fireEvent.click(within(revisitModeGroup).getByRole('button', { name: 'Hint' }));
    fireEvent.change(screen.getByLabelText('Time (min)'), { target: { value: '18' } });
    fireEvent.change(screen.getByLabelText('Attempt note (saved to history)'), {
      target: { value: 'Needed quick reminder on map seed.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Log revisit' }));

    await waitFor(() => {
      expect(onLogRevisit).toHaveBeenCalledWith(target, {
        date: TODAY,
        solveMode: 'hint',
        confidence: 4,
        timeTakenMinutes: 18,
        notes: 'Needed quick reminder on map seed.',
      });
    });

    // Delete inside drawer requires ConfirmDialog confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const deleteDialog = screen.getByRole('dialog', { name: 'Delete problem' });
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(onDeleteProblem).toHaveBeenCalledWith('prob-560');
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('blocks javascript: and data: URLs in Library table, Drawer header, and Drawer Edit validation', () => {
    const unsafeProblems: ProblemRecord[] = [
      {
        ...buildFixtureProblems()[0],
        id: 'prob-xss-js',
        leetcodeNumber: 901,
        title: 'Unsafe JS Link Problem',
        url: 'javascript:alert(1)',
      },
      {
        ...buildFixtureProblems()[1],
        id: 'prob-xss-data',
        leetcodeNumber: 902,
        title: 'Unsafe Data Link Problem',
        url: 'data:text/html,<script>alert(1)</script>',
      },
    ];

    const { unmount } = render(
      <ProblemLibraryView
        problems={unsafeProblems}
        today={TODAY}
        onSelectProblem={vi.fn()}
        onDeleteProblem={vi.fn().mockResolvedValue(undefined)}
        onQuickRevisit={vi.fn()}
        onFocusQuickLog={vi.fn()}
      />,
    );

    const tableRegion = screen.getByRole('region', { name: 'Problem library table' });
    expect(within(tableRegion).getByText('Unsafe JS Link Problem')).toBeInTheDocument();
    expect(within(tableRegion).queryAllByRole('link')).toHaveLength(0);
    unmount();

    const onUpdateProblem = vi
      .fn<(updated: ProblemRecord) => Promise<void>>()
      .mockResolvedValue(undefined);

    render(
      <ProblemDetailDrawer
        problem={unsafeProblems[0]}
        allProblems={unsafeProblems}
        today={TODAY}
        onClose={vi.fn()}
        onSelectProblem={vi.fn()}
        onUpdateProblem={onUpdateProblem}
        onDeleteProblem={vi.fn().mockResolvedValue(undefined)}
        onRateRevision={vi.fn().mockResolvedValue(undefined)}
        onLogRevisit={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    // Header must not render an unsafe external anchor
    expect(screen.queryByRole('link')).not.toBeInTheDocument();

    // Edit mode rejects javascript: and data: URLs with an accessible alert
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const urlInput = screen.getByLabelText('Problem URL');

    fireEvent.change(urlInput, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save changes' })[0]);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Problem URL must be a valid http:// or https:// URL.',
    );
    expect(onUpdateProblem).not.toHaveBeenCalled();

    fireEvent.change(urlInput, {
      target: { value: 'data:text/html,<script>alert(1)</script>' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save changes' })[0]);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Problem URL must be a valid http:// or https:// URL.',
    );
    expect(onUpdateProblem).not.toHaveBeenCalled();
  });

  it('syncs ladderStep, initial attempt date, and slug when editing nextRevisionDate, dateSolved, and url', async () => {
    const problems = buildFixtureProblems();
    const target = problems[0]; // prob-560 (dateSolved 2026-12-10, nextRevisionDate 2026-12-20, ladderStep 2)
    const onUpdateProblem = vi
      .fn<(updated: ProblemRecord) => Promise<void>>()
      .mockResolvedValue(undefined);

    const { rerender } = render(
      <ProblemDetailDrawer
        problem={target}
        allProblems={problems}
        today={TODAY}
        initialMode="edit"
        onClose={vi.fn()}
        onSelectProblem={vi.fn()}
        onUpdateProblem={onUpdateProblem}
        onDeleteProblem={vi.fn().mockResolvedValue(undefined)}
        onRateRevision={vi.fn().mockResolvedValue(undefined)}
        onLogRevisit={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    fireEvent.change(screen.getByLabelText('Date Solved'), {
      target: { value: '2026-12-15' },
    });
    fireEvent.change(screen.getByLabelText('Next Revision'), {
      target: { value: '2027-01-03' }, // +14d from 2026-12-20 -> ladderStep 3
    });
    fireEvent.change(screen.getByLabelText('Problem URL'), {
      target: { value: 'https://leetcode.com/problems/two-sum/description/' },
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Save changes' })[0]);

    await waitFor(() => {
      expect(onUpdateProblem).toHaveBeenCalledTimes(1);
    });
    const firstSaved = onUpdateProblem.mock.calls[0][0];
    expect(firstSaved.ladderStep).toBe(3);
    expect(firstSaved.dateSolved).toBe('2026-12-15');
    expect(firstSaved.attempts[0].kind).toBe('initial');
    expect(firstSaved.attempts[0].date).toBe('2026-12-15');
    // Subsequent revision/revisit attempt dates remain untouched
    expect(firstSaved.attempts[1].date).toBe('2026-12-14');
    expect(firstSaved.attempts[2].date).toBe('2026-12-18');
    expect(firstSaved.slug).toBe('two-sum');

    // Switching URL to a non-LeetCode domain clears stale slug
    rerender(
      <ProblemDetailDrawer
        problem={firstSaved}
        allProblems={problems}
        today={TODAY}
        initialMode="edit"
        onClose={vi.fn()}
        onSelectProblem={vi.fn()}
        onUpdateProblem={onUpdateProblem}
        onDeleteProblem={vi.fn().mockResolvedValue(undefined)}
        onRateRevision={vi.fn().mockResolvedValue(undefined)}
        onLogRevisit={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Problem URL'), {
      target: { value: 'https://example.com/custom-problem' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save changes' })[0]);

    await waitFor(() => {
      expect(onUpdateProblem).toHaveBeenCalledTimes(2);
    });
    expect(onUpdateProblem.mock.calls[1][0].slug).toBeUndefined();
  });

  it('guards dirty Edit Cancel, keeps Drawer open on TaxonomyPicker Esc, and survives clearing Custom override date', () => {
    const problems = buildFixtureProblems();
    const target = problems[0];
    const onClose = vi.fn<() => void>();
    const onUpdateProblem = vi
      .fn<(updated: ProblemRecord) => Promise<void>>()
      .mockResolvedValue(undefined);

    render(
      <ProblemDetailDrawer
        problem={target}
        allProblems={problems}
        today={TODAY}
        initialMode="edit"
        onClose={onClose}
        onSelectProblem={vi.fn()}
        onUpdateProblem={onUpdateProblem}
        onDeleteProblem={vi.fn().mockResolvedValue(undefined)}
        onRateRevision={vi.fn().mockResolvedValue(undefined)}
        onLogRevisit={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    // 1. Esc inside TaxonomyPicker popover closes only the dropdown & keeps Drawer open
    const topicTrigger = screen.getByRole('button', { name: /Arrays, Hashing/i });
    fireEvent.click(topicTrigger);
    expect(topicTrigger).toHaveAttribute('aria-expanded', 'true');
    const topicSearch = screen.getByLabelText('Filter DSA topics');

    const escEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(topicSearch, escEvent);

    expect(escEvent.defaultPrevented).toBe(true);
    expect(topicTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(onClose).not.toHaveBeenCalled();

    // 2. Dirty Edit Cancel prompts Discard confirmation
    const titleInput = screen.getByLabelText(/Title/i);
    fireEvent.change(titleInput, { target: { value: 'Unsaved Draft Title' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);

    const discardDialog = screen.getByRole('dialog', {
      name: 'Discard unsaved changes?',
    });
    fireEvent.click(within(discardDialog).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByDisplayValue('Unsaved Draft Title')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);
    const confirmDiscard = screen.getByRole('dialog', {
      name: 'Discard unsaved changes?',
    });
    fireEvent.click(within(confirmDiscard).getByRole('button', { name: 'Discard' }));

    // Returns cleanly to View mode without closing Drawer or saving
    expect(onUpdateProblem).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();

    // 3. Clearing Custom override date input in Rate Revision renders safely without crashing
    fireEvent.click(screen.getByRole('button', { name: 'Notes / override' }));
    const customDateInput = screen.getByLabelText('Custom next revision date');
    fireEvent.change(customDateInput, { target: { value: '2026-12-25' } });
    expect(screen.getAllByText('Dec 25').length).toBeGreaterThan(0);

    fireEvent.change(customDateInput, { target: { value: '' } });
    expect(screen.getByRole('button', { name: /Solved/i })).toBeInTheDocument();
  });
});
