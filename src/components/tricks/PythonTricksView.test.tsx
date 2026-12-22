import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PythonTrickRecord } from '../../types/models';
import { PythonTricksView } from './PythonTricksView';

const TODAY = '2026-12-22';

function makeTrick(overrides: Partial<PythonTrickRecord> = {}): PythonTrickRecord {
  return {
    id: 'py-1',
    method: 'defaultdict(list)',
    purpose: 'Creates a default empty list for missing dict keys.',
    category: 'Dict / Counter',
    example: 'groups = defaultdict(list)\ngroups[k].append(v)',
    dateAdded: '2026-12-21',
    nextRevisionDate: TODAY,
    ladderStep: 0,
    revisionCount: 0,
    attempts: [],
    createdAt: '2026-12-21T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
    ...overrides,
  };
}

function makeProps(tricks: PythonTrickRecord[]) {
  return {
    tricks,
    today: TODAY,
    loading: false,
    onAddTrick: vi.fn(async (input) => ({
      status: 'created' as const,
      trick: makeTrick({
        id: 'py-new-1',
        method: input.method,
        purpose: input.purpose,
        category: input.category,
        dateAdded: input.dateAdded ?? TODAY,
        nextRevisionDate: input.nextRevisionDate ?? '2026-12-23',
      }),
    })),
    onUpdateTrick: vi.fn(async (updated: PythonTrickRecord) => updated),
    onDeleteTrick: vi.fn(async () => {}),
    onRateTrick: vi.fn(async (trickId: string) => {
      const previous = tricks.find((t) => t.id === trickId)!;
      const updated: PythonTrickRecord = {
        ...previous,
        ladderStep: 1,
        nextRevisionDate: '2026-12-25',
        revisionCount: previous.revisionCount + 1,
        attempts: [
          ...previous.attempts,
          {
            id: 'att-1',
            date: TODAY,
            timestamp: '2026-12-22T12:00:00.000Z',
            rating: 'independent',
            intervalDaysChosen: 3,
            scheduledNextDate: '2026-12-25',
          },
        ],
      };
      return { previous, updated };
    }),
    onRestoreTrick: vi.fn(async () => {}),
    onNotify: vi.fn(),
  };
}

describe('PythonTricksView', () => {
  it('shows clean empty state and adds a new Python trick', async () => {
    const props = makeProps([]);
    render(<PythonTricksView {...props} />);

    expect(screen.getByText('No Python tricks saved yet')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Method \/ idiom/i), {
      target: { value: 'heapq.heappush(h, x)' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Purpose \(what it does\)/i), {
      target: { value: 'Pushes an item onto a min-heap in O(log n).' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));

    await waitFor(() => {
      expect(props.onAddTrick).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'heapq.heappush(h, x)',
          purpose: 'Pushes an item onto a min-heap in O(log n).',
          category: 'Dict / Counter',
        }),
      );
    });
  });

  it('supports duplicate guard, Recall mode, Python code viewer, 1-click rating + Undo, Edit date validation, and guarded delete', async () => {
    const trick = makeTrick();
    const props = makeProps([trick]);
    render(<PythonTricksView {...props} />);

    // Scope control uses accessible group + aria-pressed
    const scopeGroup = screen.getByRole('group', { name: 'Filter tricks by status' });
    expect(within(scopeGroup).getByRole('button', { name: /All/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Duplicate detection disables Add
    fireEvent.change(screen.getByPlaceholderText(/Method \/ idiom/i), {
      target: { value: 'defaultdict(list)' },
    });
    expect(screen.getByText(/is already in your list/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Add$/i })).toBeDisabled();

    // Recall mode hide/reveal
    fireEvent.click(screen.getByRole('button', { name: /Recall mode/i }));
    expect(screen.getByText('Purpose hidden')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Reveal$/i }));
    expect(
      screen.getByText('Creates a default empty list for missing dict keys.'),
    ).toBeInTheDocument();

    // Expand details -> Python code viewer label
    fireEvent.click(
      screen.getByRole('button', { name: /Expand details for defaultdict\(list\)/i }),
    );
    expect(screen.getByText('Python')).toBeInTheDocument();

    // 1-click rate + Undo
    const rateGroup = screen.getByRole('group', { name: 'Rate defaultdict(list)' });
    fireEvent.click(within(rateGroup).getByRole('button', { name: 'Solved' }));
    await waitFor(() => {
      expect(props.onRateTrick).toHaveBeenCalledWith('py-1', {
        rating: 'independent',
        date: TODAY,
      });
    });
    fireEvent.click(await screen.findByRole('button', { name: /Undo/i }));
    await waitFor(() => {
      expect(props.onRestoreTrick).toHaveBeenCalledWith(trick);
    });

    // Edit dialog validates nextRevisionDate & recomputes ladderStep
    fireEvent.click(screen.getByRole('button', { name: 'Edit defaultdict(list)' }));
    const editDialog = await screen.findByRole('dialog');
    fireEvent.change(within(editDialog).getByLabelText('Next revision date'), {
      target: { value: '' },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save changes' }));
    expect(
      within(editDialog).getByText('Enter a valid next revision date (YYYY-MM-DD).'),
    ).toBeInTheDocument();

    fireEvent.change(within(editDialog).getByLabelText('Next revision date'), {
      target: { value: '2027-01-05' },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(props.onUpdateTrick).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'py-1',
          nextRevisionDate: '2027-01-05',
          ladderStep: 3,
        }),
      );
    });

    // Guarded delete
    fireEvent.click(screen.getByRole('button', { name: 'Delete defaultdict(list)' }));
    const deleteDialog = await screen.findByRole('dialog');
    expect(within(deleteDialog).getByText(/Delete Python trick\?/i)).toBeInTheDocument();
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(props.onDeleteTrick).toHaveBeenCalledWith('py-1');
    });
  });
});
